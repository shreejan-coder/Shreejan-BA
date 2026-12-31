import assert from 'node:assert/strict';
import test from 'node:test';
import {
  clampGraphicsSettings,
  computeEffectiveExposure,
  DESKTOP_DEFAULT_BRIGHTNESS,
  getEnvIntensityMultiplier,
  getPresetSettings,
  getTargetFrameIntervalMs,
  getWeatherParticleLimit,
  GRAPHICS_PRESET_CONFIGS,
  GRAPHICS_STORAGE_KEY,
  loadGraphicsSettings,
  MOBILE_BRIGHTNESS_MIGRATION_KEY,
  MOBILE_DEFAULT_BRIGHTNESS,
  stepAdaptiveLowQuality,
  stepAdaptiveScale,
  type HardwareCapabilityReport,
} from './graphicsSettings';

test('graphics presets span low to ultra with monotonic quality scaling', () => {
  const low = GRAPHICS_PRESET_CONFIGS.low;
  const med = GRAPHICS_PRESET_CONFIGS.medium;
  const high = GRAPHICS_PRESET_CONFIGS.high;
  const ultra = GRAPHICS_PRESET_CONFIGS.ultra;

  assert.ok(low.resolutionScale < med.resolutionScale);
  assert.ok(med.resolutionScale < high.resolutionScale);
  assert.ok(high.resolutionScale < ultra.resolutionScale);
  assert.ok(low.grassDensity < med.grassDensity);
  assert.ok(med.grassDensity < high.grassDensity);
  assert.ok(high.grassDensity < ultra.grassDensity);
  assert.ok(low.shadowResolution < med.shadowResolution);
  assert.ok(med.shadowResolution < high.shadowResolution);
  const cinematic = GRAPHICS_PRESET_CONFIGS.cinematic;
  assert.ok(ultra.resolutionScale < cinematic.resolutionScale);
  assert.ok(ultra.shadowResolution < cinematic.shadowResolution);
  assert.equal('bloom' in ultra, false);
  assert.equal(ultra.motionBlur, true);
});

test('clampGraphicsSettings preserves cinematic preset and migrates legacy ultra_low safely', () => {
  const fb = getPresetSettings('medium');
  assert.equal(
    clampGraphicsSettings({ preset: 'ultra_low' as never }, fb).preset,
    'low'
  );
  assert.equal(
    clampGraphicsSettings({ preset: 'cinematic' }, fb).preset,
    'cinematic'
  );
});

test('clampGraphicsSettings sanitizes out-of-range values safely', () => {
  const fb = getPresetSettings('medium');
  const clamped = clampGraphicsSettings(
    {
      resolutionScale: 9.5,
      maxDpr: 0.2,
      brightness: 3.0,
      grassDensity: -3,
      shadowDistance: 999,
      tireMarkLimit: 10000,
    },
    fb
  );
  assert.equal(clamped.resolutionScale, 1.25);
  assert.equal(clamped.maxDpr, 1.0);
  assert.equal(clamped.brightness, 1.5);
  assert.equal(clampGraphicsSettings({ brightness: 0.1 }, fb).brightness, 0.5);
  assert.equal(computeEffectiveExposure(1.0, 1.2), 1.2);
  assert.equal(computeEffectiveExposure(1.0, 0.8), 0.8);
  assert.equal(computeEffectiveExposure(1.0, 9.0), 1.5);
  assert.equal(clamped.grassDensity, 0);
  assert.equal(clamped.shadowDistance, 56);
  assert.equal(clamped.tireMarkLimit, 480);
});

test('adaptive scaler reduces resolution after sustained slow frames and recovers with headroom', () => {
  let state = { nextScale: 1.0, lowTimerSec: 0, highTimerSec: 0, changed: false };
  for (let i = 0; i < 6; i++) {
    state = stepAdaptiveScale({
      currentScale: state.nextScale,
      avgFrameMs: 40, // 25 fps vs 60 fps target
      targetFps: 60,
      dtSec: 0.5,
      lowTimerSec: state.lowTimerSec,
      highTimerSec: state.highTimerSec,
    });
  }
  assert.ok(state.nextScale < 1.0);

  let up = { nextScale: 0.7, lowTimerSec: 0, highTimerSec: 0, changed: false };
  for (let i = 0; i < 10; i++) {
    up = stepAdaptiveScale({
      currentScale: up.nextScale,
      avgFrameMs: 8, // 125 fps headroom
      targetFps: 60,
      dtSec: 0.5,
      lowTimerSec: up.lowTimerSec,
      highTimerSec: up.highTimerSec,
    });
  }
  assert.ok(up.nextScale > 0.7);
});

