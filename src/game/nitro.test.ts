import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createNitroControllerState,
  NITRO_TIERS,
  stepAsphaltNitro,
} from './nitro';

test('Asphalt nitro activates Stage 1, upgrades to Stage 2/3, drains, and recharges from drifting', () => {
  const ctrl = createNitroControllerState();

  // 1. Activate at 50% -> Stage 1 Cyan Nitro
  let res = stepAsphaltNitro({
    nitro: 0.5,
    nitroActive: false,
    nitroStage: 0,
    controller: ctrl,
    nitroPressed: true,
    braking: false,
    drifting: false,
    airborne: false,
    speed: 20,
    dt: 0.016,
    nowSec: 1.0,
  });
  assert.equal(res.nitroActive, true);
  assert.equal(res.nitroStage, 1);
  assert.equal(res.activatedStage, 1);

  // Release button
  res = stepAsphaltNitro({
    nitro: res.nitro,
    nitroActive: res.nitroActive,
    nitroStage: res.nitroStage,
    controller: ctrl,
    nitroPressed: false,
    braking: false,
    drifting: false,
    airborne: false,
    speed: 22,
    dt: 0.05,
    nowSec: 1.1,
  });

  // 2. Tap again -> Stage 2 Purple Perfect Nitro
  res = stepAsphaltNitro({
    nitro: res.nitro,
    nitroActive: res.nitroActive,
    nitroStage: res.nitroStage,
    controller: ctrl,
    nitroPressed: true,
    braking: false,
    drifting: false,
    airborne: false,
    speed: 24,
    dt: 0.016,
    nowSec: 1.2,
  });
  assert.equal(res.nitroActive, true);
  assert.equal(res.nitroStage, 2);

  // 3. Full tank Shockwave -> Stage 3 Orange Nitro
  const shockCtrl = createNitroControllerState();
  const shock = stepAsphaltNitro({
    nitro: 1.0,
    nitroActive: false,
    nitroStage: 0,
    controller: shockCtrl,
    nitroPressed: true,
    braking: false,
    drifting: false,
    airborne: false,
    speed: 18,
    dt: 0.016,
    nowSec: 2.0,
  });
  assert.equal(shock.nitroActive, true);
  assert.equal(shock.nitroStage, 3);
  assert.ok(NITRO_TIERS[3].speedMult > NITRO_TIERS[2].speedMult);
  assert.ok(NITRO_TIERS[2].speedMult > NITRO_TIERS[1].speedMult);

  // 4. Drifting charges nitro when inactive
  const idleCtrl = createNitroControllerState();
  const charged = stepAsphaltNitro({
    nitro: 0.2,
    nitroActive: false,
    nitroStage: 0,
    controller: idleCtrl,
    nitroPressed: false,
    braking: false,
    drifting: true,
    airborne: false,
    speed: 15,
    dt: 1.0,
    nowSec: 3.0,
  });
  assert.ok(charged.nitro > 0.4, `expected drift recharge > 0.4, got ${charged.nitro}`);

  // 5. Stage 1 boost from 100% lasts > 5.5 seconds (+25% longer boost duration)
  assert.equal(NITRO_TIERS[1].drainPerSec, 0.176);
  assert.equal(NITRO_TIERS[2].drainPerSec, 0.224);
  assert.equal(NITRO_TIERS[3].drainPerSec, 0.288);
  assert.ok(1.0 / NITRO_TIERS[1].drainPerSec > 5.5);
});
