export type EventId = 'ridge_road' | 'after_the_rain' | 'wind_valley' | 'katunje_ridge';

export type SegmentId =
  | EventId
  | 'connector_south'
  | 'connector_north';

export type SurfaceType = 'dry_pavement' | 'wet_pavement' | 'gravel' | 'mud' | 'bridge';

export type UpgradeId = 'gravel_tires' | 'shorter_gearing';

export type CarColorId =
  | 'crimson'
  | 'blue'
  | 'saffron'
  | 'emerald'
  | 'glacier'
  | 'graphite';

export type CarModelId =
  | 'hatchback'
  | 'ae86'
  | 'hakosuka'
  | 'evo_rally'
  | 'muscle_blower'
  | 'gt_widebody';

export type GlbCarId =
  | 'car_1'
  | 'car_2'
  | 'car_3'
  | 'car_4'
  | 'car_5'
  | 'car_6'
  | 'car_7';

export type BotDifficulty = 'easy' | 'medium' | 'hard';

export type TimeOfDayId = 'auto' | 'morning' | 'afternoon' | 'golden_hour' | 'night';

export type CameraViewId = 'chase' | 'bird' | 'close';

export type GameScreenState = 'title' | 'playing' | 'paused' | 'gameover';

export type NitroStage = 0 | 1 | 2 | 3;

export type PaceSignType =
  | 'hairpin_left'
  | 'hairpin_right'
  | 'crest'
  | 'tightens_right'
  | 'tightens_left'
  | 'sweeper_left'
  | 'sweeper_right'
  | 'bridge';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface TrackNode {
  x: number;
  y: number;
  z: number;
  width: number;
  surface: SurfaceType;
  shoulderSurface?: SurfaceType;
  banking?: number; // radians tilt
  ditchSide?: -1 | 1 | 0; // -1 = left uphill ditch, +1 = right uphill ditch, 0 = none
  wallSide?: -1 | 1 | 0; // retaining wall side
}

export interface PaceNoteTrigger {
  id: string;
  s: number;
  text: string;
  sign: PaceSignType;
  durationSec: number;
}

export interface CheckpointDef {
  index: number;
  s: number;
  label: string;
}

export interface TrackSample {
  s: number;
  point: Vec3;
  tangent: Vec3;
  right: Vec3;
  width: number;
  surface: SurfaceType;
  shoulderSurface: SurfaceType;
  banking: number;
  slope: number;
  curvature: number;
  ditchSide: -1 | 1 | 0;
  wallSide: -1 | 1 | 0;
}

export interface TrackData {
  id: SegmentId;
  name: string;
  subtitle: string;
  locationLabel: string;
  storyNote: string;
  targetTimeSec: number;
  totalLength: number;
  samples: TrackSample[];
  checkpoints: CheckpointDef[];
  paceNotes: PaceNoteTrigger[];
  bridgeRange?: { startS: number; endS: number };
  riverY?: number;
  routeColor: string;
  theme: 'morning_hills' | 'rain_hills' | 'mustang_valley';
  isLoop?: boolean;
  isConnector?: boolean;
  connectsFrom?: { segmentId: SegmentId; atEnd: boolean };
  connectsTo?: { segmentId: SegmentId; atEnd: boolean };
}

export interface CarState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  angularVelocity: number;
  steerAngle: number;
  speed: number; // m/s
  forwardSpeed: number; // signed m/s along heading
  lateralSpeed: number; // signed m/s along right vector
  slipAngle: number; // radians
  rpm: number; // 1000..7200
  gear: number; // 1..5
  throttle: number; // 0..1
  brake: number; // 0..1
  handbrake: number; // 0..1
  rearGripFactor: number; // 0..1 progressive recovery
  grounded: boolean;
  suspensionOffset: number;
  suspensionVel: number;
  pitch: number;
  roll: number;
  wheelSpinAngle: number;
  activeSegmentId: SegmentId;
  currentS: number;
  surface: SurfaceType;
  offRoadFactor: number; // 0 on road, 0..1 on shoulder
  nextCheckpointIndex: number;
  safeSegmentId: SegmentId;
  safeS: number;
  safeX: number;
  safeY: number;
  safeZ: number;
  safeYaw: number;
  elapsedTime: number;
  finished: boolean;
  recoverFlashTimer: number;
  nitro: number; // 0..1 Asphalt-style nitro tank
  nitroActive: boolean;
  nitroStage: NitroStage;
}

export interface InputState {
  throttle: boolean;
  brake: boolean;
  left: boolean;
  right: boolean;
  handbrake: boolean;
  nitro?: boolean;
  steerAmount?: number; // -1 (right) .. +1 (left), analog controller override when defined
  throttleAmount?: number; // 0..1 analog trigger
  brakeAmount?: number; // 0..1 analog trigger
}

export interface RaceResultRecord {
  runId: string;
  eventId: EventId;
  stageTime: number;
  racePosition: number;
  totalRacers: number;
  wonRace: boolean;
  coinsAwarded: number;
  carId: GlbCarId;
  carName: string;
  botDifficulty: BotDifficulty;
  timestamp: number;
}

