import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { ensureBuildingLayout } from './buildingLayout';
import {
  createOchreFarmhouse,
  createShrijanKiranaHouse,
  createTwoStoreyMasonryHome,
} from './models';
import { getNearestRoadDistance, sampleNaturalTerrainHeightAt } from './terrainHeight';
import type { ProceduralTextureSet } from './textures';

function makeStubTextures(): ProceduralTextureSet {
  const stub = new THREE.Texture() as unknown as THREE.CanvasTexture;
  return {
    dryPavement: stub,
    wetPavement: stub,
    gravelRoad: stub,
    mudShoulder: stub,
    bridgeDeck: stub,
    stoneWall: stub,
    garageSign: stub,
    teaShopSign: stub,
    licensePlate: stub,
    doorNumber: stub,
    bollardStripe: stub,
    contactShadow: stub,
    dustPuff: stub,
    tireTrack: stub,
    slateRoof: stub,
    rustyRoof: stub,
    dandagaunBoard: stub,
    pakhobariBoard: stub,
    hawakholaBoard: stub,
    dandagaunGateBanner: stub,
    rallyStartBanner: stub,
    nepalFlag: stub,
    terrainGround: stub,
    riverWater: stub,
    truenoBadge: stub,
    skyCloudLayer: stub,
    moonSurface: stub,
    streetLightPool: stub,
    finishBanner: stub,
    finishRoadStrip: stub,
    shrijanShopSign: stub,
    shrijanGoldGlass: stub,
    shrijanUpperGlass: stub,
    shrijanShopShelf: stub,
    shrijanShopCounter: stub,
    shrijanBalconyLattice: stub,
    dispose: () => {},
  };
}

test('createShrijanKiranaHouse builds valid merged 3D geometry at true 3-storey street scale', () => {
  const textures = makeStubTextures();
  const shrijan = createShrijanKiranaHouse(textures);
  const twoStorey = createTwoStoreyMasonryHome(textures, false);
  const farmhouse = createOchreFarmhouse(textures);

  const boxS = new THREE.Box3().setFromObject(shrijan);
  const box2 = new THREE.Box3().setFromObject(twoStorey);
  const boxF = new THREE.Box3().setFromObject(farmhouse);

  const sizeS = new THREE.Vector3();
  const size2 = new THREE.Vector3();
  const sizeF = new THREE.Vector3();
  boxS.getSize(sizeS);
  box2.getSize(size2);
  boxF.getSize(sizeF);

  assert.ok(shrijan.children.length >= 6, 'Expected merged multi-material group');
  assert.ok(boxS.min.y < -3.0, 'Expected deep stone foundation plinth below y=0');
  assert.ok(boxS.max.y >= 9.8 && boxS.max.y <= 11.2, `Expected true 3-storey height (~10.3m), got ${boxS.max.y.toFixed(2)}`);
  assert.ok(sizeS.x >= 9.8 && sizeS.x <= 12.2, `Expected realistic facade+plinth width (~11.2m), got ${sizeS.x.toFixed(2)}`);
  assert.ok(sizeS.z >= 7.0 && sizeS.z <= 10.5, `Expected realistic footprint+sidewalk depth, got ${sizeS.z.toFixed(2)}`);
  // Taller than 2-storey neighbors (roof + pediment / rooftop railing)
  assert.ok(boxS.max.y > box2.max.y + 2.0 && boxS.max.y > boxF.max.y + 2.0);
});

test('shrijan_house placements appear in Bhaktapur towns, clear of roads and neighboring buildings', () => {
  const placements = ensureBuildingLayout(sampleNaturalTerrainHeightAt);
  const shrijanList = placements.filter((p) => p.kind === 'shrijan_house');

  assert.equal(shrijanList.length, 4, 'Expected 4 shrijan_house placements across Bhaktapur towns');
  for (const sh of shrijanList) {
    assert.ok(
      sh.id.startsWith('ridge_road_'),
      `Expected shrijan_house only on Bhaktapur (ridge_road), got ${sh.id}`
    );

    const nearestRoadDist = getNearestRoadDistance(sh.x, sh.z);
    const minClearance = 4.2 + 5.2; // half-width (4.2m) + sidewalk & setback clearance
    assert.ok(
      nearestRoadDist >= minClearance,
      `${sh.id} too close to road (${nearestRoadDist.toFixed(2)}m < ${minClearance.toFixed(2)}m)`
    );

    for (const other of placements) {
      if (other.id === sh.id) continue;
      const dXZ = Math.hypot(other.x - sh.x, other.z - sh.z);
      assert.ok(
        dXZ >= 14.0,
        `${sh.id} overlaps too closely with ${other.id} (dist=${dXZ.toFixed(2)}m)`
      );
    }
  }
});
