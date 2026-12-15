import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { ensureBuildingLayout } from './buildingLayout';
import {
  createKatunjeBlueGlassBuilding,
  createKatunjeFarmPlot,
  createKatunjeRowShophouse,
  createKatunjeSalmonHouse,
  createKatunjeWhiteVilla,
} from './katunjeModels';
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

test('Katunje urban 3D models and farm plots build cleanly at matched street proportions', () => {
  const textures = makeStubTextures();
  const models = [
    createKatunjeRowShophouse(textures, 0),
    createKatunjeRowShophouse(textures, 3),
    createKatunjeRowShophouse(textures, 5),
    createKatunjeBlueGlassBuilding(textures, 0),
    createKatunjeBlueGlassBuilding(textures, 1),
    createKatunjeWhiteVilla(textures, 0),
    createKatunjeWhiteVilla(textures, 1),
    createKatunjeSalmonHouse(textures),
    createKatunjeFarmPlot(textures, 0),
    createKatunjeFarmPlot(textures, 1),
  ];

  for (const m of models) {
    assert.ok(m.children.length >= 3, 'Expected multi-material merged group');
    const box = new THREE.Box3().setFromObject(m);
    const size = new THREE.Vector3();
    box.getSize(size);
    assert.ok(box.min.y < -2.0, `Expected grounded skirt/plinth below y=0, got ${box.min.y.toFixed(2)}`);
    assert.ok(box.max.y >= 2.0 && box.max.y <= 16.5, `Unexpected building height ${box.max.y.toFixed(2)}`);
    assert.ok(size.x >= 6.5 && size.x <= 16.0, `Unexpected width ${size.x.toFixed(2)}`);
  }
});

test('shrijan_house appears strictly once in the entire game (Katunje) and old first-town houses are replaced', () => {
  const placements = ensureBuildingLayout(sampleNaturalTerrainHeightAt);
  const shrijanList = placements.filter((p) => p.kind === 'shrijan_house');

  assert.equal(shrijanList.length, 1, 'Expected strictly 1 shrijan_house in the entire game');
  const sh = shrijanList[0];
  assert.ok(
    sh.id.startsWith('ridge_road_') && sh.x < -2000 && sh.z > 1080,
    `Expected unique shrijan_house inside Katunje first town, got ${sh.id} at (${sh.x.toFixed(1)}, ${sh.z.toFixed(1)})`
  );

  // Verify road clearance & zero neighbor overlap for all Katunje placements
  const katunjePlacements = placements.filter(
    (p) => p.id.startsWith('ridge_road_') && p.x < -1940 && p.z > 1050 && p.kind !== 'workshop'
  );
  assert.ok(katunjePlacements.length >= 18, `Expected dense Katunje town layout, got ${katunjePlacements.length}`);

  const disallowedInKatunje = new Set([
    'ochre_farmhouse',
    'stone_cottage',
    'village_house',
    'tea_shop',
    'pagoda_temple',
    'chautara',
    'roadside_pasal',
    'two_storey_home',
  ]);
  for (const kp of katunjePlacements) {
    assert.equal(
      disallowedInKatunje.has(kp.kind),
      false,
      `Old village structure ${kp.kind} (${kp.id}) should not be in Katunje first town`
    );
    const nearestRoadDist = getNearestRoadDistance(kp.x, kp.z);
    assert.ok(
      nearestRoadDist >= 9.0,
      `${kp.id} too close to road (${nearestRoadDist.toFixed(2)}m)`
    );
  }

  for (const other of placements) {
    if (other.id === sh.id) continue;
    const dXZ = Math.hypot(other.x - sh.x, other.z - sh.z);
    assert.ok(
      dXZ >= 10.8,
      `${sh.id} overlaps too closely with ${other.id} (dist=${dXZ.toFixed(2)}m)`
    );
  }

  // Later Bhaktapur towns still keep traditional houses
  const laterTraditional = placements.filter(
    (p) => p.id.startsWith('ridge_road_') && p.x > -1800 && p.kind === 'ochre_farmhouse'
  );
  assert.ok(laterTraditional.length >= 4, 'Expected traditional houses preserved outside Katunje');
});
