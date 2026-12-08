import assert from 'node:assert/strict';
import test from 'node:test';
import type * as THREE from 'three';
import { createDefaultCareerState, loadCareerState } from './career';
import {
  assignBotCarModels,
  computeGlbModelPlacement,
  GLB_CAR_SPECS,
  isValidGlbCarId,
} from './glbCarCatalog';
import type { GlbCarId } from './types';

function makeSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

test('GLB_CAR_SPECS defines all 7 models in exact speed/price/file order with display names', () => {
  assert.equal(GLB_CAR_SPECS.length, 7);
  const expectedOrder: [GlbCarId, string, number, string, number][] = [
    ['car_1', 'Gold Mustang', 100, 'Car 1.glb', 0],
    ['car_2', 'Crimson Wing', 120, 'Car 2.glb', 150],
    ['car_4', 'Scarlet Spyder', 130, 'Car 4.glb', 250],
    ['car_5', 'Panda Drift 86', 150, 'Car 5.glb', 400],
    ['car_7', 'Cobalt Hyperion', 160, 'Car 7.glb', 600],
    ['car_3', 'Obsidian Stealth', 180, 'Car 3.glb', 850],
    ['car_6', 'Inferno Apex', 200, 'Car 6.glb', 1100],
  ];
  const uniqueNames = new Set<string>();
  GLB_CAR_SPECS.forEach((spec, idx) => {
    const [expectedId, expectedLabel, expectedSpeed, expectedFile, expectedPrice] =
      expectedOrder[idx];
    assert.equal(spec.id, expectedId);
    assert.equal(spec.label, expectedLabel);
    assert.equal(spec.performance.topSpeedKmh, expectedSpeed);
    assert.equal(spec.fileName, expectedFile);
    assert.equal(spec.price, expectedPrice);
    assert.equal(spec.url, `/models/cars/${encodeURIComponent(expectedFile)}`);
    assert.ok(spec.label.length >= 4 && !/^Car \d$/.test(spec.label));
    assert.ok(/^B\s+[A-Z]{2}\s+\d{4}$/.test(spec.plateCode));
    uniqueNames.add(spec.label);
    assert.ok(isValidGlbCarId(spec.id));
  });
  assert.equal(uniqueNames.size, 7);
  assert.equal(new Set(GLB_CAR_SPECS.map((s) => s.plateCode)).size, 7);
  assert.equal(isValidGlbCarId('car_8'), false);
  assert.equal(isValidGlbCarId(null), false);
});

test('assignBotCarModels assigns unique models to 6 bots using every available model once before reusing any', () => {
  const all7: GlbCarId[] = GLB_CAR_SPECS.map((s) => s.id);

  // Full 7-model pool for 6 bots: no bot repeats any model, and player car is excluded from bots
  for (let trial = 0; trial < 20; trial++) {
    const playerCar = all7[trial % all7.length];
    const assigned = assignBotCarModels(all7, 6, {
      excludePlayerModelId: playerCar,
      rng: makeSeededRng(100 + trial),
    });
    assert.equal(assigned.length, 6);
    assert.equal(new Set(assigned).size, 6, 'all 6 bots must receive distinct models');
    assert.equal(
      assigned.includes(playerCar),
      false,
      'with 7 models for 6 bots, bots use the 6 other distinct models'
    );
  }

  // Randomness check: different seeds produce varied bot orders
  const runA = assignBotCarModels(all7, 6, {
    excludePlayerModelId: 'car_1',
    rng: makeSeededRng(1),
  });
  const runB = assignBotCarModels(all7, 6, {
    excludePlayerModelId: 'car_1',
    rng: makeSeededRng(9999),
  });
  assert.notDeepEqual(runA, runB);
});

test('assignBotCarModels exhausts reduced pools completely before reusing any model', () => {
  // Suppose only 4 models loaded and we need 6 bots: first 4 slots must cover all 4 models once
  const pool4: GlbCarId[] = ['car_1', 'car_3', 'car_5', 'car_7'];
  const assigned6 = assignBotCarModels(pool4, 6, {
    excludePlayerModelId: 'car_1',
    rng: makeSeededRng(42),
  });
  assert.equal(assigned6.length, 6);
  const firstFour = assigned6.slice(0, 4);
  assert.equal(new Set(firstFour).size, 4, 'all 4 available models used once in first pass');
  assert.deepEqual([...firstFour].sort(), [...pool4].sort());
  assert.ok(pool4.includes(assigned6[4] as GlbCarId));
  assert.ok(pool4.includes(assigned6[5] as GlbCarId));
  assert.notEqual(assigned6[3], assigned6[4], 'avoid immediate duplicate across cycle boundary');

  // Suppose only 1 model loaded: gracefully repeats that 1 model for all bots
  const pool1: GlbCarId[] = ['car_4'];
  assert.deepEqual(
    assignBotCarModels(pool1, 6, { excludePlayerModelId: 'car_4', rng: makeSeededRng(7) }),
    ['car_4', 'car_4', 'car_4', 'car_4', 'car_4', 'car_4']
  );

  // Empty pool (all failed): returns nulls so caller falls back to existing procedural car
  assert.deepEqual(assignBotCarModels([], 6), [null, null, null, null, null, null]);
});

