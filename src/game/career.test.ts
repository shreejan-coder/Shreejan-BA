import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyStageCompletion,
  calculateRaceCoinReward,
  CAREER_STORAGE_KEY,
  createDefaultCareerState,
  getBaseRewardForDifficulty,
  getCarShortfall,
  getLocationUnlockRequirement,
  getPlacementMultiplier,
  isWinResult,
  loadCareerState,
  purchaseGlbCar,
  resetCareerProgress,
  saveCareerState,
  selectOwnedGlbCar,
  selectUnlockedEvent,
} from './career';
import { PROGRESSION_CONFIG } from './progressionConfig';

test('new career starts with Gold Mustang, Bhaktapur unlocked, 300 Coins, Auto time of day, and all other items locked', () => {
  const career = createDefaultCareerState();
  assert.equal(career.coins, 300);
  assert.equal(career.timeOfDay, 'auto');
  assert.deepEqual(career.ownedCars, ['car_1']);
  assert.equal(career.selectedGlbCar, 'car_1');
  assert.deepEqual(career.unlockedEvents, ['ridge_road']);
  assert.equal(career.selectedEvent, 'ridge_road');
  assert.deepEqual(career.wonEvents, []);
  assert.deepEqual(career.raceResults, []);
  assert.equal(getLocationUnlockRequirement('ridge_road'), null);
  assert.equal(getLocationUnlockRequirement('after_the_rain'), 'Win Bhaktapur to unlock');
  assert.equal(getLocationUnlockRequirement('wind_valley'), 'Win Pokhara to unlock');
});

test('difficulty base rewards and placement multipliers calculate exact rounded Coins', () => {
  assert.equal(getBaseRewardForDifficulty('easy'), 100);
  assert.equal(getBaseRewardForDifficulty('medium'), 150);
  assert.equal(getBaseRewardForDifficulty('hard'), 250);

  assert.equal(getPlacementMultiplier(1), 1.0);
  assert.equal(getPlacementMultiplier(2), 0.95);
  assert.equal(getPlacementMultiplier(3), 0.85);
  assert.equal(getPlacementMultiplier(4), 0.7);
  assert.equal(getPlacementMultiplier(5), 0.5);
  assert.equal(getPlacementMultiplier(6), 0.25);
  assert.equal(getPlacementMultiplier(7), 0);
  assert.equal(getPlacementMultiplier(9), 0);

  // Prompt examples + exact .5 half-up rounding checks
  assert.equal(calculateRaceCoinReward('easy', 1).coinsEarned, 100);
  assert.equal(calculateRaceCoinReward('easy', 2).coinsEarned, 95);
  assert.equal(calculateRaceCoinReward('easy', 3).coinsEarned, 85);
  assert.equal(calculateRaceCoinReward('easy', 4).coinsEarned, 70);
  assert.equal(calculateRaceCoinReward('easy', 5).coinsEarned, 50);
  assert.equal(calculateRaceCoinReward('easy', 6).coinsEarned, 25);
  assert.equal(calculateRaceCoinReward('easy', 7).coinsEarned, 0);

  assert.equal(calculateRaceCoinReward('medium', 1).coinsEarned, 150);
  assert.equal(calculateRaceCoinReward('medium', 2).coinsEarned, 143); // 142.5 -> 143
  assert.equal(calculateRaceCoinReward('medium', 3).coinsEarned, 128); // 127.5 -> 128
  assert.equal(calculateRaceCoinReward('medium', 4).coinsEarned, 105);
  assert.equal(calculateRaceCoinReward('medium', 5).coinsEarned, 75);
  assert.equal(calculateRaceCoinReward('medium', 6).coinsEarned, 38); // 37.5 -> 38
  assert.equal(calculateRaceCoinReward('medium', 7).coinsEarned, 0);

  assert.equal(calculateRaceCoinReward('hard', 1).coinsEarned, 250);
  assert.equal(calculateRaceCoinReward('hard', 2).coinsEarned, 238); // 237.5 -> 238
  assert.equal(calculateRaceCoinReward('hard', 3).coinsEarned, 213); // 212.5 -> 213
  assert.equal(calculateRaceCoinReward('hard', 4).coinsEarned, 175);
  assert.equal(calculateRaceCoinReward('hard', 5).coinsEarned, 125);
  assert.equal(calculateRaceCoinReward('hard', 6).coinsEarned, 63); // 62.5 -> 63
  assert.equal(calculateRaceCoinReward('hard', 7).coinsEarned, 0);
  assert.equal(calculateRaceCoinReward('hard', 8).coinsEarned, 0);
});

