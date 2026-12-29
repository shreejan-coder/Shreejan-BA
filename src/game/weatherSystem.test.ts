import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateRainRippleEnvelope,
  getRainRippleLimit,
  getSnowRoadBankFactor,
  isLocalWeatherPreview,
  isResolvedWeatherMode,
  pickDeterministicWeather,
  pickRandomWeather,
  RESOLVED_WEATHER_MODES,
  resolveWeatherMode,
} from './weatherSystem';

test('pickRandomWeather always returns a valid resolved weather and avoids immediate repeat', () => {
  for (const excluded of RESOLVED_WEATHER_MODES) {
    for (const r of [0, 0.25, 0.5, 0.75, 0.999]) {
      const picked = pickRandomWeather(excluded, () => r);
      assert.equal(isResolvedWeatherMode(picked), true);
      assert.notEqual(picked, excluded);
    }
  }
  assert.equal(isResolvedWeatherMode(pickRandomWeather(null, () => 0.1)), true);
  assert.equal(isLocalWeatherPreview('random'), true);
  assert.equal(isLocalWeatherPreview('snow'), true);
  assert.equal(isLocalWeatherPreview('invalid'), false);
});

test('resolveWeatherMode maps random to activeRandomWeather and passes concrete modes through', () => {
  assert.equal(resolveWeatherMode('random', 'snow'), 'snow');
  assert.equal(resolveWeatherMode('random', 'rain'), 'rain');
  assert.equal(resolveWeatherMode('mist', 'snow'), 'mist');
  assert.equal(resolveWeatherMode(null, 'rain'), 'clear');
});

test('getRainRippleLimit scales monotonically with weather quality', () => {
  assert.ok(getRainRippleLimit('low') > 0);
  assert.ok(getRainRippleLimit('low') < getRainRippleLimit('medium'));
  assert.ok(getRainRippleLimit('medium') < getRainRippleLimit('high'));
});

test('getSnowRoadBankFactor keeps road center clear and banks snow at road edges', () => {
  assert.equal(getSnowRoadBankFactor(0), 1);
  assert.equal(getSnowRoadBankFactor(1), 1);
  assert.equal(getSnowRoadBankFactor(0.5), 0);
  assert.ok(getSnowRoadBankFactor(0.08) > getSnowRoadBankFactor(0.16));
  assert.equal(getSnowRoadBankFactor(0.32), 0);
});

test('evaluateRainRippleEnvelope expands outward and fades cleanly to zero', () => {
  const start = evaluateRainRippleEnvelope(0);
  const mid = evaluateRainRippleEnvelope(0.35);
  const end = evaluateRainRippleEnvelope(1);
  assert.equal(start.opacity, 0);
  assert.ok(mid.opacity > 0.3);
  assert.equal(end.opacity, 0);
  assert.ok(start.scale < mid.scale);
  assert.ok(mid.scale < end.scale);
});

test('pickDeterministicWeather is consistent across peers and avoids consecutive repeats', () => {
  for (let step = 0; step < 6; step++) {
    const a = pickDeterministicWeather('ROOM42', step);
    const b = pickDeterministicWeather('ROOM42', step);
    assert.equal(a, b);
    assert.equal(isResolvedWeatherMode(a), true);
    if (step > 0) {
      assert.notEqual(a, pickDeterministicWeather('ROOM42', step - 1));
    }
  }
});
