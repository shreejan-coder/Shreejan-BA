import {
  get,
  onValue,
  ref,
  runTransaction,
  serverTimestamp,
  update,
  type Database,
  type Unsubscribe,
} from 'firebase/database';
import { getFirebaseRtdb } from '../firebase/client';
import {
  applyStageCompletion,
  CAREER_STORAGE_KEY,
  createDefaultCareerState,
  loadCareerState,
} from './career';
import { loadUserCloudCareer as loadLegacyFirestoreCareer } from './careerSync';
import { GLB_CAR_SPEC_BY_ID, isValidGlbCarId } from './glbCarCatalog';
import { PROGRESSION_CONFIG } from './progressionConfig';
import type {
  BotDifficulty,
  BotStandingsEntry,
  CameraViewId,
  CarColorId,
  CarModelId,
  CareerState,
  EventId,
  FinishSummary,
  GlbCarId,
  RaceResultRecord,
  TimeOfDayId,
  UpgradeId,
} from './types';

export const PLAYER_SCHEMA_VERSION = 1;
export const GUEST_CAREER_STORAGE_KEY = 'danda_rally_guest_career_v1';
const ACCOUNT_CACHE_PREFIX = 'danda_rally_career_uid_';
const ACCOUNT_PENDING_PREFIX = 'danda_rally_pending_uid_';
const MAX_COINS = 10_000_000;
const MAX_RACE_RESULTS = 30;
const MAX_AWARDED_RUN_KEYS = 80;

const VALID_EVENTS: EventId[] = ['ridge_road', 'after_the_rain', 'wind_valley'];
const VALID_DIFFS: BotDifficulty[] = ['easy', 'medium', 'hard'];
const VALID_UPGRADES: UpgradeId[] = ['gravel_tires', 'shorter_gearing'];
const VALID_COLORS: CarColorId[] = [
  'crimson',
  'blue',
  'saffron',
  'emerald',
  'glacier',
  'graphite',
];
const VALID_MODELS: CarModelId[] = [
  'hatchback',
  'ae86',
  'hakosuka',
  'evo_rally',
  'muscle_blower',
  'gt_widebody',
];
const VALID_TIMES: TimeOfDayId[] = [
  'auto',
  'morning',
  'afternoon',
  'golden_hour',
  'night',
];
const VALID_CAMERAS: CameraViewId[] = ['chase', 'bird', 'close'];

export type CloudSaveStatusKind =
  | 'idle'
  | 'loading'
  | 'saving'
  | 'saved'
  | 'offline_pending'
  | 'error';

export type CloudErrorKind =
  | 'permission_denied'
  | 'network_error'
  | 'unconfigured'
  | 'unknown';

export interface RtdbPlayerRecord {
  profile: {
    displayName: string;
    email?: string;
    photoUrl?: string;
    createdAt: number;
    lastLogin: number;
  };
  economy: {
    coins: number;
    totalCoinsEarned: number;
  };
  garage: {
    ownedCars: Record<string, true>;
    selectedCar: GlbCarId;
    selectedColor: CarColorId;
    selectedCarModel: CarModelId;
    upgrades: {
      unlocked?: Record<string, true>;
      selected?: UpgradeId | null;
    };
  };
  progress: {
    unlockedMaps: Record<string, true>;
    completedMaps?: Record<string, true>;
    wonMaps?: Record<string, true>;
    selectedMap: EventId;
    currentDifficulty: BotDifficulty;
    championshipProgress?: {
      completedByDifficulty?: Record<string, Record<string, true>>;
      championshipsWon?: Record<string, true>;
    };
    bestRaceTimes?: Record<string, number>;
    raceResults?: RaceResultRecord[];
    awardedRunIds?: Record<string, true>;
    totalWins: number;
    totalRaces: number;
    firstRunCompleted: boolean;
  };
  settings: {
    muted: boolean;
    effectsVolume: number;
    timeOfDay: TimeOfDayId;
    cameraMode: CameraViewId;
  };
  metadata: {
    schemaVersion: number;
    lastSaved: number;
    guestMigrated: boolean;
    migratedFromLegacy?: boolean;
  };
}

export interface PlayerCloudMetadata {
  createdAt: number;
  lastSaved: number;
  totalCoinsEarned: number;
  totalWins: number;
  totalRaces: number;
  guestMigrated: boolean;
  schemaVersion: number;
}

export type LoadPlayerProfileResult =
  | {
      status: 'found';
      career: CareerState;
      meta: PlayerCloudMetadata;
      raw: RtdbPlayerRecord;
    }
  | {
      status: 'missing';
      legacyFirestoreCareer: CareerState | null;
      legacyFirestoreCreatedAt: number | null;
    }
  | {
      status: 'error';
      kind: CloudErrorKind;
      message: string;
      error: unknown;
    };

export interface AtomicPurchaseResult {
  ok: boolean;
  reason:
    | 'purchased'
    | 'already_owned'
    | 'insufficient_coins'
    | 'invalid_car'
    | 'not_authenticated'
    | 'offline'
    | 'permission_denied'
    | 'network_error';
  shortfall: number;
  career: CareerState | null;
  lastSaved?: number;
  message: string;
}

export interface AtomicRaceRewardResult {
  ok: boolean;
  alreadyAwarded: boolean;
  career: CareerState | null;
  summary: FinishSummary | null;
  lastSaved?: number;
  errorKind?: CloudErrorKind;
  message?: string;
}

