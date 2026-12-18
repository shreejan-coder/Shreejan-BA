import {
  get,
  onDisconnect,
  onValue,
  ref,
  remove,
  runTransaction,
  serverTimestamp,
  set,
  update,
} from 'firebase/database';
import { getFirebaseRtdb } from '../firebase/client';
import {
  canStartMultiplayerRace,
  DEFAULT_MAX_PLAYERS,
  findAvailableSlotIndex,
  generateRoomCode,
  isLobbyExpired,
  MAX_MULTIPLAYER_PLAYERS,
  MIN_MULTIPLAYER_PLAYERS,
  selectNextHostUid,
  validateRoomCode,
} from './multiplayerPure';
import type {
  CompactTelemetryPayload,
  LobbyMeta,
  LobbyPlayer,
  LobbySnapshot,
  MultiplayerConnectionState,
} from './multiplayerTypes';
import type { BotDifficulty, EventId, GlbCarId } from './types';

export const ACTIVE_LOBBY_SESSION_KEY = 'drift_race_nepal_active_lobby_v1';

export interface ActiveLobbySessionRecord {
  roomCode: string;
  uid: string;
  sessionId: string;
  joinedAt: number;
}

export function createClientSessionId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `sess_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export function saveActiveLobbyRecord(rec: ActiveLobbySessionRecord | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (!rec) {
      window.sessionStorage.removeItem(ACTIVE_LOBBY_SESSION_KEY);
    } else {
      window.sessionStorage.setItem(ACTIVE_LOBBY_SESSION_KEY, JSON.stringify(rec));
    }
  } catch {
    // Ignore storage unavailability
  }
}

export function loadActiveLobbyRecord(): ActiveLobbySessionRecord | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(ACTIVE_LOBBY_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ActiveLobbySessionRecord>;
    if (
      typeof parsed.roomCode === 'string' &&
      typeof parsed.uid === 'string' &&
      typeof parsed.sessionId === 'string'
    ) {
      return {
        roomCode: parsed.roomCode,
        uid: parsed.uid,
        sessionId: parsed.sessionId,
        joinedAt: typeof parsed.joinedAt === 'number' ? parsed.joinedAt : Date.now(),
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function normalizeLobbyError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  if (msg.toLowerCase().includes('permission_denied') || msg.toLowerCase().includes('permission denied')) {
    return 'Access denied by Realtime Database rules. Verify Firebase sign-in and database rules.';
  }
  if (msg.toLowerCase().includes('network') || msg.toLowerCase().includes('disconnected')) {
    return 'Network error communicating with multiplayer servers. Check connection and retry.';
  }
  return msg || 'Multiplayer error occurred. Please retry.';
}

export class RealtimeLobbyController {
  private serverTimeOffsetMs = 0;
  private rtdbConnected = false;
  private unsubConnected: (() => void) | null = null;
  private unsubOffset: (() => void) | null = null;
  private unsubLobby: (() => void) | null = null;
  private activeRoomCode: string | null = null;
  private activeUid: string | null = null;
  private sessionId: string = createClientSessionId();
  private lastTelemetrySentMs = 0;
  private lastTelemetrySig = '';
  private presenceTimer: number | null = null;

  public getEstimatedServerNow(): number {
    return Date.now() + this.serverTimeOffsetMs;
  }

  public getSessionId(): string {
    return this.sessionId;
  }

  public getConnectionState(): MultiplayerConnectionState {
    const rtdb = getFirebaseRtdb();
    if (!rtdb) return 'unconfigured';
    return this.rtdbConnected ? 'connected' : 'reconnecting';
  }

  public startConnectionMonitors(
    onConnectionChange: (state: MultiplayerConnectionState) => void
  ): () => void {
    const rtdb = getFirebaseRtdb();
    if (!rtdb) {
      onConnectionChange('unconfigured');
      return () => {};
    }

    const connRef = ref(rtdb, '.info/connected');
    this.unsubConnected = onValue(connRef, (snap) => {
      this.rtdbConnected = Boolean(snap.val());
      onConnectionChange(this.rtdbConnected ? 'connected' : 'reconnecting');
      if (this.rtdbConnected && this.activeRoomCode && this.activeUid) {
        void this.refreshPresenceRegistration(this.activeRoomCode, this.activeUid);
      }
    });

    const offsetRef = ref(rtdb, '.info/serverTimeOffset');
    this.unsubOffset = onValue(offsetRef, (snap) => {
      const val = snap.val();
      if (typeof val === 'number' && Number.isFinite(val)) {
        this.serverTimeOffsetMs = val;
      }
    });

    return () => {
      this.unsubConnected?.();
      this.unsubConnected = null;
      this.unsubOffset?.();
      this.unsubOffset = null;
    };
  }

  private async refreshPresenceRegistration(roomCode: string, uid: string): Promise<void> {
    const rtdb = getFirebaseRtdb();
    if (!rtdb) return;
    const playerRef = ref(rtdb, `lobbies/${roomCode}/players/${uid}`);
    try {
      await onDisconnect(playerRef).update({
        connected: false,
        lastSeen: serverTimestamp(),
      });
      await update(playerRef, {
        connected: true,
        sessionId: this.sessionId,
        lastSeen: serverTimestamp(),
      });
    } catch {
      // Ignore transient disconnect registration failures
    }
  }

  public async createLobby(params: {
    uid: string;
    displayName: string;
    photoUrl?: string | null;
    carId: GlbCarId;
    eventId: EventId;
    difficulty: BotDifficulty;
    maxPlayers?: number;
  }): Promise<string> {
    const rtdb = getFirebaseRtdb();
    if (!rtdb) {
      throw new Error(
        'Firebase Realtime Database is not configured. Enable Realtime Database in Firebase Console to host multiplayer.'
      );
    }

    const maxPlayers = Math.max(
      MIN_MULTIPLAYER_PLAYERS,
      Math.min(MAX_MULTIPLAYER_PLAYERS, params.maxPlayers ?? DEFAULT_MAX_PLAYERS)
    );
    const displayName = (params.displayName || 'Driver').trim().slice(0, 60) || 'Driver';
    this.sessionId = createClientSessionId();

    for (let attempt = 0; attempt < 6; attempt++) {
      const roomCode = generateRoomCode();
      const metaSnap = await get(ref(rtdb, `lobbies/${roomCode}/meta`));
      const existingMeta = metaSnap.val() as LobbyMeta | null;
      if (existingMeta && !isLobbyExpired(existingMeta, null, this.getEstimatedServerNow())) {
        continue;
      }

      const now = this.getEstimatedServerNow();
      const meta: LobbyMeta = {
        roomCode,
        hostUid: params.uid,
        eventId: params.eventId,
        difficulty: params.difficulty,
        maxPlayers,
        status: 'waiting',
        runId: `mp_${roomCode}_${now}`,
        countdownStartAt: null,
        raceStartAt: null,
        createdAt: now,
        updatedAt: now,
      };
      const hostPlayer: LobbyPlayer = {
        uid: params.uid,
        displayName,
        ...(params.photoUrl ? { photoUrl: params.photoUrl.slice(0, 320) } : {}),
        carId: params.carId,
        slotIndex: 0,
        ready: true,
        connected: true,
        joinedAt: now,
        lastSeen: now,
        sessionId: this.sessionId,
        raceStatus: 'grid',
        finishTimeSec: null,
      };

      await set(ref(rtdb, `lobbies/${roomCode}`), {
        meta,
        slots: { '0': params.uid },
        players: { [params.uid]: hostPlayer },
      });

      this.activeRoomCode = roomCode;
      this.activeUid = params.uid;
      await this.refreshPresenceRegistration(roomCode, params.uid);
      saveActiveLobbyRecord({
        roomCode,
        uid: params.uid,
        sessionId: this.sessionId,
        joinedAt: now,
      });
      return roomCode;
    }

    throw new Error('Could not allocate a unique room code. Please try again.');
  }

  public async joinLobby(params: {
    rawCode: string;
    uid: string;
    displayName: string;
    photoUrl?: string | null;
    carId: GlbCarId;
  }): Promise<{ roomCode: string; reconnected: boolean }> {
    const rtdb = getFirebaseRtdb();
    if (!rtdb) {
      throw new Error(
        'Firebase Realtime Database is not configured. Enable Realtime Database in Firebase Console to join multiplayer.'
      );
    }

    const check = validateRoomCode(params.rawCode);
    if (!check.valid) {
      throw new Error(check.error ?? 'Invalid room code.');
    }
    const roomCode = check.code;
    const lobbyRef = ref(rtdb, `lobbies/${roomCode}`);
    const snap = await get(lobbyRef);
    if (!snap.exists()) {
      throw new Error('Lobby not found. Check the 6-character room code and try again.');
    }

    const data = snap.val() as Partial<LobbySnapshot>;
    const meta = data.meta;
    const players = data.players ?? {};
    const slots = data.slots ?? {};
    const kicked = data.kicked ?? {};

    if (!meta || isLobbyExpired(meta, players, this.getEstimatedServerNow())) {
      throw new Error('This lobby has expired or closed.');
    }
    if (kicked[params.uid]) {
      throw new Error('You were removed from this lobby by the host.');
    }

    const existingPlayer = players[params.uid];
    const displayName = (params.displayName || 'Driver').trim().slice(0, 60) || 'Driver';
    this.sessionId = createClientSessionId();

    // Allow seamless reconnect if user is already a participant in this room (even mid-race)
    if (existingPlayer) {
      await update(ref(rtdb, `lobbies/${roomCode}/players/${params.uid}`), {
        displayName,
        ...(params.photoUrl ? { photoUrl: params.photoUrl.slice(0, 320) } : {}),
        connected: true,
        sessionId: this.sessionId,
        lastSeen: serverTimestamp(),
      });
      this.activeRoomCode = roomCode;
      this.activeUid = params.uid;
      await this.refreshPresenceRegistration(roomCode, params.uid);
      saveActiveLobbyRecord({
        roomCode,
        uid: params.uid,
        sessionId: this.sessionId,
        joinedAt: existingPlayer.joinedAt,
      });
      return { roomCode, reconnected: meta.status !== 'waiting' };
    }

    if (meta.status !== 'waiting') {
      throw new Error('This race has already started and can no longer be joined.');
    }

    // Claim an available slot atomically to enforce maxPlayers
    let claimedSlot: number | null = null;
    for (let attempt = 0; attempt < meta.maxPlayers; attempt++) {
      const candidate = findAvailableSlotIndex(slots, meta.maxPlayers);
      if (candidate === null) break;
      const slotRef = ref(rtdb, `lobbies/${roomCode}/slots/${candidate}`);
      const tx = await runTransaction(slotRef, (curr) => {
        if (curr === null || curr === undefined) {
          return params.uid;
        }
        return undefined;
      });
      if (tx.committed && tx.snapshot.val() === params.uid) {
        claimedSlot = candidate;
        break;
      }
      // Refresh slots view before next attempt
      const freshSlots = (await get(ref(rtdb, `lobbies/${roomCode}/slots`))).val() as Record<string, string> | null;
      if (freshSlots) Object.assign(slots, freshSlots);
    }

    if (claimedSlot === null) {
      throw new Error(`Lobby ${roomCode} is full (${meta.maxPlayers}/${meta.maxPlayers} players).`);
    }

    const now = this.getEstimatedServerNow();
    const playerRecord: LobbyPlayer = {
      uid: params.uid,
      displayName,
      ...(params.photoUrl ? { photoUrl: params.photoUrl.slice(0, 320) } : {}),
      carId: params.carId,
      slotIndex: claimedSlot,
      ready: false,
      connected: true,
      joinedAt: now,
      lastSeen: now,
      sessionId: this.sessionId,
      raceStatus: 'grid',
      finishTimeSec: null,
    };

    try {
      await set(ref(rtdb, `lobbies/${roomCode}/players/${params.uid}`), playerRecord);
    } catch (err) {
      await remove(ref(rtdb, `lobbies/${roomCode}/slots/${claimedSlot}`)).catch(() => {});
      throw err;
    }

    await update(ref(rtdb, `lobbies/${roomCode}/meta`), {
      updatedAt: serverTimestamp(),
    }).catch(() => {});

    this.activeRoomCode = roomCode;
    this.activeUid = params.uid;
    await this.refreshPresenceRegistration(roomCode, params.uid);
    saveActiveLobbyRecord({
      roomCode,
      uid: params.uid,
      sessionId: this.sessionId,
      joinedAt: now,
    });
    return { roomCode, reconnected: false };
  }

  public subscribeLobby(
    roomCode: string,
    uid: string,
    callbacks: {
      onSnapshot: (snapshot: LobbySnapshot) => void;
      onKickedOrClosed: (reason: string) => void;
      onSessionReplaced: () => void;
      onError: (message: string) => void;
    }
  ): () => void {
    const rtdb = getFirebaseRtdb();
    if (!rtdb) return () => {};

    this.unsubscribeLobby();
    this.activeRoomCode = roomCode;
    this.activeUid = uid;

    // Periodic heartbeat keeps lastSeen fresh and ensures presence stays alive (15s for Spark efficiency)
    this.presenceTimer = window.setInterval(() => {
      if (!this.rtdbConnected || !this.activeRoomCode || !this.activeUid) return;
      void update(ref(rtdb, `lobbies/${this.activeRoomCode}/players/${this.activeUid}`), {
        lastSeen: serverTimestamp(),
        connected: true,
      }).catch(() => {});
    }, 15000);

    const lobbyRef = ref(rtdb, `lobbies/${roomCode}`);
    this.unsubLobby = onValue(
      lobbyRef,
      (snap) => {
        if (!snap.exists()) {
          saveActiveLobbyRecord(null);
          callbacks.onKickedOrClosed('Lobby was closed by the host.');
          return;
        }
        const raw = snap.val() as Partial<LobbySnapshot>;
        if (!raw.meta || raw.meta.status === 'closed') {
          saveActiveLobbyRecord(null);
          callbacks.onKickedOrClosed('Lobby has closed.');
          return;
        }

        const players = raw.players ?? {};
        const kicked = raw.kicked ?? {};
        if (kicked[uid]) {
          saveActiveLobbyRecord(null);
          callbacks.onKickedOrClosed('You were removed from the lobby by the host.');
          return;
        }

        const me = players[uid];
        if (!me) {
          saveActiveLobbyRecord(null);
          callbacks.onKickedOrClosed('You are no longer in this lobby.');
          return;
        }

        if (me.sessionId && me.sessionId !== this.sessionId) {
          callbacks.onSessionReplaced();
          return;
        }

        // Deterministic pre-race host transfer if host disconnected
        const currentHost = players[raw.meta.hostUid];
        if (
          raw.meta.status === 'waiting' &&
          (!currentHost || currentHost.connected === false)
        ) {
          const nextHostUid = selectNextHostUid(players, raw.meta.hostUid);
          if (nextHostUid === uid) {
            void runTransaction(ref(rtdb, `lobbies/${roomCode}/meta/hostUid`), (curr) => {
              if (curr === raw.meta?.hostUid) {
                return uid;
              }
              return undefined;
            }).catch(() => {});
          }
        }

        callbacks.onSnapshot({
          meta: raw.meta,
          players,
          slots: raw.slots ?? {},
          telemetry: raw.telemetry ?? {},
          kicked,
        });
      },
      (err) => {
        callbacks.onError(normalizeLobbyError(err));
      }
    );

    return () => this.unsubscribeLobby();
  }

  public unsubscribeLobby(): void {
    this.unsubLobby?.();
    this.unsubLobby = null;
    if (this.presenceTimer !== null) {
      window.clearInterval(this.presenceTimer);
      this.presenceTimer = null;
    }
  }

  public async setPlayerCar(roomCode: string, uid: string, carId: GlbCarId): Promise<void> {
    const rtdb = getFirebaseRtdb();
    if (!rtdb) return;
    await update(ref(rtdb, `lobbies/${roomCode}/players/${uid}`), {
      carId,
      lastSeen: serverTimestamp(),
    });
  }

  public async setPlayerReady(roomCode: string, uid: string, ready: boolean): Promise<void> {
    const rtdb = getFirebaseRtdb();
    if (!rtdb) return;
    await update(ref(rtdb, `lobbies/${roomCode}/players/${uid}`), {
      ready,
      lastSeen: serverTimestamp(),
    });
  }

  public async updateHostConfig(
    roomCode: string,
    patch: { eventId?: EventId; difficulty?: BotDifficulty; maxPlayers?: number }
  ): Promise<void> {
    const rtdb = getFirebaseRtdb();
    if (!rtdb) return;
    await update(ref(rtdb, `lobbies/${roomCode}/meta`), {
      ...patch,
      updatedAt: serverTimestamp(),
    });
  }

  public async kickPlayer(
    roomCode: string,
    targetUid: string,
    targetSlotIndex: number
  ): Promise<void> {
    const rtdb = getFirebaseRtdb();
    if (!rtdb) return;
    await set(ref(rtdb, `lobbies/${roomCode}/kicked/${targetUid}`), true);
    await remove(ref(rtdb, `lobbies/${roomCode}/players/${targetUid}`));
    await remove(ref(rtdb, `lobbies/${roomCode}/slots/${targetSlotIndex}`)).catch(() => {});
  }

  public async startRace(
    roomCode: string,
    snapshot: LobbySnapshot,
    hostUid: string
  ): Promise<void> {
    const rtdb = getFirebaseRtdb();
    if (!rtdb) return;
    const gate = canStartMultiplayerRace(snapshot.meta, snapshot.players, hostUid);
    if (!gate.canStart) {
      throw new Error(gate.reason ?? 'Cannot start race yet.');
    }

    const serverNow = this.getEstimatedServerNow();
    const countdownStartAt = serverNow;
    const raceStartAt = serverNow + 3600;
    const runId = `mp_${roomCode}_${serverNow}`;

    await update(ref(rtdb, `lobbies/${roomCode}/meta`), {
      status: 'countdown',
      runId,
      countdownStartAt,
      raceStartAt,
      updatedAt: serverNow,
    });
  }

  public async markRaceActive(roomCode: string): Promise<void> {
    const rtdb = getFirebaseRtdb();
    if (!rtdb) return;
    await update(ref(rtdb, `lobbies/${roomCode}/meta`), {
      status: 'racing',
      updatedAt: this.getEstimatedServerNow(),
    }).catch(() => {});
  }

  public publishTelemetry(
    roomCode: string,
    uid: string,
    payload: Omit<CompactTelemetryPayload, 'uid' | 'updatedAt'>,
    force = false
  ): void {
    const rtdb = getFirebaseRtdb();
    if (!rtdb || !this.rtdbConnected) return;
    const now = this.getEstimatedServerNow();
    if (!force && now - this.lastTelemetrySentMs < 100) {
      return;
    }
    const rx = Math.round(payload.x * 100) / 100;
    const ry = Math.round(payload.y * 100) / 100;
    const rz = Math.round(payload.z * 100) / 100;
    const ryaw = Math.round(payload.yaw * 1000) / 1000;
    const sig = `${rx}|${ry}|${rz}|${ryaw}|${payload.brake}|${payload.nitroActive}|${payload.raceStatus}|${payload.finished}`;
    if (!force && sig === this.lastTelemetrySig && now - this.lastTelemetrySentMs < 900) {
      return;
    }
    this.lastTelemetrySentMs = now;
    this.lastTelemetrySig = sig;
    const fullPayload: CompactTelemetryPayload = {
      uid,
      x: rx,
      y: ry,
      z: rz,
      yaw: ryaw,
      vx: Math.round(payload.vx * 100) / 100,
      vz: Math.round(payload.vz * 100) / 100,
      speed: Math.round(payload.speed * 100) / 100,
      steerAngle: Math.round(payload.steerAngle * 1000) / 1000,
      brake: payload.brake,
      nitroActive: payload.nitroActive,
      nitroStage: payload.nitroStage,
      currentS: Math.round(payload.currentS * 100) / 100,
      checkpointIndex: payload.checkpointIndex,
      finished: payload.finished,
      finishTimeSec:
        payload.finishTimeSec !== null
          ? Math.round(payload.finishTimeSec * 1000) / 1000
          : null,
      raceStatus: payload.raceStatus,
      updatedAt: now,
    };
    void set(ref(rtdb, `lobbies/${roomCode}/telemetry/${uid}`), fullPayload).catch(
      () => {}
    );
  }

  public async markLocalFinished(
    roomCode: string,
    uid: string,
    finishTimeSec: number
  ): Promise<void> {
    const rtdb = getFirebaseRtdb();
    if (!rtdb) return;
    await update(ref(rtdb, `lobbies/${roomCode}/players/${uid}`), {
      raceStatus: 'finished',
      finishTimeSec: Math.round(finishTimeSec * 1000) / 1000,
      ready: false,
      lastSeen: serverTimestamp(),
    });
  }

  public async resetLobbyForNextRace(
    roomCode: string,
    snapshot: LobbySnapshot,
    hostUid: string
  ): Promise<void> {
    const rtdb = getFirebaseRtdb();
    if (!rtdb || snapshot.meta.hostUid !== hostUid) return;
    const updates: Record<string, unknown> = {
      [`lobbies/${roomCode}/meta/status`]: 'waiting',
      [`lobbies/${roomCode}/meta/countdownStartAt`]: null,
      [`lobbies/${roomCode}/meta/raceStartAt`]: null,
      [`lobbies/${roomCode}/meta/updatedAt`]: this.getEstimatedServerNow(),
      [`lobbies/${roomCode}/telemetry`]: null,
    };
    for (const p of Object.values(snapshot.players)) {
      updates[`lobbies/${roomCode}/players/${p.uid}/raceStatus`] = 'grid';
      updates[`lobbies/${roomCode}/players/${p.uid}/finishTimeSec`] = null;
      updates[`lobbies/${roomCode}/players/${p.uid}/ready`] = p.uid === hostUid;
    }
    await update(ref(rtdb), updates);
  }

  public async leaveLobby(
    roomCode: string,
    uid: string,
    snapshot: LobbySnapshot | null
  ): Promise<void> {
    const rtdb = getFirebaseRtdb();
    this.unsubscribeLobby();
    saveActiveLobbyRecord(null);
    this.activeRoomCode = null;
    this.activeUid = null;
    if (!rtdb) return;

    const myPlayer = snapshot?.players?.[uid];
    try {
      await onDisconnect(ref(rtdb, `lobbies/${roomCode}/players/${uid}`)).cancel().catch(() => {});
      if (myPlayer) {
        if (snapshot?.meta.status === 'racing' || snapshot?.meta.status === 'countdown') {
          await update(ref(rtdb, `lobbies/${roomCode}/players/${uid}`), {
            connected: false,
            raceStatus: myPlayer.raceStatus === 'finished' ? 'finished' : 'retired',
            lastSeen: serverTimestamp(),
          });
        } else {
          // Pre-race leave: transfer host or close empty lobby
          const remaining = Object.values(snapshot?.players ?? {}).filter(
            (p) => p.uid !== uid && p.connected
          );
          if (remaining.length === 0 && snapshot?.meta.hostUid === uid) {
            await remove(ref(rtdb, `lobbies/${roomCode}`));
            return;
          }
          if (snapshot?.meta.hostUid === uid) {
            const nextHost = selectNextHostUid(snapshot.players, uid);
            if (nextHost) {
              await update(ref(rtdb, `lobbies/${roomCode}/meta`), {
                hostUid: nextHost,
                updatedAt: this.getEstimatedServerNow(),
              });
            }
          }
          await remove(ref(rtdb, `lobbies/${roomCode}/players/${uid}`));
          await remove(ref(rtdb, `lobbies/${roomCode}/slots/${myPlayer.slotIndex}`)).catch(() => {});
        }
      }
    } catch {
      // Ignore cleanup failures when leaving offline
    }
  }
}
