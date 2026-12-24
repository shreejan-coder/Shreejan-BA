import assert from 'node:assert/strict';
import test from 'node:test';
import {
  clampGraphicsSettings,
  getEnvIntensityMultiplier,
  getPresetSettings,
  getTargetFrameIntervalMs,
  getWeatherParticleLimit,
  GRAPHICS_PRESET_CONFIGS,
  stepAdaptiveScale,
} from './graphicsSettings';

test('graphics presets span ultra_low to cinematic with monotonic quality scaling', () => {
  const ul = GRAPHICS_PRESET_CONFIGS.ultra_low;
  const med = GRAPHICS_PRESET_CONFIGS.medium;
  const cin = GRAPHICS_PRESET_CONFIGS.cinematic;

  assert.ok(ul.resolutionScale < med.resolutionScale);
  assert.ok(med.resolutionScale < cin.resolutionScale);
  assert.ok(ul.grassDensity < med.grassDensity);
  assert.ok(med.grassDensity < cin.grassDensity);
  assert.ok(ul.shadowResolution <= med.shadowResolution);
  assert.ok(med.shadowResolution < cin.shadowResolution);
  assert.equal(ul.bloom, false);
  assert.equal(cin.bloom, true);
  assert.equal(cin.motionBlur, true);
});

test('clampGraphicsSettings sanitizes out-of-range values safely', () => {
  const fb = getPresetSettings('medium');
  const clamped = clampGraphicsSettings(
    {
      resolutionScale: 9.5,
      maxDpr: 0.2,
      grassDensity: -3,
      shadowDistance: 999,
      tireMarkLimit: 10000,
    },
    fb
  );
  assert.equal(clamped.resolutionScale, 1.25);
  assert.equal(clamped.maxDpr, 1.0);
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
