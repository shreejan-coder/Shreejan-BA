import {
  get,
  limitToLast,
  onChildAdded,
  onChildChanged,
  onChildRemoved,
  onDisconnect,
  onValue,
  orderByChild,
  query,
  ref,
  remove,
  runTransaction,
  serverTimestamp,
  set,
  update,
} from 'firebase/database';
import { SpawnManager } from '../../server/SpawnManager';
import {
  getFirebaseAuth,
  getFirebaseRtdb,
  normalizeAuthError,
  signInAnonymouslyIfNeeded,
  waitForAuthReady,
} from '../firebase/client';
import {
  ATTACK_RULES_VERSION,
  getSignatureAbilityForAttackCar,
  isAttackCarAbilityPairValid,
  type AttackAbilityId,
  type AttackCarId,
  type AttackFormatId,
} from '../game/attackConfig';
import type {
  AttackActionRequest,
  AttackCompactSnapshot,
} from '../game/attackEngine';
import type { PlayerRaceStatus } from '../game/multiplayerTypes';
import type {
  BotDifficulty,
  CarColorId,
  EventId,
  GlbCarId,
  NitroStage,
  SegmentId,
  TimeOfDayId,
} from '../game/types';
import { loadSavedNickname, saveNicknameLocally } from './ConnectionManager';
import type { NetworkInterpolationBuffer } from './NetworkInterpolation';
import {
  computeRaceStandings,
  generateMpRoomCode,
  isDropInMode,
  isRaceStyleMode,
  normalizeMpRoomCode,
  resolveAttackLoadout,
  sanitizeAttackAbility,
  sanitizeAttackCarId,
  sanitizeAttackFormat,
  sanitizeCustomization,
  sanitizeDisplayName,
  sanitizePlateCode,
  sanitizeRoomName,
  validateMpRoomCode,
} from './protocol';
import {
  MP_DEFAULT_MAX_PLAYERS,
  MP_MAX_PLAYERS,
  MP_MIN_PLAYERS,
  MP_SPAWN_PROTECTION_MS,
  PROTOCOL_VERSION,
  type AckResult,
  type ConnectionStatus,
  type CreateRoomPayload,
  type GameModeId,
  type JoinRoomPayload,
  type PlayerSpawnPoint,
  type PublicRoomSummary,
  type QuickPlayPayload,
  type RaceStandingsItem,
  type RoomPhase,
  type RoomPlayerSnapshot,
  type RoomSettings,
  type RoomStateSnapshot,
  type VehicleCustomization,
  type VehicleStatePacket,
  type WeatherModeId,
} from './types';
import type { LocalTelemetryInput } from './VehicleSyncManager';

const RTDB_TELEMETRY_INTERVAL_MS = 95; // ~10.5 Hz moving cadence (smooth interpolated sync while Spark & mobile-friendly)
const RTDB_KEEPALIVE_MS = 1200;
const RTDB_ROOM_STALE_MS = 15 * 60 * 1000;
const RTDB_CONNECT_TIMEOUT_MS = 8500;
const RTDB_RECONNECT_TIMEOUT_MS = 12000;

interface RtdbRoomMetaRecord {
  roomCode: string;
  roomName?: string;
  isPublic?: boolean;
  hostUid: string;
  hostGeneration?: number;
  gameMode?: GameModeId;
  attackFormat?: AttackFormatId;
  attackRulesVersion?: number;
  eventId: EventId;
  difficulty: BotDifficulty;
  timeOfDay?: TimeOfDayId;
  weather?: WeatherModeId;
  collisionsEnabled?: boolean;
  maxPlayers: number;
  hasPassword?: boolean;
  passwordDigest?: string;
  status: 'waiting' | 'loading' | 'countdown' | 'racing' | 'finished' | 'closed';
  runId: string;
  countdownStartAt?: number | null;
  raceStartAt?: number | null;
  loadStartedAt?: number | null;
  createdAt: number;
  updatedAt: number;
}

interface RtdbRoomPlayerRecord {
  uid: string;
  displayName: string;
  carId: GlbCarId;
  colorId?: CarColorId;
  plateCode?: string;
  selectedAbility?: AttackAbilityId;
  attackCarId?: AttackCarId;
  slotIndex: number;
  ready: boolean;
  connected: boolean;
  joinedAt: number;
  lastSeen: number;
  sessionId: string;
  raceStatus?: PlayerRaceStatus;
  finishTimeSec?: number | null;
  loadState?: 'idle' | 'loading' | 'ready' | 'error';
  loadPct?: number;
  headlightsOn?: boolean;
}

interface RtdbTelemetryRecord {
  uid: string;
  seq?: number;
  x: number;
  y: number;
  z: number;
  vx?: number;
  vy?: number;
  vz?: number;
  yaw: number;
  pitch?: number;
  roll?: number;
  steerAngle?: number;
  speed: number;
  wheelSpin?: number;
  gear?: number;
  rpm?: number;
  drifting?: boolean;
  driftScore?: number;
  braking?: boolean;
  reversing?: boolean;
  headlightsOn?: boolean;
  nitroActive?: boolean;
  nitroStage?: NitroStage;
  segmentId?: SegmentId;
  currentS: number;
  checkpointIndex?: number;
  finished?: boolean;
  finishTimeSec?: number | null;
  raceStatus: PlayerRaceStatus;
  wasRecovery?: boolean;
  updatedAt: number;
}

interface RtdbPublicRoomRecord {
  roomCode: string;
  roomName: string;
  hostUid: string;
  hostName: string;
  gameMode: GameModeId;
  attackFormat?: AttackFormatId;
  attackRulesVersion?: number;
  mapId: EventId;
  playerCount: number;
  maxPlayers: number;
  phase: RoomPhase;
  hasPassword: boolean;
  timeOfDay: TimeOfDayId;
  weather: WeatherModeId;
  updatedAt: number;
}

export interface RtdbTransportCallbacks {
  onStatusChange?: (status: ConnectionStatus, errorMessage: string | null) => void;
  onPingUpdate?: (pingMs: number) => void;
  onPublicRoomsChange?: (rooms: PublicRoomSummary[]) => void;
  onRoomChange?: (room: RoomStateSnapshot | null) => void;
  onLoadingSessionStart?: (room: RoomStateSnapshot) => void;
  onSessionLaunch?: (payload: {
    room: RoomStateSnapshot;
    spawns: Record<string, PlayerSpawnPoint>;
    spawnProtectionUntilMs: number;
    immediateActive: boolean;
  }) => void;
  onKicked?: (reason: string) => void;
  onError?: (message: string) => void;
  onRemoteHorn?: (playerId: string, active: boolean) => void;
  onRemoteHeadlights?: (playerId: string, on: boolean) => void;
  onStandingsUpdate?: (standings: RaceStandingsItem[]) => void;
  onRaceFinished?: (standings: RaceStandingsItem[]) => void;
  onAttackStateUpdate?: (snapshot: AttackCompactSnapshot) => void;
  onAttackAction?: (action: AttackActionRequest) => void;
}

