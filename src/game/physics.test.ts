import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyStageCompletion,
  createDefaultCareerState,
  loadCareerState,
  saveCareerState,
  selectCareerUpgrade,
} from './career';
import {
  ensureBuildingLayout,
  isNearBuildingExclusion,
} from './buildingLayout';
import {
  ensureStaticObstacles,
  resolveStaticObstacleCollisions,
} from './obstacles';
import {
  createInitialCarState,
  recoverCarToSafeRoad,
  stepCarPhysics,
  yawFromTangent,
} from './physics';
import {
  getRoadSurfaceY,
  sampleNaturalTerrainHeightAt,
  terrainHeightAt,
} from './terrainHeight';
import {
  findNearbyStageStart,
  getSampleAtS,
  getSegmentData,
  getTrackData,
  sampleTrackAtWorld,
} from './tracks';
import { RALLY_TUNING } from './tuning';
import type { InputState } from './types';

const NO_INPUT: InputState = {
  throttle: false,
  brake: false,
  left: false,
  right: false,
  handbrake: false,
};

test('All 5 highlands segments connect with exact endpoint continuity and Ridge Road matches anchors', () => {
  const ridge = getSegmentData('ridge_road');
  const rain = getSegmentData('after_the_rain');
  const wind = getSegmentData('wind_valley');
  const connS = getSegmentData('connector_south');
  const connN = getSegmentData('connector_north');

  assert.ok(ridge.totalLength > 2800 && ridge.totalLength < 4200, `ridge length=${ridge.totalLength}`);
  assert.ok(rain.totalLength > 1800 && rain.totalLength < 3200, `rain length=${rain.totalLength}`);
  assert.ok(wind.totalLength > 2000 && wind.totalLength < 3300, `wind length=${wind.totalLength}`);

  // Exact endpoint matches with connectors (< 1m tolerance)
  const dist = (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }) =>
    Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

  assert.ok(
    dist(ridge.samples[ridge.samples.length - 1].point, connS.samples[0].point) < 0.5,
    'Ridge finish should match connector_south start'
  );
  assert.ok(
    dist(rain.samples[rain.samples.length - 1].point, connS.samples[connS.samples.length - 1].point) < 0.5,
    'After the Rain finish should match connector_south end'
  );
  assert.ok(
    dist(wind.samples[wind.samples.length - 1].point, connN.samples[0].point) < 0.5,
    'Wind Valley finish should match connector_north start'
  );
  assert.ok(
    dist(rain.samples[0].point, connN.samples[connN.samples.length - 1].point) < 0.5,
    'After the Rain start should match connector_north end'
  );

  const crestNote = ridge.paceNotes.find((n) =>
    n.text.toLowerCase().includes('crest, then hairpin left downhill')
  );
  assert.ok(crestNote, 'Expected advance crest + hairpin left downhill pace note');
});

test('Steel bridge surface aligns smoothly with approaches while gorge terrain stays deep beneath it', () => {
  const ridge = getTrackData('ridge_road');
  assert.ok(ridge.bridgeRange, 'Expected bridgeRange on Ridge Road');
  const { startS, endS } = ridge.bridgeRange!;
  const midS = (startS + endS) * 0.5;
  const pre = getSampleAtS(ridge, startS - 10);
  const start = getSampleAtS(ridge, startS);
  const mid = getSampleAtS(ridge, midS);
  const end = getSampleAtS(ridge, endS);
  const post = getSampleAtS(ridge, endS + 10);

  // Smooth elevation across abutments
  assert.ok(Math.abs(pre.point.y - start.point.y) < 1.2);
  assert.ok(Math.abs(end.point.y - post.point.y) < 1.2);

  // Gorge carved cleanly underneath bridge deck
  const underBridgeTerrainY = terrainHeightAt(mid.point.x, mid.point.z);
  assert.ok(
    mid.point.y - underBridgeTerrainY > 20,
    `Expected river gorge > 20m below bridge deck (${mid.point.y.toFixed(1)} vs ${underBridgeTerrainY.toFixed(1)})`
  );
});

