import assert from 'node:assert/strict';
import test from 'node:test';
import {
  advanceLoadingState,
  computeStageProgressPct,
  createIdleLoadingState,
  failLoadingSession,
  LOADING_STAGES,
  startLoadingSession,
} from './loadingProgress';

test('loading stages cover 0..100 cleanly in ascending order', () => {
  assert.equal(LOADING_STAGES[0].startPct, 0);
  assert.equal(LOADING_STAGES[LOADING_STAGES.length - 1].endPct, 100);
  for (let i = 1; i < LOADING_STAGES.length; i++) {
    assert.equal(LOADING_STAGES[i].startPct, LOADING_STAGES[i - 1].endPct);
    assert.ok(LOADING_STAGES[i].endPct > LOADING_STAGES[i].startPct);
  }
});

test('advanceLoadingState moves monotonically and ignores stale sessionIds', () => {
  let state = startLoadingSession(createIdleLoadingState(), {
    action: 'start_race',
    mapName: 'Bhaktapur',
    difficultyLabel: 'Medium',
    vehicleName: 'Gold Mustang',
  });
  const sid = state.sessionId;
  assert.equal(state.active, true);
  assert.equal(state.progressPct, 4);

  state = advanceLoadingState(state, sid, 'map_terrain', 1);
  assert.equal(state.progressPct, computeStageProgressPct('map_terrain', 1));
  const peak = state.progressPct;

  // Trying to regress inside same session never moves backwards
  state = advanceLoadingState(state, sid, 'assets', 0.2);
  assert.equal(state.progressPct, peak);

  // Stale session callback is completely ignored
  const stale = advanceLoadingState(state, sid - 1, 'complete', 1);
  assert.equal(stale.progressPct, peak);

  // Failure stores message without clobbering progress
  const failed = failLoadingSession(state, sid, 'Model failed');
  assert.equal(failed.error, 'Model failed');
  assert.equal(failed.progressPct, peak);
});