export function sanitizeRtdbKey(raw: string): string {
  const cleaned = raw.replace(/[.#$/[\]\s]/g, '_').slice(0, 120);
  return cleaned.length > 0 ? cleaned : 'unknown';
}

export function getAccountCacheKey(uid: string): string {
  return `${ACCOUNT_CACHE_PREFIX}${sanitizeRtdbKey(uid)}_v1`;
}

export function getAccountPendingKey(uid: string): string {
  return `${ACCOUNT_PENDING_PREFIX}${sanitizeRtdbKey(uid)}_v1`;
}

export function loadGuestCareerLocal(
  storage?: Pick<Storage, 'getItem'>
): CareerState {
  const target =
    storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!target) return createDefaultCareerState();
  try {
    const guestRaw = target.getItem(GUEST_CAREER_STORAGE_KEY);
    if (guestRaw) {
      return loadCareerState({ getItem: () => guestRaw });
    }
    // Read-only fallback from legacy single-key storage without deleting it
    const legacyRaw = target.getItem(CAREER_STORAGE_KEY);
    if (legacyRaw) {
      return loadCareerState({ getItem: () => legacyRaw });
    }
  } catch {
    // Ignore storage read errors
  }
  return createDefaultCareerState();
}

export function saveGuestCareerLocal(
  career: CareerState,
  storage?: Pick<Storage, 'setItem'>
): void {
  const target =
    storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!target) return;
  try {
    target.setItem(GUEST_CAREER_STORAGE_KEY, JSON.stringify(career));
  } catch {
    // Ignore quota errors
  }
}

export function clearGuestCareerLocal(
  storage?: Pick<Storage, 'removeItem'>
): void {
  const target =
    storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!target) return;
  try {
    target.removeItem(GUEST_CAREER_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function saveAccountCareerCache(
  uid: string,
  career: CareerState,
  lastSaved: number,
  storage?: Pick<Storage, 'setItem'>
): void {
  const target =
    storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!target || !uid) return;
  try {
    target.setItem(
      getAccountCacheKey(uid),
      JSON.stringify({ uid, lastSaved, career })
    );
  } catch {
    // Ignore quota errors
  }
}

export function clearAccountCareerCache(
  uid: string,
  storage?: Pick<Storage, 'removeItem'>
): void {
  const target =
    storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!target || !uid) return;
  try {
    target.removeItem(getAccountCacheKey(uid));
    target.removeItem(getAccountPendingKey(uid));
  } catch {
    // Ignore storage errors
  }
}

export function classifyCloudError(err: unknown): {
  kind: CloudErrorKind;
  message: string;
} {
  const raw = err instanceof Error ? err.message : String(err ?? '');
  const lower = raw.toLowerCase();
  if (
    lower.includes('permission_denied') ||
    lower.includes('permission denied') ||
    lower.includes('unauthorized')
  ) {
    return {
      kind: 'permission_denied',
      message:
        'Cloud save permission denied. Confirm your Firebase Realtime Database rules include player profile access under /players/$uid.',
    };
  }
  if (
    lower.includes('offline') ||
    lower.includes('network') ||
    lower.includes('disconnected') ||
    lower.includes('unavailable') ||
    lower.includes('timeout')
  ) {
    return {
      kind: 'network_error',
      message:
        'Unable to reach your cloud save right now. Check your internet connection and retry.',
    };
  }
  if (lower.includes('not configured')) {
    return {
      kind: 'unconfigured',
      message: 'Firebase Realtime Database is not configured.',
    };
  }
  return {
    kind: 'unknown',
    message: 'Could not sync your cloud save right now. Please retry.',
  };
}

function arrayToTrueMap(items: readonly string[]): Record<string, true> {
  const out: Record<string, true> = {};
  for (const item of items) {
    if (typeof item === 'string' && item.length > 0) {
      out[sanitizeRtdbKey(item)] = true;
    }
  }
  return out;
}

function trueMapKeys<T extends string>(
  raw: unknown,
  validator: (k: string) => k is T
): T[] {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return [];
  const keys: T[] = [];
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (v === true && validator(k)) {
      keys.push(k);
    }
  }
  return keys;
}

function computeTotalCoinsEarnedFromCareer(
  career: CareerState,
  existingTotal?: number
): number {
  let fromResults = 0;
  for (const r of career.raceResults) {
    if (Number.isFinite(r.coinsAwarded) && r.coinsAwarded > 0) {
      fromResults += Math.floor(r.coinsAwarded);
    }
  }
  const spentOnCars = career.ownedCars.reduce(
    (sum, id) => sum + (GLB_CAR_SPEC_BY_ID[id]?.price ?? 0),
    0
  );
  const inferred = Math.max(
    career.coins + spentOnCars,
    PROGRESSION_CONFIG.startingCoins + fromResults
  );
  return Math.max(
    0,
    Math.min(MAX_COINS, Math.floor(Math.max(existingTotal ?? 0, inferred)))
  );
}

function computeTotalWinsAndRaces(
  career: CareerState,
  existingWins?: number,
  existingRaces?: number
): { totalWins: number; totalRaces: number } {
  const raceCount = career.raceResults.length;
  const winCount = career.raceResults.filter((r) => r.wonRace).length;
  return {
    totalRaces: Math.max(existingRaces ?? 0, raceCount),
    totalWins: Math.max(existingWins ?? 0, winCount, career.wonEvents.length),
  };
}

