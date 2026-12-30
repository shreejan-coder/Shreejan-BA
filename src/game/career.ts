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

export const CAMERA_VIEW_OPTIONS: {
  id: CameraViewId;
  label: string;
}[] = [
  { id: 'chase', label: 'Chase' },
  { id: 'bird', label: "Bird's-Eye" },
  { id: 'close', label: 'Close' },
];

export const TIME_OF_DAY_OPTIONS: {
  id: TimeOfDayId;
  label: string;
}[] = [
  { id: 'auto', label: 'Auto 8m' },
  { id: 'morning', label: 'Morning' },
  { id: 'afternoon', label: 'Afternoon' },
  { id: 'golden_hour', label: 'Golden Hour' },
  { id: 'night', label: 'Night' },
];

export interface CarColorOption {
  id: CarColorId;
  name: string;
  primaryHex: number;
  stripeHex: number;
  trimHex: number;
  mudflapHex: number;
  swatchCss: string;
}

export const CAR_COLOR_OPTIONS: CarColorOption[] = [
  {
    id: 'crimson',
    name: 'Rally Crimson',
    primaryHex: 0xa61f24,
    stripeHex: 0xf1e3c4,
    trimHex: 0xd5c095,
    mudflapHex: 0x992428,
    swatchCss: '#a61f24',
  },
  {
    id: 'blue',
    name: 'Himalayan Blue',
    primaryHex: 0x1d4ed8,
    stripeHex: 0xf8fafc,
    trimHex: 0xcbd5e1,
    mudflapHex: 0x1e3a8a,
    swatchCss: '#1d4ed8',
  },
  {
    id: 'saffron',
    name: 'Saffron Gold',
    primaryHex: 0xeab308,
    stripeHex: 0x1c1917,
    trimHex: 0x44403c,
    mudflapHex: 0xca8a04,
    swatchCss: '#eab308',
  },
  {
    id: 'emerald',
    name: 'Pine Emerald',
    primaryHex: 0x0f766e,
    stripeHex: 0xfef3c7,
    trimHex: 0xd6d3d1,
    mudflapHex: 0x115e59,
    swatchCss: '#0f766e',
  },
  {
    id: 'glacier',
    name: 'Glacier White',
    primaryHex: 0xf1f5f9,
    stripeHex: 0xdc2626,
    trimHex: 0x334155,
    mudflapHex: 0xb91c1c,
    swatchCss: '#f1f5f9',
  },
  {
    id: 'graphite',
    name: 'Midnight Slate',
    primaryHex: 0x334155,
    stripeHex: 0xf59e0b,
    trimHex: 0x1e293b,
    mudflapHex: 0x0f172a,
    swatchCss: '#334155',
  },
];

export interface CarModelOption {
  id: CarModelId;
  name: string;
  tagline: string;
  defaultColor: CarColorId;
}

export const CAR_MODEL_OPTIONS: CarModelOption[] = [
  {
    id: 'hatchback',
    name: 'Danda Hatch',
    tagline: 'Boxy 4WD Rally Hatch',
    defaultColor: 'crimson',
  },
  {
    id: 'ae86',
    name: 'Trueno AE86',
    tagline: 'Carbon-Hood Fastback',
    defaultColor: 'glacier',
  },
  {
    id: 'hakosuka',
    name: 'Hakosuka GT',
    tagline: 'Fender-Mirror Coupe',
    defaultColor: 'crimson',
  },
  {
    id: 'evo_rally',
    name: 'Evo WRC',
    tagline: 'Turbo Fog-Pod Sedan',
    defaultColor: 'saffron',
  },
  {
    id: 'muscle_blower',
    name: 'Blower V8',
    tagline: 'Supercharged Side-Pipe',
    defaultColor: 'crimson',
  },
  {
    id: 'gt_widebody',
    name: 'Widebody GT',
    tagline: 'Swan-Wing Track Coupe',
    defaultColor: 'blue',
  },
];

export interface EventMeta {
  id: EventId;
  order: number;
  name: string;
  region: string;
  surfaceSummary: string;
  lengthLabel: string;
  targetTimeSec: number;
  mechanicNote: string;
  signatureCornerNote: string;
}

