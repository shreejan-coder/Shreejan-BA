import {
  ATTACK_DEFAULT_ABILITY,
  ATTACK_DEFAULT_CAR_ID,
  ATTACK_RULES_VERSION,
  getSignatureAbilityForAttackCar,
  isValidAttackAbilityId,
  isValidAttackCarId,
  isValidAttackFormat,
  type AttackAbilityId,
  type AttackCarId,
  type AttackFormatId,
} from '../game/attackConfig';
import { isValidGlbCarId } from '../game/glbCarCatalog';
import type { PlayerRaceStatus } from '../game/multiplayerTypes';
import type {
  CarColorId,
  EventId,
  GlbCarId,
  NitroStage,
  SegmentId,
  TimeOfDayId,
} from '../game/types';
import {
  MP_DEFAULT_MAX_PLAYERS,
  MP_MAX_PLAYERS,
  MP_MIN_PLAYERS,
  type GameModeId,
  type RaceStandingsItem,
  type RoomPlayerSnapshot,
  type RoomSettings,
  type VehicleCustomization,
  type VehicleStatePacket,
  type WeatherModeId,
} from './types';

// Ambiguity-free alphabet (excludes O, 0, I, 1)
export const MP_ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const MP_ROOM_CODE_LENGTH = 6;

const VALID_EVENTS = new Set<EventId>([
  'ridge_road',
  'after_the_rain',
  'wind_valley',
  'katunje_ridge',
]);
const VALID_SEGMENTS = new Set<SegmentId>([
  'ridge_road',
  'after_the_rain',
  'wind_valley',
  'katunje_ridge',
  'connector_south',
  'connector_north',
]);
const VALID_COLORS = new Set<CarColorId>([
  'crimson',
  'blue',
  'saffron',
  'emerald',
  'glacier',
  'graphite',
]);
const VALID_TIMES = new Set<TimeOfDayId>([
  'auto',
  'morning',
  'afternoon',
  'golden_hour',
  'night',
]);
const VALID_WEATHERS = new Set<WeatherModeId>(['clear', 'mist', 'rain', 'snow', 'random']);
const VALID_MODES = new Set<GameModeId>(['free_roam', 'stage_race', 'attack']);
const VALID_RACE_STATUS = new Set<PlayerRaceStatus>([
  'grid',
  'racing',
  'finished',
  'retired',
  'disconnected',
]);

export function sanitizeAttackFormat(
  raw: unknown,
  fallback: AttackFormatId = 'race'
): AttackFormatId {
  return isValidAttackFormat(raw) ? raw : fallback;
}

export function sanitizeAttackAbility(
  raw: unknown,
  fallback: AttackAbilityId = ATTACK_DEFAULT_ABILITY
): AttackAbilityId {
  return isValidAttackAbilityId(raw) ? raw : fallback;
}

export function sanitizeAttackCarId(raw: unknown): AttackCarId | undefined {
  return isValidAttackCarId(raw) ? raw : undefined;
}

/**
 * Derives the authoritative Attack vehicle + signature ability loadout.
 * When `attackCarId` is provided (or in Attack mode with default car),
 * `selectedAbility` is always derived from the vehicle's signature ability.
 */
export function resolveAttackLoadout(
  rawAttackCarId: unknown,
  rawSelectedAbility?: unknown
): { attackCarId: AttackCarId; selectedAbility: AttackAbilityId } {
  const cleanCarId = sanitizeAttackCarId(rawAttackCarId);
  if (cleanCarId) {
    return {
      attackCarId: cleanCarId,
      selectedAbility: getSignatureAbilityForAttackCar(cleanCarId),
    };
  }
  const cleanAbility = isValidAttackAbilityId(rawSelectedAbility)
    ? rawSelectedAbility
    : null;
  if (cleanAbility) {
    const matchedCarId = (
      [
        'attack_hornet',
        'attack_redline',
        'attack_manta',
        'attack_icebreaker',
        'attack_ridgeback',
        'attack_thunderbolt',
        'attack_jackal',
      ] as const
    ).find((cid) => getSignatureAbilityForAttackCar(cid) === cleanAbility);
    if (matchedCarId) {
      return {
        attackCarId: matchedCarId,
        selectedAbility: cleanAbility,
      };
    }
  }
  return {
    attackCarId: ATTACK_DEFAULT_CAR_ID,
    selectedAbility: ATTACK_DEFAULT_ABILITY,
  };
}