test('helper multipliers handle edge cases cleanly', () => {
  assert.equal(getEnvIntensityMultiplier('off'), 0);
  assert.ok(getEnvIntensityMultiplier('high') > getEnvIntensityMultiplier('low'));
  assert.ok(getWeatherParticleLimit('high', true) > getWeatherParticleLimit('low', true));
  assert.equal(getTargetFrameIntervalMs('unlimited', false), 0);
  assert.ok(getTargetFrameIntervalMs('unlimited', true) >= 33);
});

test('default brightness is 150% on mobile and 70% on desktop with one-time migrations', () => {
  const mobileHw: HardwareCapabilityReport = {
    isWebGL2: true,
    isSoftwareGl: false,
    maxTextureSize: 4096,
    deviceMemoryGb: 6,
    hardwareConcurrency: 8,
    isMobileViewport: true,
    devicePixelRatio: 2,
    gpuRenderer: 'Apple GPU',
    recommendedPreset: 'medium',
  };
  const desktopHw: HardwareCapabilityReport = {
    ...mobileHw,
    isMobileViewport: false,
    recommendedPreset: 'high',
  };

  assert.equal(MOBILE_DEFAULT_BRIGHTNESS, 1.5);
  assert.equal(DESKTOP_DEFAULT_BRIGHTNESS, 0.7);
  assert.equal(getPresetSettings('auto', mobileHw).brightness, 1.5);
  assert.equal(getPresetSettings('auto', desktopHw).brightness, 0.7);
  assert.equal(getPresetSettings('high', desktopHw).brightness, 0.7);

  const prevWindow = (globalThis as { window?: unknown }).window;
  const store = new Map<string, string>();
  try {
    (globalThis as { window?: unknown }).window = {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => void store.set(k, v),
        removeItem: (k: string) => void store.delete(k),
      },
    };

    // Existing mobile save at old 1.0 default migrates once to 1.5
    store.set(GRAPHICS_STORAGE_KEY, JSON.stringify({ preset: 'medium', brightness: 1.0 }));
    assert.equal(loadGraphicsSettings(mobileHw).brightness, 1.5);
    assert.equal(store.get(MOBILE_BRIGHTNESS_MIGRATION_KEY), '1');

    // Subsequent manual adjustment on mobile is preserved
    store.set(GRAPHICS_STORAGE_KEY, JSON.stringify({ preset: 'medium', brightness: 1.0 }));
    assert.equal(loadGraphicsSettings(mobileHw).brightness, 1.0);

    // Fresh desktop defaults to 0.7 (70%)
    store.clear();
    assert.equal(loadGraphicsSettings(desktopHw).brightness, 0.7);

    // Existing desktop save at old 1.0 default migrates once to 0.7
    store.clear();
    store.set(GRAPHICS_STORAGE_KEY, JSON.stringify({ preset: 'high', brightness: 1.0 }));
    assert.equal(loadGraphicsSettings(desktopHw).brightness, 0.7);

    // Subsequent manual adjustment on desktop is preserved
    store.set(GRAPHICS_STORAGE_KEY, JSON.stringify({ preset: 'high', brightness: 1.0 }));
    assert.equal(loadGraphicsSettings(desktopHw).brightness, 1.0);
  } finally {
    (globalThis as { window?: unknown }).window = prevWindow;
  }
});

test('stepAdaptiveLowQuality drops after sustained slow frames and recovers with headroom', () => {
  let state = { nextLow: false, slowTimerSec: 0, fastTimerSec: 0, changed: false };
  for (let i = 0; i < 16; i++) {
    state = stepAdaptiveLowQuality({
      currentlyLow: state.nextLow,
      avgFrameMs: 42,
      dtSec: 0.25,
      slowTimerSec: state.slowTimerSec,
      fastTimerSec: state.fastTimerSec,
    });
  }
  assert.equal(state.nextLow, true);

  let rec = { nextLow: true, slowTimerSec: 0, fastTimerSec: 0, changed: false };
  for (let i = 0; i < 26; i++) {
    rec = stepAdaptiveLowQuality({
      currentlyLow: rec.nextLow,
      avgFrameMs: 14,
      dtSec: 0.25,
      slowTimerSec: rec.slowTimerSec,
      fastTimerSec: rec.fastTimerSec,
    });
  }
  assert.equal(rec.nextLow, false);
});

