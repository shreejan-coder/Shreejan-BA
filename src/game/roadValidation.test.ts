import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialCarState, stepCarPhysics } from './physics';
import { getAllSegments, getSegmentData } from './tracks';
import type { InputState } from './types';

function emptyInput(): InputState {
  return {
    throttle: false,
    brake: false,
    left: false,
    right: false,
    handbrake: false,
    nitro: false,
    steerAmount: 0,
    throttleAmount: 0,
    brakeAmount: 0,
  };
}

test('all road segments have finite, non-overlapping centerline, shoulder, and wall offsets', () => {
  const segments = getAllSegments();
  assert.ok(segments.length >= 5, 'expected at least 5 road segments');

  for (const seg of segments) {
    assert.ok(seg.samples.length > 20, `${seg.id} should have sufficient samples`);
    for (let i = 0; i < seg.samples.length; i++) {
      const s = seg.samples[i];
      assert.ok(Number.isFinite(s.point.x) && Number.isFinite(s.point.y) && Number.isFinite(s.point.z), `${seg.id}[${i}] point must be finite`);
      assert.ok(Number.isFinite(s.tangent.x) && Number.isFinite(s.tangent.y) && Number.isFinite(s.tangent.z), `${seg.id}[${i}] tangent must be finite`);
      assert.ok(Number.isFinite(s.right.x) && Number.isFinite(s.right.z), `${seg.id}[${i}] right vector must be finite`);
      assert.ok(s.width >= 10 && s.width <= 18, `${seg.id}[${i}] width out of range: ${s.width}`);
      assert.ok(Math.hypot(s.tangent.x, s.tangent.y, s.tangent.z) > 0.99, `${seg.id}[${i}] tangent must be normalized`);
      assert.ok(Number.isFinite(s.slope) && Number.isFinite(s.banking), `${seg.id}[${i}] slope/banking must be finite`);
    }

    let foldRoad = 0;
    let foldShoulder = 0;
    let foldWall = 0;
    let minTangentDot = 1;
    let maxSlopeJump = 0;
    let maxBankJump = 0;

    for (let i = 1; i < seg.samples.length - 1; i++) {
      const a = seg.samples[i - 1];
      const b = seg.samples[i];
      const c = seg.samples[i + 1];
      const hw = b.width * 0.5;

      const tDot = a.tangent.x * b.tangent.x + a.tangent.y * b.tangent.y + a.tangent.z * b.tangent.z;
      if (tDot < minTangentDot) minTangentDot = tDot;

      for (const side of [-1, 1]) {
        const edgeFolded = (offset: number) => {
          const ax = a.point.x + a.right.x * side * offset;
          const az = a.point.z + a.right.z * side * offset;
          const bx = b.point.x + b.right.x * side * offset;
          const bz = b.point.z + b.right.z * side * offset;
          return (bx - ax) * b.tangent.x + (bz - az) * b.tangent.z <= 0;
        };
        if (edgeFolded(hw)) foldRoad++;
        if (edgeFolded(hw + 1.2)) foldShoulder++;
        if (edgeFolded(hw + 2.4)) foldWall++;
      }

      const dSlope = Math.abs(c.slope - a.slope) * 0.5;
      if (dSlope > maxSlopeJump) maxSlopeJump = dSlope;
      const dBank = Math.abs(c.banking - a.banking) * 0.5;
      if (dBank > maxBankJump) maxBankJump = dBank;
    }

    assert.equal(foldRoad, 0, `${seg.id} road edge must not fold`);
    assert.equal(foldShoulder, 0, `${seg.id} shoulder edge must not fold`);
    assert.equal(foldWall, 0, `${seg.id} retaining wall/barrier offset must not fold`);
    assert.ok(minTangentDot > 0.9, `${seg.id} must have no sharp cusp reversals (minDot=${minTangentDot.toFixed(4)})`);
    assert.ok(maxSlopeJump < 0.012, `${seg.id} slope jump too large (${maxSlopeJump.toFixed(4)})`);
    assert.ok(maxBankJump < 0.012, `${seg.id} banking jump too large (${maxBankJump.toFixed(4)})`);
  }
});

test('ridge_road bridge transitions remain continuous without cusps or steps', () => {
  const ridge = getSegmentData('ridge_road');
  assert.ok(ridge.bridgeRange, 'ridge_road should define a bridge range');
  const { startS: bs, endS: be } = ridge.bridgeRange!;
  for (let i = 1; i < ridge.samples.length - 1; i++) {
    const a = ridge.samples[i - 1];
    const b = ridge.samples[i];
    if (b.s < bs - 20 || b.s > be + 20) continue;
    const dot = a.tangent.x * b.tangent.x + a.tangent.y * b.tangent.y + a.tangent.z * b.tangent.z;
    assert.ok(dot > 0.98, `bridge transition cusp at s=${b.s.toFixed(1)} dot=${dot.toFixed(4)}`);
    const dy = Math.abs(b.point.y - a.point.y);
    assert.ok(dy < 0.3, `bridge elevation jump too large at s=${b.s.toFixed(1)} dy=${dy.toFixed(3)}`);
  }
});

test('low-speed traversal through the ridge_road hairpin stays grounded without jumping', () => {
  const ridge = getSegmentData('ridge_road');
  const car = createInitialCarState(ridge, 1390);
  const dt = 1 / 60;
  let maxAbsVy = 0;

  for (let step = 0; step < 60 * 14; step++) {
    const input = emptyInput();
    const targetSample =
      ridge.samples.find((p) => p.s >= Math.min(ridge.totalLength - 2, car.currentS + 10)) ??
      ridge.samples[ridge.samples.length - 1];
    const toTargetX = targetSample.point.x - car.x;
    const toTargetZ = targetSample.point.z - car.z;
    const fwdX = -Math.sin(car.yaw);
    const fwdZ = -Math.cos(car.yaw);
    const rightX = Math.cos(car.yaw);
    const rightZ = -Math.sin(car.yaw);
    const latErr = toTargetX * rightX + toTargetZ * rightZ;
    const fwdErr = Math.max(1, toTargetX * fwdX + toTargetZ * fwdZ);
    // steerAmount is -1 (right) .. +1 (left), so negate latErr
    const steerAngle = Math.atan2(-latErr, fwdErr);
    input.steerAmount = Math.max(-1, Math.min(1, steerAngle * 2.2));
    input.left = input.steerAmount > 0.05;
    input.right = input.steerAmount < -0.05;
    input.throttleAmount = car.speed < 7.5 ? 0.55 : 0.12;
    input.throttle = true;

    stepCarPhysics(car, input, ridge, dt, null, true, false);
    assert.equal(car.grounded, true, `car unexpectedly launched airborne at s=${car.currentS.toFixed(1)} speed=${car.speed.toFixed(2)} vy=${car.vy.toFixed(2)}`);
    if (Math.abs(car.vy) > maxAbsVy) maxAbsVy = Math.abs(car.vy);
    if (car.currentS > 1760) break;
  }

  assert.ok(maxAbsVy < 1.5, `unexpected vertical spike in hairpin: maxAbsVy=${maxAbsVy.toFixed(3)}`);
});