export const EVENTS_META: EventMeta[] = [
  {
    id: 'ridge_road',
    order: 1,
    name: 'Bhaktapur',
    region: 'Bhaktapur Hills · Golden Terraces · Gorge Bridge',
    surfaceSummary: 'Paved Start · Packed Gravel · Steel Bridge',
    lengthLabel: '3.4 km',
    targetTimeSec: 124,
    mechanicNote:
      'Shutter is up before dawn in Bhaktapur. Roll past the tea shop on street tires, climb the golden terraces to the crest, respect the downhill hairpin around the flowering tree, and cross the river bridge.',
    signatureCornerNote: 'Crest into stacked downhill left hairpin above the gorge.',
  },
  {
    id: 'after_the_rain',
    order: 2,
    name: 'Pokhara',
    region: 'Pokhara Monsoon Forest & Lakeside Ridge',
    surfaceSummary: 'Wet Asphalt · Muddy Shoulders',
    lengthLabel: '2.3 km',
    targetTimeSec: 94,
    mechanicNote:
      'Morning showers left the Pokhara hillside slick and the shoulders soft. Brake earlier than feels right past the slate roofs and keep traction through the tightening uphill finish.',
    signatureCornerNote: 'Tightening uphill bend climbing past the hillside village.',
  },
  {
    id: 'wind_valley',
    order: 3,
    name: 'Mustang',
    region: 'Mustang Settlement · Braided Riverbed',
    surfaceSummary: 'Pale Gravel · Braided Riverbed',
    lengthLabel: '2.5 km',
    targetTimeSec: 86,
    mechanicNote:
      'Dry afternoon wind sweeps out of Mustang down the wide valley floor. Carry speed alongside the braided river channels and pick your braking point early for the decreasing-radius canyon corner.',
    signatureCornerNote: 'Fast open riverbed sweepers into a decreasing-radius gravel turn.',
  },
];

export const KATUNJE_MAP_META: EventMeta = {
  id: 'katunje_ridge',
  order: 4,
  name: 'Katunje Ridge Circuit',
  region: 'Katunje Bazaar · Temple Terraces · Waterfall Bridge',
  surfaceSummary: 'Bazaar Asphalt · Red-Earth Gravel · Steel Bridge',
  lengthLabel: '1.6 km Loop',
  targetTimeSec: 44,
  mechanicNote:
    'A fast closed-loop circuit starting through Katunje bazaar, climbing past the hilltop temple onto red-earth gravel, crossing the steel waterfall bridge, and sweeping through pine and cherry blossom S-bends back to the bazaar.',
  signatureCornerNote: 'Pine forest S-bends exiting the steel waterfall bridge.',
};

export const MULTIPLAYER_MAPS_META: EventMeta[] = [
  ...EVENTS_META,
  KATUNJE_MAP_META,
];

export function getMapMeta(id: EventId): EventMeta {
  return (
    MULTIPLAYER_MAPS_META.find((e) => e.id === id) ?? EVENTS_META[0]
  );
}

export const UPGRADE_OPTIONS: {
  id: UpgradeId;
  name: string;
  oneLineDescription: string;
}[] = [
  {
    id: 'gravel_tires',
    name: 'Knobby Gravel Tires',
    oneLineDescription:
      'Increases cornering grip and braking bite on loose gravel and wet surfaces.',
  },
  {
    id: 'shorter_gearing',
    name: 'Shorter Rally Gearing',
    oneLineDescription:
      'Delivers stronger acceleration out of tight hairpins and steep uphill climbs.',
  },
];

export const CAREER_STORAGE_KEY = 'danda_rally_career_v1';

const VALID_EVENTS: EventId[] = ['ridge_road', 'after_the_rain', 'wind_valley'];
const VALID_DIFFS: BotDifficulty[] = ['easy', 'medium', 'hard'];
const MAX_RACE_RESULTS = 30;
const MAX_AWARDED_RUN_IDS = 40;

export function createDefaultCareerState(): CareerState {
  return {
    coins: PROGRESSION_CONFIG.startingCoins,
    ownedCars: [PROGRESSION_CONFIG.starterCarId],
    wonEvents: [],
    unlockedEvents: [PROGRESSION_CONFIG.starterEventId],
    completedEvents: [],
    bestTimes: {},
    raceResults: [],
    awardedRunIds: [],
    selectedEvent: PROGRESSION_CONFIG.starterEventId,
    selectedUpgrade: null,
    unlockedUpgrades: [],
    firstRunCompleted: false,
    muted: false,
    effectsVolume: 0.75,
    botDifficulty: 'medium',
    timeOfDay: 'auto',
    cameraMode: 'chase',
    selectedColor: 'crimson',
    selectedCarModel: 'hatchback',
    selectedGlbCar: PROGRESSION_CONFIG.starterCarId,
    completedByDifficulty: {},
    championshipsWon: [],
  };
}