test('2nd-6th place award placement Coins without unlocking next location; only 1st place unlocks', () => {
  let career = createDefaultCareerState();
  const startCoins = career.coins;

  // 2nd place on Medium awards +143 Coins, does NOT unlock Pokhara
  const p2Res = applyStageCompletion(career, 'ridge_road', 110.5, {
    runId: 'run_p2',
    racePosition: 2,
    totalRacers: 7,
    standings: [],
    botDifficulty: 'medium',
  });
  career = p2Res.nextCareer;

  assert.equal(p2Res.summary.wonRace, false);
  assert.equal(p2Res.summary.baseRewardCoins, 150);
  assert.equal(p2Res.summary.reductionPercent, 5);
  assert.equal(p2Res.summary.coinsEarned, 143);
  assert.equal(p2Res.summary.newlyUnlockedEvent, null);
  assert.equal(career.coins, startCoins + 143);
  assert.deepEqual(career.unlockedEvents, ['ridge_road']);
  assert.deepEqual(career.wonEvents, []);
  assert.equal(career.bestTimes.ridge_road, 110.5);

  // 7th place awards 0 Coins and retains existing balance
  const p7Res = applyStageCompletion(career, 'ridge_road', 120.0, {
    runId: 'run_p7',
    racePosition: 7,
    totalRacers: 7,
    standings: [],
    botDifficulty: 'hard',
  });
  career = p7Res.nextCareer;

  assert.equal(p7Res.summary.coinsEarned, 0);
  assert.equal(p7Res.summary.totalCoinsAfter, startCoins + 143);
  assert.equal(career.coins, startCoins + 143);
  assert.deepEqual(career.unlockedEvents, ['ridge_road']);

  // 1st place on Hard awards +250 Coins and unlocks Pokhara
  const win1Res = applyStageCompletion(career, 'ridge_road', 105.2, {
    runId: 'run_win_1',
    racePosition: 1,
    totalRacers: 7,
    standings: [],
    botDifficulty: 'hard',
  });
  career = win1Res.nextCareer;

  assert.equal(win1Res.summary.wonRace, true);
  assert.equal(win1Res.summary.isFirstWin, true);
  assert.equal(win1Res.summary.coinsEarned, PROGRESSION_CONFIG.rewards.baseByDifficulty.hard);
  assert.equal(career.coins, startCoins + 143 + 250);
  assert.equal(win1Res.summary.newlyUnlockedEvent, 'after_the_rain');
  assert.deepEqual(career.unlockedEvents, ['ridge_road', 'after_the_rain']);
  assert.deepEqual(career.wonEvents, ['ridge_road']);

  // Replay 1st place on Easy awards +100 Coins and never relocks Pokhara
  const win2Res = applyStageCompletion(career, 'ridge_road', 102.0, {
    runId: 'run_win_2',
    racePosition: 1,
    totalRacers: 7,
    standings: [],
    botDifficulty: 'easy',
  });
  career = win2Res.nextCareer;

  assert.equal(win2Res.summary.wonRace, true);
  assert.equal(win2Res.summary.isFirstWin, false);
  assert.equal(win2Res.summary.coinsEarned, 100);
  assert.equal(career.coins, startCoins + 493);
  assert.equal(win2Res.summary.newlyUnlockedEvent, null);
  assert.deepEqual(career.unlockedEvents, ['ridge_road', 'after_the_rain']);

  // 3rd place on Pokhara on Hard awards +213 Coins, does NOT unlock Mustang, keeps Pokhara unlocked
  const rainP3 = applyStageCompletion(career, 'after_the_rain', 89.5, {
    runId: 'run_rain_p3',
    racePosition: 3,
    totalRacers: 7,
    standings: [],
    botDifficulty: 'hard',
  });
  career = rainP3.nextCareer;
  assert.equal(rainP3.summary.coinsEarned, 213);
  assert.equal(rainP3.summary.newlyUnlockedEvent, null);
  assert.deepEqual(career.unlockedEvents, ['ridge_road', 'after_the_rain']);

  // 1st place on Pokhara unlocks Mustang
  const winAfterRain = applyStageCompletion(career, 'after_the_rain', 88.4, {
    runId: 'run_win_3',
    racePosition: 1,
    totalRacers: 7,
    standings: [],
    botDifficulty: 'medium',
  });
  career = winAfterRain.nextCareer;

  assert.equal(winAfterRain.summary.newlyUnlockedEvent, 'wind_valley');
  assert.equal(winAfterRain.summary.coinsEarned, 150);
  assert.equal(career.coins, startCoins + 493 + 213 + 150);
  assert.deepEqual(career.unlockedEvents, ['ridge_road', 'after_the_rain', 'wind_valley']);
});

