import test from 'node:test';
import assert from 'node:assert/strict';
import { applyAnalogDeadzone, sampleStandardGamepad } from './gamepad';

test('applyAnalogDeadzone zeroes center noise and scales smoothly to 1', () => {
  assert.equal(applyAnalogDeadzone(0.05, 0.14), 0);
  assert.equal(applyAnalogDeadzone(-0.1, 0.14), 0);
  assert.ok(applyAnalogDeadzone(1.0, 0.14) > 0.99);
  assert.ok(applyAnalogDeadzone(-1.0, 0.14) < -0.99);
});

test('sampleStandardGamepad maps triggers, stick steering, drift, nitro, recover, and pause', () => {
  const buttons = Array.from({ length: 16 }, () => ({ pressed: false, value: 0 }));
  buttons[7] = { pressed: true, value: 0.85 }; // RT throttle
  buttons[0] = { pressed: true, value: 1 }; // A drift/handbrake
  buttons[1] = { pressed: true, value: 1 }; // B nitro
  buttons[9] = { pressed: true, value: 1 }; // Start pause

  const snap = sampleStandardGamepad({
    connected: true,
    axes: [-0.8, 0, 0, 0],
    buttons,
  });

  assert.equal(snap.connected, true);
  assert.ok(Math.abs(snap.throttleAmount - 0.85) < 0.001);
  assert.ok(snap.steerAmount > 0.5, 'left stick left (-0.8) maps to positive left steer');
  assert.equal(snap.handbrake, true);
  assert.equal(snap.nitro, true);
  assert.equal(snap.pause, true);
});