function createSessionId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `rtdb_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

async function hashPasswordWithSalt(
  password: string,
  existingSaltHex?: string
): Promise<string> {
  const clean = password.trim();
  const saltBytes = existingSaltHex
    ? new Uint8Array(
        existingSaltHex.match(/.{1,2}/g)?.map((h) => parseInt(h, 16)) ?? []
      )
    : crypto.getRandomValues(new Uint8Array(12));
  const saltHex = Array.from(saltBytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');

  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const encoded = new TextEncoder().encode(`${saltHex}:${clean}`);
    const digest = await crypto.subtle.digest('SHA-256', encoded);
    const digestHex = Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    return `${saltHex}:${digestHex}`;
  }

  let acc = 0;
  const raw = `${saltHex}:${clean}`;
  for (let i = 0; i < raw.length; i++) {
    acc = (acc * 31 + raw.charCodeAt(i)) >>> 0;
  }
  return `${saltHex}:${acc.toString(16)}`;
}

async function verifyPasswordDigest(
  password: string,
  storedDigest: string
): Promise<boolean> {
  const [saltHex] = storedDigest.split(':');
  if (!saltHex) return false;
  const computed = await hashPasswordWithSalt(password, saltHex);
  return computed === storedDigest;
}

function mapRtdbStatusToPhase(
  status: RtdbRoomMetaRecord['status']
): RoomPhase {
  switch (status) {
    case 'waiting':
      return 'lobby';
    case 'loading':
      return 'loading';
    case 'countdown':
      return 'countdown';
    case 'racing':
      return 'active';
    case 'finished':
      return 'results';
    case 'closed':
    default:
      return 'closed';
  }
}

function mapPhaseToRtdbStatus(
  phase: RoomPhase
): RtdbRoomMetaRecord['status'] {
  switch (phase) {
    case 'lobby':
      return 'waiting';
    case 'loading':
      return 'loading';
    case 'countdown':
      return 'countdown';
    case 'active':
      return 'racing';
    case 'results':
      return 'finished';
    case 'closed':
    default:
      return 'closed';
  }
}

export function normalizeRtdbError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  const lower = msg.toLowerCase();
  if (lower.includes('permission_denied') || lower.includes('permission denied')) {
    return 'Firebase Realtime Database denied access. Verify your published Realtime Database Security Rules and Anonymous/Google Auth sign-in.';
  }
  if (lower.includes('auth/operation-not-allowed')) {
    return 'Anonymous Authentication is not enabled in Firebase Console -> Authentication -> Sign-in method.';
  }
  if (lower.includes('network') || lower.includes('offline')) {
    return 'Network error reaching Firebase Realtime Database. Check your internet connection.';
  }
  return msg || 'Firebase Realtime Database multiplayer error.';
}

function isDevDiagnosticsEnabled(): boolean {
  try {
    return Boolean(
      (import.meta as unknown as { env?: { DEV?: boolean } })?.env?.DEV
    );
  } catch {
    return false;
  }
}

function logRtdbDiag(op: string, path: string, err: unknown): void {
  if (!isDevDiagnosticsEnabled()) return;
  const auth = getFirebaseAuth();
  const user = auth?.currentUser ?? null;
  const code =
    err && typeof err === 'object' && 'code' in err
      ? String((err as { code?: unknown }).code ?? '')
      : '';
  const message = err instanceof Error ? err.message : String(err ?? '');
  console.warn('[RTDB Diag]', {
    op,
    path,
    ...(code ? { code } : {}),
    message,
    hasAuth: Boolean(user),
    isAnonymous: user ? user.isAnonymous : null,
  });
}

export class RtdbTransport {
  private readonly callbacks: RtdbTransportCallbacks;
  private readonly interpolation: NetworkInterpolationBuffer;
  private readonly spawnManager = new SpawnManager();

  private status: ConnectionStatus = 'disconnected';
  private rtdbConnected = false;
  private authUid: string | null = null;
  private desiredDisplayName: string = loadSavedNickname();
  private sessionId = createSessionId();
  private serverOffsetMs = 0;

  private activeRoomCode: string | null = null;
  private rawMeta: RtdbRoomMetaRecord | null = null;
  private rawPlayers: Record<string, RtdbRoomPlayerRecord> = {};
  private remoteStates = new Map<string, VehicleStatePacket>();
  private remoteHeadlights = new Map<string, boolean>();
  private remoteHorns = new Map<string, boolean>();
  private currentRoom: RoomStateSnapshot | null = null;
  private spawns: Record<string, PlayerSpawnPoint> = {};
  private spawnProtectionUntilMs = 0;
  private launchedRunId: string | null = null;
  private countdownTimer: ReturnType<typeof setTimeout> | null = null;
  private connectWatchdog: ReturnType<typeof setTimeout> | null = null;
  private presenceTimer: ReturnType<typeof setInterval> | null = null;

  private unsubConnected: (() => void) | null = null;
  private unsubOffset: (() => void) | null = null;
  private unsubPublicRooms: (() => void) | null = null;
  private roomUnsubs: (() => void)[] = [];
  private attackUnsubs: (() => void)[] = [];
  private attackSubsRoomCode: string | null = null;
  private latestAttackSnapshot: AttackCompactSnapshot | null = null;

  private telemetrySeq = 0;
  private lastTelemetrySentMs = 0;
  private bytesSentTotal = 0;
  private sentCountWindow = 0;
  private sendRateWindowStartMs = Date.now();
  private measuredSendRateHz = 0;
  private lastPingMs = 0;
  private lastSentX = 0;
  private lastSentY = 0;
  private lastSentZ = 0;
  private lastSentYaw = 0;
  private lastSentBrake = false;
  private lastSentNitro = false;
  private lastSentHeadlights = false;
  private lastSentStatus: PlayerRaceStatus = 'grid';

  constructor(
    interpolation: NetworkInterpolationBuffer,
    callbacks: RtdbTransportCallbacks = {}
  ) {
    this.interpolation = interpolation;
    this.callbacks = callbacks;
  }

  public getStatus(): ConnectionStatus {
    return this.status;
  }

  public getLocalPlayerId(): string | null {
    return this.authUid ?? getFirebaseAuth()?.currentUser?.uid ?? null;
  }

  public getDisplayName(): string {
    return this.desiredDisplayName;
  }

  public getCurrentRoom(): RoomStateSnapshot | null {
    return this.currentRoom;
  }

  public getSpawns(): Record<string, PlayerSpawnPoint> {
    return this.spawns;
  }

  public getSpawnProtectionUntilMs(): number {
    return this.spawnProtectionUntilMs;
  }

  public getDiagnostics(): {
    connected: boolean;
    pingMs: number;
    jitterMs: number;
    backoffMs: number;
    sendRateHz: number;
    bytesSentKb: number;
    listeners: number;
    trackedPlayers: number;
  } {
    const interp = this.interpolation.getDiagnostics();
    const listeners =
      (this.unsubConnected ? 1 : 0) +
      (this.unsubOffset ? 1 : 0) +
      (this.unsubPublicRooms ? 1 : 0) +
      this.roomUnsubs.length +
      this.attackUnsubs.length;
    return {
      connected: this.rtdbConnected,
      pingMs: this.lastPingMs,
      jitterMs: interp.avgJitterMs,
      backoffMs: interp.avgBackoffMs,
      sendRateHz: this.measuredSendRateHz,
      bytesSentKb: Math.round((this.bytesSentTotal / 1024) * 10) / 10,
      listeners,
      trackedPlayers: interp.trackedPlayers,
    };
  }

  private getEstimatedServerNow(): number {
    return Date.now() + this.serverOffsetMs;
  }

  private setStatus(status: ConnectionStatus, errorMessage: string | null = null): void {
    this.status = status;
    this.callbacks.onStatusChange?.(status, errorMessage);
  }

  private clearWatchdog(): void {
    if (this.connectWatchdog) {
      clearTimeout(this.connectWatchdog);
      this.connectWatchdog = null;
    }
  }

  private armWatchdog(timeoutMs: number, message: string): void {
    this.clearWatchdog();
    this.connectWatchdog = setTimeout(() => {
      if (!this.rtdbConnected && (this.status === 'connecting' || this.status === 'reconnecting')) {
        this.setStatus('error', message);
      }
    }, timeoutMs);
  }

  public async connect(): Promise<boolean> {
    const rtdb = getFirebaseRtdb();
    if (!rtdb) {
      this.setStatus(
        'error',
        'Firebase Realtime Database URL is not configured (VITE_FIREBASE_DATABASE_URL).'
      );
      return false;
    }

    const restoredUser = await waitForAuthReady().catch(() => null);
    const currentAuthUid = restoredUser?.uid ?? getFirebaseAuth()?.currentUser?.uid ?? null;
    if (this.unsubConnected) {
      if (this.rtdbConnected && this.authUid && (!currentAuthUid || currentAuthUid === this.authUid)) {
        this.setStatus('connected', null);
        return true;
      }
      if (this.status === 'error' || this.status === 'disconnected' || !this.authUid || currentAuthUid !== this.authUid) {
        this.unsubConnected();
        this.unsubConnected = null;
        this.unsubOffset?.();
        this.unsubOffset = null;
        this.unsubPublicRooms?.();
        this.unsubPublicRooms = null;
      } else {
        return this.rtdbConnected;
      }
    }

    this.setStatus('connecting', null);
    this.armWatchdog(
      RTDB_CONNECT_TIMEOUT_MS,
      'Timed out connecting to Firebase Realtime Database. Verify database URL, network access, and RTDB rules.'
    );

    try {
      const user = await signInAnonymouslyIfNeeded();
      this.authUid = user.uid;
      if (user.displayName && !user.isAnonymous) {
        this.desiredDisplayName = sanitizeDisplayName(
          user.displayName,
          this.desiredDisplayName
        );
      }
    } catch (err) {
      this.clearWatchdog();
      logRtdbDiag('auth:signIn', 'auth', err);
      this.setStatus('error', normalizeAuthError(err));
      return false;
    }

    const offsetRef = ref(rtdb, '.info/serverTimeOffset');
    this.unsubOffset = onValue(offsetRef, (snap) => {
      const val = snap.val();
      if (typeof val === 'number' && Number.isFinite(val)) {
        this.serverOffsetMs = val;
        this.interpolation.updateClockOffset(Date.now() + val, Date.now());
      }
    });

    let sawConnectedOnce = false;
    const connRef = ref(rtdb, '.info/connected');
    this.unsubConnected = onValue(connRef, (snap) => {
      const connected = Boolean(snap.val());
      this.rtdbConnected = connected;
      if (connected) {
        sawConnectedOnce = true;
        this.clearWatchdog();
        this.setStatus('connected', null);
        const pingMs = Math.max(15, Math.min(250, Math.abs(Math.round(this.serverOffsetMs)) || 45));
        this.lastPingMs = pingMs;
        this.callbacks.onPingUpdate?.(pingMs);
        const liveUid = getFirebaseAuth()?.currentUser?.uid ?? this.authUid;
        if (liveUid) {
          this.authUid = liveUid;
          if (this.activeRoomCode) {
            void this.registerPresence(this.activeRoomCode, liveUid);
          }
          this.subscribePublicRooms();
          void this.refreshRooms();
        }
      } else if (sawConnectedOnce) {
        this.setStatus(
          'reconnecting',
          'Lost connection to Firebase Realtime Database. Reconnecting...'
        );
        this.armWatchdog(
          RTDB_RECONNECT_TIMEOUT_MS,
          'Could not reconnect to Firebase Realtime Database.'
        );
      }
    });

    return true;
  }

  public disconnect(): void {
    this.clearWatchdog();
    this.cleanupRoomSubscriptions();
    this.unsubPublicRooms?.();
    this.unsubPublicRooms = null;
    this.unsubConnected?.();
    this.unsubConnected = null;
    this.unsubOffset?.();
    this.unsubOffset = null;
    this.rtdbConnected = false;
    this.activeRoomCode = null;
    this.rawMeta = null;
    this.rawPlayers = {};
    this.currentRoom = null;
    this.spawns = {};
    this.remoteStates.clear();
    this.setStatus('disconnected', null);
  }

  public setProfile(displayName: string, firebaseUid: string | null = null): void {
    const clean = sanitizeDisplayName(displayName, this.desiredDisplayName);
    this.desiredDisplayName = clean;
    const prevUid = this.authUid;
    const nextUid = firebaseUid ?? getFirebaseAuth()?.currentUser?.uid ?? null;
    this.authUid = nextUid;
    if (!firebaseUid) {
      saveNicknameLocally(clean);
    }

    if (prevUid && nextUid !== prevUid && this.activeRoomCode) {
      this.cleanupRoomSubscriptions();
      this.activeRoomCode = null;
      this.rawMeta = null;
      this.rawPlayers = {};
      this.currentRoom = null;
      this.spawns = {};
      this.launchedRunId = null;
      this.remoteStates.clear();
      this.interpolation.clear();
      this.callbacks.onRoomChange?.(null);
      return;
    }

    const rtdb = getFirebaseRtdb();
    const uid = this.getLocalPlayerId();
    if (rtdb && this.activeRoomCode && uid && this.rawPlayers[uid]) {
      void update(ref(rtdb, `lobbies/${this.activeRoomCode}/players/${uid}`), {
        displayName: clean,
        lastSeen: serverTimestamp(),
      }).catch(() => {});
    }
  }

  private async ensureReady(): Promise<string> {
    const ok = await this.connect();
    const uid = this.getLocalPlayerId();
    if (!ok || !uid) {
      throw new Error(
        'Firebase Realtime Database or Authentication is not ready. Check connection and Firebase Console settings.'
      );
    }
    return uid;
  }

  private buildRoomSnapshot(): RoomStateSnapshot | null {
    if (!this.rawMeta) return null;
    const m = this.rawMeta;
    const players: RoomPlayerSnapshot[] = Object.values(this.rawPlayers)
      .sort((a, b) => a.slotIndex - b.slotIndex)
      .map((p) => ({
        playerId: p.uid,
        displayName: sanitizeDisplayName(p.displayName, 'Driver'),
        isHost: p.uid === m.hostUid,
        isReady: p.uid === m.hostUid ? true : Boolean(p.ready),
        connected: Boolean(p.connected),
        slotIndex: p.slotIndex,
        pingMs: 0,
        joinedAt: p.joinedAt ?? m.createdAt,
        raceStatus: p.raceStatus ?? 'grid',
        finishTimeSec: p.finishTimeSec ?? null,
        loadState: p.loadState ?? 'idle',
        loadPct: typeof p.loadPct === 'number' && Number.isFinite(p.loadPct) ? p.loadPct : 0,
        ...(sanitizeAttackCarId(p.attackCarId)
          ? {
              attackCarId: sanitizeAttackCarId(p.attackCarId),
              selectedAbility: getSignatureAbilityForAttackCar(sanitizeAttackCarId(p.attackCarId)!),
            }
          : {
              selectedAbility: sanitizeAttackAbility(p.selectedAbility),
            }),
        customization: {
          carId: p.carId,
          colorId: p.colorId ?? 'crimson',
          plateCode: sanitizePlateCode(p.plateCode, 'B AA 0101'),
        },
      }));

    const gameMode: GameModeId =
      m.gameMode === 'stage_race'
        ? 'stage_race'
        : m.gameMode === 'attack'
          ? 'attack'
          : 'free_roam';
    const attackFormat =
      gameMode === 'attack'
        ? sanitizeAttackFormat(m.attackFormat, 'race')
        : undefined;

    return {
      protocolVersion: PROTOCOL_VERSION,
      roomCode: m.roomCode,
      runId: m.runId,
      phase: mapRtdbStatusToPhase(m.status),
      hostId: m.hostUid,
      hostGeneration: m.hostGeneration ?? 1,
      hasPassword: Boolean(m.hasPassword),
      settings: {
        roomName: sanitizeRoomName(m.roomName, `${m.roomCode} Room`),
        isPublic: m.isPublic !== false,
        maxPlayers: Math.max(MP_MIN_PLAYERS, Math.min(MP_MAX_PLAYERS, m.maxPlayers || MP_DEFAULT_MAX_PLAYERS)),
        gameMode,
        ...(attackFormat ? { attackFormat } : {}),
        ...(gameMode === 'attack'
          ? { attackRulesVersion: m.attackRulesVersion ?? ATTACK_RULES_VERSION }
          : {}),
        mapId: m.eventId,
        timeOfDay: m.timeOfDay ?? 'morning',
        weather: m.weather ?? 'random',
        collisionsEnabled: gameMode === 'attack' ? false : Boolean(m.collisionsEnabled),
        trafficEnabled: false,
      },
      players,
      countdownStartAtMs: m.countdownStartAt ?? null,
      raceStartAtMs: m.raceStartAt ?? null,
      loadStartedAtMs: m.loadStartedAt ?? null,
      serverNowMs: this.getEstimatedServerNow(),
      createdAtMs: m.createdAt,
    };
  }

  private async syncPublicDirectoryEntry(
    snapshot: RoomStateSnapshot,
    throwOnError = false
  ): Promise<void> {
    const rtdb = getFirebaseRtdb();
    if (!rtdb) return;
    const pubRef = ref(rtdb, `publicRooms/${snapshot.roomCode}`);
    if (!snapshot.settings.isPublic || snapshot.phase === 'closed') {
      await remove(pubRef).catch(() => {});
      return;
    }
    const hostPlayer =
      snapshot.players.find((p) => p.playerId === snapshot.hostId) ??
      snapshot.players[0];
    const entry: RtdbPublicRoomRecord = {
      roomCode: snapshot.roomCode,
      roomName: snapshot.settings.roomName,
      hostUid: snapshot.hostId,
      hostName: hostPlayer?.displayName ?? 'Driver',
      gameMode: snapshot.settings.gameMode,
      ...(snapshot.settings.attackFormat ? { attackFormat: snapshot.settings.attackFormat } : {}),
      ...(snapshot.settings.attackRulesVersion ? { attackRulesVersion: snapshot.settings.attackRulesVersion } : {}),
      mapId: snapshot.settings.mapId,
      playerCount: snapshot.players.filter((p) => p.connected).length,
      maxPlayers: snapshot.settings.maxPlayers,
      phase: snapshot.phase,
      hasPassword: snapshot.hasPassword,
      timeOfDay: snapshot.settings.timeOfDay,
      weather: snapshot.settings.weather,
      updatedAt: this.getEstimatedServerNow(),
    };
    if (throwOnError) {
      await set(pubRef, entry);
    } else {
      await set(pubRef, entry).catch(() => {});
    }
  }

  private recomputeAndEmitRoomState(): void {
    const snapshot = this.buildRoomSnapshot();
    this.currentRoom = snapshot;
    if (!snapshot) {
      this.callbacks.onRoomChange?.(null);
      return;
    }

    this.spawns = this.spawnManager.assignSpawns(
      snapshot.settings.mapId,
      snapshot.settings.gameMode,
      snapshot.players
    );

    // Deterministic pre-race host transfer if host disconnects
    const uid = this.getLocalPlayerId();
    const hostRec = this.rawPlayers[snapshot.hostId];
    if (
      uid &&
      snapshot.phase === 'lobby' &&
      (!hostRec || !hostRec.connected)
    ) {
      const nextHost = snapshot.players
        .filter((p) => p.connected && p.playerId !== snapshot.hostId)
        .sort((a, b) => a.slotIndex - b.slotIndex)[0];
      if (nextHost && nextHost.playerId === uid) {
        const rtdb = getFirebaseRtdb();
        if (rtdb) {
          const metaPath = `lobbies/${snapshot.roomCode}/meta`;
          void runTransaction(
            ref(rtdb, metaPath),
            (curr: RtdbRoomMetaRecord | null) => {
              if (!curr || curr.status !== 'waiting' || curr.hostUid !== snapshot.hostId) {
                return undefined;
              }
              return {
                ...curr,
                hostUid: uid,
                hostGeneration: (curr.hostGeneration ?? 1) + 1,
                updatedAt: this.getEstimatedServerNow(),
              };
            }
          ).catch((err) => {
            logRtdbDiag('tx:hostMigrate', metaPath, err);
          });
        }
      }
    }

    this.callbacks.onRoomChange?.(snapshot);

    if (snapshot.phase === 'loading') {
      if (this.launchedRunId !== snapshot.runId) {
        this.callbacks.onLoadingSessionStart?.(snapshot);
      }
      // Host atomically begins shared server-time countdown once ALL connected players are loaded & ready
      if (uid && snapshot.hostId === uid) {
        const connected = snapshot.players.filter((p) => p.connected);
        if (connected.length > 0 && connected.every((p) => p.loadState === 'ready')) {
          void this.tryBeginSynchronizedCountdown(
            snapshot.roomCode,
            snapshot.runId,
            isRaceStyleMode(snapshot.settings)
          );
        }
      }
    } else if (
      (snapshot.phase === 'countdown' || snapshot.phase === 'active') &&
      this.launchedRunId !== snapshot.runId
    ) {
      this.launchedRunId = snapshot.runId;
      this.interpolation.clear();
      this.remoteStates.clear();
      this.latestAttackSnapshot = null;
      this.spawnProtectionUntilMs = Date.now() + MP_SPAWN_PROTECTION_MS;
      this.callbacks.onSessionLaunch?.({
        room: snapshot,
        spawns: this.spawns,
        spawnProtectionUntilMs: this.spawnProtectionUntilMs,
        immediateActive: snapshot.phase === 'active',
      });
    } else if (snapshot.phase === 'lobby' && this.launchedRunId !== null) {
      this.launchedRunId = null;
      this.remoteStates.clear();
      this.interpolation.clear();
      this.latestAttackSnapshot = null;
    }

    // Conditionally attach/detach Attack combat RTDB listeners ONLY for Attack mode
    this.syncAttackSubscriptions(snapshot);

    if (
      isRaceStyleMode(snapshot.settings) &&
      (snapshot.phase === 'active' || snapshot.phase === 'results')
    ) {
      const standings = this.enrichStandingsWithAttackStats(
        computeRaceStandings(snapshot.players, this.remoteStates)
      );
      this.callbacks.onStandingsUpdate?.(standings);
      if (snapshot.phase === 'results') {
        this.callbacks.onRaceFinished?.(standings);
      }
    }
  }

  private enrichStandingsWithAttackStats(
    standings: RaceStandingsItem[]
  ): RaceStandingsItem[] {
    const snap = this.latestAttackSnapshot;
    if (!snap || this.currentRoom?.settings.gameMode !== 'attack') {
      return standings;
    }
    return standings.map((row) => {
      const st = snap.players[row.playerId];
      if (!st) return row;
      return {
        ...row,
        hitsLanded: st.hits,
        blocks: st.blk,
      };
    });
  }

  private cleanupAttackSubscriptions(): void {
    for (const unsub of this.attackUnsubs) {
      unsub();
    }
    this.attackUnsubs = [];
    this.attackSubsRoomCode = null;
    this.latestAttackSnapshot = null;
  }

  private syncAttackSubscriptions(snapshot: RoomStateSnapshot): void {
    const rtdb = getFirebaseRtdb();
    const uid = this.getLocalPlayerId();
    const wantsAttack =
      Boolean(rtdb && uid) &&
      snapshot.settings.gameMode === 'attack' &&
      (snapshot.phase === 'countdown' || snapshot.phase === 'active' || snapshot.phase === 'results');

    if (!wantsAttack) {
      if (this.attackUnsubs.length > 0) {
        this.cleanupAttackSubscriptions();
      }
      return;
    }

    if (this.attackSubsRoomCode === snapshot.roomCode && this.attackUnsubs.length > 0) {
      return;
    }

    this.cleanupAttackSubscriptions();
    this.attackSubsRoomCode = snapshot.roomCode;

    const statePath = `lobbies/${snapshot.roomCode}/attackState`;
    const stateRef = ref(rtdb!, statePath);
    this.attackUnsubs.push(
      onValue(
        stateRef,
        (snap) => {
          const val = snap.val() as AttackCompactSnapshot | null;
          if (!val || !this.rawMeta || val.runId !== this.rawMeta.runId) return;
          this.latestAttackSnapshot = val;
          this.callbacks.onAttackStateUpdate?.(val);
        },
        (err) => {
          logRtdbDiag('listen:attackState', statePath, err);
        }
      )
    );

    const actionsPath = `lobbies/${snapshot.roomCode}/attackActions`;
    const actionsRef = ref(rtdb!, actionsPath);
    const ingestPlayerActions = (playerId: string | null, mapVal: Record<string, AttackActionRequest> | null) => {
      if (!playerId || !mapVal || !this.rawMeta) return;
      if (this.rawMeta.hostUid !== this.getLocalPlayerId()) return;
      for (const act of Object.values(mapVal)) {
        if (!act || act.runId !== this.rawMeta.runId) continue;
        this.callbacks.onAttackAction?.(act);
      }
    };
    this.attackUnsubs.push(
      onChildAdded(
        actionsRef,
        (snap) =>
          ingestPlayerActions(snap.key, snap.val() as Record<string, AttackActionRequest> | null),
        (err) => logRtdbDiag('listen:attackActions:add', actionsPath, err)
      )
    );
    this.attackUnsubs.push(
      onChildChanged(
        actionsRef,
        (snap) =>
          ingestPlayerActions(snap.key, snap.val() as Record<string, AttackActionRequest> | null),
        (err) => logRtdbDiag('listen:attackActions:chg', actionsPath, err)
      )
    );
  }

  private async registerPresence(roomCode: string, uid: string): Promise<void> {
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
      // ignore transient presence errors
    }
  }

  private subscribeToRoom(roomCode: string, uid: string): void {
    const rtdb = getFirebaseRtdb();
    if (!rtdb) return;

    this.cleanupRoomSubscriptions();
    this.activeRoomCode = roomCode;

    this.presenceTimer = setInterval(() => {
      if (!this.rtdbConnected || !this.activeRoomCode || !this.authUid) return;
      void update(ref(rtdb, `lobbies/${this.activeRoomCode}/players/${this.authUid}`), {
        lastSeen: serverTimestamp(),
        connected: true,
      }).catch(() => {});
    }, 20_000);

    const metaRef = ref(rtdb, `lobbies/${roomCode}/meta`);
    this.roomUnsubs.push(
      onValue(
        metaRef,
        (snap) => {
          if (!snap.exists()) {
            this.handleForcedRoomExit('Room was closed by the host.');
            return;
          }
          const meta = snap.val() as RtdbRoomMetaRecord;
          if (meta.status === 'closed') {
            this.handleForcedRoomExit('Room has closed.');
            return;
          }
          this.rawMeta = meta;
          this.recomputeAndEmitRoomState();
        },
        (err) => {
          logRtdbDiag('listen:meta', `lobbies/${roomCode}/meta`, err);
          this.callbacks.onError?.(normalizeRtdbError(err));
        }
      )
    );

    const playersRef = ref(rtdb, `lobbies/${roomCode}/players`);
    this.roomUnsubs.push(
      onValue(
        playersRef,
        (snap) => {
          const players = (snap.val() as Record<string, RtdbRoomPlayerRecord> | null) ?? {};
          const me = players[uid];
          if (!me) {
            this.handleForcedRoomExit('You are no longer in this room.');
            return;
          }
          if (me.sessionId && me.sessionId !== this.sessionId) {
            this.handleForcedRoomExit('Session moved to another tab or device.');
            return;
          }

          for (const [pid, rec] of Object.entries(players)) {
            if (pid === uid) continue;
            const prevHl = this.remoteHeadlights.get(pid);
            const nextHl = Boolean(rec.headlightsOn);
            if (prevHl !== undefined && prevHl !== nextHl) {
              this.callbacks.onRemoteHeadlights?.(pid, nextHl);
            }
            this.remoteHeadlights.set(pid, nextHl);
          }

          this.rawPlayers = players;
          this.recomputeAndEmitRoomState();
        },
        (err) => {
          logRtdbDiag('listen:players', `lobbies/${roomCode}/players`, err);
          this.callbacks.onError?.(normalizeRtdbError(err));
        }
      )
    );

    const kickedPath = `lobbies/${roomCode}/kicked/${uid}`;
    const kickedRef = ref(rtdb, kickedPath);
    this.roomUnsubs.push(
      onValue(
        kickedRef,
        (snap) => {
          if (snap.val() === true) {
            this.handleForcedRoomExit('You were removed from the room by the host.');
          }
        },
        (err) => logRtdbDiag('listen:kicked', kickedPath, err)
      )
    );

    const telemetryRef = ref(rtdb, `lobbies/${roomCode}/telemetry`);
    const ingestTelemetrySnap = (val: RtdbTelemetryRecord | null) => {
      if (!val || !val.uid || val.uid === uid) return;
      const packet: VehicleStatePacket = {
        playerId: val.uid,
        seq: val.seq ?? 0,
        clientTimeMs: val.updatedAt,
        serverTimeMs: val.updatedAt,
        x: val.x,
        y: val.y,
        z: val.z,
        vx: val.vx ?? 0,
        vy: val.vy ?? 0,
        vz: val.vz ?? 0,
        yaw: val.yaw,
        pitch: val.pitch ?? 0,
        roll: val.roll ?? 0,
        steerAngle: val.steerAngle ?? 0,
        speed: val.speed,
        wheelSpin: val.wheelSpin ?? 0,
        gear: val.gear ?? 1,
        rpm: val.rpm ?? 1000,
        drifting: Boolean(val.drifting),
        driftScore: val.driftScore ?? 0,
        braking: Boolean(val.braking),
        reversing: Boolean(val.reversing),
        headlightsOn: Boolean(val.headlightsOn),
        nitroActive: Boolean(val.nitroActive),
        nitroStage: val.nitroStage ?? 0,
        segmentId: val.segmentId ?? (this.rawMeta?.eventId ?? 'ridge_road'),
        currentS: val.currentS,
        checkpointIndex: val.checkpointIndex ?? 0,
        finished: Boolean(val.finished),
        finishTimeSec: val.finishTimeSec ?? null,
        raceStatus: val.raceStatus,
        wasRecovery: Boolean(val.wasRecovery),
      };
      this.remoteStates.set(val.uid, packet);
      this.interpolation.pushSnapshot(packet);
    };

    this.roomUnsubs.push(
      onChildAdded(
        telemetryRef,
        (snap) => ingestTelemetrySnap(snap.val() as RtdbTelemetryRecord | null),
        (err) => logRtdbDiag('listen:telemetry:add', `lobbies/${roomCode}/telemetry`, err)
      )
    );
    this.roomUnsubs.push(
      onChildChanged(
        telemetryRef,
        (snap) => ingestTelemetrySnap(snap.val() as RtdbTelemetryRecord | null),
        (err) => logRtdbDiag('listen:telemetry:chg', `lobbies/${roomCode}/telemetry`, err)
      )
    );
    this.roomUnsubs.push(
      onChildRemoved(
        telemetryRef,
        (snap) => {
          if (snap.key) {
            this.remoteStates.delete(snap.key);
            this.interpolation.removePlayer(snap.key);
          }
        },
        (err) => logRtdbDiag('listen:telemetry:rem', `lobbies/${roomCode}/telemetry`, err)
      )
    );

    const hornsRef = ref(rtdb, `lobbies/${roomCode}/horns`);
    const ingestHornSnap = (uidKey: string | null, val: { active?: boolean } | null) => {
      if (!uidKey || uidKey === uid || !val) return;
      const active = Boolean(val.active);
      if (this.remoteHorns.get(uidKey) !== active) {
        this.remoteHorns.set(uidKey, active);
        this.callbacks.onRemoteHorn?.(uidKey, active);
      }
    };
    this.roomUnsubs.push(
      onChildAdded(
        hornsRef,
        (snap) => ingestHornSnap(snap.key, snap.val()),
        (err) => logRtdbDiag('listen:horns:add', `lobbies/${roomCode}/horns`, err)
      )
    );
    this.roomUnsubs.push(
      onChildChanged(
        hornsRef,
        (snap) => ingestHornSnap(snap.key, snap.val()),
        (err) => logRtdbDiag('listen:horns:chg', `lobbies/${roomCode}/horns`, err)
      )
    );
  }

  private handleForcedRoomExit(reason: string): void {
    this.cleanupRoomSubscriptions();
    this.activeRoomCode = null;
    this.rawMeta = null;
    this.rawPlayers = {};
    this.currentRoom = null;
    this.spawns = {};
    this.launchedRunId = null;
    this.remoteStates.clear();
    this.interpolation.clear();
    this.callbacks.onRoomChange?.(null);
    this.callbacks.onKicked?.(reason);
  }

  private cleanupRoomSubscriptions(): void {
    this.cleanupAttackSubscriptions();
    for (const unsub of this.roomUnsubs) {
      unsub();
    }
    this.roomUnsubs = [];
    if (this.presenceTimer) {
      clearInterval(this.presenceTimer);
      this.presenceTimer = null;
    }
    if (this.countdownTimer) {
      clearTimeout(this.countdownTimer);
      this.countdownTimer = null;
    }
  }

  private parsePublicRoomsSnapshot(
    raw: Record<string, RtdbPublicRoomRecord> | null
  ): PublicRoomSummary[] {
    const now = this.getEstimatedServerNow();
    const entries = Object.values(raw ?? {})
      .filter(
        (item): item is RtdbPublicRoomRecord =>
          Boolean(item) &&
          item.phase !== 'closed' &&
          now - (item.updatedAt ?? 0) <= RTDB_ROOM_STALE_MS
      )
      .sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));

    return entries.map((item) => ({
      roomCode: item.roomCode,
      roomName: item.roomName,
      hostName: item.hostName,
      gameMode: item.gameMode,
      ...(item.attackFormat ? { attackFormat: item.attackFormat } : {}),
      ...(item.attackRulesVersion ? { attackRulesVersion: item.attackRulesVersion } : {}),
      mapId: item.mapId,
      playerCount: Math.max(1, item.playerCount),
      maxPlayers: item.maxPlayers,
      phase: item.phase,
      hasPassword: Boolean(item.hasPassword),
      timeOfDay: item.timeOfDay,
      weather: item.weather,
    }));
  }

  private subscribePublicRooms(): void {
    const rtdb = getFirebaseRtdb();
    const liveUid = getFirebaseAuth()?.currentUser?.uid ?? this.authUid;
    if (!rtdb || this.unsubPublicRooms || !liveUid) return;
    const q = query(
      ref(rtdb, 'publicRooms'),
      orderByChild('updatedAt'),
      limitToLast(25)
    );
    this.unsubPublicRooms = onValue(
      q,
      (snap) => {
        const list = this.parsePublicRoomsSnapshot(
          snap.val() as Record<string, RtdbPublicRoomRecord> | null
        );
        this.callbacks.onPublicRoomsChange?.(list);
      },
      (err) => {
        logRtdbDiag('listen:publicRooms', 'publicRooms', err);
        this.callbacks.onError?.(normalizeRtdbError(err));
      }
    );
  }

  public async refreshRooms(): Promise<PublicRoomSummary[]> {
    try {
      const rtdb = getFirebaseRtdb();
      if (!rtdb) return [];
      await this.ensureReady();
      this.subscribePublicRooms();
      const q = query(
        ref(rtdb, 'publicRooms'),
        orderByChild('updatedAt'),
        limitToLast(25)
      );
      const snap = await get(q);
      const list = this.parsePublicRoomsSnapshot(
        snap.val() as Record<string, RtdbPublicRoomRecord> | null
      );
      this.callbacks.onPublicRoomsChange?.(list);
      return list;
    } catch (err) {
      logRtdbDiag('get:publicRooms', 'publicRooms', err);
      this.callbacks.onError?.(normalizeRtdbError(err));
      return [];
    }
  }

  public async createRoom(
    payload: CreateRoomPayload
  ): Promise<AckResult<{ room: RoomStateSnapshot }>> {
    try {
      const uid = await this.ensureReady();
      const rtdb = getFirebaseRtdb()!;
      if (this.activeRoomCode) {
        await this.leaveRoom();
      }

      const displayName = sanitizeDisplayName(
        payload.displayName ?? this.desiredDisplayName,
        this.desiredDisplayName
      );
      this.desiredDisplayName = displayName;
      const custom = sanitizeCustomization(payload.customization, 0);
      const maxPlayers = Math.max(
        MP_MIN_PLAYERS,
        Math.min(MP_MAX_PLAYERS, payload.settings?.maxPlayers ?? MP_DEFAULT_MAX_PLAYERS)
      );
      const gameMode: GameModeId =
        payload.settings?.gameMode === 'stage_race'
          ? 'stage_race'
          : payload.settings?.gameMode === 'attack'
            ? 'attack'
            : 'free_roam';
      const attackFormat: AttackFormatId | undefined =
        gameMode === 'attack'
          ? sanitizeAttackFormat(payload.settings?.attackFormat, 'race')
          : undefined;
      const eventId: EventId =
        payload.settings?.mapId === 'after_the_rain' ||
        payload.settings?.mapId === 'wind_valley' ||
        payload.settings?.mapId === 'katunje_ridge'
          ? payload.settings.mapId
          : gameMode === 'attack'
            ? 'katunje_ridge'
            : 'ridge_road';
      const attackLoadout =
        gameMode === 'attack'
          ? resolveAttackLoadout(payload.attackCarId, payload.selectedAbility)
          : null;
      const selectedAbility = attackLoadout
        ? attackLoadout.selectedAbility
        : sanitizeAttackAbility(payload.selectedAbility);
      const attackCarId = attackLoadout?.attackCarId;
      const timeOfDay: TimeOfDayId = payload.settings?.timeOfDay ?? 'morning';
      const weather: WeatherModeId = payload.settings?.weather ?? 'random';
      const isPublic = payload.settings?.isPublic !== false;
      const roomName = sanitizeRoomName(
        payload.settings?.roomName,
        `${displayName.slice(0, 14)}'s Drift Room`
      );
      const rawPw = payload.password?.trim() ?? '';
      const hasPassword = rawPw.length > 0;
      const passwordDigest = hasPassword
        ? await hashPasswordWithSalt(rawPw)
        : undefined;

      this.sessionId = createSessionId();

      for (let attempt = 0; attempt < 6; attempt++) {
        const roomCode = generateMpRoomCode();
        const metaSnap = await get(ref(rtdb, `lobbies/${roomCode}/meta`));
        if (metaSnap.exists()) {
          continue;
        }

        const now = this.getEstimatedServerNow();
        const meta: RtdbRoomMetaRecord = {
          roomCode,
          roomName,
          isPublic,
          hostUid: uid,
          hostGeneration: 1,
          gameMode,
          ...(attackFormat ? { attackFormat, attackRulesVersion: ATTACK_RULES_VERSION } : {}),
          eventId,
          difficulty: 'medium',
          timeOfDay,
          weather,
          collisionsEnabled: false,
          maxPlayers,
          hasPassword,
          ...(passwordDigest ? { passwordDigest } : {}),
          status: 'waiting',
          runId: `rtdb_${roomCode}_${now}`,
          countdownStartAt: null,
          raceStartAt: null,
          createdAt: now,
          updatedAt: now,
        };
        const hostPlayer: RtdbRoomPlayerRecord = {
          uid,
          displayName,
          carId: custom.carId,
          colorId: custom.colorId,
          plateCode: custom.plateCode,
          selectedAbility,
          ...(attackCarId ? { attackCarId } : {}),
          slotIndex: 0,
          ready: true,
          connected: true,
          joinedAt: now,
          lastSeen: now,
          sessionId: this.sessionId,
          raceStatus: 'grid',
          finishTimeSec: null,
          headlightsOn: false,
        };

        const roomPayload: Record<string, unknown> = {
          [`lobbies/${roomCode}/meta`]: meta,
          [`lobbies/${roomCode}/slots/0`]: uid,
          [`lobbies/${roomCode}/players/${uid}`]: hostPlayer,
        };
        if (isPublic) {
          const publicEntry: RtdbPublicRoomRecord = {
            roomCode,
            roomName,
            hostUid: uid,
            hostName: displayName,
            gameMode,
            ...(attackFormat ? { attackFormat, attackRulesVersion: ATTACK_RULES_VERSION } : {}),
            mapId: eventId,
            playerCount: 1,
            maxPlayers,
            phase: 'lobby',
            hasPassword,
            timeOfDay,
            weather,
            updatedAt: now,
          };
          roomPayload[`publicRooms/${roomCode}`] = publicEntry;
        }

        await update(ref(rtdb), roomPayload);

        this.rawMeta = meta;
        this.rawPlayers = { [uid]: hostPlayer };
        const snapshot = this.buildRoomSnapshot()!;
        this.currentRoom = snapshot;
        await this.registerPresence(roomCode, uid);
        this.subscribeToRoom(roomCode, uid);
        this.callbacks.onRoomChange?.(snapshot);
        void this.refreshRooms();
        return { ok: true, data: { room: snapshot } };
      }

      return { ok: false, error: 'Could not allocate a unique room code. Please try again.' };
    } catch (err) {
      logRtdbDiag('createRoom', 'lobbies/*/meta + slots + players + publicRooms', err);
      return { ok: false, error: normalizeRtdbError(err) };
    }
  }

  public async joinRoom(
    payload: JoinRoomPayload
  ): Promise<AckResult<{ room: RoomStateSnapshot; spawn?: PlayerSpawnPoint }>> {
    try {
      const uid = await this.ensureReady();
      const rtdb = getFirebaseRtdb()!;

      const check = validateMpRoomCode(payload.roomCode);
      if (!check.valid) {
        return { ok: false, error: check.error ?? 'Invalid 6-character room code.' };
      }
      const roomCode = normalizeMpRoomCode(check.code);
      if (this.activeRoomCode && this.activeRoomCode !== roomCode) {
        await this.leaveRoom();
      }

      // Targeted reads respect strict private-room security rules (no broad lobbies/$roomCode read)
      const metaSnap = await get(ref(rtdb, `lobbies/${roomCode}/meta`));
      if (!metaSnap.exists()) {
        return {
          ok: false,
          error: `Room #${roomCode} was not found or has expired. Double-check the 6-character code or browse Public Rooms.`,
        };
      }
      const meta = metaSnap.val() as RtdbRoomMetaRecord;
      if (!meta || meta.status === 'closed') {
        return { ok: false, error: `Room #${roomCode} is closed.` };
      }

      const [slotsSnap, kickedSnap, myPlayerSnap] = await Promise.all([
        get(ref(rtdb, `lobbies/${roomCode}/slots`)),
        get(ref(rtdb, `lobbies/${roomCode}/kicked/${uid}`)),
        get(ref(rtdb, `lobbies/${roomCode}/players/${uid}`)),
      ]);
      if (kickedSnap.exists() && kickedSnap.val() === true) {
        return { ok: false, error: 'You were removed from this room by the host.' };
      }

      const slots = (slotsSnap.exists() ? slotsSnap.val() : {}) as Record<string, string>;
      const existing = myPlayerSnap.exists()
        ? (myPlayerSnap.val() as RtdbRoomPlayerRecord)
        : undefined;

      if (meta.hasPassword && meta.passwordDigest && !existing) {
        const entered = (payload.password ?? '').trim();
        if (!entered) {
          return { ok: false, error: 'This room requires a password.' };
        }
        const okPw = await verifyPasswordDigest(entered, meta.passwordDigest);
        if (!okPw) {
          return { ok: false, error: 'Incorrect room password.' };
        }
      }

      const displayName = sanitizeDisplayName(
        payload.displayName ?? this.desiredDisplayName,
        this.desiredDisplayName
      );
      this.desiredDisplayName = displayName;
      this.sessionId = createSessionId();

      const custom = sanitizeCustomization(
        payload.customization,
        existing?.slotIndex ?? Object.keys(slots).length
      );
      const now = this.getEstimatedServerNow();

      let playerRec: RtdbRoomPlayerRecord;
      if (existing) {
        playerRec = {
          ...existing,
          displayName,
          carId: custom.carId,
          colorId: custom.colorId,
          plateCode: custom.plateCode,
          connected: true,
          sessionId: this.sessionId,
          lastSeen: now,
        };
        await update(ref(rtdb, `lobbies/${roomCode}/players/${uid}`), {
          displayName,
          carId: custom.carId,
          colorId: custom.colorId,
          plateCode: custom.plateCode,
          connected: true,
          sessionId: this.sessionId,
          lastSeen: serverTimestamp(),
        });
      } else {
        const canDropIn =
          meta.status === 'racing' &&
          isDropInMode({
            gameMode: meta.gameMode ?? 'free_roam',
            attackFormat: meta.attackFormat,
          });
        if (meta.status !== 'waiting' && !canDropIn) {
          return {
            ok: false,
            error: 'This race has already started. Try another room or Free Roam.',
          };
        }

        let claimedSlot: number | null = null;
        for (let idx = 0; idx < meta.maxPlayers; idx++) {
          if (slots[String(idx)] !== undefined && slots[String(idx)] !== null) {
            continue;
          }
          const slotRef = ref(rtdb, `lobbies/${roomCode}/slots/${idx}`);
          const tx = await runTransaction(slotRef, (curr) =>
            curr === null || curr === undefined ? uid : undefined
          );
          if (tx.committed && tx.snapshot.val() === uid) {
            claimedSlot = idx;
            break;
          }
        }

        if (claimedSlot === null) {
          return {
            ok: false,
            error: `Room #${roomCode} is full (${meta.maxPlayers}/${meta.maxPlayers}).`,
          };
        }

        const joinAttackLoadout =
          meta.gameMode === 'attack'
            ? resolveAttackLoadout(payload.attackCarId, payload.selectedAbility)
            : null;
        playerRec = {
          uid,
          displayName,
          carId: custom.carId,
          colorId: custom.colorId,
          plateCode: custom.plateCode,
          selectedAbility: joinAttackLoadout
            ? joinAttackLoadout.selectedAbility
            : sanitizeAttackAbility(payload.selectedAbility),
          ...(joinAttackLoadout ? { attackCarId: joinAttackLoadout.attackCarId } : {}),
          slotIndex: claimedSlot,
          ready: false,
          connected: true,
          joinedAt: now,
          lastSeen: now,
          sessionId: this.sessionId,
          raceStatus: meta.status === 'racing' ? 'racing' : 'grid',
          finishTimeSec: null,
          headlightsOn: false,
        };

        try {
          await set(ref(rtdb, `lobbies/${roomCode}/players/${uid}`), playerRec);
        } catch (err) {
          logRtdbDiag('joinRoom:setPlayer', `lobbies/${roomCode}/players/${uid}`, err);
          await remove(ref(rtdb, `lobbies/${roomCode}/slots/${claimedSlot}`)).catch(
            () => {}
          );
          throw err;
        }
      }

      // Now a verified member, so reading the full player roster is permitted even in private/password rooms
      const playersSnap = await get(ref(rtdb, `lobbies/${roomCode}/players`));
      const players = (playersSnap.exists() ? playersSnap.val() : {}) as Record<
        string,
        RtdbRoomPlayerRecord
      >;

      this.rawMeta = meta;
      this.rawPlayers = { ...players, [uid]: playerRec };
      const snapshot = this.buildRoomSnapshot()!;
      this.currentRoom = snapshot;
      this.spawns = this.spawnManager.assignSpawns(
        snapshot.settings.mapId,
        snapshot.settings.gameMode,
        snapshot.players
      );
      await this.syncPublicDirectoryEntry(snapshot);
      await this.registerPresence(roomCode, uid);
      this.subscribeToRoom(roomCode, uid);
      this.callbacks.onRoomChange?.(snapshot);

      const mySpawn = this.spawns[uid];
      if (snapshot.phase === 'active' && mySpawn) {
        this.launchedRunId = snapshot.runId;
        this.spawnProtectionUntilMs = Date.now() + MP_SPAWN_PROTECTION_MS;
        this.callbacks.onSessionLaunch?.({
          room: snapshot,
          spawns: this.spawns,
          spawnProtectionUntilMs: this.spawnProtectionUntilMs,
          immediateActive: true,
        });
      }

      return { ok: true, data: { room: snapshot, spawn: mySpawn } };
    } catch (err) {
      logRtdbDiag('joinRoom', `lobbies/${normalizeMpRoomCode(payload.roomCode)}`, err);
      return { ok: false, error: normalizeRtdbError(err) };
    }
  }

  public async quickPlay(
    payload: QuickPlayPayload
  ): Promise<AckResult<{ room: RoomStateSnapshot }>> {
    const rooms = await this.refreshRooms();
    const desiredFormat =
      payload.gameMode === 'attack'
        ? sanitizeAttackFormat(payload.attackFormat, 'race')
        : undefined;
    const isDesiredDropIn =
      payload.gameMode === 'free_roam' ||
      (payload.gameMode === 'attack' && desiredFormat === 'free_roam');

    const candidate = rooms.find(
      (r) =>
        !r.hasPassword &&
        r.playerCount < r.maxPlayers &&
        r.gameMode === payload.gameMode &&
        (payload.gameMode !== 'attack' ||
          sanitizeAttackFormat(r.attackFormat, 'race') === desiredFormat) &&
        (!payload.mapId || r.mapId === payload.mapId) &&
        (r.phase === 'lobby' || (isDesiredDropIn && r.phase === 'active'))
    );
    if (candidate) {
      const joined = await this.joinRoom({
        roomCode: candidate.roomCode,
        displayName: payload.displayName,
        customization: payload.customization,
        selectedAbility: payload.selectedAbility,
        attackCarId: payload.attackCarId,
      });
      if (joined.ok && joined.data) {
        return { ok: true, data: { room: joined.data.room } };
      }
    }
    return this.createRoom({
      displayName: payload.displayName,
      customization: payload.customization,
      selectedAbility: payload.selectedAbility,
      attackCarId: payload.attackCarId,
      settings: {
        gameMode: payload.gameMode,
        ...(desiredFormat ? { attackFormat: desiredFormat } : {}),
        mapId: payload.mapId ?? (payload.gameMode === 'attack' ? 'katunje_ridge' : 'ridge_road'),
        isPublic: true,
        collisionsEnabled: false,
      },
    });
  }

  public async leaveRoom(): Promise<void> {
    const rtdb = getFirebaseRtdb();
    const roomCode = this.activeRoomCode;
    const uid = this.getLocalPlayerId();
    const meta = this.rawMeta;
    const players = { ...this.rawPlayers };

    this.cleanupRoomSubscriptions();
    this.activeRoomCode = null;
    this.rawMeta = null;
    this.rawPlayers = {};
    this.currentRoom = null;
    this.spawns = {};
    this.launchedRunId = null;
    this.remoteStates.clear();
    this.interpolation.clear();
    this.callbacks.onRoomChange?.(null);

    if (!rtdb || !roomCode || !uid) return;
    try {
      await onDisconnect(ref(rtdb, `lobbies/${roomCode}/players/${uid}`))
        .cancel()
        .catch(() => {});
      const me = players[uid];
      const remaining = Object.values(players).filter(
        (p) => p.uid !== uid && p.connected
      );

      if (remaining.length === 0) {
        await remove(ref(rtdb, `publicRooms/${roomCode}`)).catch(() => {});
      } else if (meta?.isPublic) {
        const nextHost =
          meta.hostUid === uid
            ? remaining.sort((a, b) => a.slotIndex - b.slotIndex)[0]
            : players[meta.hostUid] ?? remaining[0];
        await update(ref(rtdb, `publicRooms/${roomCode}`), {
          hostUid: nextHost.uid,
          hostName: nextHost.displayName,
          playerCount: remaining.length,
          updatedAt: this.getEstimatedServerNow(),
        }).catch(() => {});
      }

      if (meta?.hostUid === uid && remaining.length > 0) {
        const nextHost = remaining.sort((a, b) => a.slotIndex - b.slotIndex)[0];
        await update(ref(rtdb, `lobbies/${roomCode}/meta`), {
          hostUid: nextHost.uid,
          hostGeneration: (meta.hostGeneration ?? 1) + 1,
          updatedAt: this.getEstimatedServerNow(),
        }).catch(() => {});
      }

      if (me) {
        await remove(ref(rtdb, `lobbies/${roomCode}/telemetry/${uid}`)).catch(() => {});
        await remove(ref(rtdb, `lobbies/${roomCode}/horns/${uid}`)).catch(() => {});
        await remove(ref(rtdb, `lobbies/${roomCode}/attackActions/${uid}`)).catch(() => {});
        await remove(ref(rtdb, `lobbies/${roomCode}/players/${uid}`)).catch(() => {});
        await remove(ref(rtdb, `lobbies/${roomCode}/slots/${me.slotIndex}`)).catch(
          () => {}
        );
      }

      if (remaining.length === 0 && meta?.hostUid === uid) {
        await remove(ref(rtdb, `lobbies/${roomCode}/meta`)).catch(() => {});
      }
    } catch {
      // ignore network cleanup failure
    }
  }

  public async setReady(
    ready: boolean
  ): Promise<AckResult<{ room: RoomStateSnapshot }>> {
    try {
      const rtdb = getFirebaseRtdb();
      const uid = this.getLocalPlayerId();
      if (!rtdb || !this.activeRoomCode || !uid) {
        return { ok: false, error: 'Join a room first.' };
      }
      await update(ref(rtdb, `lobbies/${this.activeRoomCode}/players/${uid}`), {
        ready: Boolean(ready),
        lastSeen: serverTimestamp(),
      });
      return { ok: true, data: this.currentRoom ? { room: this.currentRoom } : undefined };
    } catch (err) {
      return { ok: false, error: normalizeRtdbError(err) };
    }
  }

  public async updateSettings(
    settings: Partial<RoomSettings>
  ): Promise<AckResult<{ room: RoomStateSnapshot }>> {
    try {
      const rtdb = getFirebaseRtdb();
      const uid = this.getLocalPlayerId();
      if (!rtdb || !this.activeRoomCode || !this.rawMeta || !uid) {
        return { ok: false, error: 'Join a room first.' };
      }
      if (this.rawMeta.hostUid !== uid) {
        return { ok: false, error: 'Only the room host can change session settings.' };
      }
      const patch: Record<string, unknown> = {
        updatedAt: this.getEstimatedServerNow(),
      };
      const prevMode = this.rawMeta.gameMode ?? 'free_roam';
      const prevFormat = this.rawMeta.attackFormat;
      const prevMap = this.rawMeta.eventId;

      if (settings.roomName !== undefined) {
        patch.roomName = sanitizeRoomName(settings.roomName, this.rawMeta.roomName ?? 'Drift Room');
      }
      if (settings.isPublic !== undefined) patch.isPublic = Boolean(settings.isPublic);
      if (settings.gameMode !== undefined) {
        const nextMode: GameModeId =
          settings.gameMode === 'stage_race'
            ? 'stage_race'
            : settings.gameMode === 'attack'
              ? 'attack'
              : 'free_roam';
        patch.gameMode = nextMode;
        if (nextMode === 'attack') {
          patch.attackFormat = sanitizeAttackFormat(
            settings.attackFormat ?? this.rawMeta.attackFormat,
            'race'
          );
          patch.attackRulesVersion = ATTACK_RULES_VERSION;
          patch.collisionsEnabled = false;
        } else {
          patch.attackFormat = null;
          patch.attackRulesVersion = null;
        }
      } else if (
        settings.attackFormat !== undefined &&
        (this.rawMeta.gameMode ?? 'free_roam') === 'attack'
      ) {
        patch.attackFormat = sanitizeAttackFormat(settings.attackFormat, 'race');
      }
      if (settings.mapId !== undefined) patch.eventId = settings.mapId;
      if (settings.timeOfDay !== undefined) patch.timeOfDay = settings.timeOfDay;
      if (settings.weather !== undefined) patch.weather = settings.weather;
      if (settings.maxPlayers !== undefined) {
        patch.maxPlayers = Math.max(MP_MIN_PLAYERS, Math.min(MP_MAX_PLAYERS, settings.maxPlayers));
      }
      if (
        settings.collisionsEnabled !== undefined &&
        (patch.gameMode ?? this.rawMeta.gameMode) !== 'attack'
      ) {
        patch.collisionsEnabled = Boolean(settings.collisionsEnabled);
      }

      const modeChanged = patch.gameMode !== undefined && patch.gameMode !== prevMode;
      const formatChanged =
        patch.attackFormat !== undefined && patch.attackFormat !== prevFormat;
      const mapChanged = patch.eventId !== undefined && patch.eventId !== prevMap;

      if (modeChanged || formatChanged || mapChanged) {
        const livePlayersSnap = await get(
          ref(rtdb, `lobbies/${this.activeRoomCode}/players`)
        ).catch(() => null);
        const livePlayers =
          (livePlayersSnap?.val() as Record<string, RtdbRoomPlayerRecord> | null) ??
          this.rawPlayers;
        const rootUpdates: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(patch)) {
          rootUpdates[`lobbies/${this.activeRoomCode}/meta/${k}`] = v;
        }
        for (const playerUid of Object.keys(livePlayers)) {
          if (playerUid !== uid) {
            rootUpdates[`lobbies/${this.activeRoomCode}/players/${playerUid}/ready`] = false;
          }
        }
        await update(ref(rtdb), rootUpdates);
      } else {
        await update(ref(rtdb, `lobbies/${this.activeRoomCode}/meta`), patch);
      }

      this.rawMeta = { ...this.rawMeta, ...(patch as Partial<RtdbRoomMetaRecord>) };
      const nextSnap = this.buildRoomSnapshot();
      if (nextSnap) {
        this.currentRoom = nextSnap;
        await this.syncPublicDirectoryEntry(nextSnap);
      }
      return { ok: true, data: this.currentRoom ? { room: this.currentRoom } : undefined };
    } catch (err) {
      logRtdbDiag('updateSettings', `lobbies/${this.activeRoomCode}/meta`, err);
      return { ok: false, error: normalizeRtdbError(err) };
    }
  }

  public async updateSelectedAbility(
    abilityId: AttackAbilityId
  ): Promise<AckResult<{ room: RoomStateSnapshot }>> {
    try {
      const rtdb = getFirebaseRtdb();
      const uid = this.getLocalPlayerId();
      if (!rtdb || !this.activeRoomCode || !this.rawMeta || !uid) {
        return { ok: false, error: 'Join a room first.' };
      }
      const isRace = isRaceStyleMode({
        gameMode: this.rawMeta.gameMode ?? 'free_roam',
        attackFormat: this.rawMeta.attackFormat,
      });
      if (isRace && this.rawMeta.status !== 'waiting') {
        return { ok: false, error: 'Ability is locked once an Attack Race starts.' };
      }
      const currentAttackCarId = sanitizeAttackCarId(this.rawPlayers[uid]?.attackCarId);
      const clean = sanitizeAttackAbility(abilityId);
      if (this.rawMeta.gameMode === 'attack' && currentAttackCarId) {
        if (!isAttackCarAbilityPairValid(currentAttackCarId, clean)) {
          return {
            ok: false,
            error: `Ability "${clean}" does not match your Attack vehicle "${currentAttackCarId}".`,
          };
        }
      }
      await update(ref(rtdb, `lobbies/${this.activeRoomCode}/players/${uid}`), {
        selectedAbility: clean,
        lastSeen: serverTimestamp(),
      });
      return { ok: true, data: this.currentRoom ? { room: this.currentRoom } : undefined };
    } catch (err) {
      logRtdbDiag(
        'updateSelectedAbility',
        `lobbies/${this.activeRoomCode}/players/${this.getLocalPlayerId()}`,
        err
      );
      return { ok: false, error: normalizeRtdbError(err) };
    }
  }

  public async updateAttackCarId(
    attackCarId: AttackCarId
  ): Promise<AckResult<{ room: RoomStateSnapshot }>> {
    try {
      const rtdb = getFirebaseRtdb();
      const uid = this.getLocalPlayerId();
      if (!rtdb || !this.activeRoomCode || !this.rawMeta || !uid) {
        return { ok: false, error: 'Join a room first.' };
      }
      if (this.rawMeta.gameMode !== 'attack') {
        return { ok: false, error: 'Attack vehicles are only available in Attack mode.' };
      }
      const isRace = isRaceStyleMode({
        gameMode: this.rawMeta.gameMode,
        attackFormat: this.rawMeta.attackFormat,
      });
      if (isRace && this.rawMeta.status !== 'waiting') {
        return { ok: false, error: 'Attack vehicle is locked once an Attack Race starts.' };
      }
      const clean = sanitizeAttackCarId(attackCarId);
      if (!clean) {
        return { ok: false, error: 'Invalid Attack vehicle selection.' };
      }
      const signatureAbility = getSignatureAbilityForAttackCar(clean);
      await update(ref(rtdb, `lobbies/${this.activeRoomCode}/players/${uid}`), {
        attackCarId: clean,
        selectedAbility: signatureAbility,
        lastSeen: serverTimestamp(),
      });
      return { ok: true, data: this.currentRoom ? { room: this.currentRoom } : undefined };
    } catch (err) {
      logRtdbDiag(
        'updateAttackCarId',
        `lobbies/${this.activeRoomCode}/players/${this.getLocalPlayerId()}`,
        err
      );
      return { ok: false, error: normalizeRtdbError(err) };
    }
  }

  public async updateCustomization(
    customization: Partial<VehicleCustomization>
  ): Promise<AckResult<{ room: RoomStateSnapshot }>> {
    try {
      const rtdb = getFirebaseRtdb();
      const uid = this.getLocalPlayerId();
      if (!rtdb || !this.activeRoomCode || !uid) {
        return { ok: false, error: 'Join a room first.' };
      }
      const cur = this.rawPlayers[uid];
      const merged = sanitizeCustomization(
        {
          carId: customization.carId ?? cur?.carId,
          colorId: customization.colorId ?? cur?.colorId,
          plateCode: customization.plateCode ?? cur?.plateCode,
        },
        cur?.slotIndex ?? 0
      );
      await update(ref(rtdb, `lobbies/${this.activeRoomCode}/players/${uid}`), {
        carId: merged.carId,
        colorId: merged.colorId,
        plateCode: merged.plateCode,
        lastSeen: serverTimestamp(),
      });
      return { ok: true, data: this.currentRoom ? { room: this.currentRoom } : undefined };
    } catch (err) {
      return { ok: false, error: normalizeRtdbError(err) };
    }
  }

  public async kickPlayer(targetPlayerId: string): Promise<AckResult> {
    try {
      const rtdb = getFirebaseRtdb();
      const uid = this.getLocalPlayerId();
      if (!rtdb || !this.activeRoomCode || !this.rawMeta || !uid) {
        return { ok: false, error: 'Join a room first.' };
      }
      if (this.rawMeta.hostUid !== uid) {
        return { ok: false, error: 'Only the room host can kick players.' };
      }
      if (targetPlayerId === uid) {
        return { ok: false, error: 'Cannot kick yourself.' };
      }
      const target = this.rawPlayers[targetPlayerId];
      await set(
        ref(rtdb, `lobbies/${this.activeRoomCode}/kicked/${targetPlayerId}`),
        true
      );
      await remove(ref(rtdb, `lobbies/${this.activeRoomCode}/telemetry/${targetPlayerId}`)).catch(() => {});
      await remove(ref(rtdb, `lobbies/${this.activeRoomCode}/players/${targetPlayerId}`));
      if (target) {
        await remove(
          ref(rtdb, `lobbies/${this.activeRoomCode}/slots/${target.slotIndex}`)
        ).catch(() => {});
      }
      return { ok: true };
    } catch (err) {
      return { ok: false, error: normalizeRtdbError(err) };
    }
  }

  public async startSession(): Promise<AckResult<{ room: RoomStateSnapshot }>> {
    try {
      const rtdb = getFirebaseRtdb();
      const uid = this.getLocalPlayerId();
      if (!rtdb || !this.activeRoomCode || !this.rawMeta || !uid) {
        return { ok: false, error: 'Join a room first.' };
      }
      if (this.rawMeta.hostUid !== uid) {
        return { ok: false, error: 'Only the room host can launch the session.' };
      }
      const raceStyle = isRaceStyleMode({
        gameMode: this.rawMeta.gameMode ?? 'free_roam',
        attackFormat: this.rawMeta.attackFormat,
      });
      if (raceStyle) {
        const unready = Object.values(this.rawPlayers).filter(
          (p) => p.connected && p.uid !== uid && !p.ready
        );
        if (unready.length > 0) {
          return {
            ok: false,
            error: `Waiting for ${unready.length} driver(s) to mark Ready.`,
          };
        }
      }

      const now = this.getEstimatedServerNow();
      const runId = `rtdb_${this.activeRoomCode}_${now}`;
      const roomCode = this.activeRoomCode;
      const livePlayersSnap = await get(
        ref(rtdb, `lobbies/${roomCode}/players`)
      ).catch(() => null);
      const livePlayers =
        (livePlayersSnap?.val() as Record<string, RtdbRoomPlayerRecord> | null) ??
        this.rawPlayers;
      const connectedCount = Object.values(livePlayers).filter((p) => p.connected).length;

      // For multi-player sessions, enter synchronized 'loading' barrier first so all clients load before countdown.
      const useSyncLoad = connectedCount >= 2 || raceStyle;
      const updates: Record<string, unknown> = {
        [`lobbies/${roomCode}/meta/status`]: useSyncLoad
          ? 'loading'
          : 'racing',
        [`lobbies/${roomCode}/meta/runId`]: runId,
        [`lobbies/${roomCode}/meta/loadStartedAt`]: useSyncLoad ? now : null,
        [`lobbies/${roomCode}/meta/countdownStartAt`]: null,
        [`lobbies/${roomCode}/meta/raceStartAt`]: useSyncLoad ? null : now,
        [`lobbies/${roomCode}/meta/updatedAt`]: now,
        [`lobbies/${roomCode}/attackActions`]: null,
        [`lobbies/${roomCode}/attackState`]: null,
      };
      for (const playerUid of Object.keys(livePlayers)) {
        updates[`lobbies/${roomCode}/players/${playerUid}/raceStatus`] = useSyncLoad
          ? 'grid'
          : 'racing';
        updates[`lobbies/${roomCode}/players/${playerUid}/finishTimeSec`] = null;
        updates[`lobbies/${roomCode}/players/${playerUid}/loadState`] = useSyncLoad
          ? 'loading'
          : 'ready';
        updates[`lobbies/${roomCode}/players/${playerUid}/loadPct`] = useSyncLoad ? 0 : 100;
      }
      await update(ref(rtdb), updates);

      if (this.rawMeta.isPublic) {
        await update(ref(rtdb, `publicRooms/${roomCode}`), {
          phase: useSyncLoad ? 'loading' : 'active',
          updatedAt: now,
        }).catch(() => {});
      }

      return { ok: true, data: this.currentRoom ? { room: this.currentRoom } : undefined };
    } catch (err) {
      logRtdbDiag('startSession', `lobbies/${this.activeRoomCode}`, err);
      return { ok: false, error: normalizeRtdbError(err) };
    }
  }

  public async reportLoadProgress(
    runId: string,
    loadPct: number,
    loadState: 'loading' | 'ready' | 'error'
  ): Promise<void> {
    const rtdb = getFirebaseRtdb();
    const uid = this.getLocalPlayerId();
    if (!rtdb || !this.activeRoomCode || !this.rawMeta || !uid) return;
    // Ignore stale runId updates
    if (this.rawMeta.runId !== runId || this.rawMeta.status !== 'loading') return;
    const clampedPct = Math.max(0, Math.min(100, Math.round(loadPct)));
    try {
      await update(ref(rtdb, `lobbies/${this.activeRoomCode}/players/${uid}`), {
        loadPct: loadState === 'ready' ? 100 : clampedPct,
        loadState,
        lastSeen: serverTimestamp(),
      });
    } catch {
      // Non-fatal transient RTDB write failure
    }
  }

  private async tryBeginSynchronizedCountdown(
    roomCode: string,
    runId: string,
    isStageRace: boolean
  ): Promise<void> {
    const rtdb = getFirebaseRtdb();
    if (!rtdb) return;
    const metaRef = ref(rtdb, `lobbies/${roomCode}/meta`);
    const now = this.getEstimatedServerNow();
    const txRes = await runTransaction(metaRef, (curr: RtdbRoomMetaRecord | null) => {
      if (!curr || curr.runId !== runId || curr.status !== 'loading') {
        return curr;
      }
      return {
        ...curr,
        status: isStageRace ? 'countdown' : 'racing',
        countdownStartAt: isStageRace ? now : null,
        raceStartAt: isStageRace ? now + 3600 : now,
        updatedAt: now,
      };
    }).catch(() => null);

    if (!txRes || !txRes.committed) return;
    const after = txRes.snapshot.val() as RtdbRoomMetaRecord | null;
    if (!after || after.runId !== runId) return;
    if (after.status === 'countdown' || after.status === 'racing') {
      if (this.rawMeta?.isPublic) {
        void update(ref(rtdb, `publicRooms/${roomCode}`), {
          phase: isStageRace ? 'countdown' : 'active',
          updatedAt: now,
        }).catch(() => {});
      }
      if (isStageRace && after.status === 'countdown') {
        if (this.countdownTimer) clearTimeout(this.countdownTimer);
        this.countdownTimer = setTimeout(() => {
          if (this.activeRoomCode !== roomCode) return;
          void (async () => {
            const activeNow = this.getEstimatedServerNow();
            const livePlayersSnap = await get(
              ref(rtdb, `lobbies/${roomCode}/players`)
            ).catch(() => null);
            const livePlayers =
              (livePlayersSnap?.val() as Record<string, RtdbRoomPlayerRecord> | null) ??
              this.rawPlayers;
            const goUpdates: Record<string, unknown> = {
              [`lobbies/${roomCode}/meta/status`]: 'racing',
              [`lobbies/${roomCode}/meta/updatedAt`]: activeNow,
            };
            for (const playerUid of Object.keys(livePlayers)) {
              goUpdates[`lobbies/${roomCode}/players/${playerUid}/raceStatus`] = 'racing';
            }
            await update(ref(rtdb), goUpdates).catch((err) => {
              logRtdbDiag('countdown:go', `lobbies/${roomCode}`, err);
            });
            if (this.rawMeta?.isPublic) {
              void update(ref(rtdb, `publicRooms/${roomCode}`), {
                phase: 'active',
                updatedAt: activeNow,
              }).catch(() => {});
            }
          })();
        }, 3500);
      }
    }
  }

  public async resetToLobby(): Promise<AckResult<{ room: RoomStateSnapshot }>> {
    try {
      const rtdb = getFirebaseRtdb();
      const uid = this.getLocalPlayerId();
      if (!rtdb || !this.activeRoomCode || !this.rawMeta || !uid) {
        return { ok: false, error: 'Join a room first.' };
      }
      if (this.rawMeta.hostUid !== uid) {
        return { ok: false, error: 'Only the host can return the room to lobby.' };
      }
      const roomCode = this.activeRoomCode;
      const now = this.getEstimatedServerNow();
      const livePlayersSnap = await get(
        ref(rtdb, `lobbies/${roomCode}/players`)
      ).catch(() => null);
      const livePlayers =
        (livePlayersSnap?.val() as Record<string, RtdbRoomPlayerRecord> | null) ??
        this.rawPlayers;
      const updates: Record<string, unknown> = {
        [`lobbies/${roomCode}/meta/status`]: 'waiting',
        [`lobbies/${roomCode}/meta/loadStartedAt`]: null,
        [`lobbies/${roomCode}/meta/countdownStartAt`]: null,
        [`lobbies/${roomCode}/meta/raceStartAt`]: null,
        [`lobbies/${roomCode}/meta/updatedAt`]: now,
        [`lobbies/${roomCode}/attackActions`]: null,
        [`lobbies/${roomCode}/attackState`]: null,
      };
      for (const playerUid of Object.keys(livePlayers)) {
        updates[`lobbies/${roomCode}/players/${playerUid}/raceStatus`] = 'grid';
        updates[`lobbies/${roomCode}/players/${playerUid}/finishTimeSec`] = null;
        updates[`lobbies/${roomCode}/players/${playerUid}/loadState`] = 'idle';
        updates[`lobbies/${roomCode}/players/${playerUid}/loadPct`] = 0;
        updates[`lobbies/${roomCode}/players/${playerUid}/ready`] = playerUid === uid;
        updates[`lobbies/${roomCode}/telemetry/${playerUid}`] = null;
      }
      await update(ref(rtdb), updates);
      if (this.rawMeta.isPublic) {
        await update(ref(rtdb, `publicRooms/${roomCode}`), {
          phase: 'lobby',
          updatedAt: now,
        }).catch(() => {});
      }
      return { ok: true, data: this.currentRoom ? { room: this.currentRoom } : undefined };
    } catch (err) {
      logRtdbDiag('resetToLobby', `lobbies/${this.activeRoomCode}`, err);
      return { ok: false, error: normalizeRtdbError(err) };
    }
  }

  public emitLocalTelemetry(
    _dtSec: number,
    input: LocalTelemetryInput,
    force = false
  ): void {
    const rtdb = getFirebaseRtdb();
    const uid = this.getLocalPlayerId();
    if (!rtdb || !this.rtdbConnected || !this.activeRoomCode || !uid) return;

    const now = this.getEstimatedServerNow();
    if (!force && !input.wasRecovery && now - this.lastTelemetrySentMs < RTDB_TELEMETRY_INTERVAL_MS) {
      return;
    }

    const { car } = input;
    const braking = car.brake > 0.1 || car.handbrake > 0.1;
    const changed =
      force ||
      Boolean(input.wasRecovery) ||
      Math.abs(car.x - this.lastSentX) >= 0.04 ||
      Math.abs(car.y - this.lastSentY) >= 0.04 ||
      Math.abs(car.z - this.lastSentZ) >= 0.04 ||
      Math.abs(car.yaw - this.lastSentYaw) >= 0.008 ||
      braking !== this.lastSentBrake ||
      car.nitroActive !== this.lastSentNitro ||
      input.headlightsOn !== this.lastSentHeadlights ||
      input.raceStatus !== this.lastSentStatus;

    if (!changed && now - this.lastTelemetrySentMs < RTDB_KEEPALIVE_MS) {
      return;
    }

    this.lastTelemetrySentMs = now;
    this.lastSentX = car.x;
    this.lastSentY = car.y;
    this.lastSentZ = car.z;
    this.lastSentYaw = car.yaw;
    this.lastSentBrake = braking;
    this.lastSentNitro = car.nitroActive;
    this.lastSentHeadlights = input.headlightsOn;
    this.lastSentStatus = input.raceStatus;
    this.telemetrySeq += 1;

    const payload: RtdbTelemetryRecord = {
      uid,
      seq: this.telemetrySeq,
      x: Math.round(car.x * 100) / 100,
      y: Math.round(car.y * 100) / 100,
      z: Math.round(car.z * 100) / 100,
      vx: Math.round(car.vx * 100) / 100,
      vy: Math.round(car.vy * 100) / 100,
      vz: Math.round(car.vz * 100) / 100,
      yaw: Math.round(car.yaw * 1000) / 1000,
      pitch: Math.round(car.pitch * 1000) / 1000,
      roll: Math.round(car.roll * 1000) / 1000,
      steerAngle: Math.round(car.steerAngle * 1000) / 1000,
      speed: Math.round(car.speed * 100) / 100,
      wheelSpin: Math.round(car.wheelSpinAngle * 100) / 100,
      gear: car.gear,
      rpm: Math.round(car.rpm),
      drifting: input.drifting,
      driftScore: Math.round(input.driftScore),
      braking,
      reversing: car.forwardSpeed < -0.5,
      headlightsOn: input.headlightsOn,
      nitroActive: car.nitroActive,
      nitroStage: car.nitroStage,
      segmentId: car.activeSegmentId,
      currentS: Math.round(car.currentS * 100) / 100,
      checkpointIndex: car.nextCheckpointIndex,
      finished: car.finished,
      finishTimeSec:
        input.finishTimeSec !== null
          ? Math.round(input.finishTimeSec * 1000) / 1000
          : null,
      raceStatus: input.raceStatus,
      wasRecovery: Boolean(input.wasRecovery),
      updatedAt: now,
    };

    try {
      this.bytesSentTotal += JSON.stringify(payload).length;
    } catch {
      this.bytesSentTotal += 380;
    }
    this.sentCountWindow += 1;
    const nowWall = Date.now();
    const winMs = nowWall - this.sendRateWindowStartMs;
    if (winMs >= 2000) {
      this.measuredSendRateHz = Math.round(((this.sentCountWindow * 1000) / winMs) * 10) / 10;
      this.sentCountWindow = 0;
      this.sendRateWindowStartMs = nowWall;
    }

    void set(
      ref(rtdb, `lobbies/${this.activeRoomCode}/telemetry/${uid}`),
      payload
    ).catch(() => {});
  }

  public sendHorn(active: boolean): void {
    const rtdb = getFirebaseRtdb();
    const uid = this.getLocalPlayerId();
    if (!rtdb || !this.rtdbConnected || !this.activeRoomCode || !uid) return;
    void set(ref(rtdb, `lobbies/${this.activeRoomCode}/horns/${uid}`), {
      active: Boolean(active),
      updatedAt: this.getEstimatedServerNow(),
    }).catch(() => {});
  }

  public sendHeadlights(on: boolean): void {
    const rtdb = getFirebaseRtdb();
    const uid = this.getLocalPlayerId();
    if (!rtdb || !this.rtdbConnected || !this.activeRoomCode || !uid) return;
    void update(ref(rtdb, `lobbies/${this.activeRoomCode}/players/${uid}`), {
      headlightsOn: Boolean(on),
      lastSeen: serverTimestamp(),
    }).catch(() => {});
  }

  public async submitRaceFinish(
    finishTimeSec: number,
    currentS: number,
    _checkpointIndex: number
  ): Promise<AckResult<{ standings: RaceStandingsItem[] }>> {
    try {
      const rtdb = getFirebaseRtdb();
      const uid = this.getLocalPlayerId();
      if (!rtdb || !this.activeRoomCode || !uid) {
        return { ok: false, error: 'Not in an active room.' };
      }
      const cleanTime = Math.round(finishTimeSec * 1000) / 1000;
      await update(ref(rtdb, `lobbies/${this.activeRoomCode}/players/${uid}`), {
        raceStatus: 'finished',
        finishTimeSec: cleanTime,
        lastSeen: serverTimestamp(),
      });
      if (this.rawPlayers[uid]) {
        this.rawPlayers[uid] = {
          ...this.rawPlayers[uid],
          raceStatus: 'finished',
          finishTimeSec: cleanTime,
        };
      }
      this.recomputeAndEmitRoomState();

      // If all connected players finished, host marks room results
      if (this.rawMeta && this.rawMeta.hostUid === uid) {
        const activePlayers = Object.values(this.rawPlayers).filter(
          (p) => p.connected
        );
        const allFinished =
          activePlayers.length > 0 &&
          activePlayers.every((p) => p.raceStatus === 'finished');
        if (allFinished) {
          await update(ref(rtdb, `lobbies/${this.activeRoomCode}/meta`), {
            status: 'finished',
            updatedAt: this.getEstimatedServerNow(),
          }).catch(() => {});
        }
      }

      const standings = this.currentRoom
        ? this.enrichStandingsWithAttackStats(
            computeRaceStandings(this.currentRoom.players, this.remoteStates)
          )
        : [];
      return { ok: true, data: { standings } };
    } catch (err) {
      return { ok: false, error: normalizeRtdbError(err) };
    }
  }

  public submitAttackAction(action: AttackActionRequest): void {
    const rtdb = getFirebaseRtdb();
    const uid = this.getLocalPlayerId();
    if (!rtdb || !this.rtdbConnected || !this.activeRoomCode || !this.rawMeta || !uid) return;
    if (this.rawMeta.gameMode !== 'attack' || action.runId !== this.rawMeta.runId) return;
    const myCarId = sanitizeAttackCarId(this.rawPlayers[uid]?.attackCarId);
    const derivedAbility = myCarId
      ? getSignatureAbilityForAttackCar(myCarId)
      : sanitizeAttackAbility(action.selectedAbility ?? this.rawPlayers[uid]?.selectedAbility);
    const payload = {
      actionId: action.actionId,
      runId: action.runId,
      playerId: uid,
      kind: action.kind,
      ...(action.boxId ? { boxId: action.boxId } : {}),
      ...(action.kind === 'use_ability' || action.selectedAbility
        ? { selectedAbility: derivedAbility }
        : {}),
      createdAt: this.getEstimatedServerNow(),
    };
    const actionPath = `lobbies/${this.activeRoomCode}/attackActions/${uid}/${action.actionId}`;
    void set(ref(rtdb, actionPath), payload).catch((err) => {
      logRtdbDiag('submitAttackAction', actionPath, err);
    });
  }

  public publishAttackState(snapshot: AttackCompactSnapshot): void {
    const rtdb = getFirebaseRtdb();
    const uid = this.getLocalPlayerId();
    if (!rtdb || !this.rtdbConnected || !this.activeRoomCode || !this.rawMeta || !uid) return;
    if (this.rawMeta.gameMode !== 'attack' || this.rawMeta.hostUid !== uid) return;
    if (snapshot.runId !== this.rawMeta.runId) return;
    this.latestAttackSnapshot = snapshot;
    const payload = {
      ...snapshot,
      hostGeneration: this.rawMeta.hostGeneration ?? 1,
    };
    const statePath = `lobbies/${this.activeRoomCode}/attackState`;
    void set(ref(rtdb, statePath), payload).catch((err) => {
      logRtdbDiag('publishAttackState', statePath, err);
    });
  }

  public getLatestAttackSnapshot(): AttackCompactSnapshot | null {
    return this.latestAttackSnapshot;
  }
}