test('braking slows noticeably faster than coasting, and wet pavement increases braking distance', () => {
  const ridge = getTrackData('ridge_road');
  const rain = getTrackData('after_the_rain');

  const dryCoast = createInitialCarState(ridge);
  dryCoast.vx = -Math.sin(dryCoast.yaw) * 22;
  dryCoast.vz = -Math.cos(dryCoast.yaw) * 22;

  const dryBrake = { ...dryCoast };
  for (let i = 0; i < 60; i++) {
    stepCarPhysics(dryCoast, NO_INPUT, ridge, RALLY_TUNING.fixedDt, null, true);
    stepCarPhysics(
      dryBrake,
      { ...NO_INPUT, brake: true },
      ridge,
      RALLY_TUNING.fixedDt,
      null,
      true
    );
  }
  assert.ok(
    dryBrake.speed < dryCoast.speed - 6,
    `Braking (${dryBrake.speed.toFixed(2)}) should slow noticeably faster than coasting (${dryCoast.speed.toFixed(2)})`
  );

  const dryStopCar = createInitialCarState(ridge);
  dryStopCar.vx = -Math.sin(dryStopCar.yaw) * 22;
  dryStopCar.vz = -Math.cos(dryStopCar.yaw) * 22;
  const startDryX = dryStopCar.x;
  const startDryZ = dryStopCar.z;

  const wetStopCar = createInitialCarState(rain);
  wetStopCar.vx = -Math.sin(wetStopCar.yaw) * 22;
  wetStopCar.vz = -Math.cos(wetStopCar.yaw) * 22;
  const startWetX = wetStopCar.x;
  const startWetZ = wetStopCar.z;

  for (let i = 0; i < 90; i++) {
    stepCarPhysics(
      dryStopCar,
      { ...NO_INPUT, brake: true },
      ridge,
      RALLY_TUNING.fixedDt,
      null,
      true
    );
    stepCarPhysics(
      wetStopCar,
      { ...NO_INPUT, brake: true },
      rain,
      RALLY_TUNING.fixedDt,
      null,
      true
    );
    if (dryStopCar.forwardSpeed < 0) dryStopCar.forwardSpeed = 0;
  }

  const dryDist = Math.hypot(dryStopCar.x - startDryX, dryStopCar.z - startDryZ);
  const wetDist = Math.hypot(wetStopCar.x - startWetX, wetStopCar.z - startWetZ);
  assert.ok(
    wetDist > dryDist * 1.15,
    `Wet braking distance (${wetDist.toFixed(1)}m) should exceed dry (${dryDist.toFixed(1)}m)`
  );
});

test('holding brake while stopped engages reverse', () => {
  const ridge = getTrackData('ridge_road');
  const car = createInitialCarState(ridge);

  for (let i = 0; i < 45; i++) {
    stepCarPhysics(
      car,
      { ...NO_INPUT, brake: true },
      ridge,
      RALLY_TUNING.fixedDt,
      null,
      true
    );
  }
  assert.ok(car.forwardSpeed < -2.0, `Expected reverse motion, got ${car.forwardSpeed}`);
});

