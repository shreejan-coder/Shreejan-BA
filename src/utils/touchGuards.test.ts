import assert from 'node:assert/strict';
import test from 'node:test';
import {
  TOUCH_MOVE_CANCEL_PX,
  TouchClickGuard,
} from './touchGuards.ts';

test('short clean tap on UI button allows normal click', () => {
  const guard = new TouchClickGuard();
  guard.onPointerDown({
    pointerId: 1,
    pointerType: 'touch',
    x: 120,
    y: 80,
    nowMs: 1000,
    allowLongPress: false,
    targetControlKey: 'btn-pause',
  });
  guard.onPointerMove({
    pointerId: 1,
    pointerType: 'touch',
    x: 123,
    y: 82,
  });
  const suppressedOnUp = guard.onPointerEnd({
    pointerId: 1,
    pointerType: 'touch',
    x: 123,
    y: 82,
    nowMs: 1140,
  });
  assert.equal(suppressedOnUp, false);
  assert.equal(
    guard.shouldSuppressClick({
      x: 123,
      y: 82,
      nowMs: 1145,
      targetControlKey: 'btn-pause',
    }),
    false
  );
});

test('stationary press held > 500ms on UI button still triggers click instead of freezing', () => {
  const guard = new TouchClickGuard();
  guard.onPointerDown({
    pointerId: 2,
    pointerType: 'touch',
    x: 200,
    y: 120,
    nowMs: 2000,
    allowLongPress: false,
    targetControlKey: 'btn-open-garage',
  });
  const suppressedOnUp = guard.onPointerEnd({
    pointerId: 2,
    pointerType: 'touch',
    x: 202,
    y: 121,
    nowMs: 2650,
  });
  assert.equal(suppressedOnUp, false);
  assert.equal(
    guard.shouldSuppressClick({
      x: 202,
      y: 121,
      nowMs: 2655,
      targetControlKey: 'btn-open-garage',
    }),
    false
  );
});

test('dragging beyond threshold while scrolling car dock cancels accidental card click', () => {
  const guard = new TouchClickGuard();
  guard.onPointerDown({
    pointerId: 3,
    pointerType: 'touch',
    x: 100,
    y: 340,
    nowMs: 3000,
    allowLongPress: false,
    targetControlKey: 'btn-select-car_2',
  });
  const moved = guard.onPointerMove({
    pointerId: 3,
    pointerType: 'touch',
    x: 100 + TOUCH_MOVE_CANCEL_PX + 10,
    y: 342,
  });
  assert.equal(moved, true);
  const suppressed = guard.onPointerEnd({
    pointerId: 3,
    pointerType: 'touch',
    x: 130,
    y: 342,
    nowMs: 3120,
  });
  assert.equal(suppressed, true);
  assert.equal(
    guard.shouldSuppressClick({
      x: 130,
      y: 342,
      nowMs: 3130,
      targetControlKey: 'btn-select-car_2',
    }),
    true
  );
  // Synthetic keyboard/gamepad click at (0,0) on another button is never blocked
  guard.onPointerEnd({
    pointerId: 5,
    pointerType: 'touch',
    x: 300,
    y: 220,
    nowMs: 3200,
    canceled: true,
  });
  assert.equal(
    guard.shouldSuppressClick({
      x: 0,
      y: 0,
      nowMs: 3210,
      targetControlKey: 'finish-btn-next-event',
    }),
    false
  );
});

test('controls marked allowLongPress are never canceled by TouchClickGuard', () => {
  const guard = new TouchClickGuard();
  guard.onPointerDown({
    pointerId: 4,
    pointerType: 'touch',
    x: 680,
    y: 300,
    nowMs: 4000,
    allowLongPress: true,
    targetControlKey: 'touch-btn-throttle',
  });
  const suppressed = guard.onPointerEnd({
    pointerId: 4,
    pointerType: 'touch',
    x: 680,
    y: 300,
    nowMs: 7000,
  });
  assert.equal(suppressed, false);
});
