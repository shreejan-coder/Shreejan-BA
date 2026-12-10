import { GLB_CAR_SPEC_BY_ID } from './glbCarCatalog';
import type {
  CompactTelemetryPayload,
  LobbyMeta,
  LobbyPlayer,
  MultiplayerStandingsEntry,
  PlayerRaceStatus,
  RemoteRacerState,
} from './multiplayerTypes';
import { GRID_SLOTS, type GridSlot } from './raceAi';
import type { GlbCarId } from './types';

// Ambiguity-free alphabet (excludes O, 0, I, 1)
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const ROOM_CODE_LENGTH = 6;
export const DEFAULT_MAX_PLAYERS = 6;
export const MIN_MULTIPLAYER_PLAYERS = 2;
export const MAX_MULTIPLAYER_PLAYERS = 7;

export const LOBBY_EMPTY_EXPIRE_MS = 5 * 60 * 1000;
export const LOBBY_MAX_AGE_MS = 2 * 60 * 60 * 1000;

export function generateRoomCode(rng: () => number = Math.random): string {
  let code = '';
  for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
    const r = Math.max(0, Math.min(0.999999, rng()));
    const idx = Math.floor(r * ROOM_CODE_ALPHABET.length);
    code += ROOM_CODE_ALPHABET[idx];
  }
  return code;
}

export function normalizeRoomCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, ROOM_CODE_LENGTH);
}

export function validateRoomCode(raw: string): {
  valid: boolean;
  code: string;
  error: string | null;
} {
  const cleaned = raw.trim().toUpperCase().replace(/[\s\-]/g, '');
  if (!cleaned) {
    return { valid: false, code: '', error: 'Enter a 6-character room code.' };
  }
  if (cleaned.length !== ROOM_CODE_LENGTH) {
    return {
      valid: false,
      code: cleaned,
      error: `Room code must be ${ROOM_CODE_LENGTH} characters.`,
    };
  }
  for (const ch of cleaned) {
    if (!ROOM_CODE_ALPHABET.includes(ch)) {
      return {
        valid: false,
        code: cleaned,
        error: `Character "${ch}" is invalid. Room codes avoid O, 0, I, and 1.`,
      };
    }
  }
  return { valid: true, code: cleaned, error: null };
}

export function isLobbyExpired(
  meta: LobbyMeta | null | undefined,
  players: Record<string, LobbyPlayer> | null | undefined,
  nowMs: number = Date.now()
): boolean {
  if (!meta) return true;
  if (meta.status === 'closed') return true;
  const playerList = players ? Object.values(players) : [];
  const anyConnected = playerList.some((p) => p.connected);
  if (!anyConnected && nowMs - meta.updatedAt > LOBBY_EMPTY_EXPIRE_MS) {
    return true;
  }
  if (meta.status === 'waiting' && nowMs - meta.createdAt > LOBBY_MAX_AGE_MS) {
    return true;
  }
  return false;
}

export function canStartMultiplayerRace(
  meta: LobbyMeta | null | undefined,
  players: Record<string, LobbyPlayer> | null | undefined,
  actorUid: string | null | undefined
): { canStart: boolean; reason: string | null } {
  if (!meta || !actorUid) {
    return { canStart: false, reason: 'Lobby unavailable.' };
  }
  if (meta.hostUid !== actorUid) {
    return { canStart: false, reason: 'Only the host can start the race.' };
  }
  if (meta.status !== 'waiting') {
    return { canStart: false, reason: 'Race is already starting or in progress.' };
  }
  const connectedPlayers = Object.values(players ?? {}).filter((p) => p.connected);
  if (connectedPlayers.length < MIN_MULTIPLAYER_PLAYERS) {
    return {
      canStart: false,
      reason: `Need at least ${MIN_MULTIPLAYER_PLAYERS} connected players to start.`,
    };
  }
  const unready = connectedPlayers.filter((p) => !p.ready);
  if (unready.length > 0) {
    return {
      canStart: false,
      reason: `Waiting for ${unready.length} player${unready.length > 1 ? 's' : ''} to mark Ready.`,
    };
  }
  return { canStart: true, reason: null };
}