export function careerToRtdbRecord(
  career: CareerState,
  params: {
    displayName: string;
    email?: string | null;
    photoUrl?: string | null;
    createdAt: number;
    lastLogin: number;
    lastSaved: number;
    guestMigrated: boolean;
    migratedFromLegacy?: boolean;
    existingTotalCoinsEarned?: number;
    existingTotalWins?: number;
    existingTotalRaces?: number;
  }
): RtdbPlayerRecord {
  const ownedList = Array.from(
    new Set<GlbCarId>([PROGRESSION_CONFIG.starterCarId, ...career.ownedCars])
  ).filter((c) => isValidGlbCarId(c));
  const selectedCar: GlbCarId = ownedList.includes(career.selectedGlbCar)
    ? career.selectedGlbCar
    : PROGRESSION_CONFIG.starterCarId;

  const unlockedMapList = Array.from(
    new Set<EventId>([PROGRESSION_CONFIG.starterEventId, ...career.unlockedEvents])
  ).filter((e): e is EventId => VALID_EVENTS.includes(e));
  const selectedMap: EventId = unlockedMapList.includes(career.selectedEvent)
    ? career.selectedEvent
    : PROGRESSION_CONFIG.starterEventId;

  const unlockedUpgrades = Array.from(
    new Set<UpgradeId>(career.unlockedUpgrades)
  ).filter((u) => VALID_UPGRADES.includes(u));
  const selectedUpgrade: UpgradeId | null =
    career.selectedUpgrade && unlockedUpgrades.includes(career.selectedUpgrade)
      ? career.selectedUpgrade
      : null;

  const completedByDifficulty: Record<string, Record<string, true>> = {};
  for (const diff of VALID_DIFFS) {
    const arr = career.completedByDifficulty?.[diff];
    if (Array.isArray(arr) && arr.length > 0) {
      const validArr = arr.filter((e) => VALID_EVENTS.includes(e));
      if (validArr.length > 0) {
        completedByDifficulty[diff] = arrayToTrueMap(validArr);
      }
    }
  }

  const bestRaceTimes: Record<string, number> = {};
  for (const ev of VALID_EVENTS) {
    const t = career.bestTimes[ev];
    if (typeof t === 'number' && Number.isFinite(t) && t > 0 && t < 36000) {
      bestRaceTimes[ev] = Math.round(t * 1000) / 1000;
    }
  }

  const raceResults = career.raceResults.slice(-MAX_RACE_RESULTS).map((r) => ({
    ...r,
    runId: sanitizeRtdbKey(r.runId),
  }));
  const awardedRunIds = arrayToTrueMap(
    career.awardedRunIds.slice(-MAX_AWARDED_RUN_KEYS)
  );
  const { totalWins, totalRaces } = computeTotalWinsAndRaces(
    career,
    params.existingTotalWins,
    params.existingTotalRaces
  );

  const profile: RtdbPlayerRecord['profile'] = {
    displayName: (params.displayName || 'Driver').trim().slice(0, 80) || 'Driver',
    createdAt: Number.isFinite(params.createdAt) ? params.createdAt : Date.now(),
    lastLogin: Number.isFinite(params.lastLogin) ? params.lastLogin : Date.now(),
  };
  if (params.email) profile.email = params.email.slice(0, 160);
  if (params.photoUrl) profile.photoUrl = params.photoUrl.slice(0, 512);

  return {
    profile,
    economy: {
      coins: Math.max(0, Math.min(MAX_COINS, Math.floor(career.coins))),
      totalCoinsEarned: computeTotalCoinsEarnedFromCareer(
        career,
        params.existingTotalCoinsEarned
      ),
    },
    garage: {
      ownedCars: arrayToTrueMap(ownedList),
      selectedCar,
      selectedColor: VALID_COLORS.includes(career.selectedColor)
        ? career.selectedColor
        : 'crimson',
      selectedCarModel: VALID_MODELS.includes(career.selectedCarModel)
        ? career.selectedCarModel
        : 'hatchback',
      upgrades: {
        unlocked: arrayToTrueMap(unlockedUpgrades),
        selected: selectedUpgrade,
      },
    },
    progress: {
      unlockedMaps: arrayToTrueMap(unlockedMapList),
      completedMaps: arrayToTrueMap(
        career.completedEvents.filter((e) => VALID_EVENTS.includes(e))
      ),
      wonMaps: arrayToTrueMap(
        career.wonEvents.filter((e) => VALID_EVENTS.includes(e))
      ),
      selectedMap,
      currentDifficulty: VALID_DIFFS.includes(career.botDifficulty)
        ? career.botDifficulty
        : 'medium',
      championshipProgress: {
        completedByDifficulty,
        championshipsWon: arrayToTrueMap(
          (career.championshipsWon ?? []).filter((d) => VALID_DIFFS.includes(d))
        ),
      },
      bestRaceTimes,
      raceResults,
      awardedRunIds,
      totalWins,
      totalRaces,
      firstRunCompleted: Boolean(career.firstRunCompleted),
    },
    settings: {
      muted: Boolean(career.muted),
      effectsVolume: Math.max(
        0,
        Math.min(1, Number.isFinite(career.effectsVolume) ? career.effectsVolume : 0.75)
      ),
      timeOfDay: VALID_TIMES.includes(career.timeOfDay) ? career.timeOfDay : 'auto',
      cameraMode: VALID_CAMERAS.includes(career.cameraMode)
        ? career.cameraMode
        : 'chase',
    },
    metadata: {
      schemaVersion: PLAYER_SCHEMA_VERSION,
      lastSaved: Number.isFinite(params.lastSaved) ? params.lastSaved : Date.now(),
      guestMigrated: Boolean(params.guestMigrated),
      ...(params.migratedFromLegacy ? { migratedFromLegacy: true } : {}),
    },
  };
}

