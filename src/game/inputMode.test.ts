import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeRenderResolution,
  computeSteerAmountFromPad,
  hasRenderResolutionChanged,
  MultiTouchInputState,
  shouldRequireLandscape,
  shouldShowTouchControls,
  shouldUseCompactWorkshopLandscape,
  type DeviceCapabilities,
} from './inputMode';

const DESKTOP_MOUSE: DeviceCapabilities = {
  hasCoarsePointer: false,
  hasAnyCoarsePointer: false,
  hasTouch: false,
  maxTouchPoints: 0,
  isMobileViewportOrUa: false,
};

const PHONE_TOUCH: DeviceCapabilities = {
  hasCoarsePointer: true,
  hasAnyCoarsePointer: true,
  hasTouch: true,
  maxTouchPoints: 5,
  isMobileViewportOrUa: true,
};

const HYBRID_TOUCH_LAPTOP: DeviceCapabilities = {
  hasCoarsePointer: false,
  hasAnyCoarsePointer: true,
  hasTouch: true,
  maxTouchPoints: 10,
  isMobileViewportOrUa: false,
};

test('shouldRequireLandscape activates only on mobile/touch portrait viewports', () => {
  // Phone in portrait -> requires landscape
  assert.equal(
    shouldRequireLandscape({
      capabilities: PHONE_TOUCH,
      width: 390,
      height: 844,
    }),
    true
  );

  // Phone in landscape -> cleared
  assert.equal(
    shouldRequireLandscape({
      capabilities: PHONE_TOUCH,
      width: 844,
      height: 390,
    }),
    false
  );

  // Desktop narrow window -> never shows mobile portrait prompt
  assert.equal(
    shouldRequireLandscape({
      capabilities: DESKTOP_MOUSE,
      width: 390,
      height: 844,
    }),
    false
  );

  // Desktop standard -> never shows
  assert.equal(
    shouldRequireLandscape({
      capabilities: DESKTOP_MOUSE,
      width: 1440,
      height: 900,
    }),
    false
  );
});

test('shouldUseCompactWorkshopLandscape activates on phone/short landscape viewports only', () => {
  // iPhone Safari landscape with browser tabs bar
  assert.equal(shouldUseCompactWorkshopLandscape({ width: 844, height: 320 }), true);
  // Standard phone landscape
  assert.equal(shouldUseCompactWorkshopLandscape({ width: 844, height: 390 }), true);
  assert.equal(shouldUseCompactWorkshopLandscape({ width: 667, height: 375 }), true);
  // Portrait viewports never use compact landscape
  assert.equal(shouldUseCompactWorkshopLandscape({ width: 390, height: 844 }), false);
  // Standard desktop & full iPad landscape stay on full desktop workshop layout
  assert.equal(shouldUseCompactWorkshopLandscape({ width: 1024, height: 768 }), false);
  assert.equal(shouldUseCompactWorkshopLandscape({ width: 1440, height: 900 }), false);
});

test('shouldShowTouchControls hides touch on desktop mouse/keyboard and active gamepad', () => {
  assert.equal(
    shouldShowTouchControls({
      capabilities: DESKTOP_MOUSE,
      gamepadConnected: false,
      lastInputSource: 'keyboard',
    }),
    false
  );

  assert.equal(
    shouldShowTouchControls({
      capabilities: PHONE_TOUCH,
      gamepadConnected: false,
      lastInputSource: 'keyboard',
    }),
    true
  );

  assert.equal(
    shouldShowTouchControls({
      capabilities: PHONE_TOUCH,
      gamepadConnected: true,
      lastInputSource: 'gamepad',
    }),
    false
  );

  // Hybrid laptop stays clean under keyboard/mouse, reveals touch if user taps touch controls
  assert.equal(
    shouldShowTouchControls({
      capabilities: HYBRID_TOUCH_LAPTOP,
      gamepadConnected: false,
      lastInputSource: 'keyboard',
    }),
    false
  );
  assert.equal(
    shouldShowTouchControls({
      capabilities: HYBRID_TOUCH_LAPTOP,
      gamepadConnected: false,
      lastInputSource: 'touch',
    }),
    true
  );
});

test('MultiTouchInputState tracks discrete steer_left / steer_right + throttle + handbrake + nitro cleanly', () => {
  const tracker = new MultiTouchInputState();
  // Finger 1 holds Left Arrow, Finger 2 holds Gas, Finger 3 holds Drift, Finger 4 triggers Nitro
  tracker.setPointer(11, 'steer_left');
  tracker.setPointer(12, 'throttle');
  tracker.setPointer(13, 'handbrake');
  tracker.setPointer(14, 'nitro');

  const leftDrive = tracker.toInputs();
  assert.equal(leftDrive.left, true);
  assert.equal(leftDrive.right, false);
  assert.equal(leftDrive.steerAmount, 1);
  assert.equal(leftDrive.throttle, true);
  assert.equal(leftDrive.handbrake, true);
  assert.equal(leftDrive.nitro, true);

  // Holding both left + right simultaneously cancels steering safely to neutral
  tracker.setPointer(15, 'steer_right');
  const bothSteer = tracker.toInputs();
  assert.equal(bothSteer.left, false);
  assert.equal(bothSteer.right, false);
  assert.equal(bothSteer.steerAmount, 0);
  assert.equal(bothSteer.throttle, true);

  // Releasing left arrow leaves right steer active
  tracker.releasePointer(11);
  const rightDrive = tracker.toInputs();
  assert.equal(rightDrive.left, false);
  assert.equal(rightDrive.right, true);
  assert.equal(rightDrive.steerAmount, -1);

  // Release all (blur/pause/portrait rotation)
  tracker.releaseAll();
  const cleared = tracker.toInputs();
  assert.equal(cleared.throttle, false);
  assert.equal(cleared.left, false);
  assert.equal(cleared.right, false);
  assert.equal(cleared.handbrake, false);
  assert.equal(cleared.nitro, false);
  assert.equal(cleared.steerAmount, undefined);
});

