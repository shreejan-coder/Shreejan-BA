import type { AttackAbilityId, AttackCarId, AttackFormatId } from '../game/attackConfig';
import type { PlayerRaceStatus } from '../game/multiplayerTypes';
import type {
  CarColorId,
  EventId,
  GlbCarId,
  NitroStage,
  SegmentId,
  TimeOfDayId,
} from '../game/types';

export const PROTOCOL_VERSION = 1;
export const MP_MIN_PLAYERS = 2;
export const MP_MAX_PLAYERS = 8;
export const MP_DEFAULT_MAX_PLAYERS = 6;
export const MP_TICK_HZ = 25;
export const MP_COUNTDOWN_SEC = 3;
export const MP_RECONNECT_GRACE_MS = 30_000;
export const MP_SPAWN_PROTECTION_MS = 4_000;

export type GameModeId = 'free_roam' | 'stage_race' | 'attack';
export type WeatherModeId = 'clear' | 'mist' | 'rain' | 'snow' | 'random';
export type RoomPhase = 'lobby' | 'loading' | 'countdown' | 'active' | 'results' | 'closed';
export type PlayerLoadState = 'idle' | 'loading' | 'ready' | 'error';
export type MultiplayerTransportMode = 'rtdb';

export type ConnectionStatus =
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'error';

export interface VehicleCustomization {
  carId: GlbCarId;
  colorId: CarColorId;
  plateCode: string;
}

export interface RoomSettings {
  roomName: string;
  isPublic: boolean;
  maxPlayers: number;
  gameMode: GameModeId;
  attackFormat?: AttackFormatId;
  attackRulesVersion?: number;
  mapId: EventId;
  timeOfDay: TimeOfDayId;
  weather: WeatherModeId;
  collisionsEnabled: boolean;
  trafficEnabled: boolean;
}

export interface RoomPlayerSnapshot {
  playerId: string;
  displayName: string;
  isHost: boolean;
  isReady: boolean;
  connected: boolean;
  slotIndex: number;
  pingMs: number;
  joinedAt: number;
  raceStatus: PlayerRaceStatus;
  finishTimeSec: number | null;
  loadState?: PlayerLoadState;
  loadPct?: number;
  selectedAbility?: AttackAbilityId;
  attackCarId?: AttackCarId;
  customization: VehicleCustomization;
}

export interface RoomStateSnapshot {
  protocolVersion: number;
  roomCode: string;
  runId: string;
  phase: RoomPhase;
  hostId: string;
  hostGeneration?: number;
  hasPassword: boolean;
  settings: RoomSettings;
  players: RoomPlayerSnapshot[];
  countdownStartAtMs: number | null;
  raceStartAtMs: number | null;
  loadStartedAtMs?: number | null;
  serverNowMs: number;
  createdAtMs: number;
}

export interface PublicRoomSummary {
  roomCode: string;
  roomName: string;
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
}

export interface PlayerSpawnPoint {
  slotIndex: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  s: number;
  segmentId: SegmentId;
}

export interface VehicleStatePacket {
  playerId: string;
  seq: number;
  clientTimeMs: number;
  serverTimeMs: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  pitch: number;
  roll: number;
  steerAngle: number;
  speed: number;
  wheelSpin: number;
  gear: number;
  rpm: number;
  drifting: boolean;
  driftScore: number;
  braking: boolean;
  reversing: boolean;
  headlightsOn: boolean;
  nitroActive: boolean;
  nitroStage: NitroStage;
  segmentId: SegmentId;
  currentS: number;
  checkpointIndex: number;
  finished: boolean;
  finishTimeSec: number | null;
  raceStatus: PlayerRaceStatus;
  wasRecovery?: boolean;
}

export interface WorldStateBroadcast {
  roomCode: string;
  runId: string;
  serverNowMs: number;
  states: VehicleStatePacket[];
}

export interface RaceStandingsItem {
  playerId: string;
  displayName: string;
  carId: GlbCarId;
  colorId: CarColorId;
  slotIndex: number;
  position: number;
  progressS: number;
  finished: boolean;
  finishTimeSec: number | null;
  raceStatus: PlayerRaceStatus;
  connected: boolean;
  speedKmh: number;
  hitsLanded?: number;
  blocks?: number;
}

export interface CreateRoomPayload {
  settings: Partial<RoomSettings>;
  password?: string;
  customization?: Partial<VehicleCustomization>;
  displayName?: string;
  selectedAbility?: AttackAbilityId;
  attackCarId?: AttackCarId;
}

export interface JoinRoomPayload {
  roomCode: string;
  password?: string;
  customization?: Partial<VehicleCustomization>;
  displayName?: string;
  selectedAbility?: AttackAbilityId;
  attackCarId?: AttackCarId;
}