export function rtdbRecordToCareer(rawInput: unknown): {
  career: CareerState;
  meta: PlayerCloudMetadata;
} {
  const defaults = createDefaultCareerState();
  if (!rawInput || typeof rawInput !== 'object' || Array.isArray(rawInput)) {
    return {
      career: defaults,
      meta: {
        createdAt: 0,
        lastSaved: 0,
        totalCoinsEarned: PROGRESSION_CONFIG.startingCoins,
        totalWins: 0,
        totalRaces: 0,
        guestMigrated: false,
        schemaVersion: PLAYER_SCHEMA_VERSION,
      },
    };
  }

  const raw = rawInput as Partial<RtdbPlayerRecord>;
  const economy = raw.economy ?? ({} as RtdbPlayerRecord['economy']);
  const garage = raw.garage ?? ({} as RtdbPlayerRecord['garage']);
  const progress = raw.progress ?? ({} as RtdbPlayerRecord['progress']);
  const settings = raw.settings ?? ({} as RtdbPlayerRecord['settings']);
  const metadata = raw.metadata ?? ({} as RtdbPlayerRecord['metadata']);
  const profile = raw.profile ?? ({} as RtdbPlayerRecord['profile']);

  const coins =
    typeof economy.coins === 'number' && Number.isFinite(economy.coins) && economy.coins >= 0
      ? Math.min(MAX_COINS, Math.floor(economy.coins))
      : defaults.coins;

  const ownedCars = Array.from(
    new Set<GlbCarId>([
      PROGRESSION_CONFIG.starterCarId,
      ...trueMapKeys(garage.ownedCars, isValidGlbCarId),
    ])
  );
  const selectedGlbCar: GlbCarId =
    isValidGlbCarId(garage.selectedCar) && ownedCars.includes(garage.selectedCar)
      ? garage.selectedCar
      : PROGRESSION_CONFIG.starterCarId;

  const isEventId = (k: string): k is EventId => VALID_EVENTS.includes(k as EventId);
  const isDiffId = (k: string): k is BotDifficulty =>
    VALID_DIFFS.includes(k as BotDifficulty);
  const isUpgradeId = (k: string): k is UpgradeId =>
    VALID_UPGRADES.includes(k as UpgradeId);

  const unlockedEvents = Array.from(
    new Set<EventId>([
      PROGRESSION_CONFIG.starterEventId,
      ...trueMapKeys(progress.unlockedMaps, isEventId),
    ])
  );
  const completedEvents = trueMapKeys(progress.completedMaps, isEventId);
  const wonEvents = trueMapKeys(progress.wonMaps, isEventId);
  const selectedEvent: EventId =
    progress.selectedMap && unlockedEvents.includes(progress.selectedMap)
      ? progress.selectedMap
      : PROGRESSION_CONFIG.starterEventId;

  const unlockedUpgrades = trueMapKeys(garage.upgrades?.unlocked, isUpgradeId);
  const selectedUpgrade: UpgradeId | null =
    garage.upgrades?.selected && unlockedUpgrades.includes(garage.upgrades.selected)
      ? garage.upgrades.selected
      : null;

  const bestTimes: Partial<Record<EventId, number>> = {};
  if (progress.bestRaceTimes && typeof progress.bestRaceTimes === 'object') {
    for (const ev of VALID_EVENTS) {
      const val = progress.bestRaceTimes[ev];
      if (typeof val === 'number' && Number.isFinite(val) && val > 0 && val < 36000) {
        bestTimes[ev] = val;
      }
    }
  }

  const raceResults: RaceResultRecord[] = Array.isArray(progress.raceResults)
    ? progress.raceResults
        .filter(
          (r): r is RaceResultRecord =>
            Boolean(r) &&
            typeof r === 'object' &&
            typeof r.runId === 'string' &&
            VALID_EVENTS.includes(r.eventId) &&
            typeof r.stageTime === 'number' &&
            Number.isFinite(r.stageTime) &&
            r.stageTime > 0
        )
        .slice(-MAX_RACE_RESULTS)
    : [];

  const awardedRunIds =
    progress.awardedRunIds && typeof progress.awardedRunIds === 'object'
      ? Object.entries(progress.awardedRunIds)
          .filter(([, v]) => v === true)
          .map(([k]) => k)
          .slice(-MAX_AWARDED_RUN_KEYS)
      : [];

  const completedByDifficulty: Partial<Record<BotDifficulty, EventId[]>> = {};
  const rawByDiff = progress.championshipProgress?.completedByDifficulty;
  if (rawByDiff && typeof rawByDiff === 'object') {
    for (const diff of VALID_DIFFS) {
      const list = trueMapKeys(rawByDiff[diff], isEventId);
      if (list.length > 0) completedByDifficulty[diff] = list;
    }
  }

  const championshipsWon = trueMapKeys(
    progress.championshipProgress?.championshipsWon,
    isDiffId
  );

  const career: CareerState = {
    coins,
    ownedCars,
    wonEvents,
    unlockedEvents,
    completedEvents,
    bestTimes,
    raceResults,
    awardedRunIds,
    selectedEvent,
    selectedUpgrade,
    unlockedUpgrades,
    firstRunCompleted: Boolean(progress.firstRunCompleted),
    muted: Boolean(settings.muted),
    effectsVolume:
      typeof settings.effectsVolume === 'number' && Number.isFinite(settings.effectsVolume)
        ? Math.max(0, Math.min(1, settings.effectsVolume))
        : defaults.effectsVolume,
    botDifficulty: VALID_DIFFS.includes(progress.currentDifficulty)
      ? progress.currentDifficulty
      : defaults.botDifficulty,
    timeOfDay: VALID_TIMES.includes(settings.timeOfDay)
      ? settings.timeOfDay
      : defaults.timeOfDay,
    cameraMode: VALID_CAMERAS.includes(settings.cameraMode)
      ? settings.cameraMode
      : defaults.cameraMode,
    selectedColor: VALID_COLORS.includes(garage.selectedColor)
      ? garage.selectedColor
      : defaults.selectedColor,
    selectedCarModel: VALID_MODELS.includes(garage.selectedCarModel)
      ? garage.selectedCarModel
      : defaults.selectedCarModel,
    selectedGlbCar,
    completedByDifficulty,
    championshipsWon,
  };

  const meta: PlayerCloudMetadata = {
    createdAt:
      typeof profile.createdAt === 'number' && Number.isFinite(profile.createdAt)
        ? profile.createdAt
        : 0,
    lastSaved:
      typeof metadata.lastSaved === 'number' && Number.isFinite(metadata.lastSaved)
        ? metadata.lastSaved
        : 0,
    totalCoinsEarned:
      typeof economy.totalCoinsEarned === 'number' &&
      Number.isFinite(economy.totalCoinsEarned)
        ? economy.totalCoinsEarned
        : computeTotalCoinsEarnedFromCareer(career),
    totalWins:
      typeof progress.totalWins === 'number' && Number.isFinite(progress.totalWins)
        ? progress.totalWins
        : wonEvents.length,
    totalRaces:
      typeof progress.totalRaces === 'number' && Number.isFinite(progress.totalRaces)
        ? progress.totalRaces
        : raceResults.length,
    guestMigrated: Boolean(metadata.guestMigrated),
    schemaVersion:
      typeof metadata.schemaVersion === 'number'
        ? metadata.schemaVersion
        : PLAYER_SCHEMA_VERSION,
  };

  return { career, meta };
}