test('computeGlbModelPlacement centers off-origin GLB bounds, scales to target length, and rests minY at road height', () => {
  // Simulate Car 1.glb-like off-origin Sketchfab bounds
  const placement1 = computeGlbModelPlacement(
    {
      minX: -10.38,
      maxX: -8.371,
      minY: -0.085,
      maxY: 1.364,
      minZ: 1.442,
      maxZ: 6.329,
    },
    { yawOffsetRad: Math.PI, targetLengthMeters: 4.15, groundYOffset: 0 }
  );

  const expectedScale = 4.15 / (6.329 - 1.442);
  assert.ok(Math.abs(placement1.scale - expectedScale) < 1e-6);
  assert.ok(Math.abs(placement1.scaledLengthZ - 4.15) < 1e-5);
  assert.ok(placement1.scaledWidthX > 1.65 && placement1.scaledWidthX < 1.85);
  // Bottom point (-0.085) shifted up by -minY * scale reaches y = 0
  assert.ok(Math.abs(-0.085 * placement1.scale + placement1.offsetY) < 1e-6);

  // Simulate Car 7.glb-like giant bounds
  const placement7 = computeGlbModelPlacement(
    {
      minX: -3.874,
      maxX: 4.331,
      minY: -0.172,
      maxY: 5.633,
      minZ: -9.645,
      maxZ: 8.965,
    },
    { yawOffsetRad: Math.PI, targetLengthMeters: 4.2, groundYOffset: 0.02 }
  );
  assert.ok(Math.abs(placement7.scaledLengthZ - 4.2) < 1e-5);
  assert.ok(Math.abs(-0.172 * placement7.scale + placement7.offsetY - 0.02) < 1e-6);
});

test('career state persists and validates owned selectedGlbCar', () => {
  const def = createDefaultCareerState();
  assert.equal(def.selectedGlbCar, 'car_1');
  assert.deepEqual(def.ownedCars, ['car_1']);

  const store = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => store.set(k, v),
  };

  store.set(
    'danda_rally_career_v1',
    JSON.stringify({ ownedCars: ['car_1', 'car_5'], selectedGlbCar: 'car_5' })
  );
  assert.equal(loadCareerState(mockStorage).selectedGlbCar, 'car_5');

  // Unowned car falls back safely to car_1
  store.set('danda_rally_career_v1', JSON.stringify({ selectedGlbCar: 'car_5' }));
  assert.equal(loadCareerState(mockStorage).selectedGlbCar, 'car_1');

  store.set('danda_rally_career_v1', JSON.stringify({ selectedGlbCar: 'car_99' }));
  assert.equal(loadCareerState(mockStorage).selectedGlbCar, 'car_1');
});

test('Car speeds match catalog hierarchy from 100 km/h (Gold Mustang) up to 200 km/h (Inferno Apex)', async () => {
  const { GLB_CAR_SPEC_BY_ID } = await import('./glbCarCatalog');
  const { createInitialCarState, stepCarPhysics } = await import('./physics');
  const { getSampleAtS, getTrackData } = await import('./tracks');
  const { RALLY_TUNING } = await import('./tuning');

  const idsBySpeed: GlbCarId[] = ['car_1', 'car_2', 'car_4', 'car_5', 'car_7', 'car_3', 'car_6'];
  for (let i = 1; i < idsBySpeed.length; i++) {
    const prev = GLB_CAR_SPEC_BY_ID[idsBySpeed[i - 1]].performance;
    const curr = GLB_CAR_SPEC_BY_ID[idsBySpeed[i]].performance;
    const prevPrice = GLB_CAR_SPEC_BY_ID[idsBySpeed[i - 1]].price;
    const currPrice = GLB_CAR_SPEC_BY_ID[idsBySpeed[i]].price;
    assert.ok(curr.topSpeedKmh > prev.topSpeedKmh);
    assert.ok(curr.topSpeedMult > prev.topSpeedMult);
    assert.ok(currPrice > prevPrice);
  }

  const track = getTrackData('ridge_road');
  const simulateTopSpeedKmh = (carId: GlbCarId) => {
    const car = createInitialCarState(track);
    const perf = GLB_CAR_SPEC_BY_ID[carId].performance;
    let peakKmh = 0;
    for (let i = 0; i < 600; i++) {
      const ahead = getSampleAtS(track, Math.min(track.totalLength, car.currentS + 16));
      const targetYaw = Math.atan2(-(ahead.point.x - car.x), -(ahead.point.z - car.z));
      let yawErr = targetYaw - car.yaw;
      while (yawErr > Math.PI) yawErr -= Math.PI * 2;
      while (yawErr < -Math.PI) yawErr += Math.PI * 2;
      stepCarPhysics(
        car,
        {
          throttle: true,
          brake: false,
          left: yawErr > 0.03,
          right: yawErr < -0.03,
          handbrake: false,
        },
        track,
        RALLY_TUNING.fixedDt,
        null,
        true,
        false,
        undefined,
        perf
      );
      peakKmh = Math.max(peakKmh, car.speed * 3.6);
    }
    return peakKmh;
  };

  const spd1 = simulateTopSpeedKmh('car_1'); // Gold Mustang 100
  const spd4 = simulateTopSpeedKmh('car_4'); // Scarlet Spyder 130
  const spd7 = simulateTopSpeedKmh('car_7'); // Cobalt Hyperion 160
  const spd3 = simulateTopSpeedKmh('car_3'); // Obsidian Stealth 180
  const spd6 = simulateTopSpeedKmh('car_6'); // Inferno Apex 200

  assert.ok(spd1 >= 96 && spd1 <= 102, `Gold Mustang peak speed should cap near 100 km/h, got ${spd1.toFixed(1)}`);
  assert.ok(spd4 > spd1 + 20, `Scarlet Spyder (${spd4.toFixed(1)}) should outrun Gold Mustang (${spd1.toFixed(1)})`);
  assert.ok(spd7 > spd4 + 20, `Cobalt Hyperion (${spd7.toFixed(1)}) should outrun Scarlet Spyder (${spd4.toFixed(1)})`);
  assert.ok(spd3 > spd7 + 12, `Obsidian Stealth (${spd3.toFixed(1)}) should outrun Cobalt Hyperion (${spd7.toFixed(1)})`);
  assert.ok(spd6 > spd3 + 10, `Inferno Apex (${spd6.toFixed(1)}) should outrun Obsidian Stealth (${spd3.toFixed(1)})`);
});