export interface QuickPlayPayload {
  gameMode: GameModeId;
  attackFormat?: AttackFormatId;
  mapId?: EventId;
  customization?: Partial<VehicleCustomization>;
  displayName?: string;
  selectedAbility?: AttackAbilityId;
  attackCarId?: AttackCarId;
}

export interface AckResult<T = Record<string, unknown>> {
  ok: boolean;
  error?: string;
  data?: T;
}

export interface ClientToServerEvents {
  'auth:identify': (
    payload: {
      playerId?: string;
      sessionToken?: string;
      displayName: string;
      firebaseUid?: string | null;
      firebaseIdToken?: string | null;
    },
    ack?: (res: AckResult<{ playerId: string; sessionToken: string; displayName: string }>) => void
  ) => void;
  'time:ping': (
    payload: { clientSentAtMs: number },
    ack?: (res: { clientSentAtMs: number; serverNowMs: number }) => void
  ) => void;
  'rooms:list': (
    ack?: (res: AckResult<{ rooms: PublicRoomSummary[] }>) => void
  ) => void;
  'room:create': (
    payload: CreateRoomPayload,
    ack?: (res: AckResult<{ room: RoomStateSnapshot }>) => void
  ) => void;
  'room:join': (
    payload: JoinRoomPayload,
    ack?: (res: AckResult<{ room: RoomStateSnapshot; spawn?: PlayerSpawnPoint; states?: VehicleStatePacket[] }>) => void
  ) => void;
  'room:quick_play': (
    payload: QuickPlayPayload,
    ack?: (res: AckResult<{ room: RoomStateSnapshot }>) => void
  ) => void;
  'room:leave': (ack?: (res: AckResult) => void) => void;
  'room:ready': (
    payload: { ready: boolean },
    ack?: (res: AckResult<{ room: RoomStateSnapshot }>) => void
  ) => void;
  'room:update_settings': (
    payload: { settings: Partial<RoomSettings> },
    ack?: (res: AckResult<{ room: RoomStateSnapshot }>) => void
  ) => void;
  'room:update_customization': (
    payload: { customization: Partial<VehicleCustomization> },
    ack?: (res: AckResult<{ room: RoomStateSnapshot }>) => void
  ) => void;
  'room:kick': (
    payload: { targetPlayerId: string },
    ack?: (res: AckResult) => void
  ) => void;
  'room:start': (
    ack?: (res: AckResult<{ room: RoomStateSnapshot }>) => void
  ) => void;
  'room:reset_to_lobby': (
    ack?: (res: AckResult<{ room: RoomStateSnapshot }>) => void
  ) => void;
  'player:state': (payload: Omit<VehicleStatePacket, 'playerId' | 'serverTimeMs'>) => void;
  'player:horn': (payload: { active: boolean }) => void;
  'player:headlights': (payload: { on: boolean }) => void;
  'race:finish': (
    payload: { finishTimeSec: number; currentS: number; checkpointIndex: number },
    ack?: (res: AckResult<{ standings: RaceStandingsItem[] }>) => void
  ) => void;
}

export interface ServerToClientEvents {
  'auth:welcome': (payload: {
    protocolVersion: number;
    playerId: string;
    sessionToken: string;
    displayName: string;
    serverNowMs: number;
    rejoinedRoom: RoomStateSnapshot | null;
    rejoinedSpawns?: Record<string, PlayerSpawnPoint>;
    rejoinedStates?: VehicleStatePacket[];
  }) => void;
  'rooms:list_update': (payload: { rooms: PublicRoomSummary[] }) => void;
  'room:state': (payload: { room: RoomStateSnapshot }) => void;
  'room:player_joined': (payload: {
    roomCode: string;
    player: RoomPlayerSnapshot;
    spawn?: PlayerSpawnPoint;
  }) => void;
  'room:player_left': (payload: {
    roomCode: string;
    playerId: string;
    reason: 'left' | 'disconnected' | 'kicked' | 'timeout';
  }) => void;
  'room:kicked': (payload: { roomCode: string; reason: string }) => void;
  'room:error': (payload: { message: string }) => void;
  'game:countdown': (payload: {
    room: RoomStateSnapshot;
    spawns: Record<string, PlayerSpawnPoint>;
    spawnProtectionUntilMs: number;
  }) => void;
  'game:start': (payload: {
    room: RoomStateSnapshot;
    spawns: Record<string, PlayerSpawnPoint>;
    spawnProtectionUntilMs: number;
    serverNowMs: number;
  }) => void;
  'world:state': (payload: WorldStateBroadcast) => void;
  'player:horn': (payload: { playerId: string; active: boolean; serverNowMs: number }) => void;
  'player:headlights': (payload: { playerId: string; on: boolean }) => void;
  'race:standings': (payload: { roomCode: string; runId: string; standings: RaceStandingsItem[] }) => void;
  'race:finished': (payload: {
    roomCode: string;
    runId: string;
    standings: RaceStandingsItem[];
  }) => void;
}
