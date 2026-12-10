import assert from 'node:assert/strict';
import test from 'node:test';
import { createInitialCarState, stepCarPhysics } from './physics';
import {
  BOT_ROSTER,
  buildFinalRaceStandings,
  computeBotDriverInput,
  computeRaceStandings,
  DIFFICULTY_PROFILES,
  GRID_SLOTS,
  placeCarOnGridSlot,
  resolveCarToCarCollisions,
} from './raceAi';
import { getRoadSurfaceY } from './terrainHeight';
import { getTrackData, sampleTrackAtWorld } from './tracks';
import { RALLY_TUNING } from './tuning';

test('starting grid spawns 6 bots + player without initial overlap', () => {
  const track = getTrackData('ridge_road');
  assert.equal(BOT_ROSTER.length, 6);
  assert.equal(GRID_SLOTS.bots.length, 6);

  const player = placeCarOnGridSlot(
    createInitialCarState(track),
    track,
    GRID_SLOTS.player
  );
  const bots = GRID_SLOTS.bots.map((slot) =>
    placeCarOnGridSlot(createInitialCarState(track), track, slot)
  );
  const all = [player, ...bots];

  const col = resolveCarToCarCollisions(all, track, player);
  assert.equal(col.collisionCount, 0, 'grid cars must start cleanly separated');
});

test('OBB SAT collision separates overlapping cars horizontally without vertical collapse', () => {
  const track = getTrackData('ridge_road');
  const carA = placeCarOnGridSlot(createInitialCarState(track), track, {
    s: 120,
    lateralOffset: 0,
  });
  const carB = placeCarOnGridSlot(createInitialCarState(track), track, {
    s: 120.4,
    lateralOffset: 0.4,
  });

  const initialDist = Math.hypot(carB.x - carA.x, carB.z - carA.z);
  const res = resolveCarToCarCollisions([carA, carB], track, carA);
  assert.equal(res.collisionCount, 1);

  const postDist = Math.hypot(carB.x - carA.x, carB.z - carA.z);
  assert.ok(
    postDist > initialDist + 0.5,
    `expected horizontal separation > ${initialDist + 0.5}, got ${postDist}`
  );

  // Verify neither car fell underground or launched vertically
  for (const c of [carA, carB]) {
    const hit = sampleTrackAtWorld(track, c.x, c.z, c.currentS, 45);
    const groundY = getRoadSurfaceY(hit.sample, hit.lateralOffset);
    assert.ok(Math.abs(c.y - groundY) < 0.05, 'car remains grounded on road');
    assert.ok(Number.isFinite(c.x) && Number.isFinite(c.y) && Number.isFinite(c.z));
  }

  // Subsequent collision check should show zero overlap
  const second = resolveCarToCarCollisions([carA, carB], track, carA);
  assert.equal(second.collisionCount, 0);
});

test('head-on crash bounces momentum apart and never passes through', () => {
  const track = getTrackData('ridge_road');
  const player = placeCarOnGridSlot(createInitialCarState(track), track, {
    s: 140,
    lateralOffset: 0,
  });
  const bot = placeCarOnGridSlot(createInitialCarState(track), track, {
    s: 142.8,
    lateralOffset: 0,
  });

  // Player slamming straight forward into slower bot
  const fwdX = -Math.sin(player.yaw);
  const fwdZ = -Math.cos(player.yaw);
  player.vx = fwdX * 22;
  player.vz = fwdZ * 22;
  bot.vx = fwdX * 4;
  bot.vz = fwdZ * 4;

  const res = resolveCarToCarCollisions([player, bot], track, player);
  assert.equal(res.collisionCount, 1);
  assert.ok(res.playerImpactStrength > 0.5);

  const playerPostFwd = player.vx * fwdX + player.vz * fwdZ;
  const botPostFwd = bot.vx * fwdX + bot.vz * fwdZ;
  assert.ok(playerPostFwd < 22, 'player loses forward momentum on rear-end crash');
  assert.ok(botPostFwd > 4, 'bot gains forward momentum when hit from behind');
  assert.ok(
    Math.hypot(bot.x - player.x, bot.z - player.z) >= 3.8,
    'cars remain physically separated lengthwise'
  );
});