/**
 * Pure car purchase transaction logic shared by unit tests and RTDB runTransaction.
 */
export function applyPurchaseToRtdbRecord(
  current: RtdbPlayerRecord,
  carId: GlbCarId,
  nowMs: number
):
  | { ok: true; next: RtdbPlayerRecord; price: number }
  | {
      ok: false;
      reason: 'already_owned' | 'insufficient_coins' | 'invalid_car';
      shortfall: number;
    } {
  if (!isValidGlbCarId(carId)) {
    return { ok: false, reason: 'invalid_car', shortfall: 0 };
  }
  const ownedCars = current.garage?.ownedCars ?? { car_1: true };
  if (ownedCars[carId] === true) {
    return { ok: false, reason: 'already_owned', shortfall: 0 };
  }
  const price = GLB_CAR_SPEC_BY_ID[carId].price;
  const currentCoins =
    typeof current.economy?.coins === 'number' && Number.isFinite(current.economy.coins)
      ? Math.max(0, Math.floor(current.economy.coins))
      : 0;
  if (currentCoins < price) {
    return {
      ok: false,
      reason: 'insufficient_coins',
      shortfall: price - currentCoins,
    };
  }
  const next: RtdbPlayerRecord = {
    ...current,
    economy: {
      ...current.economy,
      coins: currentCoins - price,
      totalCoinsEarned: Math.max(
        current.economy?.totalCoinsEarned ?? currentCoins,
        currentCoins
      ),
    },
    garage: {
      ...current.garage,
      ownedCars: {
        ...ownedCars,
        [carId]: true,
      },
      selectedCar: carId,
    },
    metadata: {
      ...current.metadata,
      schemaVersion: PLAYER_SCHEMA_VERSION,
      lastSaved: nowMs,
    },
  };
  return { ok: true, next, price };
}

/**
 * Resolves whether an incoming cross-device RTDB update should replace the
 * local React state (never regresses from a newer local confirmed write to an older snapshot).
 */
export function shouldApplyIncomingCloudUpdate(
  localLastSaved: number,
  incomingLastSaved: number
): boolean {
  if (!Number.isFinite(incomingLastSaved) || incomingLastSaved <= 0) {
    return localLastSaved <= 0;
  }
  return incomingLastSaved >= localLastSaved;
}

function getPlayerPath(uid: string): string {
  return `players/${uid}`;
}