test('solo time trial win condition checks targetTimeSec', () => {
  assert.equal(
    isWinResult({ racePosition: 1, totalRacers: 1, stageTime: 130, targetTimeSec: 124 }),
    false
  );
  assert.equal(
    isWinResult({ racePosition: 1, totalRacers: 1, stageTime: 120, targetTimeSec: 124 }),
    true
  );
});

test('duplicate runId reward protection prevents double-awarding Coins', () => {
  const career = createDefaultCareerState();
  const first = applyStageCompletion(career, 'ridge_road', 101.0, {
    runId: 'run_unique_99',
    racePosition: 2,
    totalRacers: 7,
    standings: [],
    botDifficulty: 'medium',
  });
  assert.equal(first.nextCareer.coins, career.coins + 143);

  const duplicate = applyStageCompletion(first.nextCareer, 'ridge_road', 101.0, {
    runId: 'run_unique_99',
    racePosition: 2,
    totalRacers: 7,
    standings: [],
    botDifficulty: 'medium',
  });
  assert.equal(duplicate.summary.alreadyAwarded, true);
  assert.equal(duplicate.summary.coinsEarned, 0);
  assert.equal(duplicate.nextCareer.coins, career.coins + 143);
});

test('car purchasing checks affordability, deducts once, blocks unowned selection, and never double-charges', () => {
  let career = createDefaultCareerState();
  career = { ...career, coins: 100 };

  // Cannot buy Crimson Wing (150 Coins) with 100 Coins
  assert.equal(getCarShortfall(career, 'car_2'), 50);
  const failBuy = purchaseGlbCar(career, 'car_2');
  assert.equal(failBuy.ok, false);
  assert.equal(failBuy.reason, 'insufficient_coins');
  assert.equal(failBuy.shortfall, 50);
  assert.equal(failBuy.career.coins, 100);

  // Cannot select unowned car or locked event
  assert.equal(selectOwnedGlbCar(career, 'car_2').selectedGlbCar, 'car_1');
  assert.equal(selectUnlockedEvent(career, 'after_the_rain').selectedEvent, 'ridge_road');

  // Earn 50 more Coins -> 150 Coins -> buy Crimson Wing
  career = { ...career, coins: 150 };
  const okBuy = purchaseGlbCar(career, 'car_2');
  assert.equal(okBuy.ok, true);
  assert.equal(okBuy.career.coins, 0);
  assert.deepEqual(okBuy.career.ownedCars, ['car_1', 'car_2']);
  assert.equal(okBuy.career.selectedGlbCar, 'car_2');

  // Trying to buy Crimson Wing again never charges
  const reBuy = purchaseGlbCar({ ...okBuy.career, coins: 300 }, 'car_2');
  assert.equal(reBuy.ok, false);
  assert.equal(reBuy.reason, 'already_owned');
  assert.equal(reBuy.career.coins, 300);

  // Switching between owned cars works with 0 cost
  const switched = selectOwnedGlbCar(okBuy.career, 'car_1');
  assert.equal(switched.selectedGlbCar, 'car_1');
  assert.equal(switched.coins, 0);
});

