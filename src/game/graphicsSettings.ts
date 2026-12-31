export type GraphicsPresetId =
  | 'auto'
  | 'low'
  | 'medium'
  | 'high'
  | 'ultra'
  | 'cinematic'
  | 'custom';

export type CoreGraphicsPresetId = Exclude<GraphicsPresetId, 'auto' | 'custom'>;

export type QualityTier = 'low' | 'medium' | 'high';
export type ShadowQualityTier = 'off' | 'contact' | 'low' | 'medium' | 'high' | 'ultra';
export type FpsLimitOption = 'auto' | 30 | 45 | 60 | 90 | 120 | 'unlimited';
export type VehicleMaterialTier = 'standard' | 'pbr' | 'clearcoat';
export type ReflectionTier = 'off' | 'low' | 'medium' | 'high';

export interface GraphicsSettings {
  preset: GraphicsPresetId;
  // Display
  resolutionScale: number; // 0.5 .. 1.25
  maxDpr: number; // 1.0 .. 2.0
  brightness: number; // 0.5 .. 1.5 (1.0 = default exposure)
  fpsLimit: FpsLimitOption;
  autoOptimize: boolean;
  batterySaver: boolean;
  // Environment
  textureQuality: QualityTier;
  treeQuality: QualityTier;
  grassDensity: number; // 0.0 .. 1.0
  renderDistanceScale: number; // 0.5 .. 1.4
  // Lighting
  shadowQuality: ShadowQualityTier;
  shadowResolution: 512 | 1024 | 2048 | 4096;
  shadowDistance: number; // 16 .. 56
  fogQuality: 'low' | 'high';
  // Vehicle
  vehicleMaterialQuality: VehicleMaterialTier;
  reflectionQuality: ReflectionTier;
  waterReflectionQuality: 'off' | 'low' | 'high';
  // Effects
  particleQuality: QualityTier;
  smokeQuality: QualityTier;
  tireMarkLimit: number; // 40 .. 480
  weatherQuality: QualityTier;
  nitroEffectsQuality: QualityTier;
  // Post-Processing (Bloom intentionally removed for crisp matte anime visuals)
  antialias: boolean;
  colorGrading: boolean;
  vignette: boolean;
  motionBlur: boolean;
  // Diagnostics
  showPerfOverlay: boolean;
}

export interface GraphicsPresetMeta {
  id: GraphicsPresetId;
  label: string;
  shortDesc: string;
}

export const GRAPHICS_PRESETS_META: GraphicsPresetMeta[] = [
  { id: 'auto', label: 'Auto', shortDesc: 'Automatically selects the best preset for your device' },
  { id: 'low', label: 'Low', shortDesc: 'Best FPS for older phones & integrated GPUs' },
  { id: 'medium', label: 'Medium', shortDesc: 'Balanced visual quality & smooth speed' },
  { id: 'high', label: 'High', shortDesc: 'Lush foliage, crisp shadows & reflections' },
  { id: 'ultra', label: 'Ultra', shortDesc: 'Maximum detail, shadows & draw distance' },
  { id: 'cinematic', label: 'Cinematic', shortDesc: 'Peak anime grading, ultra shadows & full effects' },
];

export const GRAPHICS_PRESET_CONFIGS: Record<
  CoreGraphicsPresetId,
  GraphicsSettings