export function loadCareerState(storage?: Pick<Storage, 'getItem'>): CareerState {
  const targetStorage =
    storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!targetStorage) return createDefaultCareerState();

  try {
    const raw = targetStorage.getItem(CAREER_STORAGE_KEY);
    if (!raw) return createDefaultCareerState();
    const parsedUnknown: unknown = JSON.parse(raw);
    if (!parsedUnknown || typeof parsedUnknown !== 'object' || Array.isArray(parsedUnknown)) {
      return createDefaultCareerState();
    }
    const parsed = parsedUnknown as Partial<CareerState>;
    const defaults = createDefaultCareerState();

    const coins =
      typeof parsed.coins === 'number' && Number.isFinite(parsed.coins) && parsed.coins >= 0
        ? Math.floor(parsed.coins)
        : defaults.coins;

    const ownedCarsRaw = Array.isArray(parsed.ownedCars)
      ? parsed.ownedCars.filter((c): c is GlbCarId => isValidGlbCarId(c))
      : [];
    const ownedCars = Array.from(new Set<GlbCarId>([PROGRESSION_CONFIG.starterCarId, ...ownedCarsRaw]));

    const unlockedEventsRaw = Array.isArray(parsed.unlockedEvents)
      ? parsed.unlockedEvents.filter((e): e is EventId => VALID_EVENTS.includes(e))
      : [];
    const unlockedEvents = Array.from(
      new Set<EventId>([PROGRESSION_CONFIG.starterEventId, ...unlockedEventsRaw])
    );

    const completedEventsRaw = Array.isArray(parsed.completedEvents)
      ? parsed.completedEvents.filter((e): e is EventId => VALID_EVENTS.includes(e))
      : [];
    const completedEvents = Array.from(new Set<EventId>(completedEventsRaw));

    const wonEventsRaw = Array.isArray(parsed.wonEvents)
      ? parsed.wonEvents.filter((e): e is EventId => VALID_EVENTS.includes(e))
      : completedEvents;
    const wonEvents = Array.from(new Set<EventId>(wonEventsRaw));

    const validUpgrades: UpgradeId[] = ['gravel_tires', 'shorter_gearing'];
    const unlockedUpgrades = Array.isArray(parsed.unlockedUpgrades)
      ? Array.from(
          new Set(parsed.unlockedUpgrades.filter((u): u is UpgradeId => validUpgrades.includes(u)))
        )
      : [];

    const selectedEvent =
      parsed.selectedEvent && unlockedEvents.includes(parsed.selectedEvent)
        ? parsed.selectedEvent
        : PROGRESSION_CONFIG.starterEventId;

    const selectedUpgrade =
      parsed.selectedUpgrade && unlockedUpgrades.includes(parsed.selectedUpgrade)
        ? parsed.selectedUpgrade
        : null;

    const bestTimes: Partial<Record<EventId, number>> = {};
    if (parsed.bestTimes && typeof parsed.bestTimes === 'object') {
      for (const ev of VALID_EVENTS) {
        const val = parsed.bestTimes[ev];
        if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
          bestTimes[ev] = val;
        }
      }
    }

    const raceResults: RaceResultRecord[] = Array.isArray(parsed.raceResults)
      ? parsed.raceResults
          .filter(
            (r): r is RaceResultRecord =>
              Boolean(r) &&
              typeof r === 'object' &&
              typeof r.runId === 'string' &&
              VALID_EVENTS.includes(r.eventId) &&
              typeof r.stageTime === 'number' &&
              Number.isFinite(r.stageTime) &&
              r.stageTime > 0 &&
              typeof r.racePosition === 'number' &&
              typeof r.totalRacers === 'number' &&
              typeof r.wonRace === 'boolean' &&
              typeof r.coinsAwarded === 'number'
          )
          .slice(-MAX_RACE_RESULTS)
      : [];

    const awardedRunIds: string[] = Array.isArray(parsed.awardedRunIds)
      ? parsed.awardedRunIds
          .filter((id): id is string => typeof id === 'string' && id.length > 0)
          .slice(-MAX_AWARDED_RUN_IDS)
      : [];

    const botDifficulty: BotDifficulty =
      parsed.botDifficulty && VALID_DIFFS.includes(parsed.botDifficulty)
        ? parsed.botDifficulty
        : defaults.botDifficulty;

    const validTimes: TimeOfDayId[] = ['auto', 'morning', 'afternoon', 'golden_hour', 'night'];
    const timeOfDay: TimeOfDayId =
      parsed.timeOfDay && validTimes.includes(parsed.timeOfDay)
        ? parsed.timeOfDay
        : defaults.timeOfDay;

    const validColors: CarColorId[] = [
      'crimson',
      'blue',
      'saffron',
      'emerald',
      'glacier',
      'graphite',
    ];
    const selectedColor: CarColorId =
      parsed.selectedColor && validColors.includes(parsed.selectedColor)
        ? parsed.selectedColor
        : defaults.selectedColor;

    const validModels: CarModelId[] = [
      'hatchback',
      'ae86',
      'hakosuka',
      'evo_rally',
      'muscle_blower',
      'gt_widebody',
    ];
    const selectedCarModel: CarModelId =
      parsed.selectedCarModel && validModels.includes(parsed.selectedCarModel)
        ? parsed.selectedCarModel
        : defaults.selectedCarModel;

    const selectedGlbCar: GlbCarId =
      isValidGlbCarId(parsed.selectedGlbCar) && ownedCars.includes(parsed.selectedGlbCar)
        ? parsed.selectedGlbCar
        : PROGRESSION_CONFIG.starterCarId;

    const validCameras: CameraViewId[] = ['chase', 'bird', 'close'];
    const cameraMode: CameraViewId =
      parsed.cameraMode && validCameras.includes(parsed.cameraMode)
        ? parsed.cameraMode
        : defaults.cameraMode;

    const completedByDifficulty: Partial<Record<BotDifficulty, EventId[]>> = {};
    if (
      parsed.completedByDifficulty &&
      typeof parsed.completedByDifficulty === 'object' &&
      !Array.isArray(parsed.completedByDifficulty)
    ) {
      for (const diff of VALID_DIFFS) {
        const rawArr = parsed.completedByDifficulty[diff];
        if (Array.isArray(rawArr)) {
          const clean = Array.from(
            new Set(rawArr.filter((e): e is EventId => VALID_EVENTS.includes(e)))
          );
          if (clean.length > 0) {
            completedByDifficulty[diff] = clean;
          }
        }
      }
    }

    const championshipsWon: BotDifficulty[] = Array.isArray(parsed.championshipsWon)
      ? Array.from(
          new Set(
            parsed.championshipsWon.filter((d): d is BotDifficulty =>
              VALID_DIFFS.includes(d)
            )
          )
        )
      : [];

    return {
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
      firstRunCompleted: Boolean(parsed.firstRunCompleted),
      muted: Boolean(parsed.muted),
      effectsVolume:
        typeof parsed.effectsVolume === 'number' && Number.isFinite(parsed.effectsVolume)
          ? Math.max(0, Math.min(1, parsed.effectsVolume))
          : defaults.effectsVolume,
      botDifficulty,
      timeOfDay,
      cameraMode,
      selectedColor,
      selectedCarModel,
      selectedGlbCar,
      completedByDifficulty,
      championshipsWon,
    };
  } catch {
    return createDefaultCareerState();
  }
}