test('cars on stacked switchback terraces at different elevations do not ghost-collide', () => {
  const track = getTrackData('ridge_road');
  const upper = placeCarOnGridSlot(createInitialCarState(track), track, {
    s: 200,
    lateralOffset: 0,
  });
  const lower = placeCarOnGridSlot(createInitialCarState(track), track, {
    s: 200,
    lateralOffset: 0,
  });
  lower.y = upper.y - 7.5;

  const res = resolveCarToCarCollisions([upper, lower], track, upper);
  assert.equal(res.collisionCount, 0);
});

test('difficulty levels strictly order AI speed and corner pace (easy < medium < hard)', () => {
  assert.ok(Math.abs(DIFFICULTY_PROFILES.easy.maxSpeedScale - 0.855) < 1e-6);
  assert.ok(Math.abs(DIFFICULTY_PROFILES.medium.maxSpeedScale - 1.178) < 1e-6);
  assert.ok(Math.abs(DIFFICULTY_PROFILES.hard.maxSpeedScale - 1.615) < 1e-6);
  assert.ok(
    DIFFICULTY_PROFILES.easy.maxSpeedScale < DIFFICULTY_PROFILES.medium.maxSpeedScale
  );
  assert.ok(
    DIFFICULTY_PROFILES.medium.maxSpeedScale < DIFFICULTY_PROFILES.hard.maxSpeedScale
  );
  assert.ok(
    DIFFICULTY_PROFILES.easy.accelScale < DIFFICULTY_PROFILES.medium.accelScale
  );
  assert.ok(
    DIFFICULTY_PROFILES.medium.accelScale < DIFFICULTY_PROFILES.hard.accelScale
  );

  const track = getTrackData('ridge_road');
  const runBotFor6Sec = (difficulty: 'easy' | 'medium' | 'hard') => {
    const car = placeCarOnGridSlot(createInitialCarState(track), track, {
      s: 20,
      lateralOffset: 0,
    });
    const prof = DIFFICULTY_PROFILES[difficulty];
    const driver = BOT_ROSTER[0];
    const dt = RALLY_TUNING.fixedDt;
    for (let step = 0; step < Math.round(6 / dt); step++) {
      const inp = computeBotDriverInput(car, track, [car], difficulty, driver);
      stepCarPhysics(car, inp, track, dt, null, true, false, {
        accelMult: prof.accelScale * driver.skillBias,
        topSpeedMult: prof.maxSpeedScale * driver.skillBias,
      });
    }
    return car.currentS;
  };

  const sEasy = runBotFor6Sec('easy');
  const sMedium = runBotFor6Sec('medium');
  const sHard = runBotFor6Sec('hard');

  assert.ok(sEasy > 60, `easy bot should advance down stage, got ${sEasy}`);
  assert.ok(
    sMedium > sEasy + 5,
    `medium (${sMedium}) must outpace easy (${sEasy})`
  );
  assert.ok(
    sHard > sMedium + 5,
    `hard (${sHard}) must outpace medium (${sMedium})`
  );
});

test('computeRaceStandings and buildFinalRaceStandings rank finished and live racers accurately', () => {
  const track = getTrackData('ridge_road');
  const p = createInitialCarState(track, 500);
  const b1 = createInitialCarState(track, 620);
  const b2 = createInitialCarState(track, 400);
  b1.finished = true;

  const live = computeRaceStandings([
    { id: 'player', name: 'You', number: 7, isPlayer: true, car: p, finishTimeSec: null },
    { id: 'bot-1', name: 'Suman', number: 12, isPlayer: false, car: b1, finishTimeSec: 102.4 },
    { id: 'bot-2', name: 'Kiran', number: 4, isPlayer: false, car: b2, finishTimeSec: null },
  ]);

  assert.equal(live.playerPosition, 2);
  assert.equal(live.standings[0].id, 'bot-1');
  assert.equal(live.standings[1].id, 'player');
  assert.equal(live.standings[2].id, 'bot-2');

  const finalRes = buildFinalRaceStandings(
    [
      { id: 'player', name: 'You', number: 7, isPlayer: true, car: p, finishTimeSec: null },
      { id: 'bot-1', name: 'Suman', number: 12, isPlayer: false, car: b1, finishTimeSec: 102.4 },
      { id: 'bot-2', name: 'Kiran', number: 4, isPlayer: false, car: b2, finishTimeSec: null },
    ],
    track.totalLength,
    115.2,
    'medium'
  );

  assert.equal(finalRes.playerPosition, 2);
  assert.equal(finalRes.standings[0].id, 'bot-1');
  assert.equal(finalRes.standings[1].finishTimeSec, 115.2);
  assert.ok((finalRes.standings[2].finishTimeSec ?? 0) > 115.2);
});