> = {
  low: {
    preset: 'low',
    resolutionScale: 0.78,
    maxDpr: 1.25,
    brightness: 1.0,
    fpsLimit: 30,
    autoOptimize: true,
    batterySaver: false,
    textureQuality: 'low',
    treeQuality: 'low',
    grassDensity: 0.3,
    renderDistanceScale: 0.75,
    shadowQuality: 'low',
    shadowResolution: 512,
    shadowDistance: 20,
    fogQuality: 'low',
    vehicleMaterialQuality: 'standard',
    reflectionQuality: 'off',
    waterReflectionQuality: 'off',
    particleQuality: 'low',
    smokeQuality: 'low',
    tireMarkLimit: 100,
    weatherQuality: 'low',
    nitroEffectsQuality: 'low',
    antialias: false,
    colorGrading: false,
    vignette: false,
    motionBlur: false,
    showPerfOverlay: false,
  },
  medium: {
    preset: 'medium',
    resolutionScale: 0.9,
    maxDpr: 1.5,
    brightness: 1.0,
    fpsLimit: 60,
    autoOptimize: true,
    batterySaver: false,
    textureQuality: 'medium',
    treeQuality: 'medium',
    grassDensity: 0.65,
    renderDistanceScale: 0.95,
    shadowQuality: 'medium',
    shadowResolution: 1024,
    shadowDistance: 28,
    fogQuality: 'high',
    vehicleMaterialQuality: 'pbr',
    reflectionQuality: 'medium',
    waterReflectionQuality: 'low',
    particleQuality: 'medium',
    smokeQuality: 'medium',
    tireMarkLimit: 220,
    weatherQuality: 'medium',
    nitroEffectsQuality: 'medium',
    antialias: true,
    colorGrading: true,
    vignette: true,
    motionBlur: false,
    showPerfOverlay: false,
  },
  high: {
    preset: 'high',
    resolutionScale: 0.96,
    maxDpr: 1.35,
    brightness: 1.0,
    fpsLimit: 60,
    autoOptimize: true,
    batterySaver: false,
    textureQuality: 'high',
    treeQuality: 'high',
    grassDensity: 0.72,
    renderDistanceScale: 0.94,
    shadowQuality: 'high',
    shadowResolution: 2048,
    shadowDistance: 30,
    fogQuality: 'high',
    vehicleMaterialQuality: 'clearcoat',
    reflectionQuality: 'high',
    waterReflectionQuality: 'low',
    particleQuality: 'medium',
    smokeQuality: 'medium',
    tireMarkLimit: 240,
    weatherQuality: 'medium',
    nitroEffectsQuality: 'medium',
    antialias: true,
    colorGrading: true,
    vignette: true,
    motionBlur: false,
    showPerfOverlay: false,
  },
  ultra: {
    preset: 'ultra',
    resolutionScale: 1.05,
    maxDpr: 2.0,
    brightness: 1.0,
    fpsLimit: 'unlimited',
    autoOptimize: false,
    batterySaver: false,
    textureQuality: 'high',
    treeQuality: 'high',
    grassDensity: 1.0,
    renderDistanceScale: 1.35,
    shadowQuality: 'ultra',
    shadowResolution: 2048,
    shadowDistance: 46,
    fogQuality: 'high',
    vehicleMaterialQuality: 'clearcoat',
    reflectionQuality: 'high',
    waterReflectionQuality: 'high',
    particleQuality: 'high',
    smokeQuality: 'high',
    tireMarkLimit: 420,
    weatherQuality: 'high',
    nitroEffectsQuality: 'high',
    antialias: true,
    colorGrading: true,
    vignette: true,
    motionBlur: true,
    showPerfOverlay: false,
  },
  cinematic: {
    preset: 'cinematic',
    resolutionScale: 1.15,
    maxDpr: 2.0,
    brightness: 1.0,
    fpsLimit: 'unlimited',
    autoOptimize: false,
    batterySaver: false,
    textureQuality: 'high',
    treeQuality: 'high',
    grassDensity: 1.0,
    renderDistanceScale: 1.4,
    shadowQuality: 'ultra',
    shadowResolution: 4096,
    shadowDistance: 52,
    fogQuality: 'high',
    vehicleMaterialQuality: 'clearcoat',
    reflectionQuality: 'high',
    waterReflectionQuality: 'high',
    particleQuality: 'high',
    smokeQuality: 'high',
    tireMarkLimit: 480,
    weatherQuality: 'high',
    nitroEffectsQuality: 'high',
    antialias: true,
    colorGrading: true,
    vignette: true,
    motionBlur: true,
    showPerfOverlay: false,
  },
};

export interface HardwareCapabilityReport {
  isWebGL2: boolean;
  isSoftwareGl: boolean;
  maxTextureSize: number;
  deviceMemoryGb: number | null;
  hardwareConcurrency: number | null;
  isMobileViewport: boolean;
  devicePixelRatio: number;
  gpuRenderer: string;
  recommendedPreset: CoreGraphicsPresetId;
}

