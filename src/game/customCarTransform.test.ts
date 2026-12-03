import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampCustomScale,
  clampCustomYOffset,
  computeAdjustedTransform,
  computeNormalizedPlacement,
  DEFAULT_CUSTOM_CAR_ADJUSTMENTS,
  rotateQuarterTurns,
  sanitizeCustomAdjustments,
  TARGET_CAR_LENGTH_METERS,
  validateGlbBuffer,
} from './customCarTransform';

function makeGlbHeaderBuffer(magic: number, version: number, declaredLen: number, totalBytes: number): ArrayBuffer {
  const buf = new ArrayBuffer(totalBytes);
  const view = new DataView(buf);
  if (totalBytes >= 12) {
    view.setUint32(0, magic, true);
    view.setUint32(4, version, true);
    view.setUint32(8, declaredLen, true);
  }
  return buf;
}

test('validateGlbBuffer accepts valid glTF 2.0 header and rejects malformed inputs with specific errors', () => {
  const valid = makeGlbHeaderBuffer(0x46546c67, 2, 64, 64);
  assert.deepEqual(validateGlbBuffer(valid, 'rally.glb'), { valid: true });

  const tooSmall = new ArrayBuffer(8);
  const smallRes = validateGlbBuffer(tooSmall, 'tiny.glb');
  assert.equal(smallRes.valid, false);
  if (!smallRes.valid) assert.match(smallRes.error, /empty or too small/i);

  const wrongMagic = makeGlbHeaderBuffer(0x12345678, 2, 32, 32);
  const magicRes = validateGlbBuffer(wrongMagic, 'bad.glb');
  assert.equal(magicRes.valid, false);
  if (!magicRes.valid) assert.match(magicRes.error, /missing glTF header/i);

  const wrongVersion = makeGlbHeaderBuffer(0x46546c67, 1, 32, 32);
  const verRes = validateGlbBuffer(wrongVersion, 'old.glb');
  assert.equal(verRes.valid, false);
  if (!verRes.valid) assert.match(verRes.error, /version 1/i);

  const truncated = makeGlbHeaderBuffer(0x46546c67, 2, 2048, 32);
  const truncRes = validateGlbBuffer(truncated, 'trunc.glb');
  assert.equal(truncRes.valid, false);
  if (!truncRes.valid) assert.match(truncRes.error, /truncated or corrupted/i);
});

test('computeNormalizedPlacement centers X/Z, grounds minY to zero, and scales footprint to rally length', () => {
  // Simulate a centimeter-authored off-center car (200cm wide x 150cm tall x 400cm long)
  const placement = computeNormalizedPlacement({
    minX: 0,
    maxX: 200,
    minY: -50,
    maxY: 100,
    minZ: 100,
    maxZ: 500,
  });

  const expectedScale = TARGET_CAR_LENGTH_METERS / 400;
  assert.ok(Math.abs(placement.baseScale - expectedScale) < 1e-6);
  assert.ok(Math.abs(placement.centerOffsetX - -100 * expectedScale) < 1e-6);
  assert.ok(Math.abs(placement.centerOffsetZ - -300 * expectedScale) < 1e-6);
  assert.ok(Math.abs(placement.groundOffsetY - 50 * expectedScale) < 1e-6);
});

test('rotation, scale, and ground height adjustments clamp and wrap cleanly', () => {
  assert.equal(rotateQuarterTurns(0, 1), 1);
  assert.equal(rotateQuarterTurns(0, -1), 3);
  assert.equal(rotateQuarterTurns(3, 1), 0);

  assert.equal(clampCustomScale(0.05), 0.25);
  assert.equal(clampCustomScale(5.0), 2.5);
  assert.equal(clampCustomScale(Number.NaN), 1.0);

  assert.equal(clampCustomYOffset(-3), -1.2);
  assert.equal(clampCustomYOffset(2.5), 1.2);
  assert.equal(clampCustomYOffset(0.146), 0.15);

  const safe = sanitizeCustomAdjustments({ rotationQuarterTurns: -2, scale: 1.5, yOffset: -0.22 });
  assert.deepEqual(safe, { rotationQuarterTurns: 2, scale: 1.5, yOffset: -0.22 });

  const defaultTrans = computeAdjustedTransform(
    { baseScale: 0.5, centerOffsetX: 0, centerOffsetZ: 0, groundOffsetY: 0 },
    DEFAULT_CUSTOM_CAR_ADJUSTMENTS
  );
  assert.equal(defaultTrans.rotationY, 0);
  assert.equal(defaultTrans.uniformScale, 0.5);
  assert.equal(defaultTrans.positionY, 0);

  const rotatedTrans = computeAdjustedTransform(
    { baseScale: 0.5, centerOffsetX: 0, centerOffsetZ: 0, groundOffsetY: 0 },
    { rotationQuarterTurns: 1, scale: 1.2, yOffset: 0.35 }
  );
  assert.ok(Math.abs(rotatedTrans.rotationY - Math.PI / 2) < 1e-6);
  assert.ok(Math.abs(rotatedTrans.uniformScale - 0.6) < 1e-6);
  assert.equal(rotatedTrans.positionY, 0.35);
});