export function isAttackFreeRoam(
  settings: Pick<RoomSettings, 'gameMode' | 'attackFormat'> | null | undefined
): boolean {
  return settings?.gameMode === 'attack' && settings?.attackFormat === 'free_roam';
}

export function isAttackRace(
  settings: Pick<RoomSettings, 'gameMode' | 'attackFormat'> | null | undefined
): boolean {
  return settings?.gameMode === 'attack' && settings?.attackFormat !== 'free_roam';
}

export function isDropInMode(
  settings: Pick<RoomSettings, 'gameMode' | 'attackFormat'> | null | undefined
): boolean {
  return settings?.gameMode === 'free_roam' || isAttackFreeRoam(settings);
}

export function isRaceStyleMode(
  settings: Pick<RoomSettings, 'gameMode' | 'attackFormat'> | null | undefined
): boolean {
  return settings?.gameMode === 'stage_race' || isAttackRace(settings);
}

export function generateMpRoomCode(rng: () => number = Math.random): string {
  let code = '';
  for (let i = 0; i < MP_ROOM_CODE_LENGTH; i++) {
    const r = Math.max(0, Math.min(0.999999, rng()));
    const idx = Math.floor(r * MP_ROOM_CODE_ALPHABET.length);
    code += MP_ROOM_CODE_ALPHABET[idx];
  }
  return code;
}

export function normalizeMpRoomCode(raw: string): string {
  return String(raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, MP_ROOM_CODE_LENGTH);
}

export function validateMpRoomCode(raw: string): {
  valid: boolean;
  code: string;
  error: string | null;
} {
  const cleaned = String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[\s\-]/g, '');
  if (!cleaned) {
    return { valid: false, code: '', error: 'Enter a 6-character room code.' };
  }
  if (cleaned.length !== MP_ROOM_CODE_LENGTH) {
    return {
      valid: false,
      code: cleaned,
      error: `Room code must be ${MP_ROOM_CODE_LENGTH} characters.`,
    };
  }
  for (const ch of cleaned) {
    if (!MP_ROOM_CODE_ALPHABET.includes(ch)) {
      return {
        valid: false,
        code: cleaned,
        error: `Character "${ch}" is invalid. Codes omit O, 0, I, and 1.`,
      };
    }
  }
  return { valid: true, code: cleaned, error: null };
}

export function sanitizeDisplayName(raw: string | null | undefined, fallback = 'Driver'): string {
  const stripped = String(raw ?? '')
    .replace(/[\u0000-\u001F\u007F<>]/g, '')
    .trim()
    .slice(0, 18);
  return stripped.length >= 2 ? stripped : fallback;
}

export function sanitizeRoomName(raw: string | null | undefined, hostName = 'Driver'): string {
  const stripped = String(raw ?? '')
    .replace(/[\u0000-\u001F\u007F<>]/g, '')
    .trim()
    .slice(0, 32);
  if (stripped.length >= 2) return stripped;
  return `${hostName.slice(0, 14)}'s Drift Room`;
}

export function sanitizePlateCode(raw: string | null | undefined, fallback = 'B MP 0101'): string {
  const stripped = String(raw ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9 ]/g, '')
    .trim()
    .slice(0, 12);
  return stripped.length >= 2 ? stripped : fallback;
}

export function sanitizeCustomization(
  raw: Partial<VehicleCustomization> | null | undefined,
  slotIndex = 0
): VehicleCustomization {
  const carId: GlbCarId =
    raw?.carId && isValidGlbCarId(raw.carId) ? raw.carId : 'car_1';
  const colorId: CarColorId =
    raw?.colorId && VALID_COLORS.has(raw.colorId) ? raw.colorId : 'crimson';
  const plateCode = sanitizePlateCode(
    raw?.plateCode,
    `B MP ${String(slotIndex + 101).padStart(4, '0')}`
  );
  return { carId, colorId, plateCode };
}

export function clampMaxPlayers(raw: number | undefined): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return MP_DEFAULT_MAX_PLAYERS;
  return Math.max(MP_MIN_PLAYERS, Math.min(MP_MAX_PLAYERS, Math.round(n)));
}