export interface CareerState {
  coins: number;
  ownedCars: GlbCarId[];
  wonEvents: EventId[];
  unlockedEvents: EventId[];
  completedEvents: EventId[];
  bestTimes: Partial<Record<EventId, number>>;
  raceResults: RaceResultRecord[];
  awardedRunIds: string[];
  selectedEvent: EventId;
  selectedUpgrade: UpgradeId | null;
  unlockedUpgrades: UpgradeId[];
  firstRunCompleted: boolean;
  muted: boolean;
  effectsVolume: number; // 0..1
  botDifficulty: BotDifficulty;
  timeOfDay: TimeOfDayId;
  cameraMode: CameraViewId;
  selectedColor: CarColorId;
  selectedCarModel: CarModelId;
  selectedGlbCar: GlbCarId;
  completedByDifficulty?: Partial<Record<BotDifficulty, EventId[]>>;
  championshipsWon?: BotDifficulty[];
}

export interface GlbCarLoadInfo {
  id: GlbCarId;
  label: string;
  fileName: string;
  status: 'loading' | 'loaded' | 'error';
  error: string | null;
}

export interface BotStandingsEntry {
  id: string;
  name: string;
  carName?: string;
  number: number;
  progressS: number;
  finished: boolean;
  finishTimeSec: number | null;
  isPlayer: boolean;
  x: number;
  z: number;
}

export type LocalWeatherPreview = 'clear' | 'rain' | 'mist' | 'snow' | 'random';

export type DiagShaderView = 'final' | 'base' | 'normals' | 'direct' | 'env' | 'shadow' | 'ao';

export interface NetDiagnostics {
  connected: boolean;
  pingMs: number;
  jitterMs: number;
  backoffMs: number;
  sendRateHz: number;
  bytesSentKb: number;
  listeners: number;
  trackedPlayers: number;
}

export interface RenderingDiagnostics {
  buildRev?: string;
  preset?: string;
  mobileProfile?: boolean;
  desktopGlMode?: boolean;
  diagView?: DiagShaderView;
  glError?: string;
  webglVersion: string;
  gpuRenderer: string;
  maxTextureSize: number;
  maxTextureUnits: number;
  floatBuffer: boolean;
  halfFloatBuffer: boolean;
  floatLinear: boolean;
  halfFloatLinear: boolean;
  postFxMode: string;
  envMapActive: boolean;
  contextLost: boolean;
  textureCount: number;
  geometryCount: number;
  weather: string;
  timePhase: string;
  exposure: number;
  vegErrors: number;
  carErrors: number;
  fallbacks: string[];
  p95FrameTimeMs?: number;
  activeParticles?: number;
  adaptiveLowQuality?: boolean;
  net?: NetDiagnostics;
}

export interface PerfStats {
  fps: number;
  frameTimeMs: number;
  drawCalls: number;
  loadedChunks: number;
  triangles: number;
  renderScale?: number;
  presetLabel?: string;
  diag?: RenderingDiagnostics;
}

export interface HudSnapshot {
  screen: GameScreenState;
  freeRoam: boolean;
  nearbyStartEvent: EventId | null;
  countdown: number; // > 0 during 3-2-1-GO, <= 0 when racing
  countdownLabel: string;
  elapsedTime: number;
  speedKmh: number;
  rpmNorm: number;
  gear: number;
  checkpointIndex: number;
  totalCheckpoints: number;
  progress: number; // 0..1
  surface: SurfaceType;
  activeSegmentId: SegmentId;
  carProgressS: number;
  carX: number;
  carZ: number;
  carYaw: number;
  slipRatio: number;
  isReversing: boolean;
  recoverHintVisible: boolean;
  racePosition: number;
  totalRacers: number;
  botDifficulty: BotDifficulty;
  raceStandings: BotStandingsEntry[];
  nitro: number; // 0..1
  nitroActive: boolean;
  nitroStage: NitroStage;
  cameraMode: CameraViewId;
  gamepadConnected: boolean;
  headlightsOn?: boolean;
  perf: PerfStats;
}

export interface FinishSummary {
  runId: string;
  eventId: EventId;
  eventName: string;
  stageTime: number;
  previousBest: number | null;
  newBest: number;
  isNewBest: boolean;
  targetTime: number;
  beatTarget: boolean;
  newlyUnlockedEvent: EventId | null;
  upgradeEarned: boolean;
  botDifficulty: BotDifficulty;
  racePosition: number;
  totalRacers: number;
  wonRace: boolean;
  isFirstWin: boolean;
  baseRewardCoins: number;
  placementMultiplier: number;
  reductionPercent: number;
  coinsEarned: number;
  totalCoinsAfter: number;
  alreadyAwarded: boolean;
  playerCarId: GlbCarId;
  playerCarName: string;
  standings: BotStandingsEntry[];
  difficultyUpgrade?: {
    completedDifficulty: BotDifficulty;
    unlockedDifficulty: BotDifficulty | null;
    allChampionshipsComplete: boolean;
  } | null;
}

export interface CustomCarAdjustments {
  rotationQuarterTurns: number; // 0, 1, 2, 3 (90-degree increments around Y)
  scale: number; // multiplier applied on top of normalized ~3.9m rally footprint
  yOffset: number; // vertical raise/lower in meters to seat tires cleanly on road
}

export interface CustomCarMetadata {
  fileName: string;
  adjustments: CustomCarAdjustments;
  active: boolean;
  updatedAt: number;
}