export function probeHardwareCapabilities(isSoftwareGlOverride?: boolean): HardwareCapabilityReport {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return {
      isWebGL2: true,
      isSoftwareGl: false,
      maxTextureSize: 4096,
      deviceMemoryGb: null,
      hardwareConcurrency: 4,
      isMobileViewport: false,
      devicePixelRatio: 1,
      gpuRenderer: 'unknown',
      recommendedPreset: 'medium',
    };
  }

  let isWebGL2 = false;
  let maxTextureSize = 2048;
  let gpuRenderer = 'unknown';
  let isSoftwareGl = isSoftwareGlOverride ?? false;

  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    if (gl) {
      isWebGL2 = typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext;
      maxTextureSize = Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || 2048;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      gpuRenderer = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER) || 'unknown');
      if (isSoftwareGlOverride === undefined) {
        isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpuRenderer);
      }
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    } else {
      isSoftwareGl = true;
    }
  } catch {
    isSoftwareGl = true;
  }

  const nav = navigator as Navigator & { deviceMemory?: number };
  const deviceMemoryGb =
    typeof nav.deviceMemory === 'number' && Number.isFinite(nav.deviceMemory)
      ? nav.deviceMemory
      : null;
  const hardwareConcurrency =
    typeof navigator.hardwareConcurrency === 'number' ? navigator.hardwareConcurrency : null;
  const dpr = Math.max(1, Math.min(3, window.devicePixelRatio || 1));
  const hasCoarse =
    typeof window.matchMedia === 'function'
      ? window.matchMedia('(pointer: coarse)').matches
      : false;
  const isMobileViewport =
    hasCoarse || Math.min(window.innerWidth || 1280, window.innerHeight || 720) < 620;

  let recommendedPreset: CoreGraphicsPresetId = 'high';

  if (isSoftwareGl) {
    recommendedPreset = 'medium';
  } else if (isMobileViewport) {
    // Keep unified PC/mobile visual features (PBR vehicles, reflections, color grading, full sky)
    // on capable WebGL2 phones instead of forcing 'low' (which breaks Safari where deviceMemory is omitted).
    if (!isWebGL2 || maxTextureSize < 4096 || (deviceMemoryGb !== null && deviceMemoryGb <= 2)) {
      recommendedPreset = 'low';
    } else if (
      deviceMemoryGb !== null &&
      deviceMemoryGb <= 3 &&
      (hardwareConcurrency === null || hardwareConcurrency < 6)
    ) {
      recommendedPreset = 'low';
    } else {
      recommendedPreset = 'medium';
    }
  } else {
    const integratedGpu = /Intel.*(HD|UHD|Iris)|Mali-G5|Adreno\s*5|SwiftShader/i.test(gpuRenderer);
    const strongGpu = /RTX|RX\s*[6789]|Apple\s*M[234]|Radeon\s*Pro|GTX\s*1[06]/i.test(gpuRenderer);
    if (deviceMemoryGb !== null && deviceMemoryGb <= 4) {
      recommendedPreset = 'low';
    } else if (integratedGpu) {
      recommendedPreset = 'medium';
    } else if (strongGpu && maxTextureSize >= 8192) {
      recommendedPreset = 'high';
    } else {
      recommendedPreset = 'medium';
    }
  }

  return {
    isWebGL2,
    isSoftwareGl,
    maxTextureSize,
    deviceMemoryGb,
    hardwareConcurrency,
    isMobileViewport,
    devicePixelRatio: dpr,
    gpuRenderer,
    recommendedPreset,
  };
}

export const DESKTOP_DEFAULT_BRIGHTNESS = 0.7;
export const MOBILE_DEFAULT_BRIGHTNESS = 1.5;

export function getPresetSettings(preset: Exclude<GraphicsPresetId, 'custom'>, report?: HardwareCapabilityReport): GraphicsSettings {
  const hw = report ?? (preset === 'auto' ? probeHardwareCapabilities() : undefined);
  const targetBrightness = hw?.isMobileViewport
    ? MOBILE_DEFAULT_BRIGHTNESS
    : DESKTOP_DEFAULT_BRIGHTNESS;
  if (preset === 'auto') {
    const resolvedHw = hw ?? probeHardwareCapabilities();
    return {
      ...GRAPHICS_PRESET_CONFIGS[resolvedHw.recommendedPreset],
      preset: 'auto',
      brightness: targetBrightness,
      autoOptimize: true,
    };
  }
  return {
    ...GRAPHICS_PRESET_CONFIGS[preset],
    brightness: targetBrightness,
  };
}