export async function loadPlayerProfileFromRtdb(
  uid: string,
  dbOverride?: Database | null
): Promise<LoadPlayerProfileResult> {
  const db = dbOverride ?? getFirebaseRtdb();
  if (!db) {
    return {
      status: 'error',
      kind: 'unconfigured',
      message:
        'Firebase Realtime Database is not configured. Please check your database URL configuration.',
      error: new Error('RTDB not configured'),
    };
  }

  try {
    const snap = await get(ref(db, getPlayerPath(uid)));
    if (snap.exists()) {
      const raw = snap.val() as RtdbPlayerRecord;
      const parsed = rtdbRecordToCareer(raw);
      saveAccountCareerCache(uid, parsed.career, parsed.meta.lastSaved);
      return {
        status: 'found',
        career: parsed.career,
        meta: parsed.meta,
        raw,
      };
    }

    // Best-effort read of legacy Firestore profile (never fails login if Firestore is unused/blocked)
    let legacyFirestoreCareer: CareerState | null = null;
    let legacyFirestoreCreatedAt: number | null = null;
    try {
      const legacy = await loadLegacyFirestoreCareer(uid);
      if (legacy.exists) {
        legacyFirestoreCareer = legacy.career;
        if (
          legacy.createdAtValue &&
          typeof legacy.createdAtValue === 'object' &&
          'toMillis' in legacy.createdAtValue &&
          typeof (legacy.createdAtValue as { toMillis?: unknown }).toMillis === 'function'
        ) {
          legacyFirestoreCreatedAt = (
            legacy.createdAtValue as { toMillis: () => number }
          ).toMillis();
        }
      }
    } catch {
      // Firestore may not be enabled or rules may block legacy path; continue cleanly
    }

    return {
      status: 'missing',
      legacyFirestoreCareer,
      legacyFirestoreCreatedAt,
    };
  } catch (err) {
    const classified = classifyCloudError(err);
    return {
      status: 'error',
      kind: classified.kind,
      message: classified.message,
      error: err,
    };
  }
}

/**
 * Atomically creates a brand-new player profile ONLY if `players/{uid}` does not
 * already exist. If another device initialized the profile milliseconds earlier,
 * the existing cloud profile is returned untouched.
 */
export async function initializeNewPlayerAtomic(params: {
  uid: string;
  initialCareer: CareerState;
  displayName: string;
  email?: string | null;
  photoUrl?: string | null;
  guestMigrated: boolean;
  migratedFromLegacy?: boolean;
  createdAtMs?: number;
}): Promise<{ career: CareerState; meta: PlayerCloudMetadata; createdNew: boolean }> {
  const db = getFirebaseRtdb();
  if (!db) {
    throw new Error('Firebase Realtime Database is not configured.');
  }
  const now = Date.now();
  const seed = careerToRtdbRecord(params.initialCareer, {
    displayName: params.displayName,
    email: params.email,
    photoUrl: params.photoUrl,
    createdAt: params.createdAtMs ?? now,
    lastLogin: now,
    lastSaved: now,
    guestMigrated: params.guestMigrated,
    migratedFromLegacy: params.migratedFromLegacy,
  });

  let createdNew = false;
  const result = await runTransaction(
    ref(db, getPlayerPath(params.uid)),
    (current) => {
      if (current !== null) {
        // Profile already exists — NEVER overwrite with defaults!
        createdNew = false;
        return current;
      }
      createdNew = true;
      return seed;
    },
    { applyLocally: false }
  );

  const finalVal = (result.snapshot.val() ?? seed) as RtdbPlayerRecord;
  const parsed = rtdbRecordToCareer(finalVal);
  // Stamp authoritative server timestamp for metadata/lastSaved & profile/lastLogin
  await update(ref(db, getPlayerPath(params.uid)), {
    'profile/lastLogin': serverTimestamp(),
    ...(createdNew ? { 'metadata/lastSaved': serverTimestamp() } : {}),
  }).catch(() => {});

  saveAccountCareerCache(params.uid, parsed.career, parsed.meta.lastSaved || now);
  return { career: parsed.career, meta: parsed.meta, createdNew };
}

/**
 * Targeted update for player career/settings changes. Never clobbers unrelated
 * account fields and always updates server timestamp metadata.
 */
export async function savePlayerCareerTargeted(
  uid: string,
  career: CareerState,
  options: {
    displayName: string;
    email?: string | null;
    photoUrl?: string | null;
    guestMigrated: boolean;
    existingMeta?: PlayerCloudMetadata | null;
  }
): Promise<{ lastSaved: number }> {
  const db = getFirebaseRtdb();
  if (!db) {
    throw new Error('Firebase Realtime Database is not configured.');
  }
  const now = Date.now();
  const record = careerToRtdbRecord(career, {
    displayName: options.displayName,
    email: options.email,
    photoUrl: options.photoUrl,
    createdAt: options.existingMeta?.createdAt || now,
    lastLogin: now,
    lastSaved: now,
    guestMigrated: options.guestMigrated,
    existingTotalCoinsEarned: options.existingMeta?.totalCoinsEarned,
    existingTotalWins: options.existingMeta?.totalWins,
    existingTotalRaces: options.existingMeta?.totalRaces,
  });

  const patch: Record<string, unknown> = {
    'profile/displayName': record.profile.displayName,
    'profile/lastLogin': serverTimestamp(),
    'garage/selectedCar': record.garage.selectedCar,
    'garage/selectedColor': record.garage.selectedColor,
    'garage/selectedCarModel': record.garage.selectedCarModel,
    'garage/upgrades/selected': record.garage.upgrades.selected ?? null,
    'progress/selectedMap': record.progress.selectedMap,
    'progress/currentDifficulty': record.progress.currentDifficulty,
    'settings/muted': record.settings.muted,
    'settings/effectsVolume': record.settings.effectsVolume,
    'settings/timeOfDay': record.settings.timeOfDay,
    'settings/cameraMode': record.settings.cameraMode,
    'metadata/schemaVersion': PLAYER_SCHEMA_VERSION,
    'metadata/guestMigrated': record.metadata.guestMigrated,
    'metadata/lastSaved': serverTimestamp(),
  };

  if (record.profile.email) patch['profile/email'] = record.profile.email;
  if (record.profile.photoUrl) patch['profile/photoUrl'] = record.profile.photoUrl;

  await update(ref(db, getPlayerPath(uid)), patch);
  saveAccountCareerCache(uid, career, now);
  return { lastSaved: now };
}

