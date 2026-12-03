import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BOOST_ACCEL_MULTIPLIER,
  BOOST_DURATION_SEC,
  BOOST_TOP_SPEED_MULTIPLIER,
  checkBoostPickupClaims,
  createInitialBoostState,
  generateBoostPickupsForTrack,
  MAX_BOOST_CHARGES,
  stepBoostTimer,
  tryActivateBoost,
} from './boost';
import { createInitialCarState } from './physics';
import { getTrackData } from './tracks';

test('generateBoostPickupsForTrack places pickups along road inside boundaries', () => {
  const track = getTrackData('ridge_road');
  const pickups = generateBoostPickupsForTrack(track);
  assert.ok(pickups.length >= 6, 'ridge road should have multiple boost pickups');
  assert.equal(pickups[0].s, 72, 'first pickup sits shortly after start gate');
  for (const p of pickups) {
    assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z));
  }
});

test('cannot activate boost before claiming a pickup; claiming unlocks boost option', () => {
  const track = getTrackData('ridge_road');
  const pickups = generateBoostPickupsForTrack(track);
  const car = createInitialCarState(track, pickups[0].s);
  car.x = pickups[0].x;
  car.y = pickups[0].y;
  car.z = pickups[0].z;

  let boost = createInitialBoostState();
  // Attempting boost at 0 charges must fail
  const emptyTry = tryActivateBoost(boost);
  assert.equal(emptyTry.activated, false);
  assert.equal(emptyTry.state.charges, 0);

  // Claim pickup #0
  const claimRes = checkBoostPickupClaims(car, pickups, boost, 0.016);
  assert.ok(claimRes.claimedPickup !== null);
  boost = claimRes.state;
  assert.equal(boost.charges, 1);

  // Re-checking immediately on cooldown must not double-claim
  const secondCheck = checkBoostPickupClaims(car, pickups, boost, 0.016);
  assert.equal(secondCheck.claimedPickup, null);
  assert.equal(secondCheck.state.charges, 1);

  // Now boost activates cleanly and supplies speed/accel multipliers
  const actRes = tryActivateBoost(boost);
  assert.equal(actRes.activated, true);
  assert.equal(actRes.state.charges, 0);
  assert.equal(actRes.state.activeTimer, BOOST_DURATION_SEC);

  const stepRes = stepBoostTimer(actRes.state, 0.5);
  assert.equal(stepRes.isBoosting, true);
  assert.equal(stepRes.accelMult, BOOST_ACCEL_MULTIPLIER);
  assert.equal(stepRes.topSpeedMult, BOOST_TOP_SPEED_MULTIPLIER);
  assert.ok(stepRes.progress > 0.7 && stepRes.progress < 0.85);
});

test('boost charges cap at MAX_BOOST_CHARGES and expire smoothly to 1.0x', () => {
  const track = getTrackData('ridge_road');
  const pickups = generateBoostPickupsForTrack(track);
  let boost = createInitialBoostState();
  for (let i = 0; i < Math.min(5, pickups.length); i++) {
    const car = createInitialCarState(track, pickups[i].s);
    car.x = pickups[i].x;
    car.y = pickups[i].y;
    car.z = pickups[i].z;
    boost = checkBoostPickupClaims(car, pickups, boost, 0.016).state;
  }
  assert.equal(boost.charges, MAX_BOOST_CHARGES);

  const act = tryActivateBoost({ charges: 1, activeTimer: 0 });
  const done = stepBoostTimer(act.state, BOOST_DURATION_SEC + 0.5);
  assert.equal(done.isBoosting, false);
  assert.equal(done.accelMult, 1.0);
  assert.equal(done.topSpeedMult, 1.0);
  assert.equal(done.progress, 0);
});
