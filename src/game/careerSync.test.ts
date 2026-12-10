import test from 'node:test';
import assert from 'node:assert/strict';
import { createDefaultCareerState } from './career';
import {
  hasMeaningfulGuestProgress,
  mergeGuestCareerWithCloud,
  parseCareerFromFirestore,
  serializeCareerForFirestore,
} from './careerSync';
import type { CareerState } from './types';

test('hasMeaningfulGuestProgress detects default vs progressed guest state', () => {
  const fresh = createDefaultCareerState();
  assert.equal(hasMeaningfulGuestProgress(fresh), false);

  assert.equal(hasMeaningfulGuestProgress({ ...fresh, coins: 450 }), true);
  assert.equal(
    hasMeaningfulGuestProgress({ ...fresh, ownedCars: ['car_1', 'car_2'] }),
    true
  );
  assert.equal(
    hasMeaningfulGuestProgress({ ...fresh, bestTimes: { ridge_road: 98.4 } }),
    true
  );
});

test('mergeGuestCareerWithCloud preserves better times, deduplicates runIds, and never duplicates coins', () => {
  const cloud = {
    ...createDefaultCareerState(),
    coins: 200,
    ownedCars: ['car_1', 'car_2'] as const,
    unlockedEvents: ['ridge_road', 'after_the_rain'] as const,
    wonEvents: ['ridge_road'] as const,
    bestTimes: { ridge_road: 105.5 },
    awardedRunIds: ['run_shared_1', 'run_cloud_2'],
    raceResults: [
      {
        runId: 'run_shared_1',
        eventId: 'ridge_road' as const,
        stageTime: 105.5,
        racePosition: 1,
        totalRacers: 7,
        wonRace: true,
        coinsAwarded: 150,
        carId: 'car_1' as const,
        carName: 'Gold Mustang',
        botDifficulty: 'medium' as const,
        timestamp: 1000,
      },
      {
        runId: 'run_cloud_2',
        eventId: 'ridge_road' as const,
        stageTime: 108.0,
        racePosition: 1,
        totalRacers: 7,
        wonRace: true,
        coinsAwarded: 150,
        carId: 'car_2' as const,
        carName: 'Crimson Wing',
        botDifficulty: 'medium' as const,
        timestamp: 2000,
      },
    ],
  };

  const guest = {
    ...createDefaultCareerState(),
    coins: 250,
    ownedCars: ['car_1', 'car_4'] as const, // car_4 costs 250
    unlockedEvents: ['ridge_road', 'after_the_rain', 'wind_valley'] as const,
    wonEvents: ['ridge_road', 'after_the_rain'] as const,
    bestTimes: { ridge_road: 101.2, after_the_rain: 88.4 },
    awardedRunIds: ['run_shared_1', 'run_guest_only'],
    raceResults: [
      {
        runId: 'run_shared_1',
        eventId: 'ridge_road' as const,
        stageTime: 105.5,
        racePosition: 1,
        totalRacers: 7,
        wonRace: true,
        coinsAwarded: 150,
        carId: 'car_1' as const,
        carName: 'Gold Mustang',
        botDifficulty: 'medium' as const,
        timestamp: 1000,
      },
      {
        runId: 'run_guest_only',
        eventId: 'after_the_rain' as const,
        stageTime: 88.4,
        racePosition: 1,
        totalRacers: 7,
        wonRace: true,
        coinsAwarded: 250,
        carId: 'car_4' as const,
        carName: 'Scarlet Spyder',
        botDifficulty: 'hard' as const,
        timestamp: 3000,
      },
    ],
  };

  const merged = mergeGuestCareerWithCloud(
    {
      ...cloud,
      ownedCars: [...cloud.ownedCars],
      unlockedEvents: [...cloud.unlockedEvents],
      wonEvents: [...cloud.wonEvents],
    },
    {
      ...guest,
      ownedCars: [...guest.ownedCars],
      unlockedEvents: [...guest.unlockedEvents],
      wonEvents: [...guest.wonEvents],
    }
  );

  // Best time picks faster 101.2 and keeps 88.4
  assert.equal(merged.bestTimes.ridge_road, 101.2);
  assert.equal(merged.bestTimes.after_the_rain, 88.4);

  // Cars & events merged as union
  assert.deepEqual(merged.ownedCars, ['car_1', 'car_2', 'car_4']);
  assert.deepEqual(merged.unlockedEvents, [
    'ridge_road',
    'after_the_rain',
    'wind_valley',
  ]);
  assert.deepEqual(merged.wonEvents, ['ridge_road', 'after_the_rain']);

  // Duplicate run_shared_1 is NOT double-counted, and new car_4 purchase (250) offsets guest's 250 reward -> cloud 200 preserved!
  assert.equal(merged.coins, 200);
  assert.equal(merged.awardedRunIds.filter((id) => id === 'run_shared_1').length, 1);
  assert.ok(merged.awardedRunIds.includes('run_guest_only'));
});

test('mergeGuestCareerWithCloud restores full guest progress when cloud account is brand new', () => {
  const cloud = createDefaultCareerState();
  const guest: CareerState = {
    ...createDefaultCareerState(),
    coins: 400,
    ownedCars: ['car_1', 'car_2'],
    selectedGlbCar: 'car_2',
    unlockedEvents: ['ridge_road', 'after_the_rain'],
    wonEvents: ['ridge_road'],
    bestTimes: { ridge_road: 99.5 },
  };
  const merged = mergeGuestCareerWithCloud(cloud, guest);
  assert.equal(merged.coins, 400);
  assert.deepEqual(merged.ownedCars, ['car_1', 'car_2']);
  assert.equal(merged.selectedGlbCar, 'car_2');
  assert.equal(merged.bestTimes.ridge_road, 99.5);
});

test('serializeCareerForFirestore and parseCareerFromFirestore keep strict invariants', () => {
  const base = createDefaultCareerState();
  const doc = serializeCareerForFirestore(
    {
      ...base,
      coins: 325,
      selectedGlbCar: 'car_6', // not owned -> sanitized back to car_1!
      selectedEvent: 'wind_valley', // not unlocked -> sanitized back to ridge_road!
      bestTimes: { ridge_road: 102.3456 },
    },
    'uid_test_123',
    true,
    'ts_orig'
  );

  assert.equal(doc.uid, 'uid_test_123');
  assert.equal(doc.selectedGlbCar, 'car_1');
  assert.equal(doc.selectedEvent, 'ridge_road');
  assert.equal(doc.bestTimes.ridge_road, 102.346);
  assert.equal(doc.guestMigrated, true);

  const reparsed = parseCareerFromFirestore(doc as unknown as Record<string, unknown>);
  assert.equal(reparsed.coins, 325);
  assert.equal(reparsed.selectedGlbCar, 'car_1');
  assert.equal(reparsed.bestTimes.ridge_road, 102.346);
});
