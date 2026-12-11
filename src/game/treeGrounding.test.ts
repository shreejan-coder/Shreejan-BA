import assert from 'node:assert/strict';
import test from 'node:test';
import { computeGroundedTreePlacement } from './treeGrounding';

test('flat ground places tree at exact terrain elevation without sinking', () => {
  const res = computeGroundedTreePlacement({
    centerY: 120,
    northY: 120,
    southY: 120,
    eastY: 120,
    westY: 120,
    scale: 1.2,
  });
  assert.equal(res.wy, 120);
  assert.equal(res.trunkScaleY, 1.2);
});

test('steep hillside keeps canopy at or above centerY while extending trunk root below downhill edge', () => {
  const res = computeGroundedTreePlacement({
    centerY: 200,
    northY: 202.2,
    southY: 196.8,
    eastY: 200.4,
    westY: 199.6,
    scale: 1.0,
  });
  assert.ok(res.wy >= 200 && res.wy <= 200.45, `expected mild uphill lift, got ${res.wy}`);
  const trunkBottomY = res.wy - 2.85 * res.trunkScaleY;
  assert.ok(
    trunkBottomY <= 196.8 - 0.5,
    `trunk bottom (${trunkBottomY}) must embed beneath downhill edge (196.8)`
  );
});