export function clampGraphicsSettings(raw: Partial<GraphicsSettings>, fallback: GraphicsSettings): GraphicsSettings {
  const res = typeof raw.resolutionScale === 'number' && Number.isFinite(raw.resolutionScale)
    ? Math.max(0.5, Math.min(1.25, raw.resolutionScale))
    : fallback.resolutionScale;
  const maxDpr = typeof raw.maxDpr === 'number' && Number.isFinite(raw.maxDpr)
    ? Math.max(1.0, Math.min(2.0, raw.maxDpr))
    : fallback.maxDpr;
  const brightness = typeof raw.brightness === 'number' && Number.isFinite(raw.brightness)
    ? Math.round(Math.max(0.5, Math.min(1.5, raw.brightness)) * 100) / 100
    : fallback.brightness;
  const grassDensity = typeof raw.grassDensity === 'number' && Number.isFinite(raw.grassDensity)
    ? Math.max(0, Math.min(1, raw.grassDensity))
    : fallback.grassDensity;
  const renderDistanceScale = typeof raw.renderDistanceScale === 'number' && Number.isFinite(raw.renderDistanceScale)
    ? Math.max(0.5, Math.min(1.4, raw.renderDistanceScale))
    : fallback.renderDistanceScale;
  const shadowDistance = typeof raw.shadowDistance === 'number' && Number.isFinite(raw.shadowDistance)
    ? Math.max(16, Math.min(56, raw.shadowDistance))
    : fallback.shadowDistance;
  const tireMarkLimit = typeof raw.tireMarkLimit === 'number' && Number.isFinite(raw.tireMarkLimit)
    ? Math.round(Math.max(40, Math.min(480, raw.tireMarkLimit)))
    : fallback.tireMarkLimit;
  const validShadowRes: (512 | 1024 | 2048 | 4096)[] = [512, 1024, 2048, 4096];
  const shadowResolution = validShadowRes.includes(raw.shadowResolution as 512 | 1024 | 2048 | 4096)
    ? (raw.shadowResolution as 512 | 1024 | 2048 | 4096)
    : fallback.shadowResolution;
  const validFps: FpsLimitOption[] = ['auto', 30, 45, 60, 90, 120, 'unlimited'];
  const fpsLimit = validFps.includes(raw.fpsLimit as FpsLimitOption)
    ? (raw.fpsLimit as FpsLimitOption)
    : fallback.fpsLimit;
  const rawPreset = String(raw.preset ?? '');
  const migratedPreset: string = rawPreset === 'ultra_low' ? 'low' : rawPreset;
  const validPreset: GraphicsPresetId[] = [
    'auto',
    'low',
    'medium',
    'high',
    'ultra',
    'cinematic',
    'custom',
  ];
  const preset = validPreset.includes(migratedPreset as GraphicsPresetId)
    ? (migratedPreset as GraphicsPresetId)
    : fallback.preset;

  return {
    preset,
    resolutionScale: res,
    maxDpr,
    brightness,
    fpsLimit,
    autoOptimize: typeof raw.autoOptimize === 'boolean' ? raw.autoOptimize : fallback.autoOptimize,
    batterySaver: typeof raw.batterySaver === 'boolean' ? raw.batterySaver : fallback.batterySaver,
    textureQuality: (['low', 'medium', 'high'].includes(raw.textureQuality as string)
      ? raw.textureQuality
      : fallback.textureQuality) as QualityTier,
    treeQuality: (['low', 'medium', 'high'].includes(raw.treeQuality as string)
      ? raw.treeQuality
      : fallback.treeQuality) as QualityTier,
    grassDensity,
    renderDistanceScale,
    shadowQuality: (['off', 'contact', 'low', 'medium', 'high', 'ultra'].includes(raw.shadowQuality as string)
      ? raw.shadowQuality
      : fallback.shadowQuality) as ShadowQualityTier,
    shadowResolution,
    shadowDistance,
    fogQuality: raw.fogQuality === 'low' || raw.fogQuality === 'high' ? raw.fogQuality : fallback.fogQuality,
    vehicleMaterialQuality: (['standard', 'pbr', 'clearcoat'].includes(raw.vehicleMaterialQuality as string)
      ? raw.vehicleMaterialQuality
      : fallback.vehicleMaterialQuality) as VehicleMaterialTier,
    reflectionQuality: (['off', 'low', 'medium', 'high'].includes(raw.reflectionQuality as string)
      ? raw.reflectionQuality
      : fallback.reflectionQuality) as ReflectionTier,
    waterReflectionQuality: (['off', 'low', 'high'].includes(raw.waterReflectionQuality as string)
      ? raw.waterReflectionQuality
      : fallback.waterReflectionQuality) as 'off' | 'low' | 'high',
    particleQuality: (['low', 'medium', 'high'].includes(raw.particleQuality as string)
      ? raw.particleQuality
      : fallback.particleQuality) as QualityTier,
    smokeQuality: (['low', 'medium', 'high'].includes(raw.smokeQuality as string)
      ? raw.smokeQuality
      : fallback.smokeQuality) as QualityTier,
    tireMarkLimit,
    weatherQuality: (['low', 'medium', 'high'].includes(raw.weatherQuality as string)
      ? raw.weatherQuality
      : fallback.weatherQuality) as QualityTier,
    nitroEffectsQuality: (['low', 'medium', 'high'].includes(raw.nitroEffectsQuality as string)
      ? raw.nitroEffectsQuality
      : fallback.nitroEffectsQuality) as QualityTier,
    antialias: typeof raw.antialias === 'boolean' ? raw.antialias : fallback.antialias,
    colorGrading: typeof raw.colorGrading === 'boolean' ? raw.colorGrading : fallback.colorGrading,
    vignette: typeof raw.vignette === 'boolean' ? raw.vignette : fallback.vignette,
    motionBlur: typeof raw.motionBlur === 'boolean' ? raw.motionBlur : fallback.motionBlur,
    showPerfOverlay: typeof raw.showPerfOverlay === 'boolean' ? raw.showPerfOverlay : fallback.showPerfOverlay,
  };
}

