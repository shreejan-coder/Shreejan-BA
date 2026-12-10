import type { BotDifficulty, EventId, GlbCarId, NitroStage } from './types';

export type LobbyStatus = 'waiting' | 'countdown' | 'racing' | 'finished' | 'closed';

export type PlayerRaceStatus =
  | 'grid'
  | 'racing'
  | 'finished'
  | 'retired'
  | 'disconnected';

export interface LobbyMeta {
  roomCode: string;
  hostUid: string;
  eventId: EventId;
  difficulty: BotDifficulty;
  maxPlayers: number;
  status: LobbyStatus;
  runId: string;
  countdownStartAt: number | null;
  raceStartAt: number | null;
  createdAt: number;
  updatedAt: number;
}

export interface LobbyPlayer {
  uid: string;
  displayName: string;
  photoUrl?: string;
  carId: GlbCarId;
  slotIndex: number;
  ready: boolean;
  connected: boolean;
  joinedAt: number;
  lastSeen: number;
  sessionId: string;
  raceStatus?: PlayerRaceStatus;
  finishTimeSec?: number | null;
}

export interface CompactTelemetryPayload {
  uid: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  vx: number;
  vz: number;
  speed: number;
  steerAngle: number;
  brake: boolean;
  nitroActive: boolean;
  nitroStage: NitroStage;
  currentS: number;
  checkpointIndex: number;
  finished: boolean;
  finishTimeSec: number | null;
  raceStatus: PlayerRaceStatus;
  updatedAt: number;
}

export interface RemoteRacerState {
  uid: string;
  displayName: string;
  carId: GlbCarId;
  slotIndex: number;
  connected: boolean;
  raceStatus: PlayerRaceStatus;
  finishTimeSec: number | null;
  telemetry: CompactTelemetryPayload | null;
}

export interface LobbySnapshot {
  meta: LobbyMeta;
  players: Record<string, LobbyPlayer>;
  slots: Record<string, string>;
  telemetry: Record<string, CompactTelemetryPayload>;
  kicked: Record<string, boolean>;
}

export type MultiplayerConnectionState =
  | 'connected'
  | 'reconnecting'
  | 'offline'
  | 'unconfigured';

export interface MultiplayerStandingsEntry {
  uid: string;
  displayName: string;
  carName: string;
  carId: GlbCarId;
  slotIndex: number;
  progressS: number;
  finished: boolean;
  finishTimeSec: number | null;
  raceStatus: PlayerRaceStatus;
  connected: boolean;
  isLocal: boolean;
  x: number;
  z: number;
}
