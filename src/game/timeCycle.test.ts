import assert from 'node:assert/strict';
import test from 'node:test';
import {
  AUTO_CYCLE_DURATION_SEC,
  evaluateTimeLighting,
  getAutoPhaseStartSeconds,
  interpolateTimeLighting,
  TIME_LIGHTING_PRESETS,
} from './timeCycle';

test('Morning and Afternoon presets have unmistakably distinct sky, fog, and sun height, with day lights off', () => {
  const morning = TIME_LIGHTING_PRESETS.morning;
  const afternoon = TIME_LIGHTING_PRESETS.afternoon;
  const goldenHour = TIME_LIGHTING_PRESETS.golden_hour;

  assert.ok(afternoon.sunDir[1] > morning.sunDir[1] * 3, 'Afternoon sun should sit much higher than low dawn sun');
  assert.ok(morning.fogDensityScale > afternoon.fogDensityScale * 1.6, 'Morning should have noticeably richer early mist than crisp afternoon');
  assert.notEqual(morning.skyBg, afternoon.skyBg);
  assert.equal(morning.streetLightLevel, 0);
  assert.equal(morning.headlightLevel, 0);
  assert.ok(morning.sunRays > 0.8, 'Morning should display prominent sun rays');
  assert.equal(afternoon.sunRays, 0);
  assert.equal(goldenHour.sunRays, 0);
  assert.ok(afternoon.exposure >= 0.98 && goldenHour.exposure >= 0.98, 'Daytime and golden hour should stay balanced and brighter than night under ACES tone mapping');
  assert.equal(afternoon.streetLightLevel, 0);
  assert.equal(afternoon.headlightLevel, 0);
  assert.equal(goldenHour.streetLightLevel, 0);
  assert.equal(goldenHour.headlightLevel, 0);
});

test('Night preset illuminates moon, stars, street lights, and headlights', () => {
  const night = TIME_LIGHTING_PRESETS.night;
  assert.equal(night.moonOpacity, 1);
  assert.equal(night.starOpacity, 1);
  assert.equal(night.streetLightLevel, 1);
  assert.equal(night.headlightLevel, 1);
  assert.equal(night.sunOpacity, 0);
});

test('Auto time mode cycles smoothly through all 4 phases over 8 minutes (480 seconds) with zero snaps', () => {
  assert.equal(AUTO_CYCLE_DURATION_SEC, 480);

  const p0 = evaluateTimeLighting('auto', 0);
  const p1 = evaluateTimeLighting('auto', 120);
  const p2 = evaluateTimeLighting('auto', 240);
  const p3 = evaluateTimeLighting('auto', 360);
  const pWrap = evaluateTimeLighting('auto', 480);

  assert.equal(p0.activePhaseId, 'morning');
  assert.equal(p1.activePhaseId, 'afternoon');
  assert.equal(p2.activePhaseId, 'golden_hour');
  assert.equal(p3.activePhaseId, 'night');
  assert.equal(pWrap.activePhaseId, 'morning');
  assert.equal(pWrap.skyBg, p0.skyBg);
  assert.equal(getAutoPhaseStartSeconds('night'), 360);

  // Verify continuous transitions across every midpoint (no sudden jump in grading, clouds, or lights)
  for (const boundary of [60, 180, 300, 420]) {
    const before = evaluateTimeLighting('auto', boundary - 0.1);
    const after = evaluateTimeLighting('auto', boundary + 0.1);
    assert.ok(Math.abs(after.gradeSaturation - before.gradeSaturation) < 0.01);
    assert.ok(Math.abs(after.gradeContrast - before.gradeContrast) < 0.01);
    assert.ok(Math.abs(after.vignetteIntensity - before.vignetteIntensity) < 0.01);
    assert.ok(Math.abs(after.cloudOpacity - before.cloudOpacity) < 0.02);
    assert.ok(Math.abs(after.nightWeight - before.nightWeight) < 0.02);
    assert.ok(Math.abs(after.goldenWeight - before.goldenWeight) < 0.02);
    assert.ok(Math.abs(after.streetLightLevel - before.streetLightLevel) < 0.02);
    assert.ok(Math.abs(after.headlightLevel - before.headlightLevel) < 0.02);
  }
});

test('interpolateTimeLighting blends smoothly and preserves exact preset endpoints', () => {
  const afternoon = evaluateTimeLighting('afternoon');
  const night = evaluateTimeLighting('night');

  const start = interpolateTimeLighting(afternoon, night, 0);
  const mid = interpolateTimeLighting(afternoon, night, 0.5);
  const end = interpolateTimeLighting(afternoon, night, 1);

  assert.equal(start.sunIntensity, afternoon.sunIntensity);
  assert.equal(start.skyBg, afternoon.skyBg);
  assert.equal(end.sunIntensity, night.sunIntensity);
  assert.equal(end.skyBg, night.skyBg);
  assert.ok(mid.sunIntensity < afternoon.sunIntensity && mid.sunIntensity > night.sunIntensity);
  assert.ok(mid.starOpacity > 0 && mid.starOpacity < 1);
  assert.ok(mid.streetLightLevel > 0 && mid.streetLightLevel < 1);
  assert.ok(mid.headlightLevel > 0 && mid.headlightLevel < 1);
});