export const GRAPHICS_STORAGE_KEY = 'danda_rally_graphics_v1';
export const MOBILE_BRIGHTNESS_MIGRATION_KEY = 'danda_rally_mobile_b150_v1';
export const DESKTOP_BRIGHTNESS_MIGRATION_KEY = 'danda_rally_desktop_b070_v1';

export function loadGraphicsSettings(report?: HardwareCapabilityReport): GraphicsSettings {
  const hw = report ?? probeHardwareCapabilities();
  const defaultPreset = getPresetSettings('auto', hw);
  if (typeof window === 'undefined') return defaultPreset;
  try {
    const raw = window.localStorage.getItem(GRAPHICS_STORAGE_KEY);
    if (!raw) {
      if (hw.isMobileViewport) {
        window.localStorage.setItem(MOBILE_BRIGHTNESS_MIGRATION_KEY, '1');
      } else {
        window.localStorage.setItem(DESKTOP_BRIGHTNESS_MIGRATION_KEY, '1');
      }
      return defaultPreset;
    }
    const parsed = JSON.parse(raw) as Partial<GraphicsSettings>;
    const rawPreset = String(parsed.preset ?? '');
    const migrated = rawPreset === 'ultra_low' ? 'low' : rawPreset;
    const baseFallback =
      migrated === 'low' ||
      migrated === 'medium' ||
      migrated === 'high' ||
      migrated === 'ultra' ||
      migrated === 'cinematic'
        ? getPresetSettings(migrated, hw)
        : defaultPreset;
    const clamped = clampGraphicsSettings(parsed, baseFallback);
    if (
      hw.isMobileViewport &&
      !window.localStorage.getItem(MOBILE_BRIGHTNESS_MIGRATION_KEY)
    ) {
      window.localStorage.setItem(MOBILE_BRIGHTNESS_MIGRATION_KEY, '1');
      if (Math.abs(clamped.brightness - 1.0) < 0.001) {
        const updated = { ...clamped, brightness: MOBILE_DEFAULT_BRIGHTNESS };
        saveGraphicsSettings(updated);
        return updated;
      }
    }
    if (
      !hw.isMobileViewport &&
      !window.localStorage.getItem(DESKTOP_BRIGHTNESS_MIGRATION_KEY)
    ) {
      window.localStorage.setItem(DESKTOP_BRIGHTNESS_MIGRATION_KEY, '1');
      if (Math.abs(clamped.brightness - 1.0) < 0.001) {
        const updated = { ...clamped, brightness: DESKTOP_DEFAULT_BRIGHTNESS };
        saveGraphicsSettings(updated);
        return updated;
      }
    }
    return clamped;
  } catch {
    return defaultPreset;
  }
}

export function saveGraphicsSettings(settings: GraphicsSettings): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(GRAPHICS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors
  }
}

