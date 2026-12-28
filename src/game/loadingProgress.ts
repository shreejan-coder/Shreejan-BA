export type LoadingStageId =
  | 'initializing'
  | 'assets'
  | 'vehicle'
  | 'map_terrain'
  | 'environment'
  | 'materials_shaders'
  | 'physics'
  | 'multiplayer_sync'
  | 'preparing_scene'
  | 'complete';

export type LoadingActionKind =
  | 'start_race'
  | 'free_roam'
  | 'retry'
  | 'next_race'
  | 'start_multiplayer'
  | 'change_map'
  | 'join_multiplayer';

export interface LoadingStageDef {
  id: LoadingStageId;
  label: string;
  startPct: number;
  endPct: number;
}

export const LOADING_STAGES: readonly LoadingStageDef[] = [
  { id: 'initializing', label: 'Initializing engine...', startPct: 0, endPct: 10 },
  { id: 'assets', label: 'Loading textures and models...', startPct: 10, endPct: 24 },
  { id: 'vehicle', label: 'Loading vehicle...', startPct: 24, endPct: 38 },
  { id: 'map_terrain', label: 'Loading map and terrain...', startPct: 38, endPct: 54 },
  { id: 'environment', label: 'Preparing mountains and environment...', startPct: 54, endPct: 68 },
  { id: 'materials_shaders', label: 'Initializing materials and lighting...', startPct: 68, endPct: 80 },
  { id: 'physics', label: 'Preparing physics and checkpoints...', startPct: 80, endPct: 88 },
  { id: 'multiplayer_sync', label: 'Syncing multiplayer players...', startPct: 88, endPct: 94 },
  { id: 'preparing_scene', label: 'Preparing race scene...', startPct: 94, endPct: 99 },
  { id: 'complete', label: 'Ready to roll!', startPct: 99, endPct: 100 },
] as const;

export const LOADING_ACTION_LABELS: Record<LoadingActionKind, string> = {
  start_race: 'Starting Race',
  free_roam: 'Entering Free Roam',
  retry: 'Retrying Stage',
  next_race: 'Next Race',
  start_multiplayer: 'Starting Multiplayer',
  change_map: 'Changing Map',
  join_multiplayer: 'Joining Multiplayer Race',
};

export const LOADING_GAMEPLAY_TIPS: readonly string[] = [
  'Tap handbrake into tight hairpins to kick the tail out and carry exit speed.',
  'Chaining clean drifts fills your nitro tank faster for uphill straights.',
  'Watch the weather — rain lowers asphalt grip and snow banks narrow corners.',
  'Switch cameras anytime with C on keyboard or the camera button on mobile.',
  'On Mustang gravel, brake slightly earlier and throttle smoothly out of apexes.',
  'Toggle headlights with H when driving through golden hour or mountain night.',
  'Finish 1st on all 3 maps to advance automatically to the next difficulty.',
] as const;

export interface LoadingPlayerStatus {
  playerId: string;
  displayName: string;
  loadState: 'idle' | 'loading' | 'ready' | 'error';
  loadPct: number;
  connected: boolean;
  isLocal: boolean;
  isHost: boolean;
}

export interface LoadingScreenState {
  active: boolean;
  sessionId: number;
  action: LoadingActionKind;
  mapName: string;
  difficultyLabel: string;
  vehicleName: string;
  stageId: LoadingStageId;
  stageLabel: string;
  progressPct: number;
  waitingForPlayers: boolean;
  multiplayerPlayers: LoadingPlayerStatus[];
  isHost: boolean;
  mpLoadStartedAtMs: number | null;
  error: string | null;
}

export function createIdleLoadingState(): LoadingScreenState {
  return {
    active: false,
    sessionId: 0,
    action: 'start_race',
    mapName: '',
    difficultyLabel: '',
    vehicleName: '',
    stageId: 'initializing',
    stageLabel: LOADING_STAGES[0].label,
    progressPct: 0,
    waitingForPlayers: false,
    multiplayerPlayers: [],
    isHost: false,
    mpLoadStartedAtMs: null,
    error: null,
  };
}

export function getLoadingStageDef(stageId: LoadingStageId): LoadingStageDef {
  return LOADING_STAGES.find((s) => s.id === stageId) ?? LOADING_STAGES[0];
}

export function computeStageProgressPct(
  stageId: LoadingStageId,
  stageFraction = 1
): number {
  const def = getLoadingStageDef(stageId);
  const clamped = Math.max(0, Math.min(1, Number.isFinite(stageFraction) ? stageFraction : 1));
  return Math.round(def.startPct + (def.endPct - def.startPct) * clamped);
}

/**
 * Advances loading state strictly monotonically within the active sessionId
 * so concurrent/stale callbacks never jump the progress bar backwards.
 */
export function advanceLoadingState(
  prev: LoadingScreenState,
  sessionId: number,
  stageId: LoadingStageId,
  stageFraction = 1,
  customLabel?: string
): LoadingScreenState {
  if (!prev.active || prev.sessionId !== sessionId) return prev;
  const def = getLoadingStageDef(stageId);
  const targetPct = computeStageProgressPct(stageId, stageFraction);
  const nextPct = Math.max(prev.progressPct, Math.min(100, targetPct));
  return {
    ...prev,
    stageId,
    stageLabel: customLabel ?? def.label,
    progressPct: nextPct,
    error: null,
  };
}

export function startLoadingSession(
  prev: LoadingScreenState,
  params: {
    action: LoadingActionKind;
    mapName: string;
    difficultyLabel: string;
    vehicleName: string;
    waitingForPlayers?: boolean;
    multiplayerPlayers?: LoadingPlayerStatus[];
    isHost?: boolean;
    mpLoadStartedAtMs?: number | null;
  }
): LoadingScreenState {
  return {
    active: true,
    sessionId: prev.sessionId + 1,
    action: params.action,
    mapName: params.mapName,
    difficultyLabel: params.difficultyLabel,
    vehicleName: params.vehicleName,
    stageId: 'initializing',
    stageLabel: LOADING_STAGES[0].label,
    progressPct: 4,
    waitingForPlayers: Boolean(params.waitingForPlayers),
    multiplayerPlayers: params.multiplayerPlayers ?? [],
    isHost: Boolean(params.isHost),
    mpLoadStartedAtMs: params.mpLoadStartedAtMs ?? null,
    error: null,
  };
}

export function failLoadingSession(
  prev: LoadingScreenState,
  sessionId: number,
  message: string
): LoadingScreenState {
  if (!prev.active || prev.sessionId !== sessionId) return prev;
  return {
    ...prev,
    error: message || 'Unable to load the race scene. Please retry.',
    waitingForPlayers: false,
  };
}

export function yieldToNextPaint(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined' || typeof window.requestAnimationFrame !== 'function') {
      resolve();
      return;
    }
    window.requestAnimationFrame(() => {
      window.setTimeout(resolve, 0);
    });
  });
}
