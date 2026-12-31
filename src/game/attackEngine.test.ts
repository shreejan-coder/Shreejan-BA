import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ATTACK_ABILITY_DEFS,
  ATTACK_ABILITY_IDS,
  ATTACK_CAR_IDS,
  ATTACK_CONSTANTS,
  ATTACK_ITEM_DEFS,
  ATTACK_ITEM_IDS,
  ATTACK_ITEM_WEIGHTS,
  ATTACK_VEHICLE_ABILITY_MAP,
  getSignatureAbilityForAttackCar,
  isAttackCarAbilityPairValid,
} from './attackConfig';
import {
  applyAttackAction,
  applySpeedLossWithFloor,
  computeCombinedSpeedBonusFrac,
  computeIncomingMissileWarning,
  createAttackRunState,
  findValidLockTarget,
  generateItemBoxGroups,
  resolveAttackHit,
  resolveWeightTier,
  rollWeightedItem,
  stepAttackState,
  sweptHitsSphere3D,
  type AttackCarStateInput,
} from './attackEngine';
import { getSegmentData } from './tracks';

test('all 10 items, 7 Attack vehicles, and 7 signature abilities are defined with valid pairing and weights', () => {
  assert.equal(ATTACK_ITEM_IDS.length, 10);
  assert.equal(ATTACK_CAR_IDS.length, 7);
  assert.equal(ATTACK_ABILITY_IDS.length, 7);
  for (const id of ATTACK_ITEM_IDS) {
    assert.ok(ATTACK_ITEM_DEFS[id], `missing item ${id}`);
  }
  const expectedPairs: Record<string, string> = {
    attack_hornet: 'twin_feint',
    attack_redline: 'afterburner',
    attack_manta: 'blade_guard',
    attack_icebreaker: 'frost_shot',
    attack_ridgeback: 'rapid_rebuild',
    attack_thunderbolt: 'arc_tap',
    attack_jackal: 'rally_focus',
  };
  for (const carId of ATTACK_CAR_IDS) {
    const abId = expectedPairs[carId];
    assert.ok(abId, `missing expected mapping for ${carId}`);
    assert.equal(ATTACK_VEHICLE_ABILITY_MAP[carId], abId);
    assert.equal(getSignatureAbilityForAttackCar(carId), abId);
    assert.equal(isAttackCarAbilityPairValid(carId, abId), true);
    assert.ok(ATTACK_ABILITY_DEFS[abId as keyof typeof ATTACK_ABILITY_DEFS], `missing ability ${abId}`);
    assert.equal(ATTACK_ABILITY_DEFS[abId as keyof typeof ATTACK_ABILITY_DEFS].attackCarId, carId);
  }
  assert.equal(isAttackCarAbilityPairValid('attack_hornet', 'afterburner'), false);
  assert.equal(isAttackCarAbilityPairValid('attack_manta', 'steel_skin'), false);
  assert.equal(isAttackCarAbilityPairValid('attack_jackal', 'quick_shift'), false);

  // Exact MAD RUN weight sums
  const sum = (t: Record<string, number>) => Object.values(t).reduce((a, b) => a + b, 0);
  assert.equal(ATTACK_ITEM_WEIGHTS.leader.seeker_missile, 0);
  assert.equal(ATTACK_ITEM_WEIGHTS.leader.magnet, 0);
  assert.equal(ATTACK_ITEM_WEIGHTS.leader.drop_mine, 25);
  assert.equal(ATTACK_ITEM_WEIGHTS.leader.shield, 25);
  assert.equal(sum(ATTACK_ITEM_WEIGHTS.leader), 100);
  assert.equal(sum(ATTACK_ITEM_WEIGHTS.middle), 100);
  assert.equal(sum(ATTACK_ITEM_WEIGHTS.last_two), 100);
});