/**
 * Full safe merge/overwrite ONLY used after explicit user choice in GuestMigrationModal.
 */
export async function saveFullMigratedProfile(
  uid: string,
  career: CareerState,
  options: {
    displayName: string;
    email?: string | null;
    photoUrl?: string | null;
    existingMeta?: PlayerCloudMetadata | null;
  }
): Promise<{ lastSaved: number }> {
  const db = getFirebaseRtdb();
  if (!db) {
    throw new Error('Firebase Realtime Database is not configured.');
  }
  const now = Date.now();
  const record = careerToRtdbRecord(career, {
    displayName: options.displayName,
    email: options.email,
    photoUrl: options.photoUrl,
    createdAt: options.existingMeta?.createdAt || now,
    lastLogin: now,
    lastSaved: now,
    guestMigrated: true,
    migratedFromLegacy: true,
    existingTotalCoinsEarned: options.existingMeta?.totalCoinsEarned,
    existingTotalWins: options.existingMeta?.totalWins,
    existingTotalRaces: options.existingMeta?.totalRaces,
  });

  await update(ref(db, getPlayerPath(uid)), {
    ...record,
    'profile/lastLogin': serverTimestamp(),
    'metadata/lastSaved': serverTimestamp(),
  });
  saveAccountCareerCache(uid, career, now);
  return { lastSaved: now };
}

/**
 * Executes an atomic car purchase in Firebase Realtime Database via runTransaction.
 * Guarantees coins deduction + car unlock + selection commit together or not at all.
 */
export async function executeAtomicCarPurchaseRtdb(
  uid: string,
  carId: GlbCarId
): Promise<AtomicPurchaseResult> {
  if (!uid) {
    return {
      ok: false,
      reason: 'not_authenticated',
      shortfall: 0,
      career: null,
      message: 'Sign in to purchase and save cars permanently.',
    };
  }
  if (!isValidGlbCarId(carId)) {
    return {
      ok: false,
      reason: 'invalid_car',
      shortfall: 0,
      career: null,
      message: 'Invalid vehicle selected.',
    };
  }
  const db = getFirebaseRtdb();
  if (!db) {
    return {
      ok: false,
      reason: 'offline',
      shortfall: 0,
      career: null,
      message: 'Cloud database unavailable. Reconnect to complete your purchase.',
    };
  }

  let abortReason: 'already_owned' | 'insufficient_coins' | 'invalid_car' | null =
    null;
  let shortfall = 0;
  const now = Date.now();

  try {
    const txRes = await runTransaction(
      ref(db, getPlayerPath(uid)),
      (current) => {
        if (current === null) {
          return current;
        }
        const check = applyPurchaseToRtdbRecord(
          current as RtdbPlayerRecord,
          carId,
          now
        );
        if (!check.ok) {
          abortReason = check.reason;
          shortfall = check.shortfall;
          return; // Abort transaction without modifying cloud state
        }
        abortReason = null;
        shortfall = 0;
        return check.next;
      },
      { applyLocally: false }
    );

    if (abortReason === 'already_owned') {
      const parsed = rtdbRecordToCareer(txRes.snapshot.val());
      return {
        ok: false,
        reason: 'already_owned',
        shortfall: 0,
        career: parsed.career,
        message: 'You already own this car.',
      };
    }
    if (abortReason === 'insufficient_coins') {
      const parsed = rtdbRecordToCareer(txRes.snapshot.val());
      return {
        ok: false,
        reason: 'insufficient_coins',
        shortfall,
        career: parsed.career,
        message: `Need ${shortfall} more Coins to buy this car.`,
      };
    }
    if (!txRes.committed || !txRes.snapshot.exists()) {
      return {
        ok: false,
        reason: 'network_error',
        shortfall: 0,
        career: null,
        message: 'Could not confirm your purchase with the server. Please retry.',
      };
    }

    const parsed = rtdbRecordToCareer(txRes.snapshot.val());
    await update(ref(db, getPlayerPath(uid)), {
      'metadata/lastSaved': serverTimestamp(),
    }).catch(() => {});
    saveAccountCareerCache(uid, parsed.career, now);

    return {
      ok: true,
      reason: 'purchased',
      shortfall: 0,
      career: parsed.career,
      lastSaved: now,
      message: `${GLB_CAR_SPEC_BY_ID[carId].label} purchased & saved!`,
    };
  } catch (err) {
    const classified = classifyCloudError(err);
    return {
      ok: false,
      reason:
        classified.kind === 'permission_denied'
          ? 'permission_denied'
          : 'network_error',
      shortfall: 0,
      career: null,
      message: classified.message,
    };
  }
}