test('winning all 3 maps in 1st place auto-advances Easy -> Medium -> Hard -> complete and ignores duplicate wins', () => {
  let c = createDefaultCareerState();
  c = { ...c, botDifficulty: 'easy' };
  // Easy sweep
  let res = applyStageCompletion(c, 'ridge_road', 100, { runId: 'e1', racePosition: 1, totalRacers: 7, standings: [], botDifficulty: 'easy' });
  c = res.nextCareer;
  assert.equal(res.summary.difficultyUpgrade, null);
  // Duplicate win on map 1 must not advance
  res = applyStageCompletion(c, 'ridge_road', 99, { runId: 'e1b', racePosition: 1, totalRacers: 7, standings: [], botDifficulty: 'easy' });
  c = res.nextCareer;
  assert.equal(c.botDifficulty, 'easy');
  res = applyStageCompletion(c, 'after_the_rain', 80, { runId: 'e2', racePosition: 1, totalRacers: 7, standings: [], botDifficulty: 'easy' });
  c = res.nextCareer;
  assert.equal(res.summary.difficultyUpgrade, null);
  // Multiplayer finish must NOT count toward campaign progression
  res = applyStageCompletion(c, 'wind_valley', 75, { runId: 'mp1', racePosition: 1, totalRacers: 4, standings: [], botDifficulty: 'easy', isCampaignRace: false });
  c = res.nextCareer;
  assert.equal(c.botDifficulty, 'easy');
  // 3rd single-player win completes Easy -> Medium
  res = applyStageCompletion(c, 'wind_valley', 74, { runId: 'e3', racePosition: 1, totalRacers: 7, standings: [], botDifficulty: 'easy' });
  c = res.nextCareer;
  assert.equal(c.botDifficulty, 'medium');
  assert.equal(c.selectedEvent, 'ridge_road');
  assert.deepEqual(res.summary.difficultyUpgrade, {
    completedDifficulty: 'easy',
    unlockedDifficulty: 'medium',
    allChampionshipsComplete: false,
  });
  // Complete Medium -> Hard
  for (const [idx, ev] of (['ridge_road', 'after_the_rain', 'wind_valley'] as const).entries()) {
    res = applyStageCompletion(c, ev, 70, { runId: `m${idx}`, racePosition: 1, totalRacers: 7, standings: [], botDifficulty: 'medium' });
    c = res.nextCareer;
  }
  assert.equal(c.botDifficulty, 'hard');
  assert.equal(res.summary.difficultyUpgrade?.unlockedDifficulty, 'hard');
  // Complete Hard -> all championships complete
  for (const [idx, ev] of (['ridge_road', 'after_the_rain', 'wind_valley'] as const).entries()) {
    res = applyStageCompletion(c, ev, 68, { runId: `h${idx}`, racePosition: 1, totalRacers: 7, standings: [], botDifficulty: 'hard' });
    c = res.nextCareer;
  }
  assert.equal(res.summary.difficultyUpgrade?.allChampionshipsComplete, true);
  assert.equal(res.summary.difficultyUpgrade?.unlockedDifficulty, null);
});

test('localStorage persistence validates corrupted saves and resetCareerProgress restores defaults', () => {
  const store = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
  };

  // Corrupted JSON falls back cleanly to starter state
  store.set(CAREER_STORAGE_KEY, '{invalid-json');
  const fromInvalid = loadCareerState(mockStorage);
  assert.equal(fromInvalid.coins, 300);
  assert.equal(fromInvalid.timeOfDay, 'auto');
  assert.deepEqual(fromInvalid.ownedCars, ['car_1']);
  assert.deepEqual(fromInvalid.unlockedEvents, ['ridge_road']);

  // Build progressed career, save, reload, and verify all fields persist
  let progressed = createDefaultCareerState();
  progressed = applyStageCompletion(progressed, 'ridge_road', 98.4, {
    runId: 'run_save_1',
    racePosition: 1,
    totalRacers: 7,
    standings: [],
    botDifficulty: 'easy',
  }).nextCareer; // +100 -> 400
  progressed = applyStageCompletion(progressed, 'ridge_road', 97.1, {
    runId: 'run_save_2',
    racePosition: 5,
    totalRacers: 7,
    standings: [],
    botDifficulty: 'easy',
  }).nextCareer; // +50 -> 450 total
  progressed = purchaseGlbCar(progressed, 'car_2').career; // -150 -> 300
  progressed = selectUnlockedEvent(progressed, 'after_the_rain');
  progressed = { ...progressed, muted: true, effectsVolume: 0.4 };
  saveCareerState(progressed, mockStorage);

  const reloaded = loadCareerState(mockStorage);
  assert.equal(reloaded.coins, 300);
  assert.deepEqual(reloaded.ownedCars, ['car_1', 'car_2']);
  assert.equal(reloaded.selectedGlbCar, 'car_2');
  assert.deepEqual(reloaded.unlockedEvents, ['ridge_road', 'after_the_rain']);
  assert.deepEqual(reloaded.wonEvents, ['ridge_road']);
  assert.equal(reloaded.selectedEvent, 'after_the_rain');
  assert.equal(reloaded.bestTimes.ridge_road, 97.1);
  assert.equal(reloaded.raceResults.length, 2);

  // Reset career restores starter state while optionally keeping audio preferences
  const reset = resetCareerProgress(reloaded);
  saveCareerState(reset, mockStorage);
  const afterReset = loadCareerState(mockStorage);
  assert.equal(afterReset.coins, 300);
  assert.equal(afterReset.timeOfDay, 'auto');
  assert.deepEqual(afterReset.ownedCars, ['car_1']);
  assert.equal(afterReset.selectedGlbCar, 'car_1');
  assert.deepEqual(afterReset.unlockedEvents, ['ridge_road']);
  assert.equal(afterReset.selectedEvent, 'ridge_road');
  assert.deepEqual(afterReset.wonEvents, []);
  assert.deepEqual(afterReset.bestTimes, {});
  assert.deepEqual(afterReset.raceResults, []);
  assert.equal(afterReset.muted, true);
});