test('weight tier resolution matches 2-player, multi-player, and free roam rules', () => {
  // 2-player Race: P1 = leader, P2 = last_two
  assert.equal(resolveWeightTier(1, 2, 'race'), 'leader');
  assert.equal(resolveWeightTier(2, 2, 'race'), 'last_two');
  // 6-player Race: P1 = leader, P2-P4 = middle, P5-P6 = last_two
  assert.equal(resolveWeightTier(1, 6, 'race'), 'leader');
  assert.equal(resolveWeightTier(2, 6, 'race'), 'middle');
  assert.equal(resolveWeightTier(4, 6, 'race'), 'middle');
  assert.equal(resolveWeightTier(5, 6, 'race'), 'last_two');
  assert.equal(resolveWeightTier(6, 6, 'race'), 'last_two');
  // Free Roam always uses middle table
  assert.equal(resolveWeightTier(1, 6, 'free_roam'), 'middle');
  assert.equal(resolveWeightTier(6, 6, 'free_roam'), 'middle');

  // Leader can never roll missile or magnet
  for (let i = 0; i < 40; i++) {
    const it = rollWeightedItem(1, 2, 'race', () => i / 40);
    assert.notEqual(it, 'seeker_missile');
    assert.notEqual(it, 'magnet');
  }
});

test('combined speed bonus caps at +30% and slowdown floors at 55% without speeding slower cars', () => {
  assert.equal(computeCombinedSpeedBonusFrac([0.22, 0.18]), 0.3);
  assert.equal(computeCombinedSpeedBonusFrac([0.15, 0.1]), 0.25);

  // Normal top speed 50 m/s -> floor is 27.5 m/s
  assert.equal(applySpeedLossWithFloor(50, 0.3, 50), 35);
  assert.ok(Math.abs(applySpeedLossWithFloor(30, 0.3, 50) - 27.5) < 1e-9);
  // Car already slower than floor (20 m/s < 27.5 m/s) must NOT be accelerated!
  assert.equal(applySpeedLossWithFloor(20, 0.3, 50), 20);
});

test('elevation check prevents cross-hits across bridges and stacked hairpins', () => {
  assert.equal(sweptHitsSphere3D(0, 0, 0, 10, 0, 0, 5, 0.5, 0, 2.0), true);
  assert.equal(sweptHitsSphere3D(0, 0, 0, 10, 0, 0, 5, 10.0, 0, 2.0), false);

  const track = getSegmentData('katunje_ridge');
  const state = createAttackRunState({
    runId: 'r1',
    mapId: 'katunje_ridge',
    format: 'race',
    track,
    isLoop: true,
  });
  const shooter: AttackCarStateInput = {
    playerId: 'a', x: 0, y: 10, z: 0, yaw: 0, vx: 0, vz: -20, speed: 20, currentS: 50, position: 2, connected: true,
  };
  const bridgeAbove: AttackCarStateInput = {
    playerId: 'b', x: 0, y: 18, z: -25, yaw: 0, vx: 0, vz: -20, speed: 20, currentS: 75, position: 1, connected: true,
  };
  const sameLevel: AttackCarStateInput = {
    playerId: 'c', x: 0, y: 11, z: -30, yaw: 0, vx: 0, vz: -20, speed: 20, currentS: 80, position: 1, connected: true,
  };
  assert.equal(
    findValidLockTarget({ state, shooter, candidates: [bridgeAbove], rangeM: 120 }),
    null
  );
  assert.equal(
    findValidLockTarget({ state, shooter, candidates: [bridgeAbove, sameLevel], rangeM: 120 })?.id,
    'c'
  );
});

