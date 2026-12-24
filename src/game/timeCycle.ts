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
    sunDir: [168, 28, -56],
    moonDir: [-96, 36, -120],
    sunColor: 0xffc68a,
    sunIntensity: 2.24,
    hemiSky: 0x89bee8,
    hemiGround: 0x425061,
    hemiIntensity: 0.68,
    rimColor: 0x93c5fd,
    rimIntensity: 0.46,
    skyBg: 0xd6dced,
    fogColor: 0xe6cbb8,
    fogDensityScale: 1.32,
    skyDomeTint: 0xffd7b8,
    cloudDiffuse: 0xfff0e0,
    cloudEmissive: 0xffbe98,
    cloudEmissiveIntensity: 0.48,
    sunCoreColor: 0xfff1c9,
    sunHaloColor: 0xffb878,
    sunHaloOpacity: 0.52,
    sunOpacity: 1.0,
    moonOpacity: 0.12,
    starOpacity: 0.0,
    streetLightLevel: 0.0,
    headlightLevel: 0.0,
    exposure: 1.05,
    envIntensity: 0.46,
    skyTopColor: 0x3b6cb0,
    skyMidColor: 0x95b6df,
    skyHorizonColor: 0xf4cfb2,
    gradeWarmth: 0.04,
    bloomStrength: 0.16,
  },
  // Crisp alpine afternoon: vivid cobalt sky, warm white sunlight, balanced shadow contrast
  afternoon: {
    sunDir: [96, 128, 72],
    moonDir: [-96, -40, -120],
    sunColor: 0xfffaf0,
    sunIntensity: 3.1,
    hemiSky: 0x74c2ff,
    hemiGround: 0x6f5e42,
    hemiIntensity: 0.78,
    rimColor: 0xdbf0ff,
    rimIntensity: 0.36,
    skyBg: 0x3b95ea,
    fogColor: 0x9cd1f7,
    fogDensityScale: 0.64,
    skyDomeTint: 0xc2e6ff,
    cloudDiffuse: 0xffffff,
    cloudEmissive: 0xdbeafe,
    cloudEmissiveIntensity: 0.42,
    sunCoreColor: 0xffffff,
    sunHaloColor: 0xfef3c7,
    sunHaloOpacity: 0.28,
    sunOpacity: 1.0,
    moonOpacity: 0.0,
    starOpacity: 0.0,
    streetLightLevel: 0.0,
    headlightLevel: 0.0,
    exposure: 1.04,
    envIntensity: 0.58,
    skyTopColor: 0x1d62b8,
    skyMidColor: 0x5caae8,
    skyHorizonColor: 0xc6e6fa,
    gradeWarmth: 0.02,
    bloomStrength: 0.12,
  },
  // Cinematic golden-hour sunset (Reference 3 mood): fiery orange sun, pink/magenta mid-sky, violet zenith, cool shadows
  golden_hour: {
    sunDir: [-172, 20, 48],
    moonDir: [74, 34, -142],
    sunColor: 0xffa458,
    sunIntensity: 3.05,
    hemiSky: 0xe6ad8a,
    hemiGround: 0x45353d,
    hemiIntensity: 0.78,
    rimColor: 0x8ea4ec,
    rimIntensity: 0.52,
    skyBg: 0xc98a70,
    fogColor: 0xeab48d,
    fogDensityScale: 1.02,
    skyDomeTint: 0xffc088,
    cloudDiffuse: 0xffceb0,
    cloudEmissive: 0xff9368,
    cloudEmissiveIntensity: 0.52,
    sunCoreColor: 0xffe8b4,
    sunHaloColor: 0xff8a46,
    sunHaloOpacity: 0.58,
    sunOpacity: 1.0,
    moonOpacity: 0.18,
    starOpacity: 0.06,
    streetLightLevel: 0.0,
    headlightLevel: 0.0,
    exposure: 1.1,
    envIntensity: 0.46,
    skyTopColor: 0x2c4b84,
    skyMidColor: 0xc98064,
    skyHorizonColor: 0xffc47e,
    gradeWarmth: 0.065,
    bloomStrength: 0.2,
  },
  // Atmospheric moonlit Himalayan night (Reference 1 mood): velvety indigo sky, crisp warm headlights & street lamps
  night: {
    sunDir: [-82, 128, -118],
    moonDir: [144, 34, -42],
    sunColor: 0x6f94d4,
    sunIntensity: 0.42,
    hemiSky: 0x162444,
    hemiGround: 0x070a14,
    hemiIntensity: 0.28,
    rimColor: 0x4876c4,
    rimIntensity: 0.18,
    skyBg: 0x060b1d,
    fogColor: 0x0c1328,
    fogDensityScale: 1.15,
    skyDomeTint: 0x0a1330,
    cloudDiffuse: 0x1f2d4c,
    cloudEmissive: 0x101a34,
    cloudEmissiveIntensity: 0.14,
    sunCoreColor: 0x93c5fd,
    sunHaloColor: 0x3b82f6,
    sunHaloOpacity: 0.0,
    sunOpacity: 0.0,
    moonOpacity: 1.0,
    starOpacity: 1.0,
    streetLightLevel: 1.0,
    headlightLevel: 1.0,
    exposure: 0.94,
    envIntensity: 0.14,
    skyTopColor: 0x030612,
    skyMidColor: 0x0d1634,
    skyHorizonColor: 0x222242,
    gradeWarmth: -0.02,
    bloomStrength: 0.30,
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
