import type { TimeOfDayId } from './types';

export type FixedTimeOfDayId = Exclude<TimeOfDayId, 'auto'>;

export const AUTO_CYCLE_DURATION_SEC = 300; // 5 minutes full day-to-night cycle

export interface TimeLightingPreset {
  sunDir: [number, number, number];
  moonDir: [number, number, number];
  sunColor: number;
  sunIntensity: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  rimColor: number;
  rimIntensity: number;
  skyBg: number;
  fogColor: number;
  fogDensityScale: number;
  skyDomeTint: number;
  cloudDiffuse: number;
  cloudEmissive: number;
  cloudEmissiveIntensity: number;
  sunCoreColor: number;
  sunHaloColor: number;
  sunHaloOpacity: number;
  sunOpacity: number;
  moonOpacity: number;
  starOpacity: number;
  streetLightLevel: number;
  headlightLevel: number;
  exposure: number;
  envIntensity: number;
  skyTopColor: number;
  skyMidColor: number;
  skyHorizonColor: number;
  gradeWarmth: number;
  bloomStrength: number;
}

export const TIME_LIGHTING_PRESETS: Record<FixedTimeOfDayId, TimeLightingPreset> = {
  // Crisp early mountain dawn: low rose-gold eastern sun, misty pale-lavender shadows, faint fading moon
  morning: {
    sunDir: [154, 40, -52],
    moonDir: [-96, 36, -120],
    sunColor: 0xffc68a,
    sunIntensity: 1.92,
    hemiSky: 0x9ac4ec,
    hemiGround: 0x62707c,
    hemiIntensity: 0.78,
    rimColor: 0x98c4f4,
    rimIntensity: 0.46,
    skyBg: 0xc2d2e8,
    fogColor: 0xd9bfac,
    fogDensityScale: 1.32,
    skyDomeTint: 0xffd7b8,
    cloudDiffuse: 0xf4ebe2,
    cloudEmissive: 0xe6b596,
    cloudEmissiveIntensity: 0.34,
    sunCoreColor: 0xfff3d0,
    sunHaloColor: 0xffbc7e,
    sunHaloOpacity: 0.38,
    sunOpacity: 1.0,
    moonOpacity: 0.14,
    starOpacity: 0.0,
    streetLightLevel: 0.0,
    headlightLevel: 0.0,
    exposure: 0.90,
    envIntensity: 0.44,
    skyTopColor: 0x265cae,
    skyMidColor: 0x6da6de,
    skyHorizonColor: 0xebc2a4,
    gradeWarmth: 0.035,
    bloomStrength: 0.0,
  },
  // Crisp alpine afternoon: balanced anime daylight palette (#65B5E8 sky, #F3F5F3 clouds, #FFF2D9 sun)
  afternoon: {
    sunDir: [96, 128, 72],
    moonDir: [-96, -40, -120],
    sunColor: 0xfff2d9,
    sunIntensity: 2.15,
    hemiSky: 0xd4e4f2,
    hemiGround: 0x767858,
    hemiIntensity: 0.76,
    rimColor: 0xdbe6f0,
    rimIntensity: 0.18,
    skyBg: 0x65b5e8,
    fogColor: 0xc2d7e2,
    fogDensityScale: 0.58,
    skyDomeTint: 0xc8e4f5,
    cloudDiffuse: 0xf3f5f3,
    cloudEmissive: 0xe8ecea,
    cloudEmissiveIntensity: 0.24,
    sunCoreColor: 0xfff6e3,
    sunHaloColor: 0xffe8bf,
    sunHaloOpacity: 0.18,
    sunOpacity: 1.0,
    moonOpacity: 0.0,
    starOpacity: 0.0,
    streetLightLevel: 0.0,
    headlightLevel: 0.0,
    exposure: 0.89,
    envIntensity: 0.34,
    skyTopColor: 0x3b8ed6,
    skyMidColor: 0x65b5e8,
    skyHorizonColor: 0xbde0f5,
    gradeWarmth: 0.032,
    bloomStrength: 0.0,
  },
  // Cinematic golden-hour sunset: warm amber sun, soft rose-pink mid-sky, cool lavender shadows
  golden_hour: {
    sunDir: [-156, 38, 46],
    moonDir: [74, 34, -142],
    sunColor: 0xffa65c,
    sunIntensity: 2.42,
    hemiSky: 0xdca88e,
    hemiGround: 0x5d494e,
    hemiIntensity: 0.76,
    rimColor: 0x98ace2,
    rimIntensity: 0.44,
    skyBg: 0xbe8675,
    fogColor: 0xdca98d,
    fogDensityScale: 1.08,
    skyDomeTint: 0xffc69a,
    cloudDiffuse: 0xf6cbb2,
    cloudEmissive: 0xf0926e,
    cloudEmissiveIntensity: 0.38,
    sunCoreColor: 0xffecc0,
    sunHaloColor: 0xff9456,
    sunHaloOpacity: 0.44,
    sunOpacity: 1.0,
    moonOpacity: 0.16,
    starOpacity: 0.05,
    streetLightLevel: 0.0,
    headlightLevel: 0.0,
    exposure: 0.92,
    envIntensity: 0.42,
    skyTopColor: 0x26407d,
    skyMidColor: 0xb66c6d,
    skyHorizonColor: 0xf2b578,
    gradeWarmth: 0.048,
    bloomStrength: 0.0,
  },
  // Atmospheric moonlit Himalayan night: deep blue sky, soft moonlight, clear driving visibility
  night: {
    sunDir: [-82, 128, -118],
    moonDir: [144, 34, -42],
    sunColor: 0x769ad8,
    sunIntensity: 0.48,
    hemiSky: 0x1b2d52,
    hemiGround: 0x0a0e1a,
    hemiIntensity: 0.34,
    rimColor: 0x4c7cc8,
    rimIntensity: 0.2,
    skyBg: 0x080f24,
    fogColor: 0x101934,
    fogDensityScale: 1.15,
    skyDomeTint: 0x0e1836,
    cloudDiffuse: 0x243456,
    cloudEmissive: 0x13203d,
    cloudEmissiveIntensity: 0.14,
    sunCoreColor: 0x93c5fd,
    sunHaloColor: 0x3b82f6,
    sunHaloOpacity: 0.0,
    sunOpacity: 0.0,
    moonOpacity: 1.0,
    starOpacity: 1.0,
    streetLightLevel: 1.0,
    headlightLevel: 1.0,
    exposure: 0.96,
    envIntensity: 0.14,
    skyTopColor: 0x040818,
    skyMidColor: 0x101b3b,
    skyHorizonColor: 0x252b4c,
    gradeWarmth: -0.02,
    bloomStrength: 0.0,
  },
};