test('simultaneous Shield vs hit tie-break favors valid Shield and prevents stacking', () => {
  const track = getSegmentData('katunje_ridge');
  const state = createAttackRunState({
    runId: 'tie_run',
    mapId: 'katunje_ridge',
    format: 'race',
    track,
    isLoop: true,
    playerAbilities: { p1: 'blade_guard', p2: 'rally_focus' },
  });
  const cars: AttackCarStateInput[] = [
    { playerId: 'p1', x: 0, y: 0, z: 0, yaw: 0, vx: 0, vz: -30, speed: 30, currentS: 100, position: 1, connected: true },
    { playerId: 'p2', x: 0, y: 0, z: 20, yaw: 0, vx: 0, vz: -30, speed: 30, currentS: 80, position: 2, connected: true },
  ];
  state.elapsedSec = 5.0;
  state.weaponsArmed = true;
  state.players.p1.heldItem = 'shield';

  // Activate Shield
  const shRes = applyAttackAction(
    state,
    { actionId: 'a1', runId: 'tie_run', playerId: 'p1', kind: 'use_item' },
    cars
  );
  assert.equal(shRes.ok, true);
  assert.equal(state.players.p1.shieldSource, 'shield');

  // Cannot stack Blade Guard while Shield is active
  const guardRes = applyAttackAction(
    state,
    { actionId: 'a2', runId: 'tie_run', playerId: 'p1', kind: 'use_ability', attackCarId: 'attack_manta', selectedAbility: 'blade_guard' },
    cars
  );
  assert.equal(guardRes.ok, false);
  assert.equal(guardRes.reason, 'shield_active');

  // Exact timestamp tie: shieldUntilSec === elapsedSec MUST still block!
  state.elapsedSec = state.players.p1.shieldUntilSec;
  const outcome = resolveAttackHit(state, state.players.p1, 'p2', cars[0], 0.3);
  assert.equal(outcome, 'blocked');
  assert.equal(state.players.p1.blocks, 1);
  assert.equal(state.players.p1.timesHit, 0);
  assert.equal(state.players.p2.hitsLanded, 0);
});

test('idempotency rejects duplicate actionId and stale runId', () => {
  const track = getSegmentData('katunje_ridge');
  const state = createAttackRunState({
    runId: 'run_A',
    mapId: 'katunje_ridge',
    format: 'race',
    track,
    isLoop: true,
    playerAbilities: { p1: 'rally_focus' },
  });
  const cars: AttackCarStateInput[] = [
    { playerId: 'p1', x: 0, y: 0, z: 0, yaw: 0, vx: 0, vz: -20, speed: 20, currentS: 10, position: 1, connected: true },
  ];
  state.elapsedSec = 6.0;
  state.weaponsArmed = true;
  state.players.p1.heldItem = 'nitro';

  assert.equal(
    applyAttackAction(state, { actionId: 'x', runId: 'old_run', playerId: 'p1', kind: 'use_item' }, cars).reason,
    'stale_run'
  );
  assert.equal(
    applyAttackAction(state, { actionId: 'dup1', runId: 'run_A', playerId: 'p1', kind: 'use_item' }, cars).ok,
    true
  );
  state.players.p1.heldItem = 'nitro';
  assert.equal(
    applyAttackAction(state, { actionId: 'dup1', runId: 'run_A', playerId: 'p1', kind: 'use_item' }, cars).reason,
    'duplicate_action'
  );
});