test('handbrake drops rear grip while preserving steering and recovers progressively on release', () => {
  const ridge = getTrackData('ridge_road');
  const car = createInitialCarState(ridge);
  const gravelSample = getSampleAtS(ridge, 320);
  car.x = gravelSample.point.x;
  car.y = gravelSample.point.y;
  car.z = gravelSample.point.z;
  car.currentS = gravelSample.s;
  car.safeS = gravelSample.s;
  car.yaw = yawFromTangent(gravelSample.tangent.x, gravelSample.tangent.z);
  car.vx = -Math.sin(car.yaw) * 18;
  car.vz = -Math.cos(car.yaw) * 18;

  for (let i = 0; i < 15; i++) {
    stepCarPhysics(
      car,
      { ...NO_INPUT, left: true, handbrake: true },
      ridge,
      RALLY_TUNING.fixedDt,
      null,
      true
    );
  }
  const gripDuringHandbrake = car.rearGripFactor;
  assert.ok(gripDuringHandbrake < 0.45, 'Handbrake should reduce rear grip');
  assert.ok(Math.abs(car.angularVelocity) > 0.4, 'Car should still steer/rotate under handbrake');

  stepCarPhysics(
    car,
    { ...NO_INPUT, left: true, handbrake: false },
    ridge,
    RALLY_TUNING.fixedDt,
    null,
    true
  );
  assert.ok(
    car.rearGripFactor > gripDuringHandbrake && car.rearGripFactor < 0.95,
    'Rear grip should recover progressively rather than snapping instantly'
  );

  for (let i = 0; i < 30; i++) {
    stepCarPhysics(car, NO_INPUT, ridge, RALLY_TUNING.fixedDt, null, true);
  }
  assert.ok(car.rearGripFactor > 0.98, 'Rear grip should fully restore after release');
});

test('stacked hairpin recovery (R) restores to exact road level and cannot skip checkpoints', () => {
  const ridge = getTrackData('ridge_road');
  const cp3 = ridge.checkpoints[2]; // Crest
  const cp4 = ridge.checkpoints[3]; // Hairpin apex
  const cp5 = ridge.checkpoints[4]; // Lower terrace

  const upperSample = getSampleAtS(ridge, cp3.s + 140);
  const car = createInitialCarState(ridge);
  car.x = upperSample.point.x;
  car.y = upperSample.point.y;
  car.z = upperSample.point.z;
  car.currentS = upperSample.s;
  car.safeS = upperSample.s;
  car.yaw = yawFromTangent(upperSample.tangent.x, upperSample.tangent.z);
  car.nextCheckpointIndex = 3;

  const lowerSample = getSampleAtS(ridge, cp5.s);
  const sampledUpper = sampleTrackAtWorld(ridge, car.x, car.z, car.currentS, 75);
  assert.ok(
    Math.abs(sampledUpper.sample.point.y - upperSample.point.y) < 1.5,
    'Should stay locked on upper terrace elevation'
  );
  assert.ok(
    upperSample.point.y - lowerSample.point.y > 10,
    `Upper terrace (${upperSample.point.y.toFixed(1)}) should sit clearly above lower terrace (${lowerSample.point.y.toFixed(1)})`
  );

  car.x += 6;
  car.z += 6;
  car.yaw += 2.1;
  recoverCarToSafeRoad(car, ridge);
  assert.ok(Math.abs(car.y - upperSample.point.y) < 0.5);
  assert.equal(car.nextCheckpointIndex, 3, 'Recovery must not advance checkpoints');

  car.currentS = cp5.s + 5;
  car.x = getSampleAtS(ridge, cp5.s + 5).point.x;
  car.z = getSampleAtS(ridge, cp5.s + 5).point.z;
  const res = stepCarPhysics(car, NO_INPUT, ridge, RALLY_TUNING.fixedDt, null, true);
  assert.equal(res.checkpointCrossed, null, 'Must not skip cp4 directly to cp5');
  assert.equal(car.nextCheckpointIndex, 3);
  assert.ok(cp4.s < cp5.s);
});

test('Free roam transitions smoothly across connector_south and detects stage start triggers', () => {
  const ridge = getSegmentData('ridge_road');
  const car = createInitialCarState(ridge, ridge.totalLength - 4);
  const tail = getSampleAtS(ridge, ridge.totalLength - 4);
  car.yaw = yawFromTangent(tail.tangent.x, tail.tangent.z);
  car.vx = tail.tangent.x * 22;
  car.vz = tail.tangent.z * 22;

  for (let i = 0; i < 40; i++) {
    stepCarPhysics(
      car,
      { ...NO_INPUT, throttle: true },
      ridge,
      RALLY_TUNING.fixedDt,
      null,
      true,
      true
    );
  }
  assert.equal(
    car.activeSegmentId,
    'connector_south',
    'Expected free roam car driving past Ridge Road finish to transition onto connector_south'
  );
  assert.equal(car.finished, false, 'Free roam must not trigger timed finish');

  // Verify stage start detection
  const rainStart = getSegmentData('after_the_rain').samples[0].point;
  assert.equal(findNearbyStageStart(rainStart.x + 4, rainStart.z - 4), 'after_the_rain');
  assert.equal(findNearbyStageStart(0, 0), null);
});