export interface EvaluatedTimeLighting extends TimeLightingPreset {
  activePhaseId: FixedTimeOfDayId;
  activePhaseLabel: string;
  cycleProgress: number; // 0..1 when auto
}

const PHASE_ORDER: FixedTimeOfDayId[] = ['morning', 'afternoon', 'golden_hour', 'night'];
const PHASE_LABELS: Record<FixedTimeOfDayId, string> = {
  morning: 'Morning',
  afternoon: 'Afternoon',
  golden_hour: 'Golden Hour',
  night: 'Night',
};

function lerpNumber(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpHexColor(hexA: number, hexB: number, t: number): number {
  const ar = (hexA >> 16) & 0xff;
  const ag = (hexA >> 8) & 0xff;
  const ab = hexA & 0xff;
  const br = (hexB >> 16) & 0xff;
  const bg = (hexB >> 8) & 0xff;
  const bb = hexB & 0xff;
  const r = Math.round(lerpNumber(ar, br, t)) & 0xff;
  const g = Math.round(lerpNumber(ag, bg, t)) & 0xff;
  const b = Math.round(lerpNumber(ab, bb, t)) & 0xff;
  return (r << 16) | (g << 8) | b;
}

function lerpVec3Tuple(
  a: [number, number, number],
  b: [number, number, number],
  t: number
): [number, number, number] {
  return [
    lerpNumber(a[0], b[0], t),
    lerpNumber(a[1], b[1], t),
    lerpNumber(a[2], b[2], t),
  ];
}

export function getAutoPhaseStartSeconds(phaseId: FixedTimeOfDayId): number {
  const idx = PHASE_ORDER.indexOf(phaseId);
  return ((idx < 0 ? 0 : idx) / PHASE_ORDER.length) * AUTO_CYCLE_DURATION_SEC;
}

export function evaluateTimeLighting(
  timeOfDay: TimeOfDayId,
  autoElapsedSec = 0
): EvaluatedTimeLighting {
  if (timeOfDay !== 'auto') {
    const preset = TIME_LIGHTING_PRESETS[timeOfDay];
    return {
      ...preset,
      activePhaseId: timeOfDay,
      activePhaseLabel: PHASE_LABELS[timeOfDay],
      cycleProgress: 0,
    };
  }

  const wrappedSec =
    ((autoElapsedSec % AUTO_CYCLE_DURATION_SEC) + AUTO_CYCLE_DURATION_SEC) %
    AUTO_CYCLE_DURATION_SEC;
  const cycleProgress = wrappedSec / AUTO_CYCLE_DURATION_SEC;
  const scaled = cycleProgress * PHASE_ORDER.length;
  const idxA = Math.floor(scaled) % PHASE_ORDER.length;
  const idxB = (idxA + 1) % PHASE_ORDER.length;
  const rawFrac = scaled - Math.floor(scaled);
  // Smooth ease-in-out S-curve so each time of day settles gently before transitioning
  const smoothFrac = rawFrac * rawFrac * (3 - 2 * rawFrac);

  const idA = PHASE_ORDER[idxA];
  const idB = PHASE_ORDER[idxB];
  const a = TIME_LIGHTING_PRESETS[idA];
  const b = TIME_LIGHTING_PRESETS[idB];
  const nearestId = rawFrac < 0.5 ? idA : idB;

  // Keep street lights and car headlights off throughout daytime and turn them on only as night arrives
  let nightLightFactor = 0;
  if (idB === 'night') {
    nightLightFactor = smoothFrac > 0.45 ? (smoothFrac - 0.45) / 0.55 : 0;
  } else if (idA === 'night') {
    nightLightFactor = smoothFrac < 0.35 ? 1 - smoothFrac / 0.35 : 0;
  }

  return {
    sunDir: lerpVec3Tuple(a.sunDir, b.sunDir, smoothFrac),
    moonDir: lerpVec3Tuple(a.moonDir, b.moonDir, smoothFrac),
    sunColor: lerpHexColor(a.sunColor, b.sunColor, smoothFrac),
    sunIntensity: lerpNumber(a.sunIntensity, b.sunIntensity, smoothFrac),
    hemiSky: lerpHexColor(a.hemiSky, b.hemiSky, smoothFrac),
    hemiGround: lerpHexColor(a.hemiGround, b.hemiGround, smoothFrac),
    hemiIntensity: lerpNumber(a.hemiIntensity, b.hemiIntensity, smoothFrac),
    rimColor: lerpHexColor(a.rimColor, b.rimColor, smoothFrac),
    rimIntensity: lerpNumber(a.rimIntensity, b.rimIntensity, smoothFrac),
    skyBg: lerpHexColor(a.skyBg, b.skyBg, smoothFrac),
    fogColor: lerpHexColor(a.fogColor, b.fogColor, smoothFrac),
    fogDensityScale: lerpNumber(a.fogDensityScale, b.fogDensityScale, smoothFrac),
    skyDomeTint: lerpHexColor(a.skyDomeTint, b.skyDomeTint, smoothFrac),
    cloudDiffuse: lerpHexColor(a.cloudDiffuse, b.cloudDiffuse, smoothFrac),
    cloudEmissive: lerpHexColor(a.cloudEmissive, b.cloudEmissive, smoothFrac),
    cloudEmissiveIntensity: lerpNumber(
      a.cloudEmissiveIntensity,
      b.cloudEmissiveIntensity,
      smoothFrac
    ),
    sunCoreColor: lerpHexColor(a.sunCoreColor, b.sunCoreColor, smoothFrac),
    sunHaloColor: lerpHexColor(a.sunHaloColor, b.sunHaloColor, smoothFrac),
    sunHaloOpacity: lerpNumber(a.sunHaloOpacity, b.sunHaloOpacity, smoothFrac),
    sunOpacity: lerpNumber(a.sunOpacity, b.sunOpacity, smoothFrac),
    moonOpacity: lerpNumber(a.moonOpacity, b.moonOpacity, smoothFrac),
    starOpacity: lerpNumber(a.starOpacity, b.starOpacity, smoothFrac),
    streetLightLevel: nightLightFactor,
    headlightLevel: nightLightFactor,
    exposure: lerpNumber(a.exposure, b.exposure, smoothFrac),
    envIntensity: lerpNumber(a.envIntensity, b.envIntensity, smoothFrac),
    skyTopColor: lerpHexColor(a.skyTopColor, b.skyTopColor, smoothFrac),
    skyMidColor: lerpHexColor(a.skyMidColor, b.skyMidColor, smoothFrac),
    skyHorizonColor: lerpHexColor(a.skyHorizonColor, b.skyHorizonColor, smoothFrac),
    gradeWarmth: lerpNumber(a.gradeWarmth, b.gradeWarmth, smoothFrac),
    bloomStrength: lerpNumber(a.bloomStrength, b.bloomStrength, smoothFrac),
    activePhaseId: nearestId,
    activePhaseLabel: PHASE_LABELS[nearestId],
    cycleProgress,
  };
}

export const MANUAL_TIME_TRANSITION_SEC = 3.8;

export function smoothstep01(t: number): number {
  const c = Math.max(0, Math.min(1, Number.isFinite(t) ? t : 1));
  return c * c * (3 - 2 * c);
}

/**
 * Smoothly blends every lighting, sky, cloud, fog, exposure, and grade parameter
 * between two EvaluatedTimeLighting snapshots using a smoothstep curve.
 * Preserves the exact authored colors and intensities of TIME_LIGHTING_PRESETS at t=0 and t=1.
 */
export function interpolateTimeLighting(
  from: EvaluatedTimeLighting,
  to: EvaluatedTimeLighting,
  rawT: number
): EvaluatedTimeLighting {
  if (rawT <= 0) return from;
  if (rawT >= 1) return to;
  const t = smoothstep01(rawT);
  return {
    sunDir: lerpVec3Tuple(from.sunDir, to.sunDir, t),
    moonDir: lerpVec3Tuple(from.moonDir, to.moonDir, t),
    sunColor: lerpHexColor(from.sunColor, to.sunColor, t),
    sunIntensity: lerpNumber(from.sunIntensity, to.sunIntensity, t),
    hemiSky: lerpHexColor(from.hemiSky, to.hemiSky, t),
    hemiGround: lerpHexColor(from.hemiGround, to.hemiGround, t),
    hemiIntensity: lerpNumber(from.hemiIntensity, to.hemiIntensity, t),
    rimColor: lerpHexColor(from.rimColor, to.rimColor, t),
    rimIntensity: lerpNumber(from.rimIntensity, to.rimIntensity, t),
    skyBg: lerpHexColor(from.skyBg, to.skyBg, t),
    fogColor: lerpHexColor(from.fogColor, to.fogColor, t),
    fogDensityScale: lerpNumber(from.fogDensityScale, to.fogDensityScale, t),
    skyDomeTint: lerpHexColor(from.skyDomeTint, to.skyDomeTint, t),
    cloudDiffuse: lerpHexColor(from.cloudDiffuse, to.cloudDiffuse, t),
    cloudEmissive: lerpHexColor(from.cloudEmissive, to.cloudEmissive, t),
    cloudEmissiveIntensity: lerpNumber(
      from.cloudEmissiveIntensity,
      to.cloudEmissiveIntensity,
      t
    ),
    sunCoreColor: lerpHexColor(from.sunCoreColor, to.sunCoreColor, t),
    sunHaloColor: lerpHexColor(from.sunHaloColor, to.sunHaloColor, t),
    sunHaloOpacity: lerpNumber(from.sunHaloOpacity, to.sunHaloOpacity, t),
    sunOpacity: lerpNumber(from.sunOpacity, to.sunOpacity, t),
    moonOpacity: lerpNumber(from.moonOpacity, to.moonOpacity, t),
    starOpacity: lerpNumber(from.starOpacity, to.starOpacity, t),
    streetLightLevel: lerpNumber(from.streetLightLevel, to.streetLightLevel, t),
    headlightLevel: lerpNumber(from.headlightLevel, to.headlightLevel, t),
    exposure: lerpNumber(from.exposure, to.exposure, t),
    envIntensity: lerpNumber(from.envIntensity, to.envIntensity, t),
    skyTopColor: lerpHexColor(from.skyTopColor, to.skyTopColor, t),
    skyMidColor: lerpHexColor(from.skyMidColor, to.skyMidColor, t),
    skyHorizonColor: lerpHexColor(from.skyHorizonColor, to.skyHorizonColor, t),
    gradeWarmth: lerpNumber(from.gradeWarmth, to.gradeWarmth, t),
    bloomStrength: lerpNumber(from.bloomStrength, to.bloomStrength, t),
    activePhaseId: t < 0.5 ? from.activePhaseId : to.activePhaseId,
    activePhaseLabel: t < 0.5 ? from.activePhaseLabel : to.activePhaseLabel,
    cycleProgress: lerpNumber(from.cycleProgress, to.cycleProgress, t),
  };
}

