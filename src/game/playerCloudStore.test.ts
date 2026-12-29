import assert from 'node:assert/strict';
import test from 'node:test';
import { createDefaultCareerState } from './career';
import { GLB_CAR_SPEC_BY_ID } from './glbCarCatalog';
import {
  applyPurchaseToRtdbRecord,
  careerToRtdbRecord,
  classifyCloudError,
  getAccountCacheKey,
  getAccountPendingKey,
  GUEST_CAREER_STORAGE_KEY,
  loadGuestCareerLocal,
  PLAYER_SCHEMA_VERSION,
  rtdbRecordToCareer,
  sanitizeRtdbKey,
  saveAccountCareerCache,
  clearAccountCareerCache,
  shouldApplyIncomingCloudUpdate,
} from './playerCloudStore';
import { PROGRESSION_CONFIG } from './progressionConfig';

function makeMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
    removeItem: (key: string) => {
      map.delete(key);
    },
    raw: map,
  };
}

test('sanitizeRtdbKey strips forbidden RTDB path characters and preserves safe keys', () => {
  assert.equal(sanitizeRtdbKey('run-123_abc'), 'run-123_abc');
  assert.equal(sanitizeRtdbKey('a.b#c$d/e[f] g'), 'a_b_c_d_e_f__g');
  assert.equal(sanitizeRtdbKey(''), 'unknown');
});

test('account cache keys are strictly UID-isolated from each other and guest storage', () => {
  const keyA = getAccountCacheKey('uid-alpha');
  const keyB = getAccountCacheKey('uid-beta');
  const pendA = getAccountPendingKey('uid-alpha');

  assert.notEqual(keyA, keyB);
  assert.notEqual(keyA, GUEST_CAREER_STORAGE_KEY);
  assert.notEqual(pendA, keyA);

  const storage = makeMemoryStorage();
  const careerA = { ...createDefaultCareerState(), coins: 777 };
  saveAccountCareerCache('uid-alpha', careerA, 1000, storage);
  assert.equal(storage.raw.has(keyA), true);
  assert.equal(storage.raw.has(keyB), false);

  clearAccountCareerCache('uid-alpha', storage);
  assert.equal(storage.raw.has(keyA), false);
  assert.equal(storage.raw.has(pendA), false);

  // Guest fallback reads legacy single key without deleting it
  storage.setItem('danda_rally_career_v1', JSON.stringify({ ...createDefaultCareerState(), coins: 420 }));
  const guest = loadGuestCareerLocal(storage);
  assert.equal(guest.coins, 420);
  assert.equal(storage.raw.has('danda_rally_career_v1'), true);
});

test('careerToRtdbRecord and rtdbRecordToCareer round-trip progress, garage, economy, and settings cleanly', () => {
  const base = createDefaultCareerState();
  const career = {
    ...base,
    coins: 2450,
    ownedCars: ['car_1', 'car_2'] as typeof base.ownedCars,
    selectedGlbCar: 'car_2' as typeof base.selectedGlbCar,
    wonEvents: ['ridge_road'] as typeof base.wonEvents,
    unlockedEvents: ['ridge_road', 'after_the_rain'] as typeof base.unlockedEvents,
    completedEvents: ['ridge_road'] as typeof base.completedEvents,
    selectedEvent: 'after_the_rain' as typeof base.selectedEvent,
    unlockedUpgrades: ['gravel_tires'] as typeof base.unlockedUpgrades,
    selectedUpgrade: 'gravel_tires' as typeof base.selectedUpgrade,
    bestTimes: { ridge_road: 81.2345 },
    raceResults: [
      {
        runId: 'run.001#test',
        eventId: 'ridge_road' as const,
        stageTime: 81.23,
        racePosition: 1,
        totalRacers: 4,
        wonRace: true,
        coinsAwarded: 250,
        botDifficulty: 'medium' as const,
        timestamp: 1_700_000_000_000,
        carId: 'car_2' as const,
        carName: GLB_CAR_SPEC_BY_ID.car_2.label,
        playerCarId: 'car_2' as const,
        playerCarName: GLB_CAR_SPEC_BY_ID.car_2.label,
        standings: [],
      },
    ],
    awardedRunIds: ['run.001#test'],
    botDifficulty: 'hard' as const,
    timeOfDay: 'golden_hour' as const,
    cameraMode: 'close' as const,
    muted: true,
    effectsVolume: 0.45,
    firstRunCompleted: true,
  };

  const record = careerToRtdbRecord(career, {
    displayName: 'Aarav',
    email: 'aarav@example.com',
    photoUrl: 'https://example.com/photo.png',
    createdAt: 1_700_000_000_000,
    lastLogin: 1_700_000_100_000,
    lastSaved: 1_700_000_200_000,
    guestMigrated: true,
  });

  assert.equal(record.metadata.schemaVersion, PLAYER_SCHEMA_VERSION);
  assert.equal(record.profile.displayName, 'Aarav');
  assert.equal(record.economy.coins, 2450);
  assert.equal(record.garage.ownedCars.car_1, true);
  assert.equal(record.garage.ownedCars.car_2, true);
  assert.equal(record.garage.selectedCar, 'car_2');
  assert.equal(record.progress.awardedRunIds?.run_001_test, true);

  const parsed = rtdbRecordToCareer(record);
  assert.equal(parsed.career.coins, 2450);
  assert.deepEqual(parsed.career.ownedCars.sort(), ['car_1', 'car_2']);
  assert.equal(parsed.career.selectedGlbCar, 'car_2');
  assert.equal(parsed.career.selectedEvent, 'after_the_rain');
  assert.equal(parsed.career.selectedUpgrade, 'gravel_tires');
  assert.equal(parsed.career.bestTimes.ridge_road, 81.235);
  assert.equal(parsed.career.botDifficulty, 'hard');
  assert.equal(parsed.career.timeOfDay, 'golden_hour');
  assert.equal(parsed.career.cameraMode, 'close');
  assert.equal(parsed.career.muted, true);
  assert.equal(parsed.career.effectsVolume, 0.45);
  assert.equal(parsed.meta.guestMigrated, true);
  assert.equal(parsed.meta.createdAt, 1_700_000_000_000);
  assert.equal(parsed.meta.lastSaved, 1_700_000_200_000);
});

