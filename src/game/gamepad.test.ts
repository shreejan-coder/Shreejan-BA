import test from 'node:test';
import assert from 'node:assert/strict';
import { applyAnalogDeadzone, sampleStandardGamepad } from './gamepad';

test('applyAnalogDeadzone zeroes center noise and scales smoothly to 1', () => {
  assert.equal(applyAnalogDeadzone(0.05, 0.14), 0);
  assert.equal(applyAnalogDeadzone(-0.1, 0.14), 0);
  assert.ok(applyAnalogDeadzone(1.0, 0.14) > 0.99);
  assert.ok(applyAnalogDeadzone(-1.0, 0.14) < -0.99);
});

test('sampleStandardGamepad maps Xbox triggers, stick steering, A boost, X/B handbrake, Y camera, LB/RB, and menu directions', () => {
  const buttons = Array.from({ length: 16 }, () => ({ pressed: false, value: 0 }));
  buttons[7] = { pressed: true, value: 0.85 }; // R2/RT throttle
  buttons[6] = { pressed: true, value: 0.72 }; // L2/LT brake & back
  buttons[0] = { pressed: true, value: 1 }; // A nitro boost
  buttons[2] = { pressed: true, value: 1 }; // X handbrake
  buttons[3] = { pressed: true, value: 1 }; // Y camera toggle
  buttons[4] = { pressed: true, value: 1 }; // LB
  buttons[9] = { pressed: true, value: 1 }; // Menu/Start pause
  buttons[13] = { pressed: true, value: 1 }; // D-pad down

  const snap = sampleStandardGamepad({
    connected: true,
    axes: [-0.8, 0.75, 0, 0],
    buttons,
  });

  assert.equal(snap.connected, true);
  assert.ok(Math.abs(snap.throttleAmount - 0.85) < 0.001);
  assert.ok(Math.abs(snap.brakeAmount - 1) < 0.001);
  assert.ok(snap.steerAmount > 0.5, 'left stick left (-0.8) maps to positive left steer');
  assert.equal(snap.nitro, true);
  assert.equal(snap.handbrake, true);
  assert.equal(snap.cameraToggle, true);
  assert.equal(snap.back, true);
  assert.equal(snap.pause, true);
  assert.equal(snap.lb, true);
  assert.equal(snap.rb, false);
  assert.equal(snap.navLeft, true);
  assert.equal(snap.navDown, true);
  assert.equal(snap.navUp, false);
  assert.equal(snap.navRight, false);
});

test('sampleStandardGamepad detects Xbox Y camera toggle from analog value > 0.5 fallback', () => {
  const buttons = Array.from({ length: 16 }, () => ({ pressed: false, value: 0 }));
  buttons[3] = { pressed: false, value: 1 };
  const snap = sampleStandardGamepad({
    connected: true,
    axes: [0, 0, 0, 0],
    buttons,
  });
  assert.equal(snap.cameraToggle, true);
});

test('sampleStandardGamepad reads Xbox D-pad arrow buttons from POV hat axes[9] and axes[6..7]', () => {
  const emptyButtons = Array.from({ length: 12 }, () => ({ pressed: false, value: 0 }));

  const neutralHat = sampleStandardGamepad({
    connected: true,
    axes: [0, 0, 0, 0, 0, 0, 0, 0, 0, 3.2857],
    buttons: emptyButtons,
  });
  assert.equal(neutralHat.navUp, false);
  assert.equal(neutralHat.navRight, false);
  assert.equal(neutralHat.navDown, false);
  assert.equal(neutralHat.navLeft, false);

  const hatUp = sampleStandardGamepad({
    connected: true,
    axes: [0, 0, 0, 0, 0, 0, 0, 0, 0, -1],
    buttons: emptyButtons,
  });
  assert.equal(hatUp.navUp, true);
  assert.equal(hatUp.navDown, false);

  const hatRight = sampleStandardGamepad({
    connected: true,
    axes: [0, 0, 0, 0, 0, 0, 0, 0, 0, -0.429],
    buttons: emptyButtons,
  });
  assert.equal(hatRight.navRight, true);
  assert.equal(hatRight.navLeft, false);

  const hatDown = sampleStandardGamepad({
    connected: true,
    axes: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0.143],
    buttons: emptyButtons,
  });
  assert.equal(hatDown.navDown, true);
  assert.equal(hatDown.navUp, false);

  const hatLeft = sampleStandardGamepad({
    connected: true,
    axes: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0.714],
    buttons: emptyButtons,
  });
  assert.equal(hatLeft.navLeft, true);
  assert.equal(hatLeft.navRight, false);

  const axisDpad = sampleStandardGamepad({
    connected: true,
    axes: [0, 0, 0, 0, 0, 0, 1, -1],
    buttons: emptyButtons,
  });
  assert.equal(axisDpad.navRight, true);
  assert.equal(axisDpad.navUp, true);
  assert.equal(axisDpad.prevCar, false);
  assert.equal(axisDpad.nextCar, false);
});