test('MultiTouchInputState tracks simultaneous steer + throttle + nitro pointers cleanly', () => {
  const tracker = new MultiTouchInputState();
  // Finger 1 steers left (+0.85), Finger 2 holds throttle, Finger 3 triggers nitro
  tracker.setPointer(101, 'steer', 0.85);
  tracker.setPointer(102, 'throttle');
  tracker.setPointer(103, 'nitro');

  const combined = tracker.toInputs();
  assert.equal(combined.left, true);
  assert.equal(combined.right, false);
  assert.equal(combined.steerAmount, 0.85);
  assert.equal(combined.throttle, true);
  assert.equal(combined.nitro, true);
  assert.equal(combined.brake, false);

  // Release nitro only -> throttle & steer stay active
  tracker.releasePointer(103);
  const afterNitro = tracker.toInputs();
  assert.equal(afterNitro.nitro, false);
  assert.equal(afterNitro.throttle, true);
  assert.equal(afterNitro.left, true);

  // Clear all (blur/pause)
  tracker.releaseAll();
  const cleared = tracker.toInputs();
  assert.equal(cleared.throttle, false);
  assert.equal(cleared.left, false);
  assert.equal(cleared.steerAmount, undefined);
});

test('computeSteerAmountFromPad maps left edge to +1, right edge to -1, center to 0', () => {
  assert.equal(computeSteerAmountFromPad(10, 10, 160), 1);
  assert.equal(computeSteerAmountFromPad(170, 10, 160), -1);
  assert.equal(computeSteerAmountFromPad(90, 10, 160), 0);
});

test('computeRenderResolution targets 1920x1080 across desktop and mobile while preserving software-GL fast path', () => {
  // Desktop 16:9 (1280x720) -> exact 1920x1080
  const desktop = computeRenderResolution({
    cssWidth: 1280,
    cssHeight: 720,
    devicePixelRatio: 1,
    isSoftwareGl: false,
  });
  assert.equal(desktop.renderWidth, 1920);
  assert.equal(desktop.renderHeight, 1080);

  // Phone landscape (844x390) -> crisp 1920 wide within 1080 height ceiling
  const phoneLandscape = computeRenderResolution({
    cssWidth: 844,
    cssHeight: 390,
    devicePixelRatio: 3,
    isSoftwareGl: false,
  });
  assert.equal(phoneLandscape.renderWidth, 1920);
  assert.ok(phoneLandscape.renderHeight <= 1080 && phoneLandscape.renderHeight >= 880);

  // 4K desktop -> capped cleanly at 1920x1080
  const uhd = computeRenderResolution({
    cssWidth: 3840,
    cssHeight: 2160,
    devicePixelRatio: 2,
    isSoftwareGl: false,
  });
  assert.equal(uhd.renderWidth, 1920);
  assert.equal(uhd.renderHeight, 1080);

  // Portrait orientation swaps target bounding box to 1080x1920
  const portrait = computeRenderResolution({
    cssWidth: 390,
    cssHeight: 844,
    devicePixelRatio: 3,
    isSoftwareGl: false,
  });
  assert.equal(portrait.renderWidth, 887);
  assert.equal(portrait.renderHeight, 1920);

  // Adaptive quality downscale reduces pixel density proportionally
  const stepped = computeRenderResolution({
    cssWidth: 1280,
    cssHeight: 720,
    devicePixelRatio: 1,
    isSoftwareGl: false,
    qualityScale: 0.75,
  });
  assert.equal(stepped.renderWidth, 1440);
  assert.equal(stepped.renderHeight, 810);

  // Software GL stays fast at 0.85
  const swGl = computeRenderResolution({
    cssWidth: 1280,
    cssHeight: 720,
    devicePixelRatio: 2,
    isSoftwareGl: true,
  });
  assert.equal(swGl.pixelRatio, 0.85);
});

test('hasRenderResolutionChanged suppresses redundant setSize clears while catching real viewport shifts', () => {
  const initial = { cssWidth: 844, cssHeight: 390, pixelRatio: 2.275 };
  assert.equal(hasRenderResolutionChanged(null, initial), true);
  assert.equal(hasRenderResolutionChanged(initial, { ...initial }), false);
  assert.equal(
    hasRenderResolutionChanged(initial, { cssWidth: 844, cssHeight: 390, pixelRatio: 2.2754 }),
    false
  );
  assert.equal(
    hasRenderResolutionChanged(initial, { cssWidth: 844, cssHeight: 320, pixelRatio: 2.275 }),
    true
  );
  assert.equal(
    hasRenderResolutionChanged(initial, { cssWidth: 844, cssHeight: 390, pixelRatio: 2.0 }),
    true
  );
});
