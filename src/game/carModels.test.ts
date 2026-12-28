import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import {
  CAR_COLOR_OPTIONS,
  CAR_MODEL_OPTIONS,
  createDefaultCareerState,
  loadCareerState,
} from './career';
import { createDetailedCar } from './carModels';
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
    dryPavementNormal: stub,
    dryPavementRoughness: stub,
    wetPavementNormal: stub,
    wetPavementRoughness: stub,
    gravelNormal: stub,
    gravelRoughness: stub,
    stoneWallNormal: stub,
    terrainNormal: stub,
    snowPavement: stub,
    snowWetPavement: stub,
    snowGravel: stub,
    snowBridgeDeck: stub,
    snowShoulder: stub,
    snowTerrainMask: stub,
    smokePuff: stub,
    grassTuftCard: stub,
    wildflowerCard: stub,
    fernCard: stub,
    headlightPool: stub,
    broadleafLeafCard: stub,
    blossomLeafCard: stub,
    rhodoLeafCard: stub,
    pineNeedleCard: stub,
    barkTexture: stub,
    dispose: () => {},
  };
}

test('CAR_MODEL_OPTIONS exposes Danda Hatch plus 5 extra reference car models', () => {
  assert.equal(CAR_MODEL_OPTIONS.length, 6);
  const ids = CAR_MODEL_OPTIONS.map((m) => m.id);
  assert.deepEqual(ids, [
    'hatchback',
    'ae86',
    'hakosuka',
    'evo_rally',
    'muscle_blower',
    'gt_widebody',
  ]);
});

test('all 6 car models build valid grounded 4-wheel rigs with steering, flames, and distinct geometry', () => {
  const textures = makeStubTextures();
  const counts: number[] = [];

  for (const modelOpt of CAR_MODEL_OPTIONS) {
    const rig = createDetailedCar(
      modelOpt.id,
      textures,
      null,
      modelOpt.defaultColor
    );

    assert.equal(
      rig.wheelSpinGroups.length,
      4,
      `${modelOpt.id} should have 4 wheel spin groups`
    );
    assert.ok(rig.frontLeftSteer.position.x < 0, `${modelOpt.id} fl steer x < 0`);
    assert.ok(rig.frontRightSteer.position.x > 0, `${modelOpt.id} fr steer x > 0`);
    assert.ok(rig.frontLeftSteer.position.z < 0, `${modelOpt.id} front wheels face -Z`);

    rig.group.updateMatrixWorld(true);
    const box = new THREE.Box3();
    rig.group.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj !== rig.shadowDisc) {
        box.expandByObject(obj);
      }
    });
    assert.ok(
      box.min.y >= -0.06 && box.min.y <= 0.06,
      `${modelOpt.id} tires should sit near y=0 (got min.y=${box.min.y.toFixed(3)})`
    );

    const size = new THREE.Vector3();
    box.getSize(size);
    assert.ok(size.z > 3.6 && size.z < 4.5, `${modelOpt.id} length reasonable (${size.z})`);
    assert.ok(size.x > 1.7 && size.x < 2.35, `${modelOpt.id} width reasonable (${size.x})`);

    let meshCount = 0;
    rig.bodyGroup.traverse((obj) => {
      if (obj instanceof THREE.Mesh) meshCount++;
    });
    assert.ok(meshCount >= 18, `${modelOpt.id} should be richly detailed (${meshCount} meshes)`);
    counts.push(meshCount);
  }

  assert.equal(new Set(counts).size >= 4, true, 'models have distinct mesh assemblies');
});

test('each car model respects selectedColor palette changes', () => {
  const textures = makeStubTextures();
  const crimsonHex = CAR_COLOR_OPTIONS.find((c) => c.id === 'crimson')!.primaryHex;
  const blueHex = CAR_COLOR_OPTIONS.find((c) => c.id === 'blue')!.primaryHex;

  for (const modelOpt of CAR_MODEL_OPTIONS) {
    const redRig = createDetailedCar(modelOpt.id, textures, null, 'crimson');
    const blueRig = createDetailedCar(modelOpt.id, textures, null, 'blue');

    const collectColors = (root: THREE.Group): number[] => {
      const cols: number[] = [];
      root.traverse((obj) => {
        if (obj instanceof THREE.Mesh && !Array.isArray(obj.material)) {
          const m = obj.material as THREE.MeshStandardMaterial;
          if (m.color) cols.push(m.color.getHex());
        }
      });
      return cols;
    };

    assert.ok(
      collectColors(redRig.bodyGroup).includes(crimsonHex),
      `${modelOpt.id} uses crimson paint when selected`
    );
    assert.ok(
      collectColors(blueRig.bodyGroup).includes(blueHex),
      `${modelOpt.id} uses blue paint when selected`
    );
  }
});

test('career state defaults and validates selectedCarModel cleanly', () => {
  const def = createDefaultCareerState();
  assert.equal(def.selectedCarModel, 'hatchback');

  const store = new Map<string, string>();
  const mockLocalStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => store.set(k, v),
    removeItem: (k: string) => store.delete(k),
    clear: () => store.clear(),
  };

  store.set('danda_rally_career_v1', JSON.stringify({ selectedCarModel: 'muscle_blower' }));
  assert.equal(loadCareerState(mockLocalStorage).selectedCarModel, 'muscle_blower');

  store.set('danda_rally_career_v1', JSON.stringify({ selectedCarModel: 'invalid_car' }));
  assert.equal(loadCareerState(mockLocalStorage).selectedCarModel, 'hatchback');
});