test('No Lock retains seeker missile, Decoy intercepts missile and grants mini-boost', () => {
  const track = getSegmentData('katunje_ridge');
  const state = createAttackRunState({
    runId: 'decoy_run',
    mapId: 'katunje_ridge',
    format: 'race',
    track,
    isLoop: true,
    playerAbilities: { leader: 'twin_feint', chaser: 'rally_focus' },
  });
  state.elapsedSec = 6.0;
  state.weaponsArmed = true;
  state.players.chaser.heldItem = 'seeker_missile';

  const solo: AttackCarStateInput[] = [
    { playerId: 'chaser', x: 0, y: 0, z: 0, yaw: 0, vx: 0, vz: -25, speed: 25, currentS: 10, position: 2, connected: true },
  ];
  // No lock keeps missile in slot!
  const noLock = applyAttackAction(
    state,
    { actionId: 'm0', runId: 'decoy_run', playerId: 'chaser', kind: 'use_item' },
    solo
  );
  assert.equal(noLock.ok, false);
  assert.equal(noLock.reason, 'no_lock');
  assert.equal(state.players.chaser.heldItem, 'seeker_missile');

  // Leader deploys decoy ahead of chaser
  const both: AttackCarStateInput[] = [
    { playerId: 'leader', x: 0, y: 0, z: -28, yaw: 0, vx: 0, vz: -25, speed: 25, currentS: 40, position: 1, connected: true },
    { playerId: 'chaser', x: 0, y: 0, z: 0, yaw: 0, vx: 0, vz: -25, speed: 25, currentS: 10, position: 2, connected: true },
  ];
  const dRes = applyAttackAction(
    state,
    { actionId: 'd1', runId: 'decoy_run', playerId: 'leader', kind: 'use_ability' },
    both
  );
  assert.equal(dRes.ok, true);

  const mRes = applyAttackAction(
    state,
    { actionId: 'm1', runId: 'decoy_run', playerId: 'chaser', kind: 'use_item' },
    both
  );
  assert.equal(mRes.ok, true);
  assert.equal(state.players.chaser.heldItem, null);

  // Check incoming warning helper detects active missile targeting decoy/player
  const targetDecoy = state.hazards.find((h) => h.kind === 'decoy');
  assert.ok(targetDecoy);
  const missile = state.hazards.find((h) => h.kind === 'missile');
  assert.ok(missile);
  assert.equal(missile.targetId, targetDecoy.id);

  // Advance until missile intercepts decoy
  for (let i = 0; i < 15; i++) {
    stepAttackState(state, 0.05, both);
  }
  assert.equal(state.players.leader.blocks, 1);
  assert.equal(state.players.leader.timesHit, 0);
  assert.ok(state.players.leader.boostBonusFrac >= ATTACK_CONSTANTS.DECOY_INTERCEPT_BOOST_FRAC);
  assert.equal(computeIncomingMissileWarning(state, both[0]).incomingMissile, false);
});

test('katunje_ridge closed loop seam, width, length, and mystery boxes audit', () => {
  const track = getSegmentData('katunje_ridge');
  assert.equal(track.isLoop, true);
  assert.ok(track.totalLength >= 1500 && track.totalLength <= 1850, `unexpected length ${track.totalLength}`);

  const first = track.samples[0];
  const last = track.samples[track.samples.length - 1];
  const seamDist = Math.hypot(
    first.point.x - last.point.x,
    first.point.y - last.point.y,
    first.point.z - last.point.z
  );
  assert.ok(seamDist < 0.01, `loop seam gap too large: ${seamDist}`);
  const dot =
    first.tangent.x * last.tangent.x +
    first.tangent.y * last.tangent.y +
    first.tangent.z * last.tangent.z;
  assert.ok(dot > 0.999, `loop seam tangent mismatch dot=${dot}`);
  assert.ok(Math.abs(first.width - last.width) < 0.01);
  assert.ok(Math.abs(first.banking - last.banking) < 0.01);

  for (const s of track.samples) {
    assert.ok(s.width >= 18.0 && s.width <= 22.0, `width out of spec: ${s.width}`);
  }

  // Mystery boxes on Katunje Ridge: 7-9 groups, final 100 m clear
  const krGroups = generateItemBoxGroups(track, 'katunje_ridge');
  assert.ok(krGroups.length >= 7 && krGroups.length <= 9, `unexpected groups: ${krGroups.length}`);
  assert.ok(krGroups[krGroups.length - 1].s <= track.totalLength - ATTACK_CONSTANTS.FINAL_STRETCH_CLEAR_M);

  // Mystery boxes also generate cleanly on all 3 existing maps
  for (const evId of ['ridge_road', 'after_the_rain', 'wind_valley'] as const) {
    const t = getSegmentData(evId);
    const groups = generateItemBoxGroups(t, evId);
    assert.ok(groups.length >= 7, `expected >= 7 groups on ${evId}, got ${groups.length}`);
  }
});

