import type { QualityTier } from './graphicsSettings';
import type { LocalWeatherPreview } from './types';

export type ResolvedWeatherMode = 'clear' | 'rain' | 'mist' | 'snow';

export const RESOLVED_WEATHER_MODES: readonly ResolvedWeatherMode[] = [
  'clear',
  'rain',
  'mist',
  'snow',
];

export const RANDOM_WEATHER_ROTATE_INTERVAL_SEC = 120;

export function isResolvedWeatherMode(value: string | null | undefined): value is ResolvedWeatherMode {
  return value === 'clear' || value === 'rain' || value === 'mist' || value === 'snow';
}

export function isLocalWeatherPreview(value: string | null | undefined): value is LocalWeatherPreview {
  return value === 'random' || isResolvedWeatherMode(value);
}

/**
 * Picks a random active weather mode (`clear` | `rain` | `mist` | `snow`),
 * avoiding an immediate repeat of `exclude` whenever possible.
 */
export function pickRandomWeather(
  exclude?: ResolvedWeatherMode | null,
  rng: () => number = Math.random
): ResolvedWeatherMode {
  const pool =
    exclude && isResolvedWeatherMode(exclude)
      ? RESOLVED_WEATHER_MODES.filter((mode) => mode !== exclude)
      : RESOLVED_WEATHER_MODES;
  const r = Math.min(0.999999, Math.max(0, Number.isFinite(rng()) ? rng() : 0));
  const idx = Math.floor(r * pool.length);
  return pool[idx] ?? 'clear';
}

/**
 * FNV-1a string hash producing a stable unsigned integer seed for multiplayer weather sync.
 */
export function hashWeatherSeed(seedText: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seedText.length; i++) {
    h ^= seedText.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

/**
 * Picks a deterministic weather mode from a shared multiplayer seed & rotation step
 * so all players in the same room experience identical random weather.
 */
export function pickDeterministicWeather(
  seedText: string,
  step = 0
): ResolvedWeatherMode {
  const baseHash = hashWeatherSeed(`${seedText}#${step}`);
  if (step <= 0) {
    return RESOLVED_WEATHER_MODES[baseHash % RESOLVED_WEATHER_MODES.length] ?? 'clear';
  }
  const prevHash = hashWeatherSeed(`${seedText}#${step - 1}`);
  const prev = RESOLVED_WEATHER_MODES[prevHash % RESOLVED_WEATHER_MODES.length] ?? 'clear';
  const pool = RESOLVED_WEATHER_MODES.filter((mode) => mode !== prev);
  return pool[baseHash % pool.length] ?? 'clear';
}

export function resolveWeatherMode(
  selected: LocalWeatherPreview | null | undefined,
  activeRandomWeather: ResolvedWeatherMode
): ResolvedWeatherMode {
  if (!selected) return 'clear';
  if (selected === 'random') {
    return isResolvedWeatherMode(activeRandomWeather) ? activeRandomWeather : 'clear';
  }
  return selected;
}

/**
 * Returns the maximum active instanced raindrop road splash ripples for a quality tier.
 */
export function getRainRippleLimit(quality: QualityTier): number {
  switch (quality) {
    case 'low':
      return 45;
    case 'medium':
      return 90;
    case 'high':
      return 140;
  }
}

/**
 * Deterministic snow intensity curve used for road textures and particles.
 * Keeps asphalt lanes clearly legible with edge-heavy banks and sparse road drifts.
 */
export function getSnowRoadBankFactor(u: number): number {
  const clamped = Math.min(1, Math.max(0, u));
  const edgeDist = Math.min(clamped, 1 - clamped); // 0 at edge, 0.5 at centerline
  if (edgeDist >= 0.22) return 0;
  const t = 1 - edgeDist / 0.22;
  return t * t * (3 - 2 * t);
}

/**
 * Smooth expanding ring envelope for a raindrop splash ripple over normalized life [0..1].
 */
export function evaluateRainRippleEnvelope(progress: number): {
  scale: number;
  opacity: number;
} {
  const t = Math.min(1, Math.max(0, progress));
  const easeOut = 1 - (1 - t) * (1 - t);
  const fadeIn = Math.min(1, t / 0.12);
  const fadeOut = Math.pow(1 - t, 1.35);
  return {
    scale: 0.18 + easeOut * 1.15,
    opacity: fadeIn * fadeOut,
  };
}
