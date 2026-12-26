import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BUSH_TO_TREE_MIN_DIST,
  TREE_CANOPY_GAP,
  TreeSpacingGrid,
  canPlaceTreeFootprint,
  computeTreeFootprintRadius,
} from './treeSpacing';

test('canPlaceTreeFootprint rejects overlapping crowns and accepts clear space', () => {
  const existing = [{ x: 10, z: 20, radius: 3.5 }];
  const nextRadius = 3.2;
  const required = 3.5 + nextRadius + TREE_CANOPY_GAP;

  assert.equal(canPlaceTreeFootprint(10, 20, nextRadius, existing), false);
  assert.equal(canPlaceTreeFootprint(10 + required - 0.15, 20, nextRadius, existing), false);
  assert.equal(canPlaceTreeFootprint(10 + required + 0.05, 20, nextRadius, existing), true);
});

test('TreeSpacingGrid prevents cross-cell overlaps including oversized landmark trees', () => {
  const grid = new TreeSpacingGrid(16);
  grid.add(15.5, 15.5, 6.0);

  // Just across cell boundary (x = 20, cell 1 -> cell 2)
  assert.equal(grid.canPlace(20, 15.5, 3.5), false);
  assert.equal(grid.canPlace(26, 15.5, 3.5), false);
  assert.equal(grid.canPlace(28, 15.5, 3.5), true);
});

test('TreeSpacingGrid tracks bush trunk clearance and clears cleanly', () => {
  const grid = new TreeSpacingGrid(16);
  grid.add(0, 0, 3.2);

  assert.equal(grid.clearsTreeTrunks(1.0, 0), false);
  assert.equal(grid.clearsTreeTrunks(BUSH_TO_TREE_MIN_DIST - 0.1, 0), false);
  assert.equal(grid.clearsTreeTrunks(BUSH_TO_TREE_MIN_DIST + 0.2, 0), true);

  grid.clear();
  assert.equal(grid.canPlace(0, 0, 3.2), true);
});

test('computeTreeFootprintRadius scales accurately for GLB and far low-poly trees', () => {
  assert.ok(computeTreeFootprintRadius('far_broad', 1.2) > 2.55 * 1.19);
  assert.ok(computeTreeFootprintRadius('far_pine', 1.0) >= 2.25);
  assert.equal(computeTreeFootprintRadius('glb_green', 1.0, 4.1), 4.1);
  assert.equal(computeTreeFootprintRadius('glb_sakura', 1.2, 1.5), 2.85 * 1.2);
});
