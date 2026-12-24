import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  clampMobileControlsConfig,
  clampNormalizedCoord,
  DEFAULT_MOBILE_CONTROLS_CONFIG,
  findOverlappingButtons,
  MOBILE_BUTTON_IDS,
  MOBILE_CONTROL_ASSETS,
} from './mobileControls';

test('all 8 mobile control button assets match real PNG files on disk', () => {
  assert.equal(MOBILE_BUTTON_IDS.length, 8);
  const expected = [
    '/assets/controls/steer_left.png',
    '/assets/controls/steer_right.png',
    '/assets/controls/btn_drift.png',
    '/assets/controls/pause.png',
    '/assets/controls/camera.png',
    '/assets/controls/nitro.png',
    '/assets/controls/pedal_brake.png',
    '/assets/controls/pedal_gas.png',
  ];
  for (const src of expected) {
    assert.ok(
      MOBILE_BUTTON_IDS.some((id) => MOBILE_CONTROL_ASSETS[id].src === src),
      `Missing asset ${src}`
    );
    const diskPath = path.resolve(process.cwd(), 'public', src.slice(1));
    assert.ok(fs.existsSync(diskPath), `Missing PNG file on disk: ${diskPath}`);
  }
});

test('default mobile layout has zero overlapping buttons on standard landscape phones', () => {
  const overlaps = findOverlappingButtons(DEFAULT_MOBILE_CONTROLS_CONFIG, 844, 390);
  assert.deepEqual(overlaps, []);
  assert.equal(DEFAULT_MOBILE_CONTROLS_CONFIG.opacity, 0.45);
  assert.equal(DEFAULT_MOBILE_CONTROLS_CONFIG.steeringSensitivity, 1.0);
});

test('overlap detection catches colliding custom button positions and clamps bounds', () => {
  assert.equal(clampNormalizedCoord(-0.5), 0.04);
  assert.equal(clampNormalizedCoord(1.8), 0.96);

  const clamped = clampMobileControlsConfig({
    opacity: 0.01,
    scale: 4.0,
    steeringSensitivity: 3.5,
    buttons: {
      ...DEFAULT_MOBILE_CONTROLS_CONFIG.buttons,
      brake: { x: 0.5, y: 0.5 },
      accelerator: { x: 0.5, y: 0.5 },
    },
  });
  assert.equal(clamped.opacity, 0.2);
  assert.equal(clamped.scale, 1.5);
  assert.equal(clamped.steeringSensitivity, 1.6);
  const overlaps = findOverlappingButtons(clamped, 844, 390);
  assert.ok(overlaps.some(([a, b]) => (a === 'brake' && b === 'accelerator') || (a === 'accelerator' && b === 'brake')));
});