/**
 * Executes an idempotent race completion & reward transaction in Firebase RTDB.
 * Prevents duplicate rewards for the same runId across refreshes or devices.
 */
export async function executeAtomicRaceRewardRtdb(params: {
  uid: string;
  eventId: EventId;
  stageTime: number;
  displayName: string;
  raceResult: {
    runId?: string;
    racePosition: number;
    totalRacers: number;
    standings: BotStandingsEntry[];
    botDifficulty: BotDifficulty;
    playerCarId?: GlbCarId;
    playerCarName?: string;
    isCampaignRace?: boolean;
  };
}): Promise<AtomicRaceRewardResult> {
  const db = getFirebaseRtdb();
  if (!db) {
    return {
      ok: false,
      alreadyAwarded: false,
      career: null,
      summary: null,
      errorKind: 'unconfigured',
      message: 'Cloud database unavailable.',
    };
  }

  const now = Date.now();
  let computedSummary: FinishSummary | null = null;
  let alreadyAwarded = false;

  try {
    const txRes = await runTransaction(
      ref(db, getPlayerPath(params.uid)),
      (current) => {
        if (current === null) {
          return current;
        }
        const existingRec = current as RtdbPlayerRecord;
        const parsed = rtdbRecordToCareer(existingRec);
        const safeRunId = params.raceResult.runId
          ? sanitizeRtdbKey(params.raceResult.runId)
          : undefined;
        const { nextCareer, summary } = applyStageCompletion(
          parsed.career,
          params.eventId,
          params.stageTime,
          {
            ...params.raceResult,
            runId: safeRunId,
          }
        );
        computedSummary = summary;
        alreadyAwarded = Boolean(summary.alreadyAwarded);
        if (alreadyAwarded) {
          return; // No duplicate coin award or write!
        }

        const updatedTotalEarned =
          (parsed.meta.totalCoinsEarned ?? 0) + Math.max(0, summary.coinsEarned);
        const updatedTotalRaces = (parsed.meta.totalRaces ?? 0) + 1;
        const updatedTotalWins =
          (parsed.meta.totalWins ?? 0) + (summary.wonRace ? 1 : 0);

        return careerToRtdbRecord(nextCareer, {
          displayName: existingRec.profile?.displayName || params.displayName,
          email: existingRec.profile?.email ?? null,
          photoUrl: existingRec.profile?.photoUrl ?? null,
          createdAt: parsed.meta.createdAt || now,
          lastLogin: now,
          lastSaved: now,
          guestMigrated: parsed.meta.guestMigrated,
          existingTotalCoinsEarned: updatedTotalEarned,
          existingTotalWins: updatedTotalWins,
          existingTotalRaces: updatedTotalRaces,
        });
      },
      { applyLocally: false }
    );

    if (!txRes.snapshot.exists()) {
      return {
        ok: false,
        alreadyAwarded: false,
        career: null,
        summary: null,
        errorKind: 'network_error',
        message: 'Player profile not found in cloud yet.',
      };
    }

    const parsed = rtdbRecordToCareer(txRes.snapshot.val());
    if (txRes.committed && !alreadyAwarded) {
      await update(ref(db, getPlayerPath(params.uid)), {
        'metadata/lastSaved': serverTimestamp(),
      }).catch(() => {});
    }
    saveAccountCareerCache(params.uid, parsed.career, now);
    return {
      ok: true,
      alreadyAwarded,
      career: parsed.career,
      summary: computedSummary,
      lastSaved: now,
    };
  } catch (err) {
    const classified = classifyCloudError(err);
    return {
      ok: false,
      alreadyAwarded: false,
      career: null,
      summary: null,
      errorKind: classified.kind,
      message: classified.message,
    };
  }
}

/**
 * Updates profile lastLogin on returning sessions without overwriting player progress.
 */
export async function touchPlayerLastLogin(
  uid: string,
  displayName?: string | null,
  email?: string | null,
  photoUrl?: string | null
): Promise<void> {
  const db = getFirebaseRtdb();
  if (!db) return;
  const patch: Record<string, unknown> = {
    'profile/lastLogin': serverTimestamp(),
  };
  if (displayName && displayName.trim().length > 0) {
    patch['profile/displayName'] = displayName.trim().slice(0, 80);
  }
  if (email) patch['profile/email'] = email.slice(0, 160);
  if (photoUrl) patch['profile/photoUrl'] = photoUrl.slice(0, 512);
  await update(ref(db, getPlayerPath(uid)), patch).catch(() => {});
}

/**
 * Subscribes to real-time cross-device changes for the authenticated player's profile.
 */
export function subscribeToPlayerProfile(
  uid: string,
  onUpdate: (career: CareerState, meta: PlayerCloudMetadata) => void,
  onError?: (kind: CloudErrorKind, message: string) => void
): Unsubscribe {
  const db = getFirebaseRtdb();
  if (!db) {
    return () => {};
  }
  return onValue(
    ref(db, getPlayerPath(uid)),
    (snap) => {
      if (!snap.exists()) return;
      const parsed = rtdbRecordToCareer(snap.val());
      saveAccountCareerCache(uid, parsed.career, parsed.meta.lastSaved);
      onUpdate(parsed.career, parsed.meta);
    },
    (err) => {
      const classified = classifyCloudError(err);
      onError?.(classified.kind, classified.message);
    }
  );
}
