import type {
  BotDifficulty,
  BotStandingsEntry,
  CarColorId,
  CarModelId,
  CareerState,
  EventId,
  FinishSummary,
  UpgradeId,
} from './types';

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
    name: 'Ridge Road',
    region: 'Dandagaun Village · Golden Terraces · Gorge Bridge',
    surfaceSummary: 'Paved Start · Packed Gravel · Steel Bridge',
    lengthLabel: '3.4 km',
    targetTimeSec: 124,
    mechanicNote:
      'Shutter is up before dawn in Dandagaun (डाँडागाउँ). Roll past the tea shop on street tires, climb the golden terraces to the crest, respect the downhill hairpin around the flowering tree, and cross the river bridge.',
    signatureCornerNote: 'Crest into stacked downhill left hairpin above the gorge.',
  },
  {
    id: 'after_the_rain',
    order: 2,
    name: 'After the Rain',
    region: 'Monsoon Forest & Pakhobari Village',
    surfaceSummary: 'Wet Asphalt · Muddy Shoulders',
    lengthLabel: '2.3 km',
    targetTimeSec: 94,
    mechanicNote:
      'Morning showers left the eastern hillside slick and the shoulders soft. Brake earlier than feels right past Pakhobari’s (पाखोबारी) slate roofs and keep traction through the tightening uphill finish.',
    signatureCornerNote: 'Tightening uphill bend climbing past Pakhobari village.',
  },
  {
    id: 'wind_valley',
    order: 3,
    name: 'Wind Valley',
    region: 'Hawakhola Settlement · Braided Riverbed',
    surfaceSummary: 'Pale Gravel · Braided Riverbed',
    lengthLabel: '2.5 km',
    targetTimeSec: 86,
    mechanicNote:
      'Dry afternoon wind sweeps out of Hawakhola (हावाखोला) down the wide valley floor. Carry speed alongside the braided river channels and pick your braking point early for the decreasing-radius canyon corner.',
    signatureCornerNote: 'Fast open riverbed sweepers into a decreasing-radius gravel turn.',
  },
];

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

export function createDefaultCareerState(): CareerState {
  return {
    unlockedEvents: ['ridge_road'],
    completedEvents: [],
    bestTimes: {},
    selectedEvent: 'ridge_road',
    selectedUpgrade: null,
    unlockedUpgrades: [],
    firstRunCompleted: false,
    muted: false,
    effectsVolume: 0.75,
    botDifficulty: 'medium',
    selectedColor: 'crimson',
    selectedCarModel: 'hatchback',
  };
}

