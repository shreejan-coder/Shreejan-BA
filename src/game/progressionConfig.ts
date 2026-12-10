import type { EventId, GlbCarId } from './types';

/**
 * Central career progression & economy configuration.
 * Keep all currency labels, race rewards, car prices, and unlock order here
 * so career balance can be adjusted in one place.
 */
export const PROGRESSION_CONFIG = {
  currencyName: 'Coins',
  startingCoins: 300,
  starterCarId: 'car_1' as GlbCarId,
  starterEventId: 'ridge_road' as EventId,
  locationOrder: [
    'ridge_road',
    'after_the_rain',
    'wind_valley',
  ] as const satisfies readonly EventId[],
  rewards: {
    baseByDifficulty: {
      easy: 100,
      medium: 150,
      hard: 250,
    },
    placementMultipliers: {
      1: 1.0,  // 1st place: 100% of base reward
      2: 0.95, // 2nd place: 95% (5% reduction)
      3: 0.85, // 3rd place: 85% (15% reduction)
      4: 0.7,  // 4th place: 70% (30% reduction)
      5: 0.5,  // 5th place: 50% (50% reduction)
      6: 0.25, // 6th place: 25% (75% reduction)
      7: 0,    // 7th place or lower: 0 Coins
    } as Record<number, number>,
  },
  carPrices: {
    car_1: 0,     // Gold Mustang — 100 km/h
    car_2: 150,   // Crimson Wing — 120 km/h
    car_4: 250,   // Scarlet Spyder — 130 km/h
    car_5: 400,   // Panda Drift 86 — 150 km/h
    car_7: 600,   // Cobalt Hyperion — 160 km/h
    car_3: 850,   // Obsidian Stealth — 180 km/h
    car_6: 1100,  // Inferno Apex — 200 km/h
  } as Record<GlbCarId, number>,
} as const;