export function selectNextHostUid(
  players: Record<string, LobbyPlayer> | null | undefined,
  currentHostUid: string
): string | null {
  const candidates = Object.values(players ?? {})
    .filter((p) => p.connected && p.uid !== currentHostUid)
    .sort((a, b) => {
      if (a.joinedAt !== b.joinedAt) return a.joinedAt - b.joinedAt;
      return a.uid.localeCompare(b.uid);
    });
  return candidates[0]?.uid ?? null;
}

export function findAvailableSlotIndex(
  slots: Record<string, string> | null | undefined,
  maxPlayers: number
): number | null {
  const cap = Math.max(MIN_MULTIPLAYER_PLAYERS, Math.min(MAX_MULTIPLAYER_PLAYERS, maxPlayers));
  for (let i = 0; i < cap; i++) {
    const occupant = slots?.[String(i)];
    if (!occupant) {
      return i;
    }
  }
  return null;
}

const MULTIPLAYER_GRID_ORDER: GridSlot[] = [
  ...GRID_SLOTS.bots,
  GRID_SLOTS.player,
];

export function getMultiplayerGridSlot(slotIndex: number): GridSlot {
  const safeIdx = Math.max(0, Math.min(MULTIPLAYER_GRID_ORDER.length - 1, Math.floor(slotIndex)));
  return MULTIPLAYER_GRID_ORDER[safeIdx];
}

export function computeSyncedCountdownRemainingSec(
  raceStartAtMs: number | null | undefined,
  estimatedServerNowMs: number
): number {
  if (!raceStartAtMs || !Number.isFinite(raceStartAtMs)) return 0;
  return Math.max(0, (raceStartAtMs - estimatedServerNowMs) / 1000);
}

export function canAwardMultiplayerResult(params: {
  finished: boolean;
  finishTimeSec: number | null;
  raceStatus: PlayerRaceStatus;
  runId: string;
  awardedRunIds: readonly string[];
}): boolean {
  if (!params.finished || params.finishTimeSec === null) return false;
  if (!Number.isFinite(params.finishTimeSec) || params.finishTimeSec <= 0) return false;
  if (params.raceStatus !== 'finished') return false;
  if (!params.runId || params.awardedRunIds.includes(params.runId)) return false;
  return true;
}

export function buildMultiplayerStandings(params: {
  localUid: string;
  localDisplayName: string;
  localCarId: GlbCarId;
  localSlotIndex: number;
  localX: number;
  localZ: number;
  localS: number;
  localFinished: boolean;
  localFinishTimeSec: number | null;
  localRaceStatus: PlayerRaceStatus;
  remoteRacers: readonly RemoteRacerState[];
}): {
  standings: MultiplayerStandingsEntry[];
  localPosition: number;
} {
  const entries: MultiplayerStandingsEntry[] = [
    {
      uid: params.localUid,
      displayName: params.localDisplayName,
      carName: GLB_CAR_SPEC_BY_ID[params.localCarId]?.label ?? 'Gold Mustang',
      carId: params.localCarId,
      slotIndex: params.localSlotIndex,
      progressS: params.localS,
      finished: params.localFinished,
      finishTimeSec: params.localFinishTimeSec,
      raceStatus: params.localRaceStatus,
      connected: true,
      isLocal: true,
      x: params.localX,
      z: params.localZ,
    },
    ...params.remoteRacers.map((r) => {
      const t = r.telemetry;
      const finished = Boolean(
        r.raceStatus === 'finished' || (t?.finished && t.finishTimeSec !== null)
      );
      const finishTimeSec = r.finishTimeSec ?? t?.finishTimeSec ?? null;
      const status: PlayerRaceStatus =
        finished
          ? 'finished'
          : !r.connected || r.raceStatus === 'disconnected'
            ? 'disconnected'
            : r.raceStatus === 'retired'
              ? 'retired'
              : t?.raceStatus ?? r.raceStatus;
      return {
        uid: r.uid,
        displayName: r.displayName,
        carName: GLB_CAR_SPEC_BY_ID[r.carId]?.label ?? 'Gold Mustang',
        carId: r.carId,
        slotIndex: r.slotIndex,
        progressS: t?.currentS ?? 0,
        finished,
        finishTimeSec,
        raceStatus: status,
        connected: r.connected,
        isLocal: false,
        x: t?.x ?? 0,
        z: t?.z ?? 0,
      };
    }),
  ];

  entries.sort((a, b) => {
    const aDone = a.finished && a.finishTimeSec !== null;
    const bDone = b.finished && b.finishTimeSec !== null;
    if (aDone && bDone) {
      return (a.finishTimeSec as number) - (b.finishTimeSec as number);
    }
    if (aDone) return -1;
    if (bDone) return 1;

    const aInactive =
      a.raceStatus === 'disconnected' || a.raceStatus === 'retired';
    const bInactive =
      b.raceStatus === 'disconnected' || b.raceStatus === 'retired';
    if (aInactive !== bInactive) {
      return aInactive ? 1 : -1;
    }

    if (Math.abs(b.progressS - a.progressS) > 0.01) {
      return b.progressS - a.progressS;
    }
    return a.slotIndex - b.slotIndex;
  });

  const idx = entries.findIndex((e) => e.isLocal);
  return {
    standings: entries,
    localPosition: idx >= 0 ? idx + 1 : 1,
  };
}