test('upgrades perceptibly improve acceleration (shorter_gearing) and gravel grip (gravel_tires)', () => {
  const ridge = getTrackData('ridge_road');

  const stockCar = createInitialCarState(ridge);
  const gearedCar = createInitialCarState(ridge);

  for (let i = 0; i < 120; i++) {
    stepCarPhysics(
      stockCar,
      { ...NO_INPUT, throttle: true },
      ridge,
      RALLY_TUNING.fixedDt,
      null,
      true
    );
    stepCarPhysics(
      gearedCar,
      { ...NO_INPUT, throttle: true },
      ridge,
      RALLY_TUNING.fixedDt,
      'shorter_gearing',
      true
    );
  }
  assert.ok(
    gearedCar.speed > stockCar.speed + 1.0,
    `Shorter gearing (${gearedCar.speed.toFixed(2)}) should accelerate faster than stock (${stockCar.speed.toFixed(2)})`
  );
  assert.ok(RALLY_TUNING.upgrades.gravel_tires.lateralGripMultiplier > 1.1);
});

test('career progression unlocks events, grants upgrades on target beat, and persists', () => {
  const memoryStore = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => memoryStore.get(k) ?? null,
    setItem: (k: string, v: string) => {
      memoryStore.set(k, v);
    },
  };

  let career = createDefaultCareerState();
  const { nextCareer, summary } = applyStageCompletion(career, 'ridge_road', 112.5);
  assert.equal(summary.beatTarget, true);
  assert.equal(summary.newlyUnlockedEvent, 'after_the_rain');
  assert.equal(summary.upgradeEarned, true);
  assert.ok(nextCareer.unlockedEvents.includes('after_the_rain'));
  assert.equal(nextCareer.unlockedUpgrades.length, 2);

  career = selectCareerUpgrade(nextCareer, 'gravel_tires');
  saveCareerState(career, mockStorage);

  const reloaded = loadCareerState(mockStorage);
  assert.equal(reloaded.selectedUpgrade, 'gravel_tires');
  assert.equal(reloaded.bestTimes.ridge_road, 112.5);
  assert.ok(reloaded.unlockedEvents.includes('after_the_rain'));
});

test('road-edge containment keeps car within roadEdgeMargin even under hard diagonal steer', () => {
  const ridge = getTrackData('ridge_road');
  const car = createInitialCarState(ridge, 160);
  const startSamp = getSampleAtS(ridge, 160);
  car.yaw = yawFromTangent(startSamp.tangent.x, startSamp.tangent.z) + 0.65;
  car.vx = -Math.sin(car.yaw) * 26;
  car.vz = -Math.cos(car.yaw) * 26;

  for (let i = 0; i < 90; i++) {
    stepCarPhysics(
      car,
      { ...NO_INPUT, throttle: true, left: true },
      ridge,
      RALLY_TUNING.fixedDt,
      null,
      true
    );
    const hit = sampleTrackAtWorld(ridge, car.x, car.z, car.currentS, 45);
    const maxAllowed = hit.sample.width * 0.5 + RALLY_TUNING.roadEdgeMargin + 0.02;
    assert.ok(
      Math.abs(hit.lateralOffset) <= maxAllowed,
      `Car escaped road edge: |${hit.lateralOffset.toFixed(2)}| > ${maxAllowed.toFixed(2)}`
    );
  }
});