export function computeEffectiveExposure(baseExposure: number, brightness = 1.0): number {
  const safeBase = Number.isFinite(baseExposure) ? Math.max(0.1, baseExposure) : 1.0;
  const safeScale = Number.isFinite(brightness) ? Math.max(0.5, Math.min(1.5, brightness)) : 1.0;
  return safeBase * safeScale;
}

export function getEnvIntensityMultiplier(quality: ReflectionTier): number {
  switch (quality) {
    case 'off':
      return 0.0;
    case 'low':
      return 0.45;
    case 'medium':
      return 0.8;
    case 'high':
      return 1.15;
  }
}

export function getWeatherParticleLimit(quality: QualityTier, isRain: boolean): number {
  if (isRain) {
    return quality === 'high' ? 2600 : quality === 'medium' ? 1300 : 500;
  }
  return quality === 'high' ? 780 : quality === 'medium' ? 460 : 200;
}

export function getDustEmitScale(quality: QualityTier): number {
  return quality === 'high' ? 1.0 : quality === 'medium' ? 0.65 : 0.35;
}

export function getTargetFrameIntervalMs(fpsLimit: FpsLimitOption, batterySaver: boolean): number {
  if (batterySaver) {
    return 1000 / 30;
  }
  if (fpsLimit === 'unlimited' || fpsLimit === 'auto') return 0;
  return 1000 / Math.max(24, fpsLimit);
}

/**
 * Pure adaptive resolution scaler with hysteresis so quality doesn't flicker.
 */
export function stepAdaptiveScale(params: {
  currentScale: number;
  avgFrameMs: number;
  targetFps: number;
  dtSec: number;
  lowTimerSec: number;
  highTimerSec: number;
}): {
  nextScale: number;
  lowTimerSec: number;
  highTimerSec: number;
  changed: boolean;
} {
  const targetMs = 1000 / Math.max(24, params.targetFps);
  const tooSlow = params.avgFrameMs > targetMs * 1.28;
  const plentyHeadroom = params.avgFrameMs < targetMs * 0.78;
  let lowTimer = tooSlow ? params.lowTimerSec + params.dtSec : Math.max(0, params.lowTimerSec - params.dtSec * 1.5);
  let highTimer = plentyHeadroom ? params.highTimerSec + params.dtSec : Math.max(0, params.highTimerSec - params.dtSec * 1.5);
  let nextScale = params.currentScale;
  let changed = false;

  if (lowTimer >= 2.2 && nextScale > 0.55) {
    nextScale = Math.max(0.55, Math.round((nextScale - 0.1) * 100) / 100);
    lowTimer = 0;
    changed = nextScale !== params.currentScale;
  } else if (highTimer >= 4.0 && nextScale < 1.0) {
    nextScale = Math.min(1.0, Math.round((nextScale + 0.05) * 100) / 100);
    highTimer = 0;
    changed = nextScale !== params.currentScale;
  }

  return { nextScale, lowTimerSec: lowTimer, highTimerSec: highTimer, changed };
}

/**
 * Reversible hysteresis helper for prop/shadow low-quality fallback.
 * Drops to low quality after sustained slow frames (>32 ms for 3.5 s) and
 * recovers automatically once headroom returns (<22 ms for 6.0 s).
 */
export function stepAdaptiveLowQuality(params: {
  currentlyLow: boolean;
  avgFrameMs: number;
  dtSec: number;
  slowTimerSec: number;
  fastTimerSec: number;
}): {
  nextLow: boolean;
  slowTimerSec: number;
  fastTimerSec: number;
  changed: boolean;
} {
  const safeDt = Math.max(0, Math.min(0.25, params.dtSec));
  if (!params.currentlyLow) {
    const slowTimer =
      params.avgFrameMs > 32
        ? params.slowTimerSec + safeDt
        : Math.max(0, params.slowTimerSec - safeDt * 1.5);
    if (slowTimer >= 3.5) {
      return { nextLow: true, slowTimerSec: 0, fastTimerSec: 0, changed: true };
    }
    return { nextLow: false, slowTimerSec: slowTimer, fastTimerSec: 0, changed: false };
  }
  const fastTimer =
    params.avgFrameMs < 22
      ? params.fastTimerSec + safeDt
      : Math.max(0, params.fastTimerSec - safeDt * 1.2);
  if (fastTimer >= 6.0) {
    return { nextLow: false, slowTimerSec: 0, fastTimerSec: 0, changed: true };
  }
  return { nextLow: true, slowTimerSec: 0, fastTimerSec: fastTimer, changed: false };
}