export interface InterpolatedRemotePose {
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
}

function lerpShortestAngle(a: number, b: number, t: number): number {
  let diff = b - a;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

/**
 * Smoothly interpolates or briefly dead-reckons between two compact RTDB telemetry snapshots
 * so remote players move fluidly without snapping or stuttering.
 */
export function interpolateTelemetrySample(
  prev: CompactTelemetryPayload | null,
  curr: CompactTelemetryPayload,
  targetTimeMs: number
): InterpolatedRemotePose {
  if (!prev || curr.updatedAt <= prev.updatedAt) {
    const leadSec = Math.max(0, Math.min(0.16, (targetTimeMs - curr.updatedAt) / 1000));
    return {
      x: curr.x + curr.vx * leadSec,
      y: curr.y,
      z: curr.z + curr.vz * leadSec,
      yaw: curr.yaw,
      vx: curr.vx,
      vz: curr.vz,
      speed: curr.speed,
      steerAngle: curr.steerAngle,
      brake: curr.brake,
      nitroActive: curr.nitroActive,
    };
  }

  const spanMs = Math.max(16, curr.updatedAt - prev.updatedAt);
  if (targetTimeMs <= curr.updatedAt) {
    const t = Math.max(0, Math.min(1, (targetTimeMs - prev.updatedAt) / spanMs));
    return {
      x: prev.x + (curr.x - prev.x) * t,
      y: prev.y + (curr.y - prev.y) * t,
      z: prev.z + (curr.z - prev.z) * t,
      yaw: lerpShortestAngle(prev.yaw, curr.yaw, t),
      vx: prev.vx + (curr.vx - prev.vx) * t,
      vz: prev.vz + (curr.vz - prev.vz) * t,
      speed: prev.speed + (curr.speed - prev.speed) * t,
      steerAngle: prev.steerAngle + (curr.steerAngle - prev.steerAngle) * t,
      brake: curr.brake,
      nitroActive: curr.nitroActive,
    };
  }

  // Slight forward dead-reckoning capped at 160ms when awaiting the next network packet
  const extraSec = Math.max(0, Math.min(0.16, (targetTimeMs - curr.updatedAt) / 1000));
  return {
    x: curr.x + curr.vx * extraSec,
    y: curr.y,
    z: curr.z + curr.vz * extraSec,
    yaw: curr.yaw,
    vx: curr.vx,
    vz: curr.vz,
    speed: curr.speed,
    steerAngle: curr.steerAngle,
    brake: curr.brake,
    nitroActive: curr.nitroActive,
  };
}
