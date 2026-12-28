import assert from 'node:assert/strict';
import test from 'node:test';
import {
  generateMountainPlacements,
  getInwardFacingDot,
  isPlacementOutsidePlayableBasin,
} from './mountainModels';

test('all mountain instances use strictly uniform scaling (exact original GLB proportions)', () => {
  for (const p of generateMountainPlacements(false)) {
    assert.equal(p.scaleX, p.scale, 'scaleX must equal uniform scale');
    assert.equal(p.scaleY, p.scale, 'scaleY must equal uniform scale (no vertical stretching)');
    assert.equal(p.scaleZ, p.scale, 'scaleZ must equal uniform scale');
    assert.ok(p.scale > 0 && Number.isFinite(p.scale));
  }
});

test('all mountain instances stay outside playable basin and face inward', () => {
  const full = generateMountainPlacements(false);
  assert.equal(full.length, 12);

  for (const p of full) {
    assert.ok(
      isPlacementOutsidePlayableBasin(p),
      `mountain inner apron at (${Math.round(p.x)}, ${Math.round(p.z)}) intrudes inside playable basin`
    );
    const dot = getInwardFacingDot(p);
    assert.ok(
      dot > 0.90,
      `mountain (${p.ring} sector ${p.sector}) must face inward toward basin (dot=${dot.toFixed(3)})`
    );
  }
});

test('terrain sampler embeds mountain bases solidly below lowest footprint point', () => {
  const placements = generateMountainPlacements(false, () => -18);
  for (const p of placements) {
    assert.ok(
      p.y <= -36,
      `expected embedded base below sampled terrain (-18m), got y=${p.y.toFixed(1)}`
    );
  }
});

test('foothill and Himalayan layers stay radially separated with zero inter-ring overlap', () => {
  const full = generateMountainPlacements(false);
  const foothills = full.filter((p) => p.ring === 'foothill_range');
  const himalayas = full.filter((p) => p.ring === 'himalayan_range');

  for (const f of foothills) {
    const fOutR = Math.hypot(f.x, f.z) + f.targetDepth * 0.5;
    for (const h of himalayas) {
      const angDiff = Math.abs(
        Math.atan2(
          Math.sin(Math.atan2(h.z, h.x) - Math.atan2(f.z, f.x)),
          Math.cos(Math.atan2(h.z, h.x) - Math.atan2(f.z, f.x))
        )
      );
      if (angDiff > Math.PI / 5) continue;
      const hInR = Math.hypot(h.x, h.z) - h.targetDepth * 0.5;
      assert.ok(
        hInR > fOutR,
        `expected zero overlap between foothill outer (${fOutR.toFixed(0)}m) and Himalayan inner (${hInR.toFixed(0)}m)`
      );
    }
  }
});

test('all 4 compass quadrants contain instances for frustum-culled sector batching', () => {
  const sectors = new Set(generateMountainPlacements(false).map((p) => p.sector));
  assert.deepEqual([...sectors].sort(), [0, 1, 2, 3]);
});