test('solid roadside poles and start gantry legs deflect the car instead of letting it pass through', () => {
  const obstacles = ensureStaticObstacles();
  assert.equal(
    obstacles.some((o) => o.kind === 'gate_pillar'),
    false,
    'Removed Katunje masonry gate should have no gate_pillar obstacle'
  );
  const gantryLeg = obstacles.find((o) => o.kind === 'gantry_leg' && o.segmentId === 'ridge_road');
  assert.ok(gantryLeg, 'Expected Bhaktapur start gantry leg obstacle');

  const ridge = getTrackData('ridge_road');
  const car = createInitialCarState(ridge, 22);
  // Aim directly toward the gantry leg center
  car.x = gantryLeg.x - 1.5;
  car.y = gantryLeg.y;
  car.z = gantryLeg.z;
  car.vx = 18;
  car.vz = 0;
  car.yaw = yawFromTangent(1, 0);

  // Approach nose-first into overlap with leg cylinder (halfLen=2.02 + radius=0.38 = 2.40m)
  car.x = gantryLeg.x - 2.1;
  const res = resolveStaticObstacleCollisions(car, 'ridge_road');
  assert.ok(res.impactStrength > 0.2, `Expected gantry leg collision impact, got ${res.impactStrength}`);
  assert.equal(res.hitKind, 'gantry_leg');
  assert.ok(car.vx < 0, 'Car velocity should deflect backward off solid gantry leg');

  // Elevation gating: car on another terrace 8m below must not collide
  car.x = gantryLeg.x - 2.1;
  car.y = gantryLeg.y - 8.0;
  car.vx = 18;
  const farRes = resolveStaticObstacleCollisions(car, 'ridge_road');
  assert.equal(farRes.impactStrength, 0);
});

test('car wheels & suspension remain above road surface across dips, slopes, and bridge transitions', () => {
  const ridge = getTrackData('ridge_road');
  const car = createInitialCarState(ridge, 2600);
  const startSamp = getSampleAtS(ridge, 2600);
  car.yaw = yawFromTangent(startSamp.tangent.x, startSamp.tangent.z);
  car.vx = -Math.sin(car.yaw) * 28;
  car.vz = -Math.cos(car.yaw) * 28;

  for (let i = 0; i < 240; i++) {
    stepCarPhysics(
      car,
      { ...NO_INPUT, throttle: true },
      ridge,
      RALLY_TUNING.fixedDt,
      null,
      true,
      false,
      undefined,
      undefined,
      'ridge_road'
    );
    const hit = sampleTrackAtWorld(ridge, car.x, car.z, car.currentS, 45);
    const roadY = getRoadSurfaceY(hit.sample, hit.lateralOffset);
    assert.ok(
      car.y + car.suspensionOffset >= roadY - 0.015,
      `Wheel sunk below road at s=${car.currentS.toFixed(1)}: wheelY=${(car.y + car.suspensionOffset).toFixed(3)} < roadY=${roadY.toFixed(3)}`
    );
  }
});

test('village houses have flat leveled terrain pads and stone/tree exclusion zones', () => {
  const pads = ensureBuildingLayout(sampleNaturalTerrainHeightAt);
  assert.ok(pads.length > 20, `Expected >20 building pads, got ${pads.length}`);

  for (let i = 0; i < Math.min(pads.length, 30); i++) {
    const p = pads[i];
    const centerH = terrainHeightAt(p.x, p.z);
    const rimH = terrainHeightAt(p.x + Math.max(1, p.padRadius * 0.65), p.z);
    assert.ok(
      Math.abs(centerH - p.padY) < 0.35,
      `Building ${p.id} center terrain ${centerH.toFixed(2)} should match padY ${p.padY.toFixed(2)}`
    );
    assert.ok(
      Math.abs(rimH - p.padY) < 0.6,
      `Building ${p.id} rim terrain ${rimH.toFixed(2)} should stay flat near padY ${p.padY.toFixed(2)}`
    );
    assert.equal(
      isNearBuildingExclusion(p.x, p.z, sampleNaturalTerrainHeightAt, 1.0),
      true
    );
  }
});
