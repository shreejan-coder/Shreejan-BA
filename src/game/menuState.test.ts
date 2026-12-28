import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveActiveInGameModal, resolveBackAction } from './menuState';

test('only one primary in-game modal is active at any time', () => {
  assert.equal(
    resolveActiveInGameModal({
      loadingActive: false,
      screen: 'playing',
      settingsOpen: false,
      editingTouchLayout: false,
      hasFinishSummary: false,
    }),
    'NONE'
  );
  assert.equal(
    resolveActiveInGameModal({
      loadingActive: false,
      screen: 'paused',
      settingsOpen: false,
      editingTouchLayout: false,
      hasFinishSummary: false,
    }),
    'PAUSE'
  );
  // Opening Settings while paused completely replaces PAUSE
  assert.equal(
    resolveActiveInGameModal({
      loadingActive: false,
      screen: 'paused',
      settingsOpen: true,
      editingTouchLayout: false,
      hasFinishSummary: false,
    }),
    'SETTINGS'
  );
  // Touch layout editor hides primary modals
  assert.equal(
    resolveActiveInGameModal({
      loadingActive: false,
      screen: 'paused',
      settingsOpen: false,
      editingTouchLayout: true,
      hasFinishSummary: false,
    }),
    'NONE'
  );
  // Results screen shows RESULTS
  assert.equal(
    resolveActiveInGameModal({
      loadingActive: false,
      screen: 'gameover',
      settingsOpen: false,
      editingTouchLayout: false,
      hasFinishSummary: true,
    }),
    'RESULTS'
  );
  // Loading screen takes priority over all other overlays
  assert.equal(
    resolveActiveInGameModal({
      loadingActive: true,
      screen: 'paused',
      settingsOpen: true,
      editingTouchLayout: false,
      hasFinishSummary: true,
    }),
    'LOADING'
  );
});

test('Escape / Back navigation closes one layer at a time in exact order', () => {
  assert.equal(
    resolveBackAction({
      screen: 'playing',
      settingsOpen: false,
      editingTouchLayout: false,
      loadingActive: false,
    }),
    'pause'
  );
  assert.equal(
    resolveBackAction({
      screen: 'paused',
      settingsOpen: true,
      editingTouchLayout: false,
      loadingActive: false,
    }),
    'close_settings'
  );
  assert.equal(
    resolveBackAction({
      screen: 'paused',
      settingsOpen: false,
      editingTouchLayout: false,
      loadingActive: false,
    }),
    'resume'
  );
  assert.equal(
    resolveBackAction({
      screen: 'title',
      settingsOpen: true,
      editingTouchLayout: false,
      loadingActive: false,
    }),
    'close_settings'
  );
  assert.equal(
    resolveBackAction({
      screen: 'paused',
      settingsOpen: true,
      editingTouchLayout: false,
      loadingActive: true,
    }),
    'ignore'
  );
});