test('all 7 Attack vehicles enforce signature ability pairing and new abilities trigger expected combat effects', () => {
  const track = getSegmentData('katunje_ridge');
  const state = createAttackRunState({
    runId: 'sig_run',
    mapId: 'katunje_ridge',
    format: 'race',
    track,
    isLoop: true,
    playerAbilities: {
      frost: 'frost_shot',
      rebuild: 'rapid_rebuild',
      arc: 'arc_tap',
      target: 'afterburner',
    },
  });
  state.elapsedSec = 6.0;
  state.weaponsArmed = true;

  const cars: AttackCarStateInput[] = [
    { playerId: 'frost', x: 0, y: 0, z: 0, yaw: 0, vx: 0, vz: -25, speed: 25, currentS: 10, position: 2, connected: true, attackCarId: 'attack_icebreaker' },
    { playerId: 'target', x: 0, y: 0, z: -15, yaw: 0, vx: 0, vz: -25, speed: 25, currentS: 25, position: 1, connected: true, attackCarId: 'attack_redline' },
    { playerId: 'rebuild', x: 4, y: 0, z: 0, yaw: 0, vx: 0, vz: -20, speed: 20, currentS: 10, position: 3, connected: true, attackCarId: 'attack_ridgeback' },
    { playerId: 'arc', x: 1, y: 0, z: -10, yaw: 0, vx: 0, vz: -20, speed: 20, currentS: 15, position: 4, connected: true, attackCarId: 'attack_thunderbolt' },
  ];

  // Mismatched vehicle + ability must be rejected
  const mismatch = applyAttackAction(
    state,
    {
      actionId: 'bad_1',
      runId: 'sig_run',
      playerId: 'frost',
      kind: 'use_ability',
      attackCarId: 'attack_icebreaker',
      selectedAbility: 'afterburner',
    },
    cars
  );
  assert.equal(mismatch.ok, false);
  assert.equal(mismatch.reason, 'ability_vehicle_mismatch');

  // Target gets boost first so Arc Tap can strip it
  const targetBoost = applyAttackAction(
    state,
    { actionId: 'ab_t', runId: 'sig_run', playerId: 'target', kind: 'use_ability', attackCarId: 'attack_redline', selectedAbility: 'afterburner' },
    cars
  );
  assert.equal(targetBoost.ok, true);
  assert.equal(targetBoost.abilityUsed, 'afterburner');
  assert.ok(state.players.target.boostBonusFrac > 0);

  // Arc Tap strips boost and jams offense within 16m
  const arcRes = applyAttackAction(
    state,
    { actionId: 'ab_arc', runId: 'sig_run', playerId: 'arc', kind: 'use_ability', attackCarId: 'attack_thunderbolt', selectedAbility: 'arc_tap' },
    cars
  );
  assert.equal(arcRes.ok, true);
  assert.equal(arcRes.abilityUsed, 'arc_tap');
  assert.equal(state.players.target.boostBonusFrac, 0);
  assert.ok(state.players.target.pulseJammedUntilSec > state.elapsedSec);

  // Advance past post-hit protection so Frost Shot can land
  state.elapsedSec += 2.0;
  const frostRes = applyAttackAction(
    state,
    { actionId: 'ab_fr', runId: 'sig_run', playerId: 'frost', kind: 'use_ability', attackCarId: 'attack_icebreaker', selectedAbility: 'frost_shot' },
    cars
  );
  assert.equal(frostRes.ok, true);
  assert.equal(frostRes.abilityUsed, 'frost_shot');
  assert.ok(state.players.target.oilSlipUntilSec > state.elapsedSec);
  assert.ok(state.players.target.pendingSpeedLossFrac > 0);

  // Rapid Rebuild clears jam/oil debuffs and grants recovery protection
  state.players.rebuild.pulseJammedUntilSec = state.elapsedSec + 2;
  state.players.rebuild.oilSlipUntilSec = state.elapsedSec + 2;
  const rebuildRes = applyAttackAction(
    state,
    { actionId: 'ab_rb', runId: 'sig_run', playerId: 'rebuild', kind: 'use_ability', attackCarId: 'attack_ridgeback', selectedAbility: 'rapid_rebuild' },
    cars
  );
  assert.equal(rebuildRes.ok, true);
  assert.equal(rebuildRes.abilityUsed, 'rapid_rebuild');
  assert.equal(state.players.rebuild.pulseJammedUntilSec, 0);
  assert.equal(state.players.rebuild.oilSlipUntilSec, 0);
  assert.ok(state.players.rebuild.postHitProtectedUntilSec > state.elapsedSec);
});