test('rigGlbCarWheels creates centered axle spin pivots for dual-wheel GLB cars', async () => {
  const THREE = await import('three');
  const { rigGlbCarWheels } = await import('./models');

  const bodyGroup = new THREE.Group();
  const root = new THREE.Group();
  // Simulate scale/rotation on raw GLB template
  root.rotation.y = Math.PI;
  root.scale.setScalar(0.5);
  bodyGroup.add(root);

  const chassis = new THREE.Mesh(new THREE.BoxGeometry(3.6, 1.4, 8.2));
  chassis.position.set(0, 1.2, 0);
  root.add(chassis);

  // Two full-axle wheel meshes (rotated + scaled: raw diameter ~1.36 -> world 0.68, raw width 3.6 -> world 1.8)
  const frontAxle = new THREE.Mesh(new THREE.BoxGeometry(3.6, 1.36, 1.36));
  frontAxle.position.set(0, 0.68, 2.5); // under yaw Math.PI, maps to z = -1.25
  root.add(frontAxle);

  const rearAxle = new THREE.Mesh(new THREE.BoxGeometry(3.6, 1.36, 1.36));
  rearAxle.position.set(0, 0.68, -2.5); // under yaw Math.PI, maps to z = +1.25
  root.add(rearAxle);

  const rig = rigGlbCarWheels(bodyGroup);
  assert.equal(rig.wheelSpinGroups.length, 2);
  assert.equal(frontAxle.parent, rig.wheelSpinGroups[0]);
  assert.equal(rearAxle.parent, rig.wheelSpinGroups[1]);
  assert.equal(chassis.parent, root);
  assert.ok(Math.abs(rig.wheelSpinGroups[0].position.x) < 1e-4);
  assert.ok(Math.abs(rig.wheelSpinGroups[0].position.y - 0.34) < 1e-4);
  assert.ok(Math.abs(rig.wheelSpinGroups[0].position.z - -1.25) < 1e-4);
});

test('rigGlbCarWheels rigs 4 single-corner wheels + front steer pivots while excluding calipers and axle rods', async () => {
  const THREE = await import('three');
  const { rigGlbCarWheels } = await import('./models');

  const bodyGroup = new THREE.Group();
  const corners = [
    { x: -0.82, z: -1.32 },
    { x: 0.82, z: -1.32 },
    { x: -0.82, z: 1.32 },
    { x: 0.82, z: 1.32 },
  ];
  const rimMeshes: THREE.Mesh[] = [];
  for (const c of corners) {
    const tire = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.66, 0.66));
    tire.position.set(c.x, 0.33, c.z);
    bodyGroup.add(tire);

    const rim = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.44, 0.44));
    rim.position.set(c.x, 0.33, c.z);
    bodyGroup.add(rim);
    rimMeshes.push(rim);

    // Off-center brake caliper (non-circular & shifted away from hub center)
    const caliper = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.24, 0.14));
    caliper.position.set(c.x * 0.92, 0.43, c.z + 0.12);
    bodyGroup.add(caliper);
  }

  // Narrow suspension axle rod spanning across X (must NOT rotate as a tire rim)
  const rod = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.08, 0.08));
  rod.position.set(0, 0.33, -1.32);
  bodyGroup.add(rod);

  const rig = rigGlbCarWheels(bodyGroup);
  assert.equal(rig.wheelSpinGroups.length, 4);
  assert.equal(rig.frontLeftSteer.children.length, 1);
  assert.equal(rig.frontRightSteer.children.length, 1);
  for (const rim of rimMeshes) {
    assert.ok(rig.wheelSpinGroups.includes(rim.parent as THREE.Group));
  }
  assert.equal(rod.parent, bodyGroup);
});