export function saveCareerState(
  state: CareerState,
  storage?: Pick<Storage, 'setItem'>
): void {
  const targetStorage =
    storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!targetStorage) return;
  try {
    targetStorage.setItem(CAREER_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

export function getNextEventId(eventId: EventId): EventId | null {
  const order: readonly EventId[] = PROGRESSION_CONFIG.locationOrder;
  const idx = order.indexOf(eventId);
  if (idx < 0 || idx + 1 >= order.length) return null;
  return order[idx + 1];
}

export function getPreviousEventId(eventId: EventId): EventId | null {
  const order: readonly EventId[] = PROGRESSION_CONFIG.locationOrder;
  const idx = order.indexOf(eventId);
  if (idx <= 0) return null;
  return order[idx - 1];
}

export function getLocationUnlockRequirement(eventId: EventId): string | null {
  const prevId = getPreviousEventId(eventId);
  if (!prevId) return null;
  const prevMeta = EVENTS_META.find((e) => e.id === prevId);
  return prevMeta ? `Win ${prevMeta.name} to unlock` : null;
}

export function isWinResult(params: {
  racePosition: number;
  totalRacers: number;
  stageTime: number;
  targetTimeSec: number;
}): boolean {
  if (params.totalRacers > 1) {
    return params.racePosition === 1;
  }
  return params.stageTime <= params.targetTimeSec;
}

export function getCarShortfall(career: CareerState, carId: GlbCarId): number {
  const spec = GLB_CAR_SPEC_BY_ID[carId];
  if (!spec) return 0;
  return Math.max(0, spec.price - career.coins);
}

export function canAffordCar(career: CareerState, carId: GlbCarId): boolean {
  return getCarShortfall(career, carId) === 0;
}

export interface PurchaseCarResult {
  ok: boolean;
  reason: 'purchased' | 'already_owned' | 'insufficient_coins' | 'invalid_car';
  shortfall: number;
  career: CareerState;
}

export function purchaseGlbCar(
  career: CareerState,
  carId: GlbCarId
): PurchaseCarResult {
  if (!isValidGlbCarId(carId)) {
    return { ok: false, reason: 'invalid_car', shortfall: 0, career };
  }
  if (career.ownedCars.includes(carId)) {
    return { ok: false, reason: 'already_owned', shortfall: 0, career };
  }
  const price = GLB_CAR_SPEC_BY_ID[carId].price;
  if (career.coins < price) {
    return {
      ok: false,
      reason: 'insufficient_coins',
      shortfall: price - career.coins,
      career,
    };
  }
  const nextCareer: CareerState = {
    ...career,
    coins: career.coins - price,
    ownedCars: [...career.ownedCars, carId],
    selectedGlbCar: carId,
  };
  return {
    ok: true,
    reason: 'purchased',
    shortfall: 0,
    career: nextCareer,
  };
}

export function selectOwnedGlbCar(
  career: CareerState,
  carId: GlbCarId
): CareerState {
  if (!isValidGlbCarId(carId) || !career.ownedCars.includes(carId)) {
    return career;
  }
  if (career.selectedGlbCar === carId) return career;
  return {
    ...career,
    selectedGlbCar: carId,
  };
}

export function selectUnlockedEvent(
  career: CareerState,
  eventId: EventId
): CareerState {
  if (!career.unlockedEvents.includes(eventId)) {
    return career;
  }
  if (career.selectedEvent === eventId) return career;
  return {
    ...career,
    selectedEvent: eventId,
  };
}

export function resetCareerProgress(preserveAudio?: Pick<CareerState, 'muted' | 'effectsVolume'>): CareerState {
  const fresh = createDefaultCareerState();
  if (preserveAudio) {
    fresh.muted = preserveAudio.muted;
    fresh.effectsVolume = preserveAudio.effectsVolume;
  }
  return fresh;
}

export function getBaseRewardForDifficulty(difficulty: BotDifficulty): number {
  const val = PROGRESSION_CONFIG.rewards.baseByDifficulty[difficulty];
  return typeof val === 'number' && Number.isFinite(val) ? Math.max(0, val) : 0;
}

export function getPlacementMultiplier(racePosition: number): number {
  if (!Number.isFinite(racePosition) || racePosition < 1) return 0;
  const pos = Math.floor(racePosition);
  const mult = PROGRESSION_CONFIG.rewards.placementMultipliers[pos];
  return typeof mult === 'number' && Number.isFinite(mult) ? Math.max(0, mult) : 0;
}

export interface RaceCoinRewardBreakdown {
  baseRewardCoins: number;
  placementMultiplier: number;
  reductionPercent: number;
  coinsEarned: number;
}

export function calculateRaceCoinReward(
  difficulty: BotDifficulty,
  racePosition: number
): RaceCoinRewardBreakdown {
  const baseRewardCoins = getBaseRewardForDifficulty(difficulty);
  const placementMultiplier = getPlacementMultiplier(racePosition);
  const reductionPercent = Math.max(0, Math.round((1 - placementMultiplier) * 100));
  const coinsEarned =
    placementMultiplier <= 0 || baseRewardCoins <= 0
      ? 0
      : Math.max(0, Math.floor(baseRewardCoins * placementMultiplier + 0.5 + 1e-9));
  return {
    baseRewardCoins,
    placementMultiplier,
    reductionPercent,
    coinsEarned,
  };
}

export function getNextDifficulty(diff: BotDifficulty): BotDifficulty | null {
  if (diff === 'easy') return 'medium';
  if (diff === 'medium') return 'hard';
  return null;
}

export function applyStageCompletion(
  career: CareerState,
  eventId: EventId,
  stageTime: number,
  raceResult?: {
    runId?: string;
    racePosition: number;
    totalRacers: number;
    standings: BotStandingsEntry[];
    botDifficulty: BotDifficulty;
    playerCarId?: GlbCarId;
    playerCarName?: string;
    isCampaignRace?: boolean;
  }
): { nextCareer: CareerState; summary: FinishSummary } {
  const meta = EVENTS_META.find((e) => e.id === eventId) ?? EVENTS_META[0];
  const racePosition = raceResult?.racePosition ?? 1;
  const totalRacers = raceResult?.totalRacers ?? 1;
  const standings = raceResult?.standings ?? [];
  const botDifficulty = raceResult?.botDifficulty ?? career.botDifficulty;
  const playerCarId =
    raceResult?.playerCarId && isValidGlbCarId(raceResult.playerCarId)
      ? raceResult.playerCarId
      : career.selectedGlbCar;
  const playerCarName =
    raceResult?.playerCarName ??
    GLB_CAR_SPEC_BY_ID[playerCarId]?.label ??
    GLB_CAR_SPEC_BY_ID[PROGRESSION_CONFIG.starterCarId].label;
  const runId =
    raceResult?.runId ??
    `run_${eventId}_${Math.round(stageTime * 1000)}_${career.raceResults.length + 1}`;

  const beatTarget = stageTime <= meta.targetTimeSec;
  const wonRace = isWinResult({
    racePosition,
    totalRacers,
    stageTime,
    targetTimeSec: meta.targetTimeSec,
  });
  const reward = calculateRaceCoinReward(botDifficulty, racePosition);

  // Idempotent guard: if this exact runId already finalized rewards, do not double-award
  if (raceResult?.runId && career.awardedRunIds.includes(raceResult.runId)) {
    const existingBest = career.bestTimes[eventId] ?? stageTime;
    return {
      nextCareer: career,
      summary: {
        runId,
        eventId,
        eventName: meta.name,
        stageTime,
        previousBest: career.bestTimes[eventId] ?? null,
        newBest: existingBest,
        isNewBest: false,
        targetTime: meta.targetTimeSec,
        beatTarget,
        newlyUnlockedEvent: null,
        upgradeEarned: false,
        botDifficulty,
        racePosition,
        totalRacers,
        wonRace,
        isFirstWin: false,
        baseRewardCoins: reward.baseRewardCoins,
        placementMultiplier: reward.placementMultiplier,
        reductionPercent: reward.reductionPercent,
        coinsEarned: 0,
        totalCoinsAfter: career.coins,
        alreadyAwarded: true,
        playerCarId,
        playerCarName,
        standings,
      },
    };
  }

  const previousBest = career.bestTimes[eventId] ?? null;
  const isNewBest = previousBest === null || stageTime < previousBest;
  const newBest = isNewBest ? stageTime : previousBest;

  const isFirstWin = wonRace && !career.wonEvents.includes(eventId);
  const coinsEarned = reward.coinsEarned;
  const totalCoinsAfter = career.coins + coinsEarned;

  const unlockedEvents = [...career.unlockedEvents];
  const nextEvent = getNextEventId(eventId);
  let newlyUnlockedEvent: EventId | null = null;
  if (wonRace && nextEvent && !unlockedEvents.includes(nextEvent)) {
    unlockedEvents.push(nextEvent);
    newlyUnlockedEvent = nextEvent;
  }

  const wonEvents =
    wonRace && !career.wonEvents.includes(eventId)
      ? [...career.wonEvents, eventId]
      : [...career.wonEvents];

  const completedEvents =
    wonRace && !career.completedEvents.includes(eventId)
      ? [...career.completedEvents, eventId]
      : [...career.completedEvents];

  const unlockedUpgrades = [...career.unlockedUpgrades];
  let upgradeEarned = false;
  if (wonRace && beatTarget && unlockedUpgrades.length < UPGRADE_OPTIONS.length) {
    for (const opt of UPGRADE_OPTIONS) {
      if (!unlockedUpgrades.includes(opt.id)) {
        unlockedUpgrades.push(opt.id);
      }
    }
    upgradeEarned = true;
  } else if (wonRace && beatTarget) {
    upgradeEarned = career.selectedUpgrade === null;
  }

  const nextRecord: RaceResultRecord = {
    runId,
    eventId,
    stageTime,
    racePosition,
    totalRacers,
    wonRace,
    coinsAwarded: coinsEarned,
    carId: playerCarId,
    carName: playerCarName,
    botDifficulty,
    timestamp: Date.now(),
  };

  const raceResults = [...career.raceResults, nextRecord].slice(-MAX_RACE_RESULTS);
  const awardedRunIds = raceResult?.runId
    ? [...career.awardedRunIds, raceResult.runId].slice(-MAX_AWARDED_RUN_IDS)
    : [...career.awardedRunIds];

  const completedByDifficulty: Partial<Record<BotDifficulty, EventId[]>> = {
    ...(career.completedByDifficulty ?? {}),
  };
  const championshipsWon: BotDifficulty[] = [...(career.championshipsWon ?? [])];
  let difficultyUpgrade: FinishSummary['difficultyUpgrade'] = null;
  let nextBotDifficulty: BotDifficulty = career.botDifficulty;
  let nextSelectedEvent: EventId = career.selectedEvent;

  // Strictly single-player campaign races (never Free Roam, never Multiplayer, never solo TT)
  const isCampaignRace =
    raceResult?.isCampaignRace !== false && totalRacers > 1;
  if (isCampaignRace && wonRace) {
    const prevList = completedByDifficulty[botDifficulty] ?? [];
    const alreadyHadChampionship = championshipsWon.includes(botDifficulty);
    if (!prevList.includes(eventId)) {
      const updatedList = [...prevList, eventId];
      completedByDifficulty[botDifficulty] = updatedList;

      const allThreeWon = VALID_EVENTS.every((ev) => updatedList.includes(ev));
      if (allThreeWon && !alreadyHadChampionship) {
        championshipsWon.push(botDifficulty);
        const nextDiff = getNextDifficulty(botDifficulty);
        if (nextDiff) {
          nextBotDifficulty = nextDiff;
          nextSelectedEvent = PROGRESSION_CONFIG.starterEventId;
          difficultyUpgrade = {
            completedDifficulty: botDifficulty,
            unlockedDifficulty: nextDiff,
            allChampionshipsComplete: false,
          };
        } else {
          difficultyUpgrade = {
            completedDifficulty: botDifficulty,
            unlockedDifficulty: null,
            allChampionshipsComplete: true,
          };
        }
      }
    }
  }

  const nextCareer: CareerState = {
    ...career,
    coins: totalCoinsAfter,
    wonEvents,
    unlockedEvents,
    completedEvents,
    bestTimes: {
      ...career.bestTimes,
      [eventId]: newBest,
    },
    raceResults,
    awardedRunIds,
    unlockedUpgrades,
    firstRunCompleted: true,
    botDifficulty: nextBotDifficulty,
    selectedEvent: nextSelectedEvent,
    completedByDifficulty,
    championshipsWon,
  };

  return {
    nextCareer,
    summary: {
      runId,
      eventId,
      eventName: meta.name,
      stageTime,
      previousBest,
      newBest,
      isNewBest,
      targetTime: meta.targetTimeSec,
      beatTarget,
      newlyUnlockedEvent,
      upgradeEarned,
      botDifficulty,
      racePosition,
      totalRacers,
      wonRace,
      isFirstWin,
      baseRewardCoins: reward.baseRewardCoins,
      placementMultiplier: reward.placementMultiplier,
      reductionPercent: reward.reductionPercent,
      coinsEarned,
      totalCoinsAfter,
      alreadyAwarded: false,
      playerCarId,
      playerCarName,
      standings,
      difficultyUpgrade,
    },
  };
}

export function selectCareerUpgrade(
  career: CareerState,
  upgrade: UpgradeId | null
): CareerState {
  if (upgrade !== null && !career.unlockedUpgrades.includes(upgrade)) {
    return career;
  }
  return {
    ...career,
    selectedUpgrade: upgrade,
  };
}

export function formatRallyTime(seconds: number): string {
  const clamped = Math.max(0, seconds);
  const mins = Math.floor(clamped / 60);
  const secs = Math.floor(clamped % 60);
  const millis = Math.floor((clamped - Math.floor(clamped)) * 1000);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(millis).padStart(3, '0')}`;
}