test('rtdbRecordToCareer enforces starter car/map invariants and rejects invalid coins', () => {
  const parsed = rtdbRecordToCareer({
    economy: { coins: -500 },
    garage: { ownedCars: {}, selectedCar: 'nonexistent_car' },
    progress: { unlockedMaps: {}, selectedMap: 'invalid_map' },
  });

  assert.equal(parsed.career.coins, PROGRESSION_CONFIG.startingCoins);
  assert.deepEqual(parsed.career.ownedCars, [PROGRESSION_CONFIG.starterCarId]);
  assert.equal(parsed.career.selectedGlbCar, PROGRESSION_CONFIG.starterCarId);
  assert.deepEqual(parsed.career.unlockedEvents, [PROGRESSION_CONFIG.starterEventId]);
  assert.equal(parsed.career.selectedEvent, PROGRESSION_CONFIG.starterEventId);
});

test('applyPurchaseToRtdbRecord executes atomic purchase validation and prevents duplicates/negative coins', () => {
  const price = GLB_CAR_SPEC_BY_ID.car_2.price;
  const seed = careerToRtdbRecord(
    { ...createDefaultCareerState(), coins: price + 150 },
    {
      displayName: 'Sita',
      createdAt: 1000,
      lastLogin: 1000,
      lastSaved: 1000,
      guestMigrated: false,
    }
  );

  // Successful purchase
  const bought = applyPurchaseToRtdbRecord(seed, 'car_2', 5000);
  assert.equal(bought.ok, true);
  if (bought.ok) {
    assert.equal(bought.next.economy.coins, 150);
    assert.equal(bought.next.garage.ownedCars.car_2, true);
    assert.equal(bought.next.garage.selectedCar, 'car_2');
    assert.equal(bought.next.metadata.lastSaved, 5000);

    // Duplicate purchase blocked
    const dup = applyPurchaseToRtdbRecord(bought.next, 'car_2', 6000);
    assert.equal(dup.ok, false);
    if (!dup.ok) {
      assert.equal(dup.reason, 'already_owned');
      assert.equal(dup.shortfall, 0);
    }
  }

  // Insufficient coins blocked
  const poor = {
    ...seed,
    economy: { ...seed.economy, coins: Math.max(0, price - 10) },
  };
  const fail = applyPurchaseToRtdbRecord(poor, 'car_2', 7000);
  assert.equal(fail.ok, false);
  if (!fail.ok) {
    assert.equal(fail.reason, 'insufficient_coins');
    assert.equal(fail.shortfall, Math.min(10, price));
  }

  // Invalid car blocked
  const bad = applyPurchaseToRtdbRecord(seed, 'bad_car' as typeof seed.garage.selectedCar, 8000);
  assert.equal(bad.ok, false);
  if (!bad.ok) {
    assert.equal(bad.reason, 'invalid_car');
  }
});

test('shouldApplyIncomingCloudUpdate never regresses newer local state', () => {
  assert.equal(shouldApplyIncomingCloudUpdate(2000, 1500), false);
  assert.equal(shouldApplyIncomingCloudUpdate(2000, 2000), true);
  assert.equal(shouldApplyIncomingCloudUpdate(2000, 2500), true);
  assert.equal(shouldApplyIncomingCloudUpdate(0, 0), true);
  assert.equal(shouldApplyIncomingCloudUpdate(1000, 0), false);
});

test('classifyCloudError categorizes permission, network, and unconfigured errors clearly', () => {
  assert.equal(classifyCloudError(new Error('PERMISSION_DENIED: Permission denied')).kind, 'permission_denied');
  assert.equal(classifyCloudError(new Error('Network request timeout')).kind, 'network_error');
  assert.equal(classifyCloudError(new Error('RTDB not configured')).kind, 'unconfigured');
  assert.equal(classifyCloudError(new Error('Something strange')).kind, 'unknown');
});
