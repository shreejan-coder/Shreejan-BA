import type { TimeOfDayId } from './types';

export type FixedTimeOfDayId = Exclude<TimeOfDayId, 'auto'>;

export const AUTO_CYCLE_DURATION_SEC = 480; // 8 minutes full smooth day-to-night cycle (2m per phase)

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
  sunRays: number;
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
  gradeSaturation: number;
  gradeContrast: number;
  gradeShadowTint: [number, number, number];
  gradeHighlightTint: [number, number, number];
  vignetteIntensity: number;
  cloudOpacity: number;
  nightWeight: number;
  goldenWeight: number;
  bloomStrength: number;
}

export const TIME_LIGHTING_PRESETS: Record<FixedTimeOfDayId, TimeLightingPreset> = {
  // Bright crisp Himalayan morning: vivid blue sky, warm golden sun rays, small white clouds, gentle dawn mist
  morning: {
    sunDir: [154, 40, -52],
    moonDir: [-96, 36, -120],
    sunColor: 0xffe0b2,
    sunIntensity: 2.41,
    hemiSky: 0xbde0ff,
    hemiGround: 0x7b887e,
    hemiIntensity: 0.94,
    rimColor: 0xb8dcff,
    rimIntensity: 0.44,
    skyBg: 0x78bcf5,
    fogColor: 0xcbe3f7,
    fogDensityScale: 0.88,
    skyDomeTint: 0xe6f2ff,
    cloudDiffuse: 0xf7f9fc,
    cloudEmissive: 0xeff4fa,
    cloudEmissiveIntensity: 0.36,
    sunCoreColor: 0xfff8e1,
    sunHaloColor: 0xffd796,
    sunHaloOpacity: 0.34,
    sunOpacity: 1.0,
    sunRays: 1.0,
    moonOpacity: 0.08,
    starOpacity: 0.0,
    streetLightLevel: 0.0,
    headlightLevel: 0.0,
    exposure: 0.96,
    envIntensity: 0.50,
    skyTopColor: 0x2074d8,
    skyMidColor: 0x4ca4f2,
    skyHorizonColor: 0xc2e2fc,
    gradeWarmth: 0.025,
    gradeSaturation: 1.04,
    gradeContrast: 1.02,
    gradeShadowTint: [0.002, 0.010, 0.024],
    gradeHighlightTint: [0.024, 0.018, 0.004],
    vignetteIntensity: 0.045,
    cloudOpacity: 0.92,
    nightWeight: 0.0,
    goldenWeight: 0.0,
    bloomStrength: 0.0,
  },
  // Bright alpine daytime: vivid blue sky, crisp small white clouds, sunlit road & lush hillsides
  afternoon: {
    sunDir: [96, 128, 72],
    moonDir: [-96, -40, -120],
    sunColor: 0xfff8ea,
    sunIntensity: 2.68,
    hemiSky: 0xe0f0ff,
    hemiGround: 0x8e9268,
    hemiIntensity: 0.95,
    rimColor: 0xe6f2ff,
    rimIntensity: 0.25,
    skyBg: 0x5ab4f2,
    fogColor: 0xcce4f5,
    fogDensityScale: 0.50,
    skyDomeTint: 0xd9eefc,
    cloudDiffuse: 0xf7f9fb,
    cloudEmissive: 0xf0f4f8,
    cloudEmissiveIntensity: 0.38,
    sunCoreColor: 0xfffaf0,
    sunHaloColor: 0xfff0cc,
    sunHaloOpacity: 0.22,
    sunOpacity: 1.0,
    sunRays: 0.0,
    moonOpacity: 0.0,
    starOpacity: 0.0,
    streetLightLevel: 0.0,
    headlightLevel: 0.0,
    exposure: 0.99,
    envIntensity: 0.43,
    skyTopColor: 0x207ce0,
    skyMidColor: 0x4eacf2,
    skyHorizonColor: 0xc2e2fc,
    gradeWarmth: 0.022,
    gradeSaturation: 1.04,
    gradeContrast: 1.02,
    gradeShadowTint: [0.002, 0.006, 0.010],
    gradeHighlightTint: [0.018, 0.016, 0.002],
    vignetteIntensity: 0.045,
    cloudOpacity: 0.92,
    nightWeight: 0.0,
    goldenWeight: 0.0,
    bloomStrength: 0.0,
  },
  // Radiant golden-hour sunset: bright sunlit amber warmth, luminous sky, lifted shadows
  golden_hour: {
    sunDir: [-156, 38, 46],
    moonDir: [74, 34, -142],
    sunColor: 0xffbc75,
    sunIntensity: 2.81,
    hemiSky: 0xf2c6a6,
    hemiGround: 0x7e6858,
    hemiIntensity: 0.92,
    rimColor: 0xb2c4f0,
    rimIntensity: 0.47,
    skyBg: 0xd99e82,
    fogColor: 0xeac09c,
    fogDensityScale: 0.86,
    skyDomeTint: 0xffd7b0,
    cloudDiffuse: 0xf5eae0,
    cloudEmissive: 0xf2b088,
    cloudEmissiveIntensity: 0.40,
    sunCoreColor: 0xfff2cc,
    sunHaloColor: 0xffad6b,
    sunHaloOpacity: 0.48,
    sunOpacity: 1.0,
    sunRays: 0.0,
    moonOpacity: 0.12,
    starOpacity: 0.02,
    streetLightLevel: 0.0,
    headlightLevel: 0.0,
    exposure: 1.01,
    envIntensity: 0.48,
    skyTopColor: 0x3b76c9,
    skyMidColor: 0xd49678,
    skyHorizonColor: 0xffcf94,
    gradeWarmth: 0.052,
    gradeSaturation: 1.08,
    gradeContrast: 1.03,
    gradeShadowTint: [0.016, 0.002, 0.022],
    gradeHighlightTint: [0.044, 0.022, -0.016],
    vignetteIntensity: 0.06,
    cloudOpacity: 0.92,
    nightWeight: 0.0,
    goldenWeight: 1.0,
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
    sunRays: 0.0,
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
    gradeSaturation: 0.98,
    gradeContrast: 1.06,
    gradeShadowTint: [-0.018, -0.004, 0.032],
    gradeHighlightTint: [-0.004, 0.008, 0.024],
    vignetteIntensity: 0.10,
    cloudOpacity: 0.16,
    nightWeight: 1.0,
    goldenWeight: 0.0,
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

function slerpDirTuple(
  a: [number, number, number],
  b: [number, number, number],
  t: number
): [number, number, number] {
  const lenA = Math.hypot(a[0], a[1], a[2]) || 1;
  const lenB = Math.hypot(b[0], b[1], b[2]) || 1;
  const ax = a[0] / lenA;
  const ay = a[1] / lenA;
  const az = a[2] / lenA;
  const bx = b[0] / lenB;
  const by = b[1] / lenB;
  const bz = b[2] / lenB;
  const dot = Math.max(-1, Math.min(1, ax * bx + ay * by + az * bz));
  const outLen = lerpNumber(lenA, lenB, t);
  if (dot > 0.9995) {
    return [
      lerpNumber(a[0], b[0], t),
      lerpNumber(a[1], b[1], t),
      lerpNumber(a[2], b[2], t),
    ];
  }
  const theta = Math.acos(dot);
  const sinTheta = Math.sin(theta) || 1;
  const wa = Math.sin((1 - t) * theta) / sinTheta;
  const wb = Math.sin(t * theta) / sinTheta;
  return [
    (ax * wa + bx * wb) * outLen,
    (ay * wa + by * wb) * outLen,
    (az * wa + bz * wb) * outLen,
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
  // Calm, nearly-uniform easing avoids the steep 1.875x midpoint speed spike of smootherstep
  const smoothFrac = rawFrac * 0.78 + smoothstep01(rawFrac) * 0.22;

  const idA = PHASE_ORDER[idxA];
  const idB = PHASE_ORDER[idxB];
  const a = TIME_LIGHTING_PRESETS[idA];
  const b = TIME_LIGHTING_PRESETS[idB];
  const nearestId = rawFrac < 0.5 ? idA : idB;

  // Smoothly fade street lights and car headlights in as dusk deepens and out as dawn breaks
  let nightLightFactor = 0;
  if (idB === 'night') {
    nightLightFactor = smoothstep01((smoothFrac - 0.35) / 0.65);
  } else if (idA === 'night') {
    nightLightFactor = smoothstep01(1 - smoothFrac / 0.55);
  }

  return {
    sunDir: slerpDirTuple(a.sunDir, b.sunDir, smoothFrac),
    moonDir: slerpDirTuple(a.moonDir, b.moonDir, smoothFrac),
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
    sunRays: lerpNumber(a.sunRays, b.sunRays, smoothFrac),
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
    gradeSaturation: lerpNumber(a.gradeSaturation, b.gradeSaturation, smoothFrac),
    gradeContrast: lerpNumber(a.gradeContrast, b.gradeContrast, smoothFrac),
    gradeShadowTint: [
      lerpNumber(a.gradeShadowTint[0], b.gradeShadowTint[0], smoothFrac),
      lerpNumber(a.gradeShadowTint[1], b.gradeShadowTint[1], smoothFrac),
      lerpNumber(a.gradeShadowTint[2], b.gradeShadowTint[2], smoothFrac),
    ],
    gradeHighlightTint: [
      lerpNumber(a.gradeHighlightTint[0], b.gradeHighlightTint[0], smoothFrac),
      lerpNumber(a.gradeHighlightTint[1], b.gradeHighlightTint[1], smoothFrac),
      lerpNumber(a.gradeHighlightTint[2], b.gradeHighlightTint[2], smoothFrac),
    ],
    vignetteIntensity: lerpNumber(a.vignetteIntensity, b.vignetteIntensity, smoothFrac),
    cloudOpacity: lerpNumber(a.cloudOpacity, b.cloudOpacity, smoothFrac),
    nightWeight: lerpNumber(a.nightWeight, b.nightWeight, smoothFrac),
    goldenWeight: lerpNumber(a.goldenWeight, b.goldenWeight, smoothFrac),
    bloomStrength: lerpNumber(a.bloomStrength, b.bloomStrength, smoothFrac),
    activePhaseId: nearestId,
    activePhaseLabel: PHASE_LABELS[nearestId],
    cycleProgress,
  };
}

export const MANUAL_TIME_TRANSITION_SEC = 8.0;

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
  // Gentle blended curve prevents fast acceleration through midday/dusk
  const t = rawT * 0.35 + smoothstep01(rawT) * 0.65;
  return {
    sunDir: slerpDirTuple(from.sunDir, to.sunDir, t),
    moonDir: slerpDirTuple(from.moonDir, to.moonDir, t),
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
    sunRays: lerpNumber(from.sunRays, to.sunRays, t),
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
    gradeSaturation: lerpNumber(from.gradeSaturation, to.gradeSaturation, t),
    gradeContrast: lerpNumber(from.gradeContrast, to.gradeContrast, t),
    gradeShadowTint: [
      lerpNumber(from.gradeShadowTint[0], to.gradeShadowTint[0], t),
      lerpNumber(from.gradeShadowTint[1], to.gradeShadowTint[1], t),
      lerpNumber(from.gradeShadowTint[2], to.gradeShadowTint[2], t),
    ],
    gradeHighlightTint: [
      lerpNumber(from.gradeHighlightTint[0], to.gradeHighlightTint[0], t),
      lerpNumber(from.gradeHighlightTint[1], to.gradeHighlightTint[1], t),
      lerpNumber(from.gradeHighlightTint[2], to.gradeHighlightTint[2], t),
    ],
    vignetteIntensity: lerpNumber(from.vignetteIntensity, to.vignetteIntensity, t),
    cloudOpacity: lerpNumber(from.cloudOpacity, to.cloudOpacity, t),
    nightWeight: lerpNumber(from.nightWeight, to.nightWeight, t),
    goldenWeight: lerpNumber(from.goldenWeight, to.goldenWeight, t),
    bloomStrength: lerpNumber(from.bloomStrength, to.bloomStrength, t),
    activePhaseId: t < 0.5 ? from.activePhaseId : to.activePhaseId,
    activePhaseLabel: t < 0.5 ? from.activePhaseLabel : to.activePhaseLabel,
    cycleProgress: lerpNumber(from.cycleProgress, to.cycleProgress, t),
  };
}