export function sanitizeRoomSettings(
  raw: Partial<RoomSettings> | null | undefined,
  hostName = 'Driver',
  base?: RoomSettings
): RoomSettings {
  const defaults: RoomSettings = base ?? {
    roomName: `${hostName.slice(0, 14)}'s Drift Room`,
    isPublic: true,
    maxPlayers: MP_DEFAULT_MAX_PLAYERS,
    gameMode: 'free_roam',
    mapId: 'ridge_road',
    timeOfDay: 'auto',
    weather: 'random',
    collisionsEnabled: false,
    trafficEnabled: false,
  };

  const nextGameMode: GameModeId =
    raw?.gameMode && VALID_MODES.has(raw.gameMode)
      ? raw.gameMode
      : defaults.gameMode;
  const nextAttackFormat: AttackFormatId | undefined =
    nextGameMode === 'attack'
      ? sanitizeAttackFormat(raw?.attackFormat, defaults.attackFormat ?? 'race')
      : undefined;
  const nextAttackRulesVersion: number | undefined =
    nextGameMode === 'attack'
      ? typeof raw?.attackRulesVersion === 'number' && Number.isFinite(raw.attackRulesVersion)
        ? Math.max(1, Math.floor(raw.attackRulesVersion))
        : defaults.attackRulesVersion ?? ATTACK_RULES_VERSION
      : undefined;

  return {
    roomName:
      raw?.roomName !== undefined
        ? sanitizeRoomName(raw.roomName, hostName)
        : defaults.roomName,
    isPublic:
      typeof raw?.isPublic === 'boolean' ? raw.isPublic : defaults.isPublic,
    maxPlayers:
      raw?.maxPlayers !== undefined
        ? clampMaxPlayers(raw.maxPlayers)
        : defaults.maxPlayers,
    gameMode: nextGameMode,
    ...(nextAttackFormat !== undefined ? { attackFormat: nextAttackFormat } : {}),
    ...(nextAttackRulesVersion !== undefined
      ? { attackRulesVersion: nextAttackRulesVersion }
      : {}),
    mapId:
      raw?.mapId && VALID_EVENTS.has(raw.mapId) ? raw.mapId : defaults.mapId,
    timeOfDay:
      raw?.timeOfDay && VALID_TIMES.has(raw.timeOfDay)
        ? raw.timeOfDay
        : defaults.timeOfDay,
    weather:
      raw?.weather && VALID_WEATHERS.has(raw.weather)
        ? raw.weather
        : defaults.weather,
    // Attack always uses ghost cars (weapon hits remain active)
    collisionsEnabled:
      nextGameMode === 'attack'
        ? false
        : typeof raw?.collisionsEnabled === 'boolean'
          ? raw.collisionsEnabled
          : defaults.collisionsEnabled,
    // AI traffic is intentionally disabled in multiplayer for clean player sync
    trafficEnabled: false,
  };
}

function isFiniteNum(v: unknown, min: number, max: number): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
}

export function parseVehicleStatePacket(
  raw: unknown,
  playerId: string,
  serverTimeMs: number
): VehicleStatePacket | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;

  if (
    !isFiniteNum(r.seq, 0, Number.MAX_SAFE_INTEGER) ||
    !isFiniteNum(r.clientTimeMs, 0, Number.MAX_SAFE_INTEGER) ||
    !isFiniteNum(r.x, -50_000, 50_000) ||
    !isFiniteNum(r.y, -2_000, 10_000) ||
    !isFiniteNum(r.z, -50_000, 50_000) ||
    !isFiniteNum(r.vx, -200, 200) ||
    !isFiniteNum(r.vy, -200, 200) ||
    !isFiniteNum(r.vz, -200, 200) ||
    !isFiniteNum(r.yaw, -100, 100) ||
    !isFiniteNum(r.speed, 0, 200)
  ) {
    return null;
  }

  const segmentId =
    typeof r.segmentId === 'string' && VALID_SEGMENTS.has(r.segmentId as SegmentId)
      ? (r.segmentId as SegmentId)
      : 'ridge_road';

  const nitroStageNum = Number(r.nitroStage);
  const nitroStage: NitroStage =
    nitroStageNum === 1 || nitroStageNum === 2 || nitroStageNum === 3
      ? nitroStageNum
      : 0;

  const raceStatus: PlayerRaceStatus =
    typeof r.raceStatus === 'string' &&
    VALID_RACE_STATUS.has(r.raceStatus as PlayerRaceStatus)
      ? (r.raceStatus as PlayerRaceStatus)
      : 'racing';

  const finishTimeSec =
    typeof r.finishTimeSec === 'number' &&
    Number.isFinite(r.finishTimeSec) &&
    r.finishTimeSec > 0 &&
    r.finishTimeSec < 86_400
      ? r.finishTimeSec
      : null;

  return {
    playerId,
    seq: Math.floor(r.seq),
    clientTimeMs: r.clientTimeMs,
    serverTimeMs,
    x: r.x,
    y: r.y,
    z: r.z,
    vx: r.vx,
    vy: r.vy,
    vz: r.vz,
    yaw: r.yaw,
    pitch: isFiniteNum(r.pitch, -1.5, 1.5) ? r.pitch : 0,
    roll: isFiniteNum(r.roll, -1.5, 1.5) ? r.roll : 0,
    steerAngle: isFiniteNum(r.steerAngle, -1.5, 1.5) ? r.steerAngle : 0,
    speed: r.speed,
    wheelSpin: isFiniteNum(r.wheelSpin, -1e9, 1e9) ? r.wheelSpin : 0,
    gear: isFiniteNum(r.gear, 0, 8) ? Math.round(r.gear) : 1,
    rpm: isFiniteNum(r.rpm, 0, 12_000) ? Math.round(r.rpm) : 1000,
    drifting: Boolean(r.drifting),
    driftScore: isFiniteNum(r.driftScore, 0, 10_000_000) ? Math.round(r.driftScore) : 0,
    braking: Boolean(r.braking),
    reversing: Boolean(r.reversing),
    headlightsOn: Boolean(r.headlightsOn),
    nitroActive: Boolean(r.nitroActive),
    nitroStage,
    segmentId,
    currentS: isFiniteNum(r.currentS, -500, 100_000) ? r.currentS : 0,
    checkpointIndex: isFiniteNum(r.checkpointIndex, 0, 100) ? Math.floor(r.checkpointIndex) : 0,
    finished: Boolean(r.finished),
    finishTimeSec,
    raceStatus,
    wasRecovery: Boolean(r.wasRecovery),
  };
}

