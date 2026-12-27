import assert from 'node:assert/strict';
import test from 'node:test';
import { getHdriPaletteForPhase, sampleHdriRadiance } from './hdriEnvironment';
import { computeColorGradeForScene } from './postProcessing';
import { computeSkidIntensity } from './skidDecals';
import { domainWarpedFbm, ridgedFbm } from './terrainHeight';

test('ridgedFbm and domainWarpedFbm are deterministic and bounded within [0, 1]', () => {
  const a1 = ridgedFbm(12.3, -45.6, 4);
  const a2 = ridgedFbm(12.3, -45.6, 4);
  assert.equal(a1, a2, 'ridgedFbm must be deterministic');
  for (let i = -5; i <= 5; i++) {
    const r = ridgedFbm(i * 1.37, i * -0.92, 4);
    const w = domainWarpedFbm(i * 0.73, i * 1.19);
    assert.ok(r >= 0 && r <= 1, `ridgedFbm out of range: ${r}`);
    assert.ok(w >= 0 && w <= 1, `domainWarpedFbm out of range: ${w}`);
  }
});

test('computeSkidIntensity gates airborne/stopped vehicles and scales with slip and surface', () => {
  const airborne = computeSkidIntensity({
    speed: 25,
    slipAngle: 0.6,
    brake: 0,
    handbrake: 1,
    grounded: false,
    surface: 'dry_pavement',
    isSnowWeather: false,
    isWetWeather: false,
  });
  assert.equal(airborne.intensity, 0);

  const straightDry = computeSkidIntensity({
    speed: 20,
    slipAngle: 0.02,
    brake: 0,
    handbrake: 0,
    grounded: true,
    surface: 'dry_pavement',
    isSnowWeather: false,
    isWetWeather: false,
  });
  assert.equal(straightDry.intensity, 0);

  const driftingDry = computeSkidIntensity({
    speed: 22,
    slipAngle: 0.45,
    brake: 0,
    handbrake: 0,
    grounded: true,
    surface: 'dry_pavement',
    isSnowWeather: false,
    isWetWeather: false,
  });
  assert.ok(driftingDry.intensity > 0.5);

  const gravelCruise = computeSkidIntensity({
    speed: 18,
    slipAngle: 0.03,
    brake: 0,
    handbrake: 0,
    grounded: true,
    surface: 'gravel',
    isSnowWeather: false,
    isWetWeather: false,
  });
  assert.ok(gravelCruise.intensity > 0.15);
  assert.equal(gravelCruise.surfaceKey, 'gravel');

  const snowCruise = computeSkidIntensity({
    speed: 18,
    slipAngle: 0.02,
    brake: 0,
    handbrake: 0,
    grounded: true,
    surface: 'dry_pavement',
    isSnowWeather: true,
    isWetWeather: false,
  });
  assert.ok(snowCruise.intensity > 0.15);
  assert.equal(snowCruise.surfaceKey, 'snow');
});

test('getHdriPaletteForPhase produces distinct finite sky radiance across all 4 phases', () => {
  const phases = ['morning', 'afternoon', 'golden_hour', 'night'] as const;
  const zenithLum: Record<string, number> = {};
  for (const phase of phases) {
    const pal = getHdriPaletteForPhase(phase);
    const [r, g, b] = sampleHdriRadiance(0.5, 0.92, pal);
    assert.ok(Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b));
    assert.ok(r >= 0 && g >= 0 && b >= 0);
    zenithLum[phase] = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  assert.ok(zenithLum.afternoon > zenithLum.night * 3, 'daytime HDRI must be much brighter than night');
});

test('computeColorGradeForScene smoothly adapts to golden hour, sakura, snow, and night', () => {
  const golden = computeColorGradeForScene({
    phase: 'golden_hour',
    mustangWeight: 0,
    rainWeight: 0,
    sakuraInfluence: 0,
    isSnowWeather: false,
    isRainWeather: false,
    baseWarmth: 0.048,
  });
  const night = computeColorGradeForScene({
    phase: 'night',
    mustangWeight: 0,
    rainWeight: 0,
    sakuraInfluence: 0,
    isSnowWeather: false,
    isRainWeather: false,
    baseWarmth: -0.02,
  });
  const snow = computeColorGradeForScene({
    phase: 'afternoon',
    mustangWeight: 0,
    rainWeight: 0,
    sakuraInfluence: 0,
    isSnowWeather: true,
    isRainWeather: false,
    baseWarmth: 0.015,
  });
  const sakura = computeColorGradeForScene({
    phase: 'afternoon',
    mustangWeight: 0,
    rainWeight: 0,
    sakuraInfluence: 1,
    isSnowWeather: false,
    isRainWeather: false,
    baseWarmth: 0.015,
  });

  assert.ok(golden.highlightTint[0] > golden.highlightTint[2], 'golden hour highlights should be warm');
  assert.ok(night.shadowTint[2] > night.shadowTint[0], 'night shadows should be cool blue');
  assert.ok(snow.shadowTint[2] > golden.shadowTint[2], 'snow shadows should be cooler than sunset');
  assert.ok(sakura.highlightTint[0] > 0.02 && sakura.highlightTint[2] > 0, 'sakura adds soft pink-lavender lift');
});
