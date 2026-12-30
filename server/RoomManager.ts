import crypto from 'node:crypto';
import {
  computeRaceStandings,
  generateMpRoomCode,
  isDropInMode,
  isRaceStyleMode,
  normalizeMpRoomCode,
  sanitizeAttackAbility,
  sanitizeAttackFormat,
  sanitizeCustomization,
  sanitizeDisplayName,
  sanitizeRoomSettings,
} from '../src/multiplayer/protocol';
import {
  MP_COUNTDOWN_SEC,
  MP_MAX_PLAYERS,
  MP_SPAWN_PROTECTION_MS,
  PROTOCOL_VERSION,
  type CreateRoomPayload,
  type JoinRoomPayload,
  type PlayerSpawnPoint,
  type PublicRoomSummary,
  type QuickPlayPayload,
  type RaceStandingsItem,
  type RoomPlayerSnapshot,
  type RoomSettings,
  type RoomStateSnapshot,
  type VehicleCustomization,
  type VehicleStatePacket,
} from '../src/multiplayer/types';
import { PhysicsValidator } from './PhysicsValidator';
import { RaceManager } from './RaceManager';
import { SpawnManager } from './SpawnManager';

export interface ManagedRoom {
  roomCode: string;
  runId: string;
  phase: RoomStateSnapshot['phase'];
  hostId: string;
  passwordHash: string | null;
  settings: RoomSettings;
  players: Map<string, RoomPlayerSnapshot>;
  slots: Map<number, string>;
  spawns: Map<string, PlayerSpawnPoint>;
  states: Map<string, VehicleStatePacket>;
  kickedPlayerIds: Set<string>;
  countdownStartAtMs: number | null;
  raceStartAtMs: number | null;
  spawnProtectionUntilMs: number;
  countdownTimer: ReturnType<typeof setTimeout> | null;
  createdAtMs: number;
  updatedAtMs: number;
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, hexHash] = parts;
  if (!salt || !hexHash) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(hexHash, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function buildInitialVehicleState(
  playerId: string,
  spawn: PlayerSpawnPoint,
  nowMs: number
): VehicleStatePacket {
  return {
    playerId,
    seq: 0,
    clientTimeMs: nowMs,
    serverTimeMs: nowMs,
    x: spawn.x,
    y: spawn.y,
    z: spawn.z,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: spawn.yaw,
    pitch: 0,
    roll: 0,
    steerAngle: 0,
    speed: 0,
    wheelSpin: 0,
    gear: 1,
    rpm: 1000,
    drifting: false,
    driftScore: 0,
    braking: false,
    reversing: false,
    headlightsOn: false,
    nitroActive: false,
    nitroStage: 0,
    segmentId: spawn.segmentId,
    currentS: spawn.s,
    checkpointIndex: 0,
    finished: false,
    finishTimeSec: null,
    raceStatus: 'racing',
  };
}

export class RoomManager {
  private rooms = new Map<string, ManagedRoom>();
  private playerToRoom = new Map<string, string>();
  public readonly spawnManager = new SpawnManager();
  public readonly physicsValidator = new PhysicsValidator();
  public readonly raceManager = new RaceManager();

  public getActiveRoomCount(): number {
    return this.rooms.size;
  }

  public getAllActiveRooms(): ManagedRoom[] {
    return Array.from(this.rooms.values());
  }

  public getRoomByCode(roomCode: string): ManagedRoom | null {
    const clean = normalizeMpRoomCode(roomCode);
    return this.rooms.get(clean) ?? null;
  }

  public getRoomForPlayer(playerId: string): ManagedRoom | null {
    const code = this.playerToRoom.get(playerId);
    if (!code) return null;
    return this.rooms.get(code) ?? null;
  }

  public toSnapshot(room: ManagedRoom, nowMs = Date.now()): RoomStateSnapshot {
    const players = Array.from(room.players.values()).sort(
      (a, b) => a.slotIndex - b.slotIndex
    );
    return {
      protocolVersion: PROTOCOL_VERSION,
      roomCode: room.roomCode,
      runId: room.runId,
      phase: room.phase,
      hostId: room.hostId,
      hasPassword: Boolean(room.passwordHash),
      settings: { ...room.settings },
      players: players.map((p) => ({
        ...p,
        customization: { ...p.customization },
      })),
      countdownStartAtMs: room.countdownStartAtMs,
      raceStartAtMs: room.raceStartAtMs,
      serverNowMs: nowMs,
      createdAtMs: room.createdAtMs,
    };
  }

  public listPublicRooms(): PublicRoomSummary[] {
    const list: PublicRoomSummary[] = [];
    for (const room of this.rooms.values()) {
      if (!room.settings.isPublic || room.phase === 'closed') continue;
      // Allow browsing lobby rooms and active Free Roam / Attack Free Roam rooms
      if (room.phase !== 'lobby' && !isDropInMode(room.settings)) continue;
      const connectedCount = Array.from(room.players.values()).filter((p) => p.connected).length;
      if (connectedCount === 0) continue;
      const host = room.players.get(room.hostId);
      list.push({
        roomCode: room.roomCode,
        roomName: room.settings.roomName,
        hostName: host?.displayName ?? 'Host',
        gameMode: room.settings.gameMode,
        ...(room.settings.attackFormat ? { attackFormat: room.settings.attackFormat } : {}),
        ...(room.settings.attackRulesVersion ? { attackRulesVersion: room.settings.attackRulesVersion } : {}),
        mapId: room.settings.mapId,
        playerCount: connectedCount,
        maxPlayers: room.settings.maxPlayers,
        phase: room.phase,
        hasPassword: Boolean(room.passwordHash),
        timeOfDay: room.settings.timeOfDay,
        weather: room.settings.weather,
      });
    }
    return list.sort((a, b) => b.playerCount - a.playerCount);
  }

  private allocateRoomCode(): string {
    for (let i = 0; i < 40; i++) {
      const candidate = generateMpRoomCode();
      if (!this.rooms.has(candidate)) return candidate;
    }
    return generateMpRoomCode();
  }

  private findFreeSlot(room: ManagedRoom): number | null {
    const cap = Math.max(2, Math.min(MP_MAX_PLAYERS, room.settings.maxPlayers));
    for (let i = 0; i < cap; i++) {
      if (!room.slots.has(i)) return i;
    }
    return null;
  }

  public createRoom(params: {
    hostId: string;
    hostName: string;
    pingMs: number;
    payload: CreateRoomPayload;
    nowMs?: number;
  }): { ok: true; room: ManagedRoom } | { ok: false; error: string } {
    const nowMs = params.nowMs ?? Date.now();
    // Leave any prior room cleanly first
    if (this.playerToRoom.has(params.hostId)) {
      this.leaveRoom(params.hostId, nowMs);
    }

    const hostName = sanitizeDisplayName(params.payload.displayName ?? params.hostName);
    const settings = sanitizeRoomSettings(params.payload.settings, hostName);
    const rawPassword = typeof params.payload.password === 'string'
      ? params.payload.password.trim()
      : '';
    if (rawPassword.length > 64) {
      return { ok: false, error: 'Room password cannot exceed 64 characters.' };
    }

    const roomCode = this.allocateRoomCode();
    const runId = `run_${crypto.randomBytes(6).toString('hex')}`;
    const hostPlayer: RoomPlayerSnapshot = {
      playerId: params.hostId,
      displayName: hostName,
      isHost: true,
      isReady: true,
      connected: true,
      slotIndex: 0,
      pingMs: params.pingMs,
      joinedAt: nowMs,
      raceStatus: 'grid',
      finishTimeSec: null,
      selectedAbility: sanitizeAttackAbility(params.payload.selectedAbility),
      customization: sanitizeCustomization(params.payload.customization, 0),
    };

    const room: ManagedRoom = {
      roomCode,
      runId,
      phase: 'lobby',
      hostId: params.hostId,
      passwordHash: rawPassword ? hashPassword(rawPassword) : null,
      settings,
      players: new Map([[params.hostId, hostPlayer]]),
      slots: new Map([[0, params.hostId]]),
      spawns: new Map(),
      states: new Map(),
      kickedPlayerIds: new Set(),
      countdownStartAtMs: null,
      raceStartAtMs: null,
      spawnProtectionUntilMs: 0,
      countdownTimer: null,
      createdAtMs: nowMs,
      updatedAtMs: nowMs,
    };

    this.rooms.set(roomCode, room);
    this.playerToRoom.set(params.hostId, roomCode);
    return { ok: true, room };
  }

  public joinRoom(params: {
    playerId: string;
    displayName: string;
    pingMs: number;
    payload: JoinRoomPayload;
    nowMs?: number;
  }):
    | {
        ok: true;
        room: ManagedRoom;
        player: RoomPlayerSnapshot;
        spawn?: PlayerSpawnPoint;
        states?: VehicleStatePacket[];
      }
    | { ok: false; error: string } {
    const nowMs = params.nowMs ?? Date.now();
    const code = normalizeMpRoomCode(params.payload.roomCode);
    const room = this.rooms.get(code);
    if (!room || room.phase === 'closed') {
      return { ok: false, error: `Room "${code || params.payload.roomCode}" was not found.` };
    }

    if (room.kickedPlayerIds.has(params.playerId)) {
      return { ok: false, error: 'You were removed from this room by the host.' };
    }

    // Rejoining same room cleanly
    const existing = room.players.get(params.playerId);
    if (existing) {
      existing.connected = true;
      existing.pingMs = params.pingMs;
      existing.displayName = sanitizeDisplayName(
        params.payload.displayName ?? params.displayName,
        existing.displayName
      );
      room.updatedAtMs = nowMs;
      this.playerToRoom.set(params.playerId, room.roomCode);
      return {
        ok: true,
        room,
        player: existing,
        spawn: room.spawns.get(existing.playerId),
        states: Array.from(room.states.values()),
      };
    }

    if (room.passwordHash) {
      const candidate = typeof params.payload.password === 'string'
        ? params.payload.password.trim()
        : '';
      if (!candidate || !verifyPassword(candidate, room.passwordHash)) {
        return { ok: false, error: 'Incorrect room password.' };
      }
    }

    const canJoinMidSession =
      room.phase === 'lobby' ||
      (room.phase === 'active' && isDropInMode(room.settings));
    if (!canJoinMidSession) {
      return { ok: false, error: 'Race is already in progress.' };
    }

    const slotIndex = this.findFreeSlot(room);
    if (slotIndex === null) {
      return { ok: false, error: 'This room is currently full.' };
    }

    if (this.playerToRoom.has(params.playerId)) {
      this.leaveRoom(params.playerId, nowMs);
    }

    const playerName = sanitizeDisplayName(
      params.payload.displayName ?? params.displayName
    );
    const player: RoomPlayerSnapshot = {
      playerId: params.playerId,
      displayName: playerName,
      isHost: false,
      isReady: isDropInMode(room.settings),
      connected: true,
      slotIndex,
      pingMs: params.pingMs,
      joinedAt: nowMs,
      raceStatus: room.phase === 'active' ? 'racing' : 'grid',
      finishTimeSec: null,
      selectedAbility: sanitizeAttackAbility(params.payload.selectedAbility),
      customization: sanitizeCustomization(params.payload.customization, slotIndex),
    };

    room.players.set(params.playerId, player);
    room.slots.set(slotIndex, params.playerId);
    room.updatedAtMs = nowMs;
    this.playerToRoom.set(params.playerId, room.roomCode);

    let spawn: PlayerSpawnPoint | undefined;
    if (room.phase === 'active') {
      spawn = this.spawnManager.getSpawnForSlot(
        room.settings.mapId,
        room.settings.gameMode,
        slotIndex
      );
      room.spawns.set(params.playerId, spawn);
      const initialState = buildInitialVehicleState(params.playerId, spawn, nowMs);
      room.states.set(params.playerId, initialState);
      this.physicsValidator.seedPlayer(params.playerId, initialState, nowMs);
      room.spawnProtectionUntilMs = Math.max(
        room.spawnProtectionUntilMs,
        nowMs + MP_SPAWN_PROTECTION_MS
      );
    }

    return {
      ok: true,
      room,
      player,
      spawn,
      states: room.phase === 'active' ? Array.from(room.states.values()) : undefined,
    };
  }

  public quickPlay(params: {
    playerId: string;
    displayName: string;
    pingMs: number;
    payload: QuickPlayPayload;
    nowMs?: number;
  }): {
    ok: boolean;
    room?: ManagedRoom;
    joinedExisting?: boolean;
    player?: RoomPlayerSnapshot;
    spawn?: PlayerSpawnPoint;
    states?: VehicleStatePacket[];
    error?: string;
  } {
    const nowMs = params.nowMs ?? Date.now();
    const desiredMode = params.payload.gameMode;
    const desiredAttackFormat =
      desiredMode === 'attack'
        ? sanitizeAttackFormat(params.payload.attackFormat, 'race')
        : undefined;
    const desiredMap = params.payload.mapId;

    // Look for an open, unpassworded public room matching mode, format & optional map
    for (const room of this.rooms.values()) {
      if (!room.settings.isPublic || room.passwordHash || room.phase === 'closed') continue;
      if (room.kickedPlayerIds.has(params.playerId)) continue;
      if (room.settings.gameMode !== desiredMode) continue;
      if (desiredMode === 'attack') {
        const roomFormat = sanitizeAttackFormat(room.settings.attackFormat, 'race');
        if (roomFormat !== desiredAttackFormat) continue;
      }
      if (desiredMap && room.settings.mapId !== desiredMap) continue;
      const canEnter =
        room.phase === 'lobby' ||
        (room.phase === 'active' && isDropInMode(room.settings));
      if (!canEnter) continue;
      if (this.findFreeSlot(room) === null) continue;

      const joined = this.joinRoom({
        playerId: params.playerId,
        displayName: params.displayName,
        pingMs: params.pingMs,
        payload: {
          roomCode: room.roomCode,
          customization: params.payload.customization,
          displayName: params.payload.displayName,
          selectedAbility: params.payload.selectedAbility,
        },
        nowMs,
      });
      if (joined.ok) {
        return {
          ok: true,
          room: joined.room,
          joinedExisting: true,
          player: joined.player,
          spawn: joined.spawn,
          states: joined.states,
        };
      }
    }

    // No suitable room open -> create one automatically
    const created = this.createRoom({
      hostId: params.playerId,
      hostName: params.displayName,
      pingMs: params.pingMs,
      payload: {
        displayName: params.displayName,
        customization: params.payload.customization,
        selectedAbility: params.payload.selectedAbility,
        settings: {
          isPublic: true,
          gameMode: desiredMode,
          ...(desiredAttackFormat ? { attackFormat: desiredAttackFormat } : {}),
          mapId: desiredMap ?? (desiredMode === 'attack' ? 'katunje_ridge' : 'ridge_road'),
        },
      },
      nowMs,
    });
    if (!created.ok) {
      return { ok: false, error: created.error };
    }
    return {
      ok: true,
      room: created.room,
      joinedExisting: false,
      player: created.room.players.get(params.playerId),
    };
  }

  public leaveRoom(
    playerId: string,
    nowMs = Date.now()
  ): {
    roomCode: string;
    room: ManagedRoom | null;
    closed: boolean;
    newHostId: string | null;
  } | null {
    const code = this.playerToRoom.get(playerId);
    if (!code) return null;
    this.playerToRoom.delete(playerId);

    const room = this.rooms.get(code);
    if (!room) return null;

    const existing = room.players.get(playerId);
    if (existing) {
      room.slots.delete(existing.slotIndex);
    }
    room.players.delete(playerId);
    room.spawns.delete(playerId);
    room.states.delete(playerId);
    this.physicsValidator.clearPlayer(playerId);
    room.updatedAtMs = nowMs;

    if (room.players.size === 0) {
      this.destroyRoom(room);
      return { roomCode: code, room: null, closed: true, newHostId: null };
    }

    let newHostId: string | null = null;
    if (room.hostId === playerId) {
      newHostId = this.electNextHost(room);
    }

    // Check if remaining players are all disconnected
    const anyConnected = Array.from(room.players.values()).some((p) => p.connected);
    if (!anyConnected) {
      this.destroyRoom(room);
      return { roomCode: code, room: null, closed: true, newHostId: null };
    }

    return { roomCode: code, room, closed: false, newHostId };
  }

  public markPlayerDisconnected(
    playerId: string,
    nowMs = Date.now()
  ): { room: ManagedRoom; newHostId: string | null } | null {
    const room = this.getRoomForPlayer(playerId);
    if (!room) return null;
    const player = room.players.get(playerId);
    if (!player) return null;

    player.connected = false;
    if (room.phase === 'active' || room.phase === 'countdown') {
      if (player.raceStatus !== 'finished') {
        player.raceStatus = 'disconnected';
      }
    }
    room.updatedAtMs = nowMs;

    let newHostId: string | null = null;
    if (room.hostId === playerId) {
      newHostId = this.electNextHost(room);
    }
    return { room, newHostId };
  }

  public markPlayerReconnected(
    playerId: string,
    nowMs = Date.now()
  ): ManagedRoom | null {
    const room = this.getRoomForPlayer(playerId);
    if (!room) return null;
    const player = room.players.get(playerId);
    if (!player) return null;

    player.connected = true;
    if (room.phase === 'active' && player.raceStatus === 'disconnected') {
      player.raceStatus = 'racing';
    }
    room.updatedAtMs = nowMs;
    return room;
  }

  private electNextHost(room: ManagedRoom): string | null {
    const candidates = Array.from(room.players.values())
      .filter((p) => p.connected && p.playerId !== room.hostId)
      .sort((a, b) => a.joinedAt - b.joinedAt || a.slotIndex - b.slotIndex);
    const next = candidates[0];
    if (!next) return null;
    for (const p of room.players.values()) {
      p.isHost = p.playerId === next.playerId;
    }
    room.hostId = next.playerId;
    next.isReady = true;
    return next.playerId;
  }

  public setPlayerReady(
    playerId: string,
    ready: boolean,
    nowMs = Date.now()
  ): { ok: true; room: ManagedRoom } | { ok: false; error: string } {
    const room = this.getRoomForPlayer(playerId);
    if (!room) return { ok: false, error: 'You are not in a room.' };
    if (room.phase !== 'lobby') {
      return { ok: false, error: 'Ready status can only be changed in the lobby.' };
    }
    const player = room.players.get(playerId);
    if (!player) return { ok: false, error: 'Player not found in room.' };
    player.isReady = Boolean(ready);
    room.updatedAtMs = nowMs;
    return { ok: true, room };
  }

  public updateSettings(
    actorId: string,
    patch: Partial<RoomSettings>,
    nowMs = Date.now()
  ): { ok: true; room: ManagedRoom } | { ok: false; error: string } {
    const room = this.getRoomForPlayer(actorId);
    if (!room) return { ok: false, error: 'Room not found.' };
    if (room.hostId !== actorId) {
      return { ok: false, error: 'Only the room host can update room settings.' };
    }
    if (room.phase !== 'lobby') {
      return { ok: false, error: 'Settings can only be edited before launching.' };
    }
    const hostName = room.players.get(actorId)?.displayName ?? 'Host';
    const prev = room.settings;
    const next = sanitizeRoomSettings(patch, hostName, room.settings);
    if (next.maxPlayers < room.players.size) {
      next.maxPlayers = Math.max(room.players.size, next.maxPlayers);
    }
    const modeOrMapChanged =
      prev.gameMode !== next.gameMode ||
      prev.attackFormat !== next.attackFormat ||
      prev.mapId !== next.mapId;
    if (modeOrMapChanged) {
      for (const p of room.players.values()) {
        p.isReady = p.isHost || isDropInMode(next);
      }
    }
    room.settings = next;
    room.updatedAtMs = nowMs;
    return { ok: true, room };
  }

  public updateCustomization(
    playerId: string,
    patch: Partial<VehicleCustomization>,
    nowMs = Date.now()
  ): { ok: true; room: ManagedRoom } | { ok: false; error: string } {
    const room = this.getRoomForPlayer(playerId);
    if (!room) return { ok: false, error: 'Room not found.' };
    const player = room.players.get(playerId);
    if (!player) return { ok: false, error: 'Player not found.' };
    player.customization = sanitizeCustomization(
      { ...player.customization, ...patch },
      player.slotIndex
    );
    room.updatedAtMs = nowMs;
    return { ok: true, room };
  }

  public kickPlayer(
    actorId: string,
    targetPlayerId: string,
    nowMs = Date.now()
  ): { ok: true; room: ManagedRoom } | { ok: false; error: string } {
    const room = this.getRoomForPlayer(actorId);
    if (!room) return { ok: false, error: 'Room not found.' };
    if (room.hostId !== actorId) {
      return { ok: false, error: 'Only the host can kick players.' };
    }
    if (actorId === targetPlayerId) {
      return { ok: false, error: 'Host cannot kick themselves.' };
    }
    if (!room.players.has(targetPlayerId)) {
      return { ok: false, error: 'Target player is not in this room.' };
    }
    room.kickedPlayerIds.add(targetPlayerId);
    this.leaveRoom(targetPlayerId, nowMs);
    return { ok: true, room };
  }

  public startSession(
    actorId: string,
    onCountdownComplete: (room: ManagedRoom) => void,
    nowMs = Date.now()
  ):
    | {
        ok: true;
        room: ManagedRoom;
        spawns: Record<string, PlayerSpawnPoint>;
        immediateActive: boolean;
      }
    | { ok: false; error: string } {
    const room = this.getRoomForPlayer(actorId);
    if (!room) return { ok: false, error: 'Room not found.' };
    if (room.hostId !== actorId) {
      return { ok: false, error: 'Only the room host can launch the session.' };
    }
    if (room.phase !== 'lobby') {
      return { ok: false, error: 'Session is already starting or running.' };
    }

    const connected = Array.from(room.players.values()).filter((p) => p.connected);
    const raceStyle = isRaceStyleMode(room.settings);
    if (raceStyle) {
      const unreadyNonHost = connected.filter((p) => !p.isHost && !p.isReady);
      if (unreadyNonHost.length > 0) {
        return {
          ok: false,
          error: `Waiting for ${unreadyNonHost.length} driver${unreadyNonHost.length > 1 ? 's' : ''} to click Ready.`,
        };
      }
    }

    if (room.countdownTimer) {
      clearTimeout(room.countdownTimer);
      room.countdownTimer = null;
    }

    room.runId = `run_${crypto.randomBytes(6).toString('hex')}`;
    const spawns = this.spawnManager.assignSpawns(
      room.settings.mapId,
      room.settings.gameMode,
      connected.map((p) => ({ playerId: p.playerId, slotIndex: p.slotIndex }))
    );

    room.spawns.clear();
    room.states.clear();
    this.physicsValidator.clearRoom(Array.from(room.players.keys()));

    for (const p of room.players.values()) {
      p.finishTimeSec = null;
      p.raceStatus = isDropInMode(room.settings) ? 'racing' : 'grid';
      const sp = spawns[p.playerId] ?? this.spawnManager.getSpawnForSlot(
        room.settings.mapId,
        room.settings.gameMode,
        p.slotIndex
      );
      room.spawns.set(p.playerId, sp);
      const initState = buildInitialVehicleState(p.playerId, sp, nowMs);
      room.states.set(p.playerId, initState);
      this.physicsValidator.seedPlayer(p.playerId, initState, nowMs);
    }

    room.spawnProtectionUntilMs = nowMs + MP_SPAWN_PROTECTION_MS;
    room.updatedAtMs = nowMs;

    if (isDropInMode(room.settings)) {
      room.phase = 'active';
      room.countdownStartAtMs = null;
      room.raceStartAtMs = nowMs;
      return { ok: true, room, spawns, immediateActive: true };
    }

    room.phase = 'countdown';
    room.countdownStartAtMs = nowMs;
    room.raceStartAtMs = nowMs + MP_COUNTDOWN_SEC * 1000;

    room.countdownTimer = setTimeout(() => {
      room.countdownTimer = null;
      if (room.phase !== 'countdown') return;
      room.phase = 'active';
      room.updatedAtMs = Date.now();
      for (const p of room.players.values()) {
        if (p.connected && p.raceStatus === 'grid') {
          p.raceStatus = 'racing';
        }
      }
      onCountdownComplete(room);
    }, MP_COUNTDOWN_SEC * 1000);

    return { ok: true, room, spawns, immediateActive: false };
  }

  public resetToLobby(
    actorId: string,
    nowMs = Date.now()
  ): { ok: true; room: ManagedRoom } | { ok: false; error: string } {
    const room = this.getRoomForPlayer(actorId);
    if (!room) return { ok: false, error: 'Room not found.' };
    if (room.hostId !== actorId) {
      return { ok: false, error: 'Only the host can return the room to lobby.' };
    }
    if (room.countdownTimer) {
      clearTimeout(room.countdownTimer);
      room.countdownTimer = null;
    }
    room.phase = 'lobby';
    room.countdownStartAtMs = null;
    room.raceStartAtMs = null;
    room.spawns.clear();
    room.states.clear();
    this.physicsValidator.clearRoom(Array.from(room.players.keys()));
    for (const p of room.players.values()) {
      p.isReady = p.isHost || isDropInMode(room.settings);
      p.raceStatus = 'grid';
      p.finishTimeSec = null;
    }
    room.updatedAtMs = nowMs;
    return { ok: true, room };
  }

  public ingestPlayerState(
    playerId: string,
    packet: VehicleStatePacket,
    nowMs = Date.now()
  ): boolean {
    const room = this.getRoomForPlayer(playerId);
    if (!room) return false;
    if (room.phase !== 'active' && room.phase !== 'countdown') return false;
    const player = room.players.get(playerId);
    if (!player) return false;

    const outcome = this.physicsValidator.validatePacket(
      packet,
      player.customization.carId,
      nowMs
    );
    if (!outcome.accepted || !outcome.sanitizedState) {
      return false;
    }

    const sanitized = outcome.sanitizedState;
    if (room.phase === 'countdown') {
      sanitized.speed = Math.min(sanitized.speed, 2.5);
    }
    room.states.set(playerId, sanitized);
    room.updatedAtMs = nowMs;
    return true;
  }

  public recordFinish(
    playerId: string,
    finishTimeSec: number,
    currentS: number,
    checkpointIndex: number,
    nowMs = Date.now()
  ): {
    room: ManagedRoom;
    standings: RaceStandingsItem[];
    allConnectedFinished: boolean;
  } | null {
    const room = this.getRoomForPlayer(playerId);
    if (!room || room.phase !== 'active') return null;

    const playersList = Array.from(room.players.values());
    const outcome = this.raceManager.recordPlayerFinish({
      players: playersList,
      states: room.states,
      playerId,
      finishTimeSec,
      currentS,
      checkpointIndex,
      raceStartAtMs: room.raceStartAtMs,
      serverNowMs: nowMs,
    });

    if (outcome.allConnectedFinished && isRaceStyleMode(room.settings)) {
      room.phase = 'results';
    }
    room.updatedAtMs = nowMs;
    return {
      room,
      standings: outcome.standings,
      allConnectedFinished: outcome.allConnectedFinished,
    };
  }

  public getStandings(room: ManagedRoom): RaceStandingsItem[] {
    return computeRaceStandings(Array.from(room.players.values()), room.states);
  }

  public destroyRoom(room: ManagedRoom): void {
    if (room.countdownTimer) {
      clearTimeout(room.countdownTimer);
      room.countdownTimer = null;
    }
    room.phase = 'closed';
    this.physicsValidator.clearRoom(Array.from(room.players.keys()));
    for (const pid of room.players.keys()) {
      if (this.playerToRoom.get(pid) === room.roomCode) {
        this.playerToRoom.delete(pid);
      }
    }
    this.rooms.delete(room.roomCode);
  }

  public shutdown(): void {
    for (const room of Array.from(this.rooms.values())) {
      this.destroyRoom(room);
    }
  }
}