export function computeRaceStandings(
  players: readonly RoomPlayerSnapshot[],
  latestStates: ReadonlyMap<string, VehicleStatePacket>
): RaceStandingsItem[] {
  const rows: RaceStandingsItem[] = players.map((p) => {
    const st = latestStates.get(p.playerId);
    const finished = Boolean(p.raceStatus === 'finished' || (st?.finished && st.finishTimeSec !== null));
    const finishTimeSec = p.finishTimeSec ?? st?.finishTimeSec ?? null;
    const raceStatus: PlayerRaceStatus = finished
      ? 'finished'
      : !p.connected || p.raceStatus === 'disconnected'
        ? 'disconnected'
        : p.raceStatus === 'retired'
          ? 'retired'
          : st?.raceStatus ?? p.raceStatus;

    return {
      playerId: p.playerId,
      displayName: p.displayName,
      carId: p.customization.carId,
      colorId: p.customization.colorId,
      slotIndex: p.slotIndex,
      position: 1,
      progressS: st?.currentS ?? 0,
      finished,
      finishTimeSec,
      raceStatus,
      connected: p.connected,
      speedKmh: Math.round((st?.speed ?? 0) * 3.6),
    };
  });

  rows.sort((a, b) => {
    const aDone = a.finished && a.finishTimeSec !== null;
    const bDone = b.finished && b.finishTimeSec !== null;
    if (aDone && bDone) return (a.finishTimeSec as number) - (b.finishTimeSec as number);
    if (aDone) return -1;
    if (bDone) return 1;

    const aInactive = a.raceStatus === 'disconnected' || a.raceStatus === 'retired';
    const bInactive = b.raceStatus === 'disconnected' || b.raceStatus === 'retired';
    if (aInactive !== bInactive) return aInactive ? 1 : -1;

    if (Math.abs(b.progressS - a.progressS) > 0.05) {
      return b.progressS - a.progressS;
    }
    return a.slotIndex - b.slotIndex;
  });

  return rows.map((row, idx) => ({
    ...row,
    position: idx + 1,
  }));
}

export function areAllConnectedPlayersLoadedReady(
  players: readonly Pick<RoomPlayerSnapshot, 'connected' | 'loadState'>[]
): boolean {
  const connected = players.filter((p) => p.connected);
  if (connected.length === 0) return false;
  return connected.every((p) => p.loadState === 'ready');
}

export function computeMultiplayerLoadSummary(
  players: readonly Pick<RoomPlayerSnapshot, 'connected' | 'loadState' | 'loadPct'>[]
): { readyCount: number; totalConnected: number; allReady: boolean } {
  const connected = players.filter((p) => p.connected);
  const readyCount = connected.filter((p) => p.loadState === 'ready').length;
  return {
    readyCount,
    totalConnected: connected.length,
    allReady: connected.length > 0 && readyCount === connected.length,
  };
}

