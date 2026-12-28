import type { GameScreenState } from './types';

export type ActiveInGameModal = 'NONE' | 'PAUSE' | 'SETTINGS' | 'RESULTS' | 'LOADING';

export interface InGameModalInputs {
  loadingActive: boolean;
  screen: GameScreenState;
  settingsOpen: boolean;
  editingTouchLayout: boolean;
  hasFinishSummary: boolean;
}

/**
 * Single source of truth ensuring only one primary in-game modal
 * (and one backdrop) can be active at any given time.
 */
export function resolveActiveInGameModal(input: InGameModalInputs): ActiveInGameModal {
  if (input.loadingActive) return 'LOADING';
  if (input.screen === 'gameover' && input.hasFinishSummary) return 'RESULTS';
  if (input.screen === 'paused') {
    if (input.editingTouchLayout) return 'NONE';
    if (input.settingsOpen) return 'SETTINGS';
    return 'PAUSE';
  }
  return 'NONE';
}

/**
 * Resolves the action for a single Escape / Controller Back press
 * so pressing Back once never closes two stacked menus simultaneously.
 */
export function resolveBackAction(input: {
  screen: GameScreenState;
  settingsOpen: boolean;
  editingTouchLayout: boolean;
  loadingActive: boolean;
}): 'ignore' | 'pause' | 'close_settings' | 'close_touch_editor' | 'resume' | 'return_to_menu' {
  if (input.loadingActive) return 'ignore';
  if (input.screen === 'playing') return 'pause';
  if (input.screen === 'paused') {
    if (input.editingTouchLayout) return 'close_touch_editor';
    if (input.settingsOpen) return 'close_settings';
    return 'resume';
  }
  if (input.screen === 'title' && input.settingsOpen) return 'close_settings';
  if (input.screen === 'gameover') return 'return_to_menu';
  return 'ignore';
}