export function loadCareerState(storage?: Pick<Storage, 'getItem'>): CareerState {
  const targetStorage =
    storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!targetStorage) return createDefaultCareerState();

  try {
    const raw = targetStorage.getItem(CAREER_STORAGE_KEY);
    if (!raw) return createDefaultCareerState();
    const parsed = JSON.parse(raw) as Partial<CareerState>;
    const defaults = createDefaultCareerState();

    const validEvents: EventId[] = ['ridge_road', 'after_the_rain', 'wind_valley'];
    const unlockedEvents = Array.isArray(parsed.unlockedEvents)
      ? parsed.unlockedEvents.filter((e): e is EventId => validEvents.includes(e))
      : defaults.unlockedEvents;
    if (!unlockedEvents.includes('ridge_road')) {
      unlockedEvents.unshift('ridge_road');
    }

    const completedEvents = Array.isArray(parsed.completedEvents)
      ? parsed.completedEvents.filter((e): e is EventId => validEvents.includes(e))
      : [];

    const validUpgrades: UpgradeId[] = ['gravel_tires', 'shorter_gearing'];
    const unlockedUpgrades = Array.isArray(parsed.unlockedUpgrades)
      ? parsed.unlockedUpgrades.filter((u): u is UpgradeId => validUpgrades.includes(u))
      : [];

    const selectedEvent =
      parsed.selectedEvent && unlockedEvents.includes(parsed.selectedEvent)
        ? parsed.selectedEvent
        : 'ridge_road';

    const selectedUpgrade =
      parsed.selectedUpgrade && unlockedUpgrades.includes(parsed.selectedUpgrade)
        ? parsed.selectedUpgrade
        : null;

    const bestTimes: Partial<Record<EventId, number>> = {};
    if (parsed.bestTimes && typeof parsed.bestTimes === 'object') {
      for (const ev of validEvents) {
        const val = parsed.bestTimes[ev];
        if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
          bestTimes[ev] = val;
        }
      }
    }

    const validDiffs: BotDifficulty[] = ['easy', 'medium', 'hard'];
    const botDifficulty: BotDifficulty =
      parsed.botDifficulty && validDiffs.includes(parsed.botDifficulty)
        ? parsed.botDifficulty
        : defaults.botDifficulty;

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

    return {
      unlockedEvents,
      completedEvents,
      bestTimes,
      selectedEvent,
      selectedUpgrade,
      unlockedUpgrades,
      firstRunCompleted: Boolean(parsed.firstRunCompleted),
      muted: Boolean(parsed.muted),
      effectsVolume:
        typeof parsed.effectsVolume === 'number'
          ? Math.max(0, Math.min(1, parsed.effectsVolume))
          : defaults.effectsVolume,
      botDifficulty,
      selectedColor,
      selectedCarModel,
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
  if (eventId === 'ridge_road') return 'after_the_rain';
  if (eventId === 'after_the_rain') return 'wind_valley';
  return null;
}

export function applyStageCompletion(
  career: CareerState,
  eventId: EventId,
  stageTime: number,
  raceResult?: {
    racePosition: number;
    totalRacers: number;
    standings: BotStandingsEntry[];
    botDifficulty: BotDifficulty;
  }
): { nextCareer: CareerState; summary: FinishSummary } {
  const meta = EVENTS_META.find((e) => e.id === eventId) ?? EVENTS_META[0];
  const previousBest = career.bestTimes[eventId] ?? null;
  const isNewBest = previousBest === null || stageTime < previousBest;
  const newBest = isNewBest ? stageTime : previousBest;
  const beatTarget = stageTime <= meta.targetTimeSec;

  const unlockedEvents = [...career.unlockedEvents];
  const nextEvent = getNextEventId(eventId);
  let newlyUnlockedEvent: EventId | null = null;
  if (nextEvent && !unlockedEvents.includes(nextEvent)) {
    unlockedEvents.push(nextEvent);
    newlyUnlockedEvent = nextEvent;
  }

  const completedEvents = career.completedEvents.includes(eventId)
    ? [...career.completedEvents]
    : [...career.completedEvents, eventId];

  const unlockedUpgrades = [...career.unlockedUpgrades];
  let upgradeEarned = false;
  if (beatTarget && unlockedUpgrades.length < UPGRADE_OPTIONS.length) {
    // Unlock both upgrade options once player beats any target time so they can choose!
    for (const opt of UPGRADE_OPTIONS) {
      if (!unlockedUpgrades.includes(opt.id)) {
        unlockedUpgrades.push(opt.id);
      }
    }
    upgradeEarned = true;
  } else if (beatTarget) {
    upgradeEarned = career.selectedUpgrade === null;
  }

  const nextCareer: CareerState = {
    ...career,
    unlockedEvents,
    completedEvents,
    bestTimes: {
      ...career.bestTimes,
      [eventId]: newBest,
    },
    unlockedUpgrades,
    firstRunCompleted: true,
  };

  const racePosition = raceResult?.racePosition ?? 1;
  const totalRacers = raceResult?.totalRacers ?? 1;
  const standings = raceResult?.standings ?? [];
  const botDifficulty = raceResult?.botDifficulty ?? career.botDifficulty;

  return {
    nextCareer,
    summary: {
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
      wonRace: racePosition === 1,
      standings,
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
