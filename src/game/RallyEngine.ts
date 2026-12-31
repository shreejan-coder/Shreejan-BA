import * as THREE from 'three';
import { RallyAudio } from './audio';
import { CAR_COLOR_OPTIONS } from './career';
import {
  getEffectiveCarColorId,
  shouldBypassCarColorCustomization,
  tintGlbCarPaint,
} from './carPaint';
import { disposeObject3DResources } from './customCarStore';
import { DEFAULT_CUSTOM_CAR_ADJUSTMENTS } from './customCarTransform';
import {
  sampleStandardGamepad,
  triggerGamepadRumble,
  type GamepadControlsSnapshot,
} from './gamepad';
import { assignBotCarModels, GLB_CAR_SPEC_BY_ID } from './glbCarCatalog';
import { GlbCarLibrary } from './glbCarLoader';
import {
  computeEffectiveExposure,
  getEnvIntensityMultiplier,
  getTargetFrameIntervalMs,
  getWeatherParticleLimit,
  loadGraphicsSettings,
  probeHardwareCapabilities,
  stepAdaptiveLowQuality,
  stepAdaptiveScale,
  type GraphicsSettings,
} from './graphicsSettings';
import {
  computeRenderResolution,
  detectDeviceCapabilities,
  hasRenderResolutionChanged,
  shouldUseMobilePerformanceProfile,
  type AppliedRendererMetrics,
  type MergedTouchInputs,
} from './inputMode';
import { FoliageParticleSystem, getSakuraInfluenceAt } from './foliageParticles';
import {
  probeGpuCapabilities,
  RENDER_BUILD_REV,
  sanitizeGlbCarMetalness,
  type GpuCapabilities,
} from './gpuCapabilities';
import { HdriEnvironmentCache } from './hdriEnvironment';
import { EnhancedParticleSystem } from './particleSystem';
import {
  CinematicPostProcessor,
  computeColorGradeForScene,
  type PostProcessConfig,
} from './postProcessing';
import { SkidDecalRibbonSystem } from './skidDecals';
import { MountainLibrary } from './mountainModels';
import { VegetationLibrary } from './vegetationModels';
import {
  getMultiplayerGridSlot,
  interpolateTelemetrySample,
} from './multiplayerPure';
import type {
  CompactTelemetryPayload,
  PlayerRaceStatus,
  RemoteRacerState,
} from './multiplayerTypes';
import type { InterpolatedVehicleSample } from '../multiplayer/NetworkInterpolation';
import { RemoteVehicleController } from '../multiplayer/RemoteVehicleController';
import type {
  GameModeId,
  PlayerSpawnPoint,
  RoomPlayerSnapshot,
  WeatherModeId,
} from '../multiplayer/types';
import {
  ATTACK_CONSTANTS,
  ATTACK_DEFAULT_ABILITY,
  ATTACK_ITEM_DEFS,
  ATTACK_RULES_VERSION,
  type AttackAbilityId,
  type AttackFormatId,
  type AttackItemId,
} from './attackConfig';
import {
  applyAttackAction,
  applySpeedLossWithFloor,
  computeCombinedSpeedBonusFrac,
  computeIncomingMissileWarning,
  createAttackRunState,
  findValidLockTarget,
  generateItemBoxGroups,
  isWithinVerticalTolerance,
  stepAttackState,
  toCompactAttackSnapshot,
  type AttackActionRequest,
  type AttackBoxGroupDef,
  type AttackCarStateInput,
  type AttackCompactSnapshot,
  type AttackRunState,
} from './attackEngine';
import { AttackVisualsManager } from './attackVisuals';
import type { AttackHudDisplayState } from '../components/MultiplayerHudOverlay';
import {
  createCustomRallyCar,
  createGlbRallyCar,
  createRallyCar,
  disposeRallyCarRig,
  type RallyCarRig,
} from './models';
import {
  buildNitroPickupsForTrack,
  createNitroControllerState,
  NITRO_TIERS,
  stepAsphaltNitro,
  type NitroControllerState,
  type NitroPickup,
} from './nitro';
import {
  createInitialCarState,
  recoverCarToSafeRoad,
  stepCarPhysics,
} from './physics';
import {
  BOT_ROSTER,
  buildFinalRaceStandings,
  computeBotDriverInput,
  computeRaceStandings,
  DIFFICULTY_PROFILES,
  GRID_SLOTS,
  placeCarOnGridSlot,
  resolveCarToCarCollisions,
  type BotDriverProfile,
  type RacerProgressInput,
} from './raceAi';
import { buildShowroomWorld, type BuiltShowroom } from './showroom';
import {
  getNearbyRoadSamples,
  getRegionalWeights,
  getRoadSurfaceY,
} from './terrainHeight';
import {
  evaluateRainRippleEnvelope,
  getRainRippleLimit,
  pickDeterministicWeather,
  pickRandomWeather,
  RANDOM_WEATHER_ROTATE_INTERVAL_SEC,
  resolveWeatherMode,
  type ResolvedWeatherMode,
} from './weatherSystem';
import {
  createMotionBlurSnowRig,
  createVolumetricRoadFogRig,
  setWorldSnowDust,
  type MotionBlurSnowRig,
  type VolumetricRoadFogRig,
} from './weatherShaders';
import {
  createNepalPlateTextures,
  createProceduralTextures,
  type NepalPlateTexturePair,
  type ProceduralTextureSet,
} from './textures';
import {
  yieldToNextPaint,
  type LoadingStageId,
} from './loadingProgress';
import {
  AUTO_CYCLE_DURATION_SEC,
  evaluateTimeLighting,
  getAutoPhaseStartSeconds,
  interpolateTimeLighting,
  MANUAL_TIME_TRANSITION_SEC,
  smoothstep01,
  type EvaluatedTimeLighting,
  type FixedTimeOfDayId,
} from './timeCycle';
import {
  findNearbyStageStart,
  getSampleAtS,
  getSegmentData,
  getTrackData,
  sampleTrackAtWorld,
} from './tracks';
import { RALLY_TUNING } from './tuning';
import type {
  BotDifficulty,
  BotStandingsEntry,
  CameraViewId,
  CarColorId,
  CareerState,
  CarState,
  CustomCarAdjustments,
  EventId,
  GameScreenState,
  GlbCarId,
  GlbCarLoadInfo,
  HudSnapshot,
  InputState,
  LocalWeatherPreview,
  PerfStats,
} from './types';
import { buildHighlandsWorld, type BuiltWorld } from './worldBuilder';

interface CarRenderPose {
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  speed: number;
  yaw: number;
  pitch: number;
  roll: number;
  suspensionOffset: number;
  wheelSpinAngle: number;
  steerAngle: number;
}

interface BotRacer {
  profile: BotDriverProfile;
  car: CarState;
  prevPose: CarRenderPose;
  rig: RallyCarRig | null;
  finishTimeSec: number | null;
  stuckTimer: number;
}

export interface StageFinishPayload {
  runId: string;
  eventId: EventId;
  stageTime: number;
  racePosition: number;
  totalRacers: number;
  standings: BotStandingsEntry[];
  botDifficulty: BotDifficulty;
  playerCarId: GlbCarId;
  playerCarName: string;
}

export type GamepadMenuAction =
  | 'prev_car'
  | 'next_car'
  | 'confirm'
  | 'back'
  | 'nav_up'
  | 'nav_down'
  | 'nav_left'
  | 'nav_right'
  | 'lb'
  | 'rb';

export interface RallyEngineCallbacks {
  onHudUpdate: (hud: HudSnapshot) => void;
  onStageFinished: (payload: StageFinishPayload) => void;
  onMultiplayerFinish?: (payload: StageFinishPayload) => void;
  onLocalTelemetry?: (
    payload: Omit<CompactTelemetryPayload, 'uid' | 'updatedAt'>
  ) => void;
  onMultiplayerTelemetry?: (
    dtSec: number,
    input: {
      car: CarState;
      headlightsOn: boolean;
      driftScore: number;
      drifting: boolean;
      raceStatus: PlayerRaceStatus;
      finishTimeSec: number | null;
      wasRecovery?: boolean;
    },
    forceImmediate?: boolean
  ) => void;
  onMultiplayerHorn?: (active: boolean) => void;
  onMultiplayerHeadlights?: (on: boolean) => void;
  onAttackAction?: (action: AttackActionRequest) => void;
  onAttackSnapshotPublish?: (snapshot: AttackCompactSnapshot) => void;
  onAttackHudUpdate?: (hud: AttackHudDisplayState | null) => void;
  sampleRemotePlayer?: (playerId: string) => InterpolatedVehicleSample | null;
  onScreenChange: (screen: GameScreenState) => void;
  onCameraModeChange?: (mode: CameraViewId) => void;
  onTogglePerf?: () => void;
  onCarModelsStatusChange?: (statuses: GlbCarLoadInfo[]) => void;
  onGamepadMenuAction?: (action: GamepadMenuAction) => void;
  canEscapeResume?: () => boolean;
}

interface RemoteVisualRacer {
  state: RemoteRacerState;
  prevTelemetry: CompactTelemetryPayload | null;
  telemetryChangedAtMs: number;
  rig: RallyCarRig | null;
  nameSprite: THREE.Sprite | null;
  flameGroup: THREE.Group | null;
  flameMat: THREE.ShaderMaterial | null;
  renderedX: number;
  renderedY: number;
  renderedZ: number;
  renderedYaw: number;
  renderedSpeed: number;
  wheelSpinAngle: number;
}

function snapshotCarPose(car: CarState, out?: CarRenderPose): CarRenderPose {
  if (out) {
    out.x = car.x;
    out.y = car.y;
    out.z = car.z;
    out.vx = car.vx;
    out.vz = car.vz;
    out.speed = car.speed;
    out.yaw = car.yaw;
    out.pitch = car.pitch;
    out.roll = car.roll;
    out.suspensionOffset = car.suspensionOffset;
    out.wheelSpinAngle = car.wheelSpinAngle;
    out.steerAngle = car.steerAngle;
    return out;
  }
  return {
    x: car.x,
    y: car.y,
    z: car.z,
    vx: car.vx,
    vz: car.vz,
    speed: car.speed,
    yaw: car.yaw,
    pitch: car.pitch,
    roll: car.roll,
    suspensionOffset: car.suspensionOffset,
    wheelSpinAngle: car.wheelSpinAngle,
    steerAngle: car.steerAngle,
  };
}

function lerpAngle(a: number, b: number, t: number): number {
  let diff = b - a;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

function interpolatePose(
  prev: CarRenderPose,
  curr: CarState,
  alpha: number,
  out: CarRenderPose
): CarRenderPose {
  const t = alpha < 0 ? 0 : alpha > 1 ? 1 : alpha;
  out.x = prev.x + (curr.x - prev.x) * t;
  out.y = prev.y + (curr.y - prev.y) * t;
  out.z = prev.z + (curr.z - prev.z) * t;
  out.vx = prev.vx + (curr.vx - prev.vx) * t;
  out.vz = prev.vz + (curr.vz - prev.vz) * t;
  out.speed = prev.speed + (curr.speed - prev.speed) * t;
  out.yaw = lerpAngle(prev.yaw, curr.yaw, t);
  out.pitch = prev.pitch + (curr.pitch - prev.pitch) * t;
  out.roll = prev.roll + (curr.roll - prev.roll) * t;
  out.suspensionOffset =
    prev.suspensionOffset + (curr.suspensionOffset - prev.suspensionOffset) * t;
  out.wheelSpinAngle =
    prev.wheelSpinAngle + (curr.wheelSpinAngle - prev.wheelSpinAngle) * t;
  out.steerAngle = prev.steerAngle + (curr.steerAngle - prev.steerAngle) * t;
  return out;
}

const _v3A = new THREE.Vector3();
const _v3B = new THREE.Vector3();
const _sunDirV3 = new THREE.Vector3();
const _moonDirV3 = new THREE.Vector3();
const _dummy = new THREE.Object3D();
const _cA = new THREE.Color();
const _cB = new THREE.Color();
const _cC = new THREE.Color();
const _skyTint = new THREE.Color();
const _cRainStreakTint = new THREE.Color(0xdbeeff);
const _cloudDiff = new THREE.Color();
const _cloudEmiss = new THREE.Color();
const _sunCore = new THREE.Color();
const _sunHalo = new THREE.Color();
const _skyTopC = new THREE.Color();
const _skyMidC = new THREE.Color();
const _skyHorizonC = new THREE.Color();

function detectSoftwareGl(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

export class RallyEngine {
  private container: HTMLElement;
  private callbacks: RallyEngineCallbacks;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private textures: ProceduralTextureSet;
  private audio: RallyAudio;

  private isSoftwareGl: boolean;
  private isMobilePerf: boolean;
  private graphicsSettings: GraphicsSettings;
  private postProcessor: CinematicPostProcessor;
  private vegLibrary: VegetationLibrary;
  private mountainLibrary: MountainLibrary;
  private foliageParticles: FoliageParticleSystem;
  private frameId = 0;
  private disposed = false;
  private lastTimestamp = 0;
  private lastRenderTickMs = 0;
  private accumulator = 0;
  private hudTimer = 0;

  private sunLight: THREE.DirectionalLight;
  private rimLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private streetPointLights: THREE.PointLight[] = [];
  private headlightSpot: THREE.SpotLight;
  private headlightFill: THREE.PointLight;
  private headlightConeMesh: THREE.Mesh;
  private headlightConeMat: THREE.MeshBasicMaterial;
  private rainLines: THREE.LineSegments;
  private rainPosAttr: THREE.BufferAttribute;
  private rainMat: THREE.ShaderMaterial;
  private rainOffsets: Float32Array;
  private rainLayerDepths: Float32Array;
  private rainRipples: THREE.InstancedMesh;
  private rainRippleProgressAttr: THREE.InstancedBufferAttribute;
  private rainRippleOpacityAttr: THREE.InstancedBufferAttribute;
  private rainRippleMax = 140;
  private rainRippleData: {
    x: number;
    y: number;
    z: number;
    age: number;
    life: number;
    baseScale: number;
    seed: number;
  }[] = [];
  private rainRippleDummy = new THREE.Object3D();
  private snowStreakRig: MotionBlurSnowRig;
  private volumetricFogRig: VolumetricRoadFogRig;
  private weatherMaxRain = 2600;
  private weatherMaxSnow = 780;
  private weatherOverride: LocalWeatherPreview | null = 'random';
  private resolvedRandomWeather: ResolvedWeatherMode = pickRandomWeather();
  private randomWeatherTimerSec = 0;
  private activeWeatherApplied: ResolvedWeatherMode = 'clear';
  private weatherBlendRain = 0;
  private weatherBlendMist = 0;
  private weatherBlendSnow = 0;
  private _camRightV3 = new THREE.Vector3();
  private _camUpV3 = new THREE.Vector3();
  private _fogColorTmp = new THREE.Color();
  private autoCycleElapsedSec = 0;
  private lastFixedTimePhase: FixedTimeOfDayId = 'morning';
  private timeTransitionFrom: EvaluatedTimeLighting | null = null;
  private timeTransitionElapsedSec = MANUAL_TIME_TRANSITION_SEC;
  private lastObservedTimeKey: CareerState['timeOfDay'] = 'morning';
  private lastSmoothedBaseLighting: EvaluatedTimeLighting | null = null;
  private world: BuiltWorld | null = null;
  private showroom: BuiltShowroom | null = null;
  private plateTextureCache = new Map<string, NepalPlateTexturePair>();
  private carRig: RallyCarRig | null = null;
  private playerTintedMaterials: THREE.Material[] = [];
  private bots: BotRacer[] = [];
  private glbLibrary: GlbCarLibrary;
  private botAssignedModels: (GlbCarId | null)[] = [];
  private botImpactCooldown = 0;
  private activeRunId = `run_${Date.now()}_init`;
  private stageFinishEmitted = false;
  private multiplayerActive = false;
  private multiplayerLocalUid: string | null = null;
  private multiplayerLocalName = 'You';
  private multiplayerLocalSlot = 0;
  private multiplayerDifficulty: BotDifficulty = 'medium';
  private remoteRacers = new Map<string, RemoteVisualRacer>();
  private remoteTelemetryEmitTimer = 0;
  private serverNowOffsetEstimateMs = 0;
  private remoteController!: RemoteVehicleController;
  private mpRoomPlayers: RoomPlayerSnapshot[] = [];
  private mpOverrideTimeOfDay: CareerState['timeOfDay'] | null = null;
  private mpWeather: WeatherModeId = 'random';
  private mpWeatherSeed = '';
  private mpWeatherTimerSec = 0;
  private mpCollisionsEnabled = false;
  private mpSpawnProtectionUntilMs = 0;
  private mpSessionIdActive = false;
  private mpAttackActive = false;
  private mpAttackFormat: AttackFormatId = 'race';
  private mpAttackIsHost = false;
  private mpAttackLocalAbility: AttackAbilityId = ATTACK_DEFAULT_ABILITY;
  private attackVisuals: AttackVisualsManager | null = null;
  private attackRunState: AttackRunState | null = null;
  private attackRemoteSnapshot: AttackCompactSnapshot | null = null;
  private attackBoxGroups: AttackBoxGroupDef[] = [];
  private attackLocalClaimedGroupIds = new Set<string>();
  private attackLocalClaimedBoxIds = new Set<string>();
  private attackSeenEventIds = new Set<string>();
  private attackPrevCarPos = new Map<string, { x: number; y: number; z: number }>();
  private attackActionSeq = 0;
  private attackPublishTimer = 0;
  private attackPublishDirty = false;
  private attackHudTimer = 0;
  private attackClaimCooldownSec = 0;
  private attackWarningBeepCooldownSec = 0;
  private attackNoLockHintUntilMs = 0;
  private attackItemHeldDown = false;
  private attackItemHoldSec = 0;
  private attackDiscardFired = false;
  private attackLastKnownItem: AttackItemId | null = null;
  private localHeadlightsManual: boolean | null = null;
  private driftAccumulatedScore = 0;
  private previewGlbCarId: GlbCarId | null = null;
  private activeCustomCarTemplate: THREE.Group | null = null;
  private activeCustomCarAdj: CustomCarAdjustments = { ...DEFAULT_CUSTOM_CAR_ADJUSTMENTS };
  private previewCustomCarTemplate: THREE.Group | null = null;
  private previewCustomCarAdj: CustomCarAdjustments = { ...DEFAULT_CUSTOM_CAR_ADJUSTMENTS };

  private career: CareerState;
  private currentEventId: EventId;
  private freeRoam = false;
  private nearbyStartEvent: EventId | null = null;
  private track = getTrackData('ridge_road');
  private car: CarState;
  private prevPlayerPose: CarRenderPose;
  private renderPoseTmp: CarRenderPose;
  private botRenderPoseTmp: CarRenderPose;
  private screen: GameScreenState = 'title';
  private countdownTimer = 0;
  private lastBeepSecond = -1;

  private input: InputState = {
    throttle: false,
    brake: false,
    left: false,
    right: false,
    handbrake: false,
    nitro: false,
  };
  private touchInputs: MergedTouchInputs = {
    throttle: false,
    brake: false,
    left: false,
    right: false,
    handbrake: false,
    nitro: false,
    steerAmount: undefined,
  };
  private touchSteeringSensitivity = 1.0;
  private touchNitroPressed = false;
  private activeBrakeInput = false;
  private nitroController: NitroControllerState = createNitroControllerState();
  private nitroPickups: NitroPickup[] = [];
  private nitroPickupMeshes: THREE.Group[] = [];
  private nitroPickupGeo: THREE.BufferGeometry | null = null;
  private nitroPickupRingGeo: THREE.BufferGeometry | null = null;
  private nitroPickupMat: THREE.MeshBasicMaterial | null = null;
  private nitroPickupRingMat: THREE.MeshBasicMaterial | null = null;
  private playerNitroFlames: THREE.Group | null = null;
  private nitroFlameGeo: THREE.BufferGeometry | null = null;
  private nitroFlameMat: THREE.ShaderMaterial | null = null;

  private gamepadConnected = false;
  private prevPadPause = false;
  private prevPadRecover = false;
  private prevPadCameraToggle = false;
  private prevPadBack = false;
  private prevPadPrev = false;
  private prevPadNext = false;
  private prevPadConfirm = false;
  private prevPadNavUp = false;
  private prevPadNavDown = false;
  private prevPadNavLeft = false;
  private prevPadNavRight = false;
  private prevPadLb = false;
  private prevPadRb = false;
  private menuNavHoldDir: 'nav_up' | 'nav_down' | 'nav_left' | 'nav_right' | null = null;
  private menuNavNextRepeatAtMs = 0;
  private lastScreenChangeAtMs = 0;
  private playerStuckTimer = 0;
  private nitroRumbleCooldown = 0;
  private impactRumbleCooldown = 0;

  // Smooth chase / bird / close camera state
  private cameraMode: CameraViewId = 'chase';
  private camPos = new THREE.Vector3();
  private camLook = new THREE.Vector3();
  private camInitialized = false;
  private smoothedCrestHeight = 0;
  private smoothedSlopePitch = 0;
  private titleOrbitAngle = 0;

  // Performance telemetry & adaptive quality
  private smoothedFrameMs = 16.6;
  private frameMsRing = new Float32Array(120);
  private frameMsCursor = 0;
  private frameMsFilled = 0;
  private slowFrameSeconds = 0;
  private fastFrameSeconds = 0;
  private adaptiveQualityScale = 1.0;
  private adaptiveLowTimer = 0;
  private adaptiveHighTimer = 0;
  private adaptiveLowQuality = false;
  private streetLightBestIdx = new Int32Array(5);
  private streetLightBestDist = new Float32Array(5);
  private allRaceCarsTmp: CarState[] = [];
  private perfStats: PerfStats = {
    fps: 60,
    frameTimeMs: 16.6,
    drawCalls: 0,
    loadedChunks: 0,
    triangles: 0,
  };
  private netDiagProvider: (() => import('./types').NetDiagnostics | null) | null = null;

  // Sky-matched HDRI PMREM cache, GPU capability probe, GPU-instanced FBM particles, and skid decals
  private gpuCaps!: GpuCapabilities;
  private contextLost = false;
  private desktopGlOverride = false;
  private diagShaderView: 'final' | 'base' | 'normals' | 'direct' | 'env' | 'shadow' | 'ao' = 'final';
  private diagOrigMaterials = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>();
  private diagTempMaterials: THREE.Material[] = [];
  private hdriEnv: HdriEnvironmentCache;
  private enhancedParticles: EnhancedParticleSystem;
  private skidDecals: SkidDecalRibbonSystem;
  private lastAppliedRenderMetrics: AppliedRendererMetrics | null = null;
  private shadowTexelWorld = 84 / 2048;

  private readonly handleContextLost = (e: Event): void => {
    e.preventDefault();
    this.contextLost = true;
    console.warn('[WebGL] Context lost — pausing frame rendering until restored.');
  };

  private readonly handleContextRestored = (): void => {
    this.contextLost = false;
    console.info('[WebGL] Context restored — rebuilding HDRI and post-processing targets.');
    try {
      this.gpuCaps = probeGpuCapabilities(
        this.renderer.getContext(),
        this.isMobilePerf,
        this.isSoftwareGl,
        this.desktopGlOverride
      );
      this.hdriEnv.rebuild(this.renderer, this.gpuCaps);
      this.postProcessor.rebuild(
        this.scene,
        this.camera,
        this.isSoftwareGl,
        this.gpuCaps
      );
      this.hdriEnv.applyToScene(this.scene, this.lastFixedTimePhase);
      this.applyVehicleMaterialQualityToAllRigs();
      this.renderer.shadowMap.needsUpdate = true;
      const w = this.container.clientWidth || window.innerWidth;
      const h = this.container.clientHeight || window.innerHeight;
      if (w > 0 && h > 0) {
        this.lastAppliedRenderMetrics = null;
        this.applyRendererResolution(w, h);
      }
      this.renderSceneFrame();
    } catch (err) {
      console.error('[WebGL] Restore recovery error:', err);
    }
  };

  private resizeObserver: ResizeObserver;

  constructor(
    container: HTMLElement,
    initialCareer: CareerState,
    callbacks: RallyEngineCallbacks
  ) {
    this.container = container;
    this.callbacks = callbacks;
    this.career = initialCareer;
    this.cameraMode = initialCareer.cameraMode ?? 'chase';
    document.body.dataset.cameraMode = this.cameraMode;
    if (initialCareer.timeOfDay !== 'auto') {
      this.lastFixedTimePhase = initialCareer.timeOfDay;
    }
    this.lastObservedTimeKey = initialCareer.timeOfDay;
    this.lastSmoothedBaseLighting = evaluateTimeLighting(
      initialCareer.timeOfDay,
      this.autoCycleElapsedSec
    );
    this.timeTransitionElapsedSec = MANUAL_TIME_TRANSITION_SEC;
    this.currentEventId = initialCareer.selectedEvent;
    this.track = getTrackData(this.currentEventId);
    this.car = createInitialCarState(this.track);
    this.prevPlayerPose = snapshotCarPose(this.car);
    this.renderPoseTmp = snapshotCarPose(this.car);
    this.botRenderPoseTmp = snapshotCarPose(this.car);
    this.audio = new RallyAudio();
    this.audio.setMuted(initialCareer.muted);
    this.audio.setVolume(initialCareer.effectsVolume);
    this.audio.setCarModel(initialCareer.selectedGlbCar);

    const urlParams =
      typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
    this.desktopGlOverride = urlParams?.get('desktopgl') === '1';
    this.isSoftwareGl = detectSoftwareGl();
    this.isMobilePerf = this.desktopGlOverride
      ? false
      : shouldUseMobilePerformanceProfile(detectDeviceCapabilities());
    const hwReport = probeHardwareCapabilities(this.isSoftwareGl);
    this.graphicsSettings = loadGraphicsSettings(
      this.desktopGlOverride ? { ...hwReport, isMobileViewport: false } : hwReport
    );

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    this.renderer = new THREE.WebGLRenderer({
      antialias:
        !this.isSoftwareGl &&
        (this.desktopGlOverride || this.graphicsSettings.antialias),
      powerPreference: 'high-performance',
      preserveDrawingBuffer: this.isSoftwareGl,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.90;
    this.renderer.domElement.style.display = 'block';
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = this.isSoftwareGl
      ? THREE.PCFShadowMap
      : THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x9ad0f5);
    this.scene.fog = new THREE.FogExp2(0xb8dbf0, 0.00038);

    this.camera = new THREE.PerspectiveCamera(
      RALLY_TUNING.camera.fovBase,
      width / height,
      0.65,
      9600
    );

    this.gpuCaps = probeGpuCapabilities(
      this.renderer.getContext(),
      this.isMobilePerf,
      this.isSoftwareGl,
      this.desktopGlOverride
    );

    this.postProcessor = new CinematicPostProcessor(
      this.renderer,
      this.scene,
      this.camera,
      this.isSoftwareGl,
      this.gpuCaps
    );
    this.applyRendererResolution(width, height);

    this.hdriEnv = new HdriEnvironmentCache(
      this.renderer,
      this.isSoftwareGl || (this.isMobilePerf && this.graphicsSettings.preset === 'low'),
      this.gpuCaps
    );
    this.hdriEnv.applyToScene(this.scene, this.lastFixedTimePhase);
    this.scene.environmentIntensity = this.scene.environment ? 0.48 : 0.0;

    this.textures = createProceduralTextures(
      this.renderer.capabilities.getMaxAnisotropy()
    );

    // Cinematic 3-point atmospheric rig: Hemisphere fill + Key Sun/Moon + Opposite Rim light
    this.hemiLight = new THREE.HemisphereLight(0x8cc8f5, 0x6b583d, 0.94);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xffdca8, 2.3);
    this.sunLight.position.set(152, 46, -54);
    this.sunLight.castShadow = false;
    const maxSafeShadow = this.isSoftwareGl ? 1024 : this.isMobilePerf ? 1024 : 4096;
    const shadowSize = Math.min(maxSafeShadow, this.graphicsSettings.shadowResolution);
    const d = Math.max(16, Math.min(56, this.graphicsSettings.shadowDistance));
    this.shadowTexelWorld = (d * 2) / shadowSize;
    this.sunLight.shadow.mapSize.width = shadowSize;
    this.sunLight.shadow.mapSize.height = shadowSize;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.camera.near = 5;
    this.sunLight.shadow.camera.far = 340;
    this.sunLight.shadow.bias = -0.00024;
    this.sunLight.shadow.normalBias = 0.016;
    this.sunLight.shadow.radius = this.isSoftwareGl
      ? 1.15
      : this.graphicsSettings.shadowQuality === 'ultra'
        ? 2.4
        : this.graphicsSettings.shadowQuality === 'high'
          ? 1.8
          : 1.2;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.rimLight = new THREE.DirectionalLight(0x93c5fd, 0.42);
    this.rimLight.position.set(-110, 48, 80);
    this.scene.add(this.rimLight);

    // Dynamic pooled street-lamp illumination lights that latch onto nearest street lights
    // (kept permanently visible=true and modulated via intensity to avoid shader recompilation)
    const streetLightCount = this.isSoftwareGl || this.isMobilePerf ? 2 : 5;
    for (let i = 0; i < streetLightCount; i++) {
      const pt = new THREE.PointLight(0xffb85c, 0, 50, 1.35);
      this.scene.add(pt);
      this.streetPointLights.push(pt);
    }

    // Player car forward night headlight beam & bumper spill
    this.headlightSpot = new THREE.SpotLight(0xfff4d6, 0, 92, Math.PI * 0.28, 0.56, 1.15);
    this.scene.add(this.headlightSpot);
    this.scene.add(this.headlightSpot.target);

    this.headlightFill = new THREE.PointLight(0xffe8bd, 0, 22, 1.4);
    this.scene.add(this.headlightFill);

    // Feathered additive ground headlight cone decal (works reliably even on mobile & software GL)
    const coneGeo = new THREE.PlaneGeometry(18, 42);
    coneGeo.rotateX(-Math.PI / 2);
    coneGeo.translate(0, 0, -21);
    this.headlightConeMat = new THREE.MeshBasicMaterial({
      map: this.textures.headlightPool,
      color: 0xffebb8,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.headlightConeMesh = new THREE.Mesh(coneGeo, this.headlightConeMat);
    this.headlightConeMesh.visible = false;
    this.headlightConeMesh.renderOrder = 3;
    this.headlightConeMesh.frustumCulled = false;
    this.scene.add(this.headlightConeMesh);

    // Multi-layer near + mid + far-field Rain streaks with velocity motion blur & tapered tail fade
    const rainVerts = new Float32Array(this.weatherMaxRain * 6);
    const rainHeadFlags = new Float32Array(this.weatherMaxRain * 2);
    this.rainOffsets = new Float32Array(this.weatherMaxRain * 3);
    this.rainLayerDepths = new Float32Array(this.weatherMaxRain);
    for (let i = 0; i < this.weatherMaxRain; i++) {
      const frac = i / this.weatherMaxRain;
      // Wide 3-layer coverage so real rain visibly fills the whole road, hillsides & far valley
      const isFar = frac >= 0.70;
      const isMid = frac >= 0.30 && frac < 0.70;
      const spanXZ = isFar ? 320 : isMid ? 176 : 68;
      const spanY = isFar ? 64 : isMid ? 46 : 30;
      this.rainOffsets[i * 3] = (Math.random() - 0.5) * spanXZ;
      this.rainOffsets[i * 3 + 1] = Math.random() * spanY;
      this.rainOffsets[i * 3 + 2] = (Math.random() - 0.5) * spanXZ;
      this.rainLayerDepths[i] = isFar ? 2 : isMid ? 1 : 0;
      rainHeadFlags[i * 2] = 0.0; // tail (soft fade)
      rainHeadFlags[i * 2 + 1] = 1.0; // head (bright)
    }
    const rainGeo = new THREE.BufferGeometry();
    this.rainPosAttr = new THREE.BufferAttribute(rainVerts, 3);
    this.rainPosAttr.setUsage(THREE.DynamicDrawUsage);
    rainGeo.setAttribute('position', this.rainPosAttr);
    rainGeo.setAttribute('aHead', new THREE.BufferAttribute(rainHeadFlags, 1));
    this.rainMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uColor: { value: new THREE.Color(0xd6e8ff) },
        uOpacity: { value: 0.54 },
      },
      vertexShader: /* glsl */ `
        attribute float aHead;
        varying float vHead;
        varying float vDist;
        void main() {
          vHead = aHead;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vDist = -mv.z;
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        uniform float uOpacity;
        varying float vHead;
        varying float vDist;
        void main() {
          // Soft optical motion-blur taper along each streak + gentle distance attenuation
          float taper = smoothstep(0.0, 0.85, vHead);
          float nearFade = smoothstep(1.4, 4.0, vDist);
          float farFade = 1.0 - smoothstep(155.0, 305.0, vDist);
          float alpha = taper * nearFade * farFade * uOpacity;
          if (alpha <= 0.01) discard;
          gl_FragColor = vec4(uColor, alpha);
        }
      `,
    });
    this.rainLines = new THREE.LineSegments(rainGeo, this.rainMat);
    this.rainLines.visible = false;
    this.rainLines.frustumCulled = false;
    this.rainLines.renderOrder = 6;
    this.scene.add(this.rainLines);

    // GPU-instanced raindrop splash ripple rings on road / bridge / ground surfaces
    const rippleGeo = new THREE.PlaneGeometry(1, 1);
    rippleGeo.rotateX(-Math.PI / 2);
    const rippleProgress = new Float32Array(this.rainRippleMax);
    const rippleOpacity = new Float32Array(this.rainRippleMax);
    this.rainRippleProgressAttr = new THREE.InstancedBufferAttribute(rippleProgress, 1);
    this.rainRippleOpacityAttr = new THREE.InstancedBufferAttribute(rippleOpacity, 1);
    this.rainRippleProgressAttr.setUsage(THREE.DynamicDrawUsage);
    this.rainRippleOpacityAttr.setUsage(THREE.DynamicDrawUsage);
    rippleGeo.setAttribute('aProgress', this.rainRippleProgressAttr);
    rippleGeo.setAttribute('aOpacity', this.rainRippleOpacityAttr);
    const rippleMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        attribute float aProgress;
        attribute float aOpacity;
        varying vec2 vUv;
        varying float vProgress;
        varying float vOpacity;
        void main() {
          vUv = uv;
          vProgress = aProgress;
          vOpacity = aOpacity;
          gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec2 vUv;
        varying float vProgress;
        varying float vOpacity;
        void main() {
          vec2 p = (vUv - 0.5) * 2.0;
          float d = length(p);
          if (d > 1.0 || vOpacity <= 0.005) discard;
          float r1 = mix(0.08, 0.88, vProgress);
          float w1 = mix(0.14, 0.08, vProgress);
          float ring1 = smoothstep(w1, 0.0, abs(d - r1));
          float r2 = max(0.0, r1 - 0.25);
          float ring2 = smoothstep(0.08, 0.0, abs(d - r2)) * (1.0 - smoothstep(0.22, 0.88, vProgress)) * 0.55;
          float splashDot = smoothstep(0.22, 0.0, d) * (1.0 - smoothstep(0.0, 0.26, vProgress)) * 0.68;
          float alpha = clamp((ring1 * 0.72 + ring2 + splashDot) * vOpacity, 0.0, 0.72);
          if (alpha <= 0.01) discard;
          gl_FragColor = vec4(0.84, 0.92, 1.0, alpha);
        }
      `,
    });
    this.rainRipples = new THREE.InstancedMesh(rippleGeo, rippleMat, this.rainRippleMax);
    this.rainRipples.visible = false;
    this.rainRipples.frustumCulled = false;
    this.rainRipples.renderOrder = 5;
    for (let i = 0; i < this.rainRippleMax; i++) {
      this.rainRippleData.push({
        x: 0,
        y: -1000,
        z: 0,
        age: Math.random() * 0.65,
        life: 0.42 + Math.random() * 0.34,
        baseScale: 0.42 + Math.random() * 0.46,
        seed: Math.random() * Math.PI * 2,
      });
      this.rainRippleDummy.position.set(0, -1000, 0);
      this.rainRippleDummy.scale.setScalar(0.001);
      this.rainRippleDummy.updateMatrix();
      this.rainRipples.setMatrixAt(i, this.rainRippleDummy.matrix);
    }
    this.rainRipples.instanceMatrix.needsUpdate = true;
    this.scene.add(this.rainRipples);

    // Velocity-stretched motion-blur Snow streak quad rig (soft flakes at rest -> streaking blur at speed)
    this.snowStreakRig = createMotionBlurSnowRig(this.weatherMaxSnow);
    this.scene.add(this.snowStreakRig.mesh);

    // Layered volumetric road & valley fog banks for Fog weather mode
    this.volumetricFogRig = createVolumetricRoadFogRig(this.isMobilePerf ? 20 : 30);
    this.scene.add(this.volumetricFogRig.group);

    // Enhanced GPU-instanced particle system (FBM drift smoke, gravel pebbles, HDR nitro sparks, river mist)
    this.enhancedParticles = new EnhancedParticleSystem(
      this.isSoftwareGl || this.isMobilePerf
    );
    this.enhancedParticles.setQualities(
      this.graphicsSettings.particleQuality,
      this.graphicsSettings.smokeQuality,
      this.graphicsSettings.nitroEffectsQuality
    );
    this.enhancedParticles.setVisible(false);
    this.scene.add(this.enhancedParticles.group);

    // Continuous curved ribbon skid-mark decal system (player + local remote multiplayer vehicles)
    this.skidDecals = new SkidDecalRibbonSystem(this.isMobilePerf ? 360 : 720);
    this.skidDecals.setSegmentLimit(this.graphicsSettings.tireMarkLimit);
    this.skidDecals.setVisible(false);
    this.scene.add(this.skidDecals.mesh);

    // Build connected 6 km x 4 km world & industrial car showroom once
    this.world = buildHighlandsWorld(
      this.textures,
      this.career,
      this.isSoftwareGl,
      this.isMobilePerf || this.graphicsSettings.treeQuality === 'low'
    );
    this.world.chunkManager.setGrassDensityScale(this.graphicsSettings.grassDensity);
    this.world.chunkManager.setRenderDistanceScale(
      this.graphicsSettings.renderDistanceScale
    );
    this.scene.add(this.world.root);
    this.foliageParticles = new FoliageParticleSystem();
    this.foliageParticles.setEffectsQuality(this.graphicsSettings.particleQuality);
    this.foliageParticles.setVisible(this.screen !== 'title');
    this.scene.add(this.foliageParticles.mesh);

    this.vegLibrary = new VegetationLibrary(
      this.world.chunkManager.getWindUniform(),
      this.renderer.capabilities.getMaxAnisotropy(),
      this.world.chunkManager.getSunDirUniform()
    );
    void this.vegLibrary.loadAll((data) => {
      if (!this.disposed) {
        this.world?.chunkManager.setVegetationData(data);
      }
    });
    this.showroom = buildShowroomWorld(
      this.textures,
      this.isSoftwareGl,
      this.renderer.capabilities.getMaxAnisotropy()
    );
    this.scene.add(this.showroom.root);

    this.mountainLibrary = new MountainLibrary();
    void this.mountainLibrary
      .load(this.renderer.capabilities.getMaxAnisotropy())
      .then((asset) => {
        if (this.disposed) return;
        this.world?.setImportedMountainAsset(asset);
        this.showroom?.setImportedMountainAsset(asset);
      })
      .catch((err) => {
        console.error('[Mountains] Failed to load /models/mountain.glb:', err);
      });

    this.glbLibrary = new GlbCarLibrary();
    this.remoteController = new RemoteVehicleController(
      this.scene,
      this.textures,
      this.glbLibrary,
      this.renderer.capabilities.getMaxAnisotropy(),
      this.isMobilePerf
    );
    this.callbacks.onCarModelsStatusChange?.(this.glbLibrary.getStatusList());
    this.reassignBotModels();
    this.rebuildCarMesh();
    this.resetRunState();

    void this.glbLibrary.preloadAll((statuses, updatedId) => {
      if (this.disposed) return;
      this.callbacks.onCarModelsStatusChange?.(statuses);
      if (
        updatedId === this.career.selectedGlbCar ||
        (this.screen === 'title' && updatedId === this.previewGlbCarId)
      ) {
        this.rebuildPlayerCarMeshOnly();
      }
      this.reassignBotModels();
      this.rebuildBotMeshes();
      this.rebuildRemoteMeshesForCarId(updatedId);
      this.remoteController.rebuildForCarId(updatedId);
    });

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.resizeObserver = new ResizeObserver(this.handleResize);
    this.resizeObserver.observe(this.container);
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('orientationchange', this.handleOrientationOrFullscreenResize);
    window.visualViewport?.addEventListener('resize', this.handleResize);
    document.addEventListener('fullscreenchange', this.handleOrientationOrFullscreenResize);
    document.addEventListener('webkitfullscreenchange', this.handleOrientationOrFullscreenResize);
    document.addEventListener('mozfullscreenchange', this.handleOrientationOrFullscreenResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleWindowBlur);
    window.addEventListener('gamepadconnected', this.handleGamepadChange);
    window.addEventListener('gamepaddisconnected', this.handleGamepadChange);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);

    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.handleContextRestored);

    this.lastTimestamp = performance.now();
    this.updateWorkshopShowcaseCamera(0.016);
    this.renderSceneFrame();
    this.updatePerfStats(16.6);
    this.scheduleNextTick();
  }

  private resetTireTracks(): void {
    this.skidDecals?.reset();
    this.enhancedParticles?.reset();
    this.postProcessor?.resetMotionBlur();
  }

  private getBotColor(botIndex: number): CarColorId {
    const others = CAR_COLOR_OPTIONS.filter(
      (c) => c.id !== this.career.selectedColor
    );
    return others[botIndex % others.length].id;
  }

  private getDisplayGlbCarId(): GlbCarId {
    if (this.screen === 'title' && this.previewGlbCarId) {
      return this.previewGlbCarId;
    }
    return this.career.selectedGlbCar;
  }

  private getPlateTextures(plateCode: string): NepalPlateTexturePair {
    let pair = this.plateTextureCache.get(plateCode);
    if (!pair) {
      pair = createNepalPlateTextures(
        plateCode,
        this.renderer.capabilities.getMaxAnisotropy()
      );
      this.plateTextureCache.set(plateCode, pair);
    }
    return pair;
  }

  private createPlayerCarRig(): RallyCarRig {
    if (this.screen === 'title' && this.previewCustomCarTemplate) {
      return createCustomRallyCar(
        this.textures,
        this.previewCustomCarTemplate,
        this.previewCustomCarAdj,
        this.getPlateTextures('B AH 0808')
      );
    }
    if (this.activeCustomCarTemplate) {
      return createCustomRallyCar(
        this.textures,
        this.activeCustomCarTemplate,
        this.activeCustomCarAdj,
        this.getPlateTextures('B AH 0808')
      );
    }
    const displayCarId = this.getDisplayGlbCarId();
    const plateCode = GLB_CAR_SPEC_BY_ID[displayCarId]?.plateCode ?? 'B AA 0101';
    const platePair = this.getPlateTextures(plateCode);
    const glbEntry = this.glbLibrary.getTemplate(displayCarId);
    if (glbEntry) {
      return createGlbRallyCar(
        this.textures,
        glbEntry.template,
        glbEntry.scaledWidthX,
        glbEntry.scaledLengthZ,
        glbEntry.plateAnchors,
        platePair
      );
    }
    // Fallback to existing procedural car while loading or if GLB load failed
    return createRallyCar(
      this.textures,
      this.career.selectedUpgrade,
      getEffectiveCarColorId(this.career.selectedColor, this.isMobilePerf),
      this.career.selectedCarModel,
      platePair
    );
  }

  private createBotCarRig(botIndex: number): RallyCarRig {
    const modelId = this.botAssignedModels[botIndex] ?? null;
    const plateCode = modelId
      ? GLB_CAR_SPEC_BY_ID[modelId]?.plateCode ?? `B BA 100${botIndex + 1}`
      : `B BA 100${botIndex + 1}`;
    const platePair = this.getPlateTextures(plateCode);
    const glbEntry = modelId ? this.glbLibrary.getTemplate(modelId) : null;
    if (glbEntry) {
      return createGlbRallyCar(
        this.textures,
        glbEntry.template,
        glbEntry.scaledWidthX,
        glbEntry.scaledLengthZ,
        glbEntry.plateAnchors,
        platePair
      );
    }
    // Fallback to existing procedural car if GLB model is unavailable
    return createRallyCar(
      this.textures,
      this.career.selectedUpgrade,
      getEffectiveCarColorId(this.getBotColor(botIndex), this.isMobilePerf),
      this.career.selectedCarModel,
      platePair
    );
  }

  private reassignBotModels(): void {
    const loadedIds = this.glbLibrary.getLoadedIds();
    const excludePlayerId =
      !this.activeCustomCarTemplate && !this.previewCustomCarTemplate
        ? this.career.selectedGlbCar
        : null;
    this.botAssignedModels = assignBotCarModels(loadedIds, BOT_ROSTER.length, {
      excludePlayerModelId: excludePlayerId,
    });
  }

  private clearBotMeshes(): void {
    for (const bot of this.bots) {
      if (bot.rig) {
        this.scene.remove(bot.rig.group);
        disposeRallyCarRig(bot.rig);
        bot.rig = null;
      }
    }
  }

  private syncCarDomDataset(): void {
    const shownCarId = this.getDisplayGlbCarId();
    document.body.dataset.playerCarModel = this.activeCustomCarTemplate
      ? 'custom'
      : shownCarId;
    document.body.dataset.playerCarFallback = String(
      !this.activeCustomCarTemplate &&
        !this.previewCustomCarTemplate &&
        !this.glbLibrary.getTemplate(shownCarId)
    );
    document.body.dataset.botCarModels = this.botAssignedModels
      .map((m) => m ?? 'fallback')
      .join(',');
  }

  private rebuildBotMeshes(): void {
    this.clearBotMeshes();
    const visible = !this.freeRoam && !this.multiplayerActive && this.screen !== 'title';
    for (let i = 0; i < this.bots.length; i++) {
      const bot = this.bots[i];
      bot.rig = this.createBotCarRig(i);
      bot.rig.group.visible = visible;
      this.scene.add(bot.rig.group);
    }
    this.syncBotTransforms();
    this.syncCarDomDataset();
  }

  private createRemoteNameSprite(label: string, connected: boolean): THREE.Sprite {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, 256, 64);
      const display = connected ? label.slice(0, 12) : `${label.slice(0, 9)} ···`;
      ctx.font = '700 20px Futura, "Avenir Next", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 4.5;
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.82)';
      ctx.strokeText(display, 128, 22);
      ctx.fillStyle = connected ? '#f8fafc' : '#fecaca';
      ctx.fillText(display, 128, 22);

      ctx.beginPath();
      ctx.moveTo(128 - 9, 36);
      ctx.lineTo(128 + 9, 36);
      ctx.lineTo(128, 49);
      ctx.closePath();
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.78)';
      ctx.stroke();
      ctx.fillStyle = connected ? '#fde047' : '#fca5a5';
      ctx.fill();
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.SpriteMaterial({
      map: tex,
      transparent: true,
      depthTest: true,
      depthWrite: false,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.scale.set(2.35, 0.58, 1);
    sprite.position.set(0, 2.08, 0);
    return sprite;
  }

  private createRemoteCarRig(carId: GlbCarId, slotIndex: number): RallyCarRig {
    const plateCode = GLB_CAR_SPEC_BY_ID[carId]?.plateCode ?? `B MP 0${slotIndex + 1}`;
    const platePair = this.getPlateTextures(plateCode);
    const glbEntry = this.glbLibrary.getTemplate(carId);
    if (glbEntry) {
      return createGlbRallyCar(
        this.textures,
        glbEntry.template,
        glbEntry.scaledWidthX,
        glbEntry.scaledLengthZ,
        glbEntry.plateAnchors,
        platePair
      );
    }
    return createRallyCar(
      this.textures,
      null,
      this.getBotColor(slotIndex),
      this.career.selectedCarModel,
      platePair
    );
  }

  private disposeRemoteVisualEntry(entry: RemoteVisualRacer): void {
    if (entry.rig) {
      this.scene.remove(entry.rig.group);
      entry.rig = null;
    }
    if (entry.nameSprite) {
      entry.nameSprite.material.map?.dispose();
      entry.nameSprite.material.dispose();
      entry.nameSprite = null;
    }
    if (entry.flameMat) {
      entry.flameMat.dispose();
      entry.flameMat = null;
    }
    entry.flameGroup = null;
  }

  private clearRemoteRacers(): void {
    for (const entry of this.remoteRacers.values()) {
      this.disposeRemoteVisualEntry(entry);
    }
    this.remoteRacers.clear();
  }

  private rebuildRemoteMeshesForCarId(carId: GlbCarId): void {
    if (!this.multiplayerActive) return;
    for (const entry of this.remoteRacers.values()) {
      if (entry.state.carId !== carId) continue;
      this.disposeRemoteVisualEntry(entry);
      this.attachRemoteRigAndLabel(entry);
    }
  }

  private attachRemoteRigAndLabel(entry: RemoteVisualRacer): void {
    const rig = this.createRemoteCarRig(entry.state.carId, entry.state.slotIndex);
    const nameSprite = this.createRemoteNameSprite(
      entry.state.displayName,
      entry.state.connected && entry.state.raceStatus !== 'retired'
    );
    rig.group.add(nameSprite);

    if (!this.nitroFlameGeo) {
      // Crossed vertical/horizontal ribbon quads for soft volumetric exhaust plume from any viewing angle
      const g1 = new THREE.PlaneGeometry(0.32, 1.15);
      g1.rotateX(Math.PI / 2);
      g1.translate(0, 0, 0.56);
      const g2 = new THREE.PlaneGeometry(0.32, 1.15);
      g2.rotateX(Math.PI / 2);
      g2.rotateZ(Math.PI / 2);
      g2.translate(0, 0, 0.56);
      const pos = new Float32Array([
        ...(g1.attributes.position.array as Float32Array),
        ...(g2.attributes.position.array as Float32Array),
      ]);
      const uv = new Float32Array([
        ...(g1.attributes.uv.array as Float32Array),
        ...(g2.attributes.uv.array as Float32Array),
      ]);
      const idx1 = Array.from(g1.index!.array);
      const idx2 = Array.from(g2.index!.array).map((i) => i + 4);
      this.nitroFlameGeo = new THREE.BufferGeometry();
      this.nitroFlameGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      this.nitroFlameGeo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      this.nitroFlameGeo.setIndex([...idx1, ...idx2]);
      g1.dispose();
      g2.dispose();
    }
    const flameMat = this.createNitroFlameShaderMaterial(0x00d4ff);
    const flameGroup = new THREE.Group();
    flameGroup.visible = false;
    for (const sideX of [-0.4, 0.4]) {
      const flame = new THREE.Mesh(this.nitroFlameGeo, flameMat);
      flame.position.set(sideX, 0.27, 1.72);
      flame.renderOrder = 6;
      flameGroup.add(flame);
    }
    rig.bodyGroup.add(flameGroup);

    entry.rig = rig;
    entry.nameSprite = nameSprite;
    entry.flameGroup = flameGroup;
    entry.flameMat = flameMat;
    rig.group.visible = this.screen !== 'title';
    this.scene.add(rig.group);
  }

  private createNitroFlameShaderMaterial(colorHex: number): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uColor: { value: new THREE.Color(colorHex) },
        uIntensity: { value: 1.0 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uColor;
        uniform float uIntensity;
        varying vec2 vUv;
        void main() {
          // Lightweight stylized anime exhaust flame (soft glowing core + tapered outer edge)
          float t = clamp(vUv.y, 0.0, 1.0);
          float x = abs(vUv.x - 0.5) * 2.0;
          float width = mix(0.46, 0.07, t);
          float body = smoothstep(width, width * 0.15, x) * smoothstep(0.0, 0.08, t) * (1.0 - t);
          float core = smoothstep(width * 0.45, 0.0, x) * pow(1.0 - t, 1.6);
          float flicker = 0.90 + 0.10 * sin(uTime * 34.0 - t * 10.0);
          vec3 col = mix(uColor, vec3(0.92, 0.98, 1.0), clamp(core * 1.15, 0.0, 1.0));
          gl_FragColor = vec4(col, clamp((body * 0.82 + core * 0.75) * flicker * uIntensity, 0.0, 0.95));
        }
      `,
    });
  }

  private attachNitroFlamesToRig(rig: RallyCarRig): void {
    if (!this.nitroFlameGeo) {
      const g1 = new THREE.PlaneGeometry(0.32, 1.15);
      g1.rotateX(Math.PI / 2);
      g1.translate(0, 0, 0.56);
      const g2 = new THREE.PlaneGeometry(0.32, 1.15);
      g2.rotateX(Math.PI / 2);
      g2.rotateZ(Math.PI / 2);
      g2.translate(0, 0, 0.56);
      const pos = new Float32Array([
        ...(g1.attributes.position.array as Float32Array),
        ...(g2.attributes.position.array as Float32Array),
      ]);
      const uv = new Float32Array([
        ...(g1.attributes.uv.array as Float32Array),
        ...(g2.attributes.uv.array as Float32Array),
      ]);
      const idx1 = Array.from(g1.index!.array);
      const idx2 = Array.from(g2.index!.array).map((i) => i + 4);
      this.nitroFlameGeo = new THREE.BufferGeometry();
      this.nitroFlameGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      this.nitroFlameGeo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      this.nitroFlameGeo.setIndex([...idx1, ...idx2]);
      g1.dispose();
      g2.dispose();
    }
    if (!this.nitroFlameMat) {
      this.nitroFlameMat = this.createNitroFlameShaderMaterial(0x00d4ff);
    }
    const flamesGroup = new THREE.Group();
    flamesGroup.visible = false;
    for (const sideX of [-0.4, 0.4]) {
      const flame = new THREE.Mesh(this.nitroFlameGeo, this.nitroFlameMat);
      flame.position.set(sideX, 0.27, 1.72);
      flame.renderOrder = 6;
      flamesGroup.add(flame);
    }
    rig.bodyGroup.add(flamesGroup);
    this.playerNitroFlames = flamesGroup;
  }

  private rebuildPlayerCarMeshOnly(): void {
    if (this.carRig) {
      this.scene.remove(this.carRig.group);
      disposeRallyCarRig(this.carRig);
      this.carRig = null;
      this.playerNitroFlames = null;
    }
    for (const m of this.playerTintedMaterials) {
      m.dispose();
    }
    this.playerTintedMaterials = [];
    this.carRig = this.createPlayerCarRig();
    if (
      !this.activeCustomCarTemplate &&
      !this.previewCustomCarTemplate &&
      !shouldBypassCarColorCustomization(this.isMobilePerf)
    ) {
      this.playerTintedMaterials = tintGlbCarPaint(
        this.carRig.bodyGroup,
        this.career.selectedColor,
        { isMobile: this.isMobilePerf }
      );
    }
    this.attachNitroFlamesToRig(this.carRig);
    this.applyVehicleMaterialQualityToRig(this.carRig);
    this.scene.add(this.carRig.group);
    this.syncCarTransform();
    this.syncCarDomDataset();
  }

  private applyVehicleMaterialQualityToRig(rig: typeof this.carRig): void {
    if (!rig) return;
    const tier = this.graphicsSettings.vehicleMaterialQuality;
    const rawEnvMult = getEnvIntensityMultiplier(this.graphicsSettings.reflectionQuality);
    const hasEnvMap = Boolean(this.scene.environment) && rawEnvMult > 0.01;
    const envMult = hasEnvMap ? rawEnvMult : 0.0;
    rig.bodyGroup.traverse((obj: THREE.Object3D) => {
      if (!(obj instanceof THREE.Mesh)) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (!(m instanceof THREE.MeshStandardMaterial)) continue;
        // Skip glowing emissive lamps / plates / brake glass
        if (m.emissiveIntensity > 0.35 || rig.brakeLightMats?.includes(m)) continue;
        if (m.userData.baseRoughness === undefined) {
          m.userData.baseRoughness = m.roughness;
          m.userData.baseMetalness = m.metalness;
        }
        const matName = (m.name || '').toLowerCase();
        const isGlassOrChrome =
          matName.includes('glass') ||
          matName.includes('window') ||
          matName.includes('chrome') ||
          matName.includes('mirror');
        const baseR = Number(m.userData.baseRoughness);
        const baseM = Number(m.userData.baseMetalness);
        if (tier === 'standard' || !hasEnvMap) {
          // Ensure cars always show vivid real paint colors even when PMREM/reflections are off or disabled on mobile
          m.roughness = isGlassOrChrome
            ? Math.min(0.42, Math.max(baseR, 0.22))
            : Math.min(0.88, Math.max(baseR, 0.48));
          m.metalness = sanitizeGlbCarMetalness({
            rawMetalness: baseM,
            hasMetalnessMap: Boolean(m.metalnessMap),
            isGlassOrChrome,
            hasEnvMap,
          });
          m.envMapIntensity = hasEnvMap ? 0.28 * envMult : 0.0;
        } else if (tier === 'pbr') {
          m.roughness = baseR;
          m.metalness = sanitizeGlbCarMetalness({
            rawMetalness: baseM,
            hasMetalnessMap: Boolean(m.metalnessMap),
            isGlassOrChrome,
            hasEnvMap: true,
          });
          m.envMapIntensity = 0.85 * envMult;
        } else {
          // High-gloss clearcoat sheen look for painted bodywork without expensive material reallocation
          m.roughness = Math.max(0.12, baseR * 0.55);
          m.metalness = sanitizeGlbCarMetalness({
            rawMetalness: Math.max(baseM, 0.28),
            hasMetalnessMap: Boolean(m.metalnessMap),
            isGlassOrChrome,
            hasEnvMap: true,
          });
          m.envMapIntensity = 1.35 * envMult;
        }
        m.needsUpdate = true;
      }
    });
    const shadowMat = rig.shadowDisc?.material as THREE.MeshBasicMaterial | undefined;
    if (shadowMat) {
      shadowMat.opacity =
        this.graphicsSettings.shadowQuality === 'contact'
          ? 0.96
          : this.graphicsSettings.shadowQuality === 'off'
            ? 0.72
            : 0.88;
    }
  }

  private applyVehicleMaterialQualityToAllRigs(): void {
    this.applyVehicleMaterialQualityToRig(this.carRig);
    for (const bot of this.bots) {
      if (bot.rig) this.applyVehicleMaterialQualityToRig(bot.rig);
    }
    this.remoteController?.applyMaterialQuality((rig) =>
      this.applyVehicleMaterialQualityToRig(rig)
    );
  }

  public setNetDiagnosticsProvider(
    provider: (() => import('./types').NetDiagnostics | null) | null
  ): void {
    this.netDiagProvider = provider;
  }

  private rebuildCarMesh(): void {
    this.rebuildPlayerCarMeshOnly();
    this.rebuildBotMeshes();
  }

  public setPreviewGlbCar(carId: GlbCarId | null): void {
    if (this.previewGlbCarId === carId) return;
    this.previewGlbCarId = carId;
    if (this.screen === 'title') {
      this.rebuildPlayerCarMeshOnly();
    }
  }

  public setPreviewCustomCar(
    model: THREE.Group | null,
    adj: CustomCarAdjustments
  ): void {
    if (
      this.previewCustomCarTemplate &&
      this.previewCustomCarTemplate !== model &&
      this.previewCustomCarTemplate !== this.activeCustomCarTemplate
    ) {
      disposeObject3DResources(this.previewCustomCarTemplate);
    }
    this.previewCustomCarTemplate = model;
    this.previewCustomCarAdj = { ...adj };
    this.rebuildCarMesh();
    this.syncCarTransform();
  }

  public updateCustomCarPreviewAdjustments(adj: CustomCarAdjustments): void {
    const next = { ...adj };
    if (this.previewCustomCarTemplate) {
      this.previewCustomCarAdj = next;
    } else if (this.activeCustomCarTemplate) {
      this.activeCustomCarAdj = next;
    }
    if (this.carRig?.customPivot) {
      this.carRig.customPivot.rotation.y = next.rotationQuarterTurns * (Math.PI / 2);
      this.carRig.customPivot.scale.setScalar(next.scale);
      this.carRig.customPivot.position.y = next.yOffset;
    }
    for (const bot of this.bots) {
      if (bot.rig?.customPivot) {
        bot.rig.customPivot.rotation.y = next.rotationQuarterTurns * (Math.PI / 2);
        bot.rig.customPivot.scale.setScalar(next.scale);
        bot.rig.customPivot.position.y = next.yOffset;
      }
    }
  }

  public applyCustomCar(model: THREE.Group, adj: CustomCarAdjustments): void {
    const prevActive = this.activeCustomCarTemplate;
    const prevPreview = this.previewCustomCarTemplate;
    this.activeCustomCarTemplate = model;
    this.activeCustomCarAdj = { ...adj };
    this.previewCustomCarTemplate = null;

    if (prevPreview && prevPreview !== model && prevPreview !== prevActive) {
      disposeObject3DResources(prevPreview);
    }
    if (prevActive && prevActive !== model) {
      disposeObject3DResources(prevActive);
    }
    this.rebuildCarMesh();
    this.syncCarTransform();
  }

  public clearCustomCar(): void {
    const prevActive = this.activeCustomCarTemplate;
    const prevPreview = this.previewCustomCarTemplate;
    this.activeCustomCarTemplate = null;
    this.previewCustomCarTemplate = null;
    this.activeCustomCarAdj = { ...DEFAULT_CUSTOM_CAR_ADJUSTMENTS };
    this.previewCustomCarAdj = { ...DEFAULT_CUSTOM_CAR_ADJUSTMENTS };
    if (prevPreview) disposeObject3DResources(prevPreview);
    if (prevActive && prevActive !== prevPreview) disposeObject3DResources(prevActive);
    this.rebuildCarMesh();
    this.syncCarTransform();
  }

  public getGraphicsSettings(): GraphicsSettings {
    return { ...this.graphicsSettings };
  }

  public applyGraphicsSettings(next: GraphicsSettings): void {
    this.graphicsSettings = { ...next };
    this.adaptiveQualityScale = 1.0;
    this.adaptiveLowTimer = 0;
    this.adaptiveHighTimer = 0;
    this.adaptiveLowQuality = next.treeQuality === 'low';

    const maxSafeShadow = this.isSoftwareGl ? 1024 : this.isMobilePerf ? 1024 : 4096;
    const shadowSize = Math.min(maxSafeShadow, next.shadowResolution);
    const d = Math.max(16, Math.min(56, next.shadowDistance));
    this.shadowTexelWorld = (d * 2) / shadowSize;
    const useShadows =
      this.screen !== 'title' &&
      next.shadowQuality !== 'off' &&
      next.shadowQuality !== 'contact';
    this.renderer.shadowMap.enabled =
      next.shadowQuality !== 'off' && next.shadowQuality !== 'contact';
    this.sunLight.castShadow = useShadows;
    if (
      this.sunLight.shadow.mapSize.width !== shadowSize ||
      this.sunLight.shadow.mapSize.height !== shadowSize
    ) {
      this.sunLight.shadow.map?.dispose();
      this.sunLight.shadow.map = null;
      this.sunLight.shadow.mapSize.width = shadowSize;
      this.sunLight.shadow.mapSize.height = shadowSize;
    }
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.camera.updateProjectionMatrix();
    this.sunLight.shadow.radius = this.isSoftwareGl
      ? 1.15
      : next.shadowQuality === 'ultra'
        ? 2.4
        : next.shadowQuality === 'high'
          ? 1.8
          : next.shadowQuality === 'medium'
            ? 1.2
            : 1.0;

    if (this.world) {
      this.world.chunkManager.setLowQuality(next.treeQuality === 'low');
      this.world.chunkManager.setGrassDensityScale(next.grassDensity);
      this.world.chunkManager.setRenderDistanceScale(next.renderDistanceScale);
    }
    this.foliageParticles?.setEffectsQuality(next.particleQuality);
    this.enhancedParticles?.setQualities(
      next.particleQuality,
      next.smokeQuality,
      next.nitroEffectsQuality
    );
    this.skidDecals?.setSegmentLimit(next.tireMarkLimit);

    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    if (w > 0 && h > 0) {
      this.lastAppliedRenderMetrics = null;
      this.applyRendererResolution(w, h);
    }

    this.applyVehicleMaterialQualityToRig(this.carRig);

    const lighting = this.getLighting();
    this.updateRegionalAtmosphere(lighting);
    this.updateSunFollow(lighting);
    this.updateDynamicStreetAndHeadlights(this.car, lighting);
    this.renderSceneFrame(lighting);
  }

  public getEffectiveWeather(): ResolvedWeatherMode {
    if (this.multiplayerActive) {
      if (this.mpWeather === 'random') {
        const step = Math.floor(
          this.mpWeatherTimerSec / RANDOM_WEATHER_ROTATE_INTERVAL_SEC
        );
        return pickDeterministicWeather(this.mpWeatherSeed || 'mp_default', step);
      }
      return this.mpWeather;
    }
    return resolveWeatherMode(this.weatherOverride, this.resolvedRandomWeather);
  }

  private snapWeatherBlends(weather: ResolvedWeatherMode): void {
    this.weatherBlendRain = weather === 'rain' ? 1 : 0;
    this.weatherBlendMist = weather === 'mist' ? 1 : 0;
    this.weatherBlendSnow = weather === 'snow' ? 1 : 0;
    setWorldSnowDust(this.weatherBlendSnow);
  }

  public setWeatherOverride(weather: LocalWeatherPreview | null): void {
    this.weatherOverride = weather;
    if (weather === 'random') {
      this.resolvedRandomWeather = pickRandomWeather(this.activeWeatherApplied);
      this.randomWeatherTimerSec = 0;
    }
    const effective = this.getEffectiveWeather();
    this.snapWeatherBlends(effective);
    this.syncWeatherVisuals(effective);
    const lighting = this.getLighting();
    this.updateRegionalAtmosphere(lighting);
    this.updateSunFollow(lighting);
    this.updateDynamicStreetAndHeadlights(this.car, lighting);
  }

  private syncWeatherVisuals(weather: ResolvedWeatherMode): void {
    if (this.activeWeatherApplied === weather) return;
    this.activeWeatherApplied = weather;
    this.world?.setRoadWeatherVisuals(weather);
    const isTitle = this.screen === 'title';
    this.rainLines.visible = !isTitle && weather === 'rain';
    this.rainRipples.visible = !isTitle && weather === 'rain';
    this.snowStreakRig.mesh.visible = !isTitle && weather === 'snow';
    this.volumetricFogRig.group.visible = !isTitle && weather === 'mist';
  }

  private getActiveTimeKey(): CareerState['timeOfDay'] {
    return this.multiplayerActive && this.mpOverrideTimeOfDay
      ? this.mpOverrideTimeOfDay
      : this.career.timeOfDay;
  }

  private beginTimeTransitionIfNeeded(activeTime: CareerState['timeOfDay']): void {
    if (activeTime === this.lastObservedTimeKey) return;
    const prevBase =
      this.lastSmoothedBaseLighting ??
      evaluateTimeLighting(this.lastObservedTimeKey, this.autoCycleElapsedSec);
    this.timeTransitionFrom = prevBase;
    this.timeTransitionElapsedSec = 0;
    this.lastObservedTimeKey = activeTime;
  }

  private getBaseLighting(): EvaluatedTimeLighting {
    const activeTime = this.getActiveTimeKey();
    this.beginTimeTransitionIfNeeded(activeTime);
    const target = evaluateTimeLighting(activeTime, this.autoCycleElapsedSec);
    if (
      this.timeTransitionFrom &&
      this.timeTransitionElapsedSec < MANUAL_TIME_TRANSITION_SEC
    ) {
      const frac = this.timeTransitionElapsedSec / MANUAL_TIME_TRANSITION_SEC;
      const blended = interpolateTimeLighting(this.timeTransitionFrom, target, frac);
      this.lastSmoothedBaseLighting = blended;
      return blended;
    }
    this.timeTransitionFrom = null;
    this.lastSmoothedBaseLighting = target;
    return target;
  }

  private getLighting(): EvaluatedTimeLighting {
    const base = this.getBaseLighting();
    const wRain = this.weatherBlendRain;
    const wMist = this.weatherBlendMist;
    const wSnow = this.weatherBlendSnow;
    if (wRain < 0.002 && wMist < 0.002 && wSnow < 0.002) {
      return base;
    }
    const sunScale =
      1.0 * (1 - wRain * 0.38 - wMist * 0.34 - wSnow * 0.24);
    const expScale = 1.0 - wRain * 0.06 - wMist * 0.03;
    const warmthShift = -0.10 * wRain - 0.05 * wMist - 0.14 * wSnow;
    const fogScale =
      1.0 +
      wRain * 1.15 +
      wSnow * 0.7 +
      wMist * (this.graphicsSettings.fogQuality === 'high' ? 4.2 : 3.4);
    const hemiSky =
      wSnow > 0.01
        ? _cA.setHex(base.hemiSky).lerp(_cB.setHex(0xcfe2f5), wSnow).getHex()
        : wMist > 0.01
          ? _cA.setHex(base.hemiSky).lerp(_cB.setHex(0xd2dbe4), wMist * 0.55).getHex()
          : base.hemiSky;
    return {
      ...base,
      fogDensityScale: base.fogDensityScale * fogScale,
      hemiSky,
      sunIntensity: base.sunIntensity * Math.max(0.45, sunScale),
      exposure: base.exposure * expScale,
      gradeWarmth: base.gradeWarmth + warmthShift,
    };
  }

  public getDiagShaderView(): 'final' | 'base' | 'normals' | 'direct' | 'env' | 'shadow' | 'ao' {
    return this.diagShaderView;
  }

  private restoreDiagMaterials(): void {
    this.diagOrigMaterials.forEach((orig, mesh) => {
      mesh.material = orig;
    });
    this.diagOrigMaterials.clear();
    for (const m of this.diagTempMaterials) {
      m.dispose();
    }
    this.diagTempMaterials = [];
  }

  public setDiagShaderView(view: 'final' | 'base' | 'normals' | 'direct' | 'env' | 'shadow' | 'ao'): void {
    this.restoreDiagMaterials();
    this.diagShaderView = view;
    if (view === 'final') {
      this.renderSceneFrame();
      return;
    }

    const cached = new Map<THREE.Material, THREE.Material>();
    const mapMat = (src: THREE.Material): THREE.Material => {
      const hit = cached.get(src);
      if (hit) return hit;

      const std = src instanceof THREE.MeshStandardMaterial ? src : null;
      const lam = src instanceof THREE.MeshLambertMaterial ? src : null;
      let next: THREE.Material;

      if (view === 'normals') {
        next = new THREE.MeshNormalMaterial({
          side: src.side,
        });
      } else if (view === 'base') {
        const srcMap = std?.map ?? lam?.map ?? (src as THREE.MeshBasicMaterial).map ?? null;
        const srcColor = std?.color ?? lam?.color ?? (src as THREE.MeshBasicMaterial).color;
        next = new THREE.MeshBasicMaterial({
          map: srcMap,
          color: srcColor ? srcColor.clone() : new THREE.Color(0xffffff),
          vertexColors: src.vertexColors,
          side: src.side,
          alphaTest: src.alphaTest,
          transparent: src.transparent,
          opacity: src.opacity,
          toneMapped: false,
        });
      } else if (view === 'direct') {
        const srcMap = std?.map ?? lam?.map ?? null;
        const srcColor = std?.color ?? lam?.color;
        next = new THREE.MeshLambertMaterial({
          map: srcMap,
          color: srcColor ? srcColor.clone() : new THREE.Color(0xffffff),
          vertexColors: src.vertexColors,
          side: src.side,
          alphaTest: src.alphaTest,
          transparent: src.transparent,
          opacity: src.opacity,
        });
      } else if (view === 'shadow') {
        // Pure neutral white receiver reveals crisp shadow map coverage & contact shadows
        next = new THREE.MeshLambertMaterial({
          color: 0xe5e7eb,
          side: src.side,
        });
      } else if (view === 'ao') {
        // Displays material AO map if present, otherwise neutral gray
        next = new THREE.MeshBasicMaterial({
          map: std?.aoMap ?? null,
          color: std?.aoMap ? 0xffffff : 0x9ca3af,
          side: src.side,
          toneMapped: false,
        });
      } else {
        // 'env' view: pure chrome mirror reveals live PMREM cubemap reflections across the scene
        next = new THREE.MeshStandardMaterial({
          color: 0xffffff,
          metalness: 1.0,
          roughness: 0.14,
          envMapIntensity: 1.0,
          side: src.side,
        });
      }

      cached.set(src, next);
      this.diagTempMaterials.push(next);
      return next;
    };

    this.scene.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      if (
        obj.name === 'Dynamic_SkyDome' ||
        obj.name === 'Dynamic_SunGroup' ||
        obj.parent?.name === 'Dynamic_SunGroup' ||
        obj.userData.diagSkip
      ) {
        return;
      }
      if (!this.diagOrigMaterials.has(obj)) {
        this.diagOrigMaterials.set(obj, obj.material);
      }
      obj.material = Array.isArray(obj.material)
        ? obj.material.map(mapMat)
        : mapMat(obj.material);
    });
    this.renderSceneFrame();
  }

  private renderSceneFrame(lighting?: EvaluatedTimeLighting): void {
    const l = lighting ?? this.getLighting();
    const speedFrac = Math.min(1, this.car.speed / RALLY_TUNING.maxForwardSpeed);
    const nitroBoost = this.car.nitroActive ? 0.35 + this.car.nitroStage * 0.16 : 0;
    const motionBlurStrength =
      this.screen === 'playing' && this.graphicsSettings.motionBlur
        ? Math.min(0.85, Math.max(0, (speedFrac - 0.42) * 0.48 + nitroBoost))
        : 0;

    const reg = getRegionalWeights(this.car.x, this.car.z);
    const total = reg.mustang + reg.ridge + reg.rain || 1;
    const weather = this.getEffectiveWeather();
    const grade = computeColorGradeForScene({
      phase: l.activePhaseId,
      mustangWeight: reg.mustang / total,
      rainWeight: reg.rain / total,
      sakuraInfluence: getSakuraInfluenceAt(this.car.x, this.car.z),
      isSnowWeather: weather === 'snow',
      isRainWeather: weather === 'rain',
      baseWarmth: l.gradeWarmth,
      overrideBase: {
        saturation: l.gradeSaturation,
        contrast: l.gradeContrast,
        shadowTint: l.gradeShadowTint,
        highlightTint: l.gradeHighlightTint,
      },
    });

    // Subtle HDR-only selective bloom strictly on Ultra & Cinematic presets (no Bloom UI toggle)
    const preset = this.graphicsSettings.preset;
    const selectiveBloomStrength =
      this.screen !== 'title' && !this.isSoftwareGl
        ? preset === 'cinematic'
          ? 0.28
          : preset === 'ultra'
            ? 0.22
            : 0.0
        : 0.0;

    const cfg: PostProcessConfig = {
      colorGrading: this.graphicsSettings.fogQuality !== 'low',
      vignette: this.graphicsSettings.colorGrading && this.screen !== 'title',
      motionBlur: this.graphicsSettings.motionBlur && motionBlurStrength > 0.01,
      saturation: grade.saturation,
      contrast: grade.contrast,
      warmth: grade.warmth,
      shadowTint: grade.shadowTint,
      highlightTint: grade.highlightTint,
      vignetteIntensity: l.vignetteIntensity,
      motionBlurStrength,
      selectiveBloomStrength,
    };
    this.postProcessor.render(this.scene, this.camera, cfg);
  }

  public setAutoCyclePhaseSeconds(sec: number): void {
    this.autoCycleElapsedSec =
      ((sec % AUTO_CYCLE_DURATION_SEC) + AUTO_CYCLE_DURATION_SEC) %
      AUTO_CYCLE_DURATION_SEC;
    this.timeTransitionFrom = null;
    this.timeTransitionElapsedSec = MANUAL_TIME_TRANSITION_SEC;
    this.lastObservedTimeKey = this.getActiveTimeKey();
    const lighting = this.getLighting();
    this.updateRegionalAtmosphere(lighting);
    this.updateSunFollow(lighting);
    this.updateDynamicStreetAndHeadlights(this.car, lighting);
  }

  private updateRegionalAtmosphere(lighting?: EvaluatedTimeLighting): void {
    const preset = lighting ?? this.getLighting();
    document.body.dataset.timeMode = this.career.timeOfDay;
    document.body.dataset.timePhase = preset.activePhaseId;

    const reg = getRegionalWeights(this.car.x, this.car.z);
    const total = reg.mustang + reg.ridge + reg.rain || 1;
    const wm = reg.mustang / total;
    const wr = reg.ridge / total;
    const wn = reg.rain / total;

    // Combine Time-of-Day cinematic mood with regional Himalayan climate tinting
    _cA.setHex(preset.skyBg);
    _cB.copy(_cA).lerp(_skyTint.setHex(0x889fb5), preset.sunOpacity * 0.42);
    _cC.setHex(preset.skyBg).offsetHSL(0, -0.04, 0.02);

    const sky = this.scene.background as THREE.Color;
    sky.setRGB(
      _cA.r * wr + _cB.r * wn + _cC.r * wm,
      _cA.g * wr + _cB.g * wn + _cC.g * wm,
      _cA.b * wr + _cB.b * wn + _cC.b * wm
    );

    if (this.scene.fog instanceof THREE.FogExp2) {
      _cA.setHex(preset.fogColor);
      _cB.copy(_cA).lerp(_skyTint.setHex(0x90a6b8), preset.sunOpacity * 0.42);
      _cC.copy(_cA).lerp(_skyTint.setHex(0xffe7cf), preset.sunOpacity * 0.14);
      this.scene.fog.color.setRGB(
        _cA.r * wr + _cB.r * wn + _cC.r * wm,
        _cA.g * wr + _cB.g * wn + _cC.g * wm,
        _cA.b * wr + _cB.b * wn + _cC.b * wm
      );
      const baseDensity = 0.0003 * wr + 0.00062 * wn + 0.00033 * wm;
      let targetDensity = baseDensity * preset.fogDensityScale;
      // Rain brings visible atmospheric storm haze & misty mountain smoke across distant hills
      if (this.weatherBlendRain > 0.005) {
        const rainTarget = this.graphicsSettings.fogQuality === 'high' ? 0.0042 : 0.0034;
        targetDensity = Math.max(targetDensity, targetDensity + (rainTarget - targetDensity) * this.weatherBlendRain);
        this.scene.fog.color.lerp(_skyTint.setHex(preset.nightWeight > 0.5 ? 0x151e2e : 0xb4c0cc), this.weatherBlendRain * 0.80);
      }
      // Actual dense Himalayan mountain fog in Fog weather mode (clean white day mist)
      if (this.weatherBlendMist > 0.005) {
        const mistDensity = this.graphicsSettings.fogQuality === 'high' ? 0.0155 : 0.0125;
        targetDensity = targetDensity + (mistDensity - targetDensity) * this.weatherBlendMist;
        const mistColorHex = preset.nightWeight > 0.5 ? 0x1c283d : 0xf4f7fa;
        this.scene.fog.color.lerp(_skyTint.setHex(mistColorHex), this.weatherBlendMist * 0.94);
      }
      // Match snow horizon haze toward crisp white overcast sky
      if (this.weatherBlendSnow > 0.005) {
        const snowDensity = Math.max(targetDensity, 0.0024);
        targetDensity = targetDensity + (snowDensity - targetDensity) * this.weatherBlendSnow;
        const snowColorHex = preset.nightWeight > 0.5 ? 0x18253b : 0xf2f6fa;
        this.scene.fog.color.lerp(_skyTint.setHex(snowColorHex), this.weatherBlendSnow * 0.72);
      }
      this.scene.fog.density = targetDensity;
    }

    const rainDim = 1 - this.weatherBlendRain * 0.26;
    this.sunLight.color.setHex(preset.sunColor);
    const regionalSunScale = 1.0 * wr + 0.8 * wn + 1.04 * wm;
    this.sunLight.intensity = preset.sunIntensity * regionalSunScale * (1 - this.weatherBlendRain * 0.22);

    this.hemiLight.color.setHex(preset.hemiSky);
    this.hemiLight.groundColor.setHex(preset.hemiGround);
    this.hemiLight.intensity = preset.hemiIntensity * rainDim;

    this.rimLight.color.setHex(preset.rimColor);
    this.rimLight.intensity = preset.rimIntensity * (1 - this.weatherBlendRain * 0.22);

    this.renderer.toneMappingExposure =
      computeEffectiveExposure(preset.exposure, this.graphicsSettings.brightness) *
      (1 - this.weatherBlendRain * 0.08);
    // Smooth 12-bin HDRI reflection cycle in Auto mode eliminates abrupt reflection jumps
    const hadEnv = Boolean(this.scene.environment);
    if (this.getActiveTimeKey() === 'auto') {
      this.hdriEnv.applyCycleProgressToScene(this.scene, preset.cycleProgress);
    } else {
      this.hdriEnv.applyToScene(this.scene, preset.activePhaseId);
    }
    const envActive = Boolean(this.scene.environment);
    if (envActive !== hadEnv) {
      this.applyVehicleMaterialQualityToAllRigs();
    }
    // When PMREM is unavailable on mobile/software GPUs, boost hemi & rim fill subtly so
    // vehicles, foliage, walls, and snowy roads stay rich and evenly illuminated without IBL.
    const noEnvLift = envActive ? 1.0 : 1.24;
    this.hemiLight.intensity = preset.hemiIntensity * rainDim * noEnvLift;
    this.rimLight.intensity = preset.rimIntensity * (1 - this.weatherBlendRain * 0.22) * noEnvLift;
    this.scene.environmentIntensity = envActive
      ? preset.envIntensity * getEnvIntensityMultiplier(this.graphicsSettings.reflectionQuality)
      : 0.0;
    this.showroom?.updateAtmosphere(preset);
  }

  private rebuildNitroPickups(): void {
    for (const m of this.nitroPickupMeshes) {
      this.scene.remove(m);
    }
    this.nitroPickupMeshes = [];
    this.nitroPickups = buildNitroPickupsForTrack(this.track);
    if (!this.nitroPickupGeo) {
      this.nitroPickupGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.78, 12);
    }
    if (!this.nitroPickupRingGeo) {
      this.nitroPickupRingGeo = new THREE.TorusGeometry(0.56, 0.06, 8, 20);
      this.nitroPickupRingGeo.rotateX(Math.PI / 2);
    }
    if (!this.nitroPickupMat) {
      this.nitroPickupMat = new THREE.MeshBasicMaterial({ color: 0x00d4ff });
    }
    if (!this.nitroPickupRingMat) {
      this.nitroPickupRingMat = new THREE.MeshBasicMaterial({
        color: 0xfacc15,
        transparent: true,
        opacity: 0.85,
      });
    }

    const showPickups = this.screen !== 'title';
    for (const p of this.nitroPickups) {
      const grp = new THREE.Group();
      const bottle = new THREE.Mesh(this.nitroPickupGeo, this.nitroPickupMat);
      bottle.rotation.z = 0.25;
      grp.add(bottle);
      const ring = new THREE.Mesh(this.nitroPickupRingGeo, this.nitroPickupRingMat);
      ring.position.y = -0.32;
      grp.add(ring);
      grp.position.set(p.x, p.y, p.z);
      grp.visible = showPickups && !p.collected;
      this.scene.add(grp);
      this.nitroPickupMeshes.push(grp);
    }
  }

  private syncSceneModeVisibility(): void {
    const isTitle = this.screen === 'title';
    const allowShadows =
      !isTitle &&
      this.graphicsSettings.shadowQuality !== 'off' &&
      this.graphicsSettings.shadowQuality !== 'contact';
    this.sunLight.castShadow = allowShadows;
    if (this.showroom) {
      this.showroom.root.visible = isTitle;
    }
    if (this.world) {
      this.world.root.visible = !isTitle;
    }
    this.enhancedParticles.setVisible(!isTitle);
    this.skidDecals.setVisible(!isTitle);
    const weather = this.getEffectiveWeather();
    this.rainLines.visible = !isTitle && weather === 'rain';
    this.rainRipples.visible = !isTitle && weather === 'rain';
    this.snowStreakRig.mesh.visible = !isTitle && weather === 'snow';
    this.volumetricFogRig.group.visible = !isTitle && weather === 'mist';
    this.headlightConeMesh.visible = !isTitle && this.headlightConeMat.opacity > 0.01;
    for (let i = 0; i < this.nitroPickupMeshes.length; i++) {
      const p = this.nitroPickups[i];
      this.nitroPickupMeshes[i].visible = !isTitle && Boolean(p && !p.collected);
    }
  }

  private getSkyAnimationOptions(lighting?: EvaluatedTimeLighting) {
    const preset = lighting ?? this.getLighting();
    const reg = getRegionalWeights(this.car.x, this.car.z);
    const total = reg.mustang + reg.ridge + reg.rain || 1;
    const wm = reg.mustang / total;
    const wr = reg.ridge / total;
    const wn = reg.rain / total;

    _cA.setHex(preset.skyDomeTint);
    _cB.copy(_cA).lerp(_cC.setHex(0xa8bdd0), preset.sunOpacity * 0.35);
    _cC.setHex(preset.skyDomeTint);
    _skyTint.setRGB(
      _cA.r * wr + _cB.r * wn + _cC.r * wm,
      _cA.g * wr + _cB.g * wn + _cC.g * wm,
      _cA.b * wr + _cB.b * wn + _cC.b * wm
    );

    _cloudDiff.setHex(preset.cloudDiffuse);
    _cloudEmiss.setHex(preset.cloudEmissive);
    _sunCore.setHex(preset.sunCoreColor);
    _sunHalo.setHex(preset.sunHaloColor);
    _sunDirV3.set(preset.sunDir[0], preset.sunDir[1], preset.sunDir[2]);
    _moonDirV3.set(preset.moonDir[0], preset.moonDir[1], preset.moonDir[2]);
    _skyTopC.setHex(preset.skyTopColor);
    _skyMidC.setHex(preset.skyMidColor);
    _skyHorizonC.setHex(preset.skyHorizonColor);
    if (this.weatherBlendRain > 0.005) {
      // Moody overcast stormy daytime sky with visible dark charcoal / light-black rain clouds (calibrated for linear + 0.70 desktop brightness)
      _skyTopC.lerp(_cA.setHex(preset.nightWeight > 0.5 ? 0x0b101b : 0xa0aebc), 0.86 * this.weatherBlendRain);
      _skyMidC.lerp(_cA.setHex(preset.nightWeight > 0.5 ? 0x121928 : 0xb0bcc9), 0.86 * this.weatherBlendRain);
      _skyHorizonC.lerp(_cA.setHex(preset.nightWeight > 0.5 ? 0x172030 : 0xc0cbd6), 0.88 * this.weatherBlendRain);
      _cloudDiff.lerp(_cA.setHex(preset.nightWeight > 0.5 ? 0x1c222b : 0x7d8590), 0.92 * this.weatherBlendRain);
      _cloudEmiss.lerp(_cA.setHex(preset.nightWeight > 0.5 ? 0x10141b : 0x68707a), 0.90 * this.weatherBlendRain);
    }
    if (this.weatherBlendMist > 0.005) {
      // Clean white foggy sky (stays dark moody blue at night)
      const mTop = preset.nightWeight > 0.5 ? 0x162133 : 0xf0f4f8;
      const mMid = preset.nightWeight > 0.5 ? 0x1c283d : 0xf4f7fa;
      const mHor = preset.nightWeight > 0.5 ? 0x1c283d : 0xf6f8fb;
      _skyTopC.lerp(_cA.setHex(mTop), 0.95 * this.weatherBlendMist);
      _skyMidC.lerp(_cA.setHex(mMid), 0.97 * this.weatherBlendMist);
      _skyHorizonC.lerp(_cA.setHex(mHor), 0.98 * this.weatherBlendMist);
      _cloudDiff.lerp(_cA.setHex(mHor), 0.94 * this.weatherBlendMist);
    }
    if (this.weatherBlendSnow > 0.005) {
      // Clean bright white snowy overcast sky (stays cool dark blue at night)
      const sTop = preset.nightWeight > 0.5 ? 0x162238 : 0xedf2f7;
      const sMid = preset.nightWeight > 0.5 ? 0x1e2b42 : 0xf4f7fb;
      const sHor = preset.nightWeight > 0.5 ? 0x25344d : 0xf8fafd;
      _skyTopC.lerp(_cA.setHex(sTop), 0.92 * this.weatherBlendSnow);
      _skyMidC.lerp(_cA.setHex(sMid), 0.95 * this.weatherBlendSnow);
      _skyHorizonC.lerp(_cA.setHex(sHor), 0.96 * this.weatherBlendSnow);
      _cloudDiff.lerp(_cA.setHex(sHor), 0.92 * this.weatherBlendSnow);
    }

    const overcastFade =
      1 - Math.min(1, this.weatherBlendRain * 0.92 + this.weatherBlendMist * 0.94 + this.weatherBlendSnow * 0.82);
    const rainCloudTarget = Math.min(0.92, preset.cloudOpacity + 0.34);
    let finalCloudOpacity =
      preset.cloudOpacity + (rainCloudTarget - preset.cloudOpacity) * this.weatherBlendRain;
    finalCloudOpacity *= 1 - this.weatherBlendMist * 0.84;
    finalCloudOpacity = Math.max(0, Math.min(0.99, finalCloudOpacity));
    // Lower cloud threshold in rain so many dark clouds fill the sky while keeping stormy sky gaps
    const cloudCoverage = 0.46 - this.weatherBlendRain * 0.16;
    return {
      skyTintColor: _skyTint,
      cloudDiffuseColor: _cloudDiff,
      cloudEmissiveColor: _cloudEmiss,
      cloudEmissiveIntensity: preset.cloudEmissiveIntensity * (1 - this.weatherBlendRain * 0.78),
      sunDirection: _sunDirV3,
      sunCoreColor: _sunCore,
      sunHaloColor: _sunHalo,
      sunHaloOpacity: preset.sunHaloOpacity * overcastFade,
      sunOpacity: preset.sunOpacity * overcastFade,
      moonDirection: _moonDirV3,
      moonOpacity: preset.moonOpacity * (1 - this.weatherBlendMist * 0.85),
      starOpacity: preset.starOpacity * (1 - Math.min(1, this.weatherBlendRain * 0.92 + this.weatherBlendMist * 0.96 + this.weatherBlendSnow * 0.85)),
      streetLightLevel: preset.streetLightLevel,
      skyTopColor: _skyTopC,
      skyMidColor: _skyMidC,
      skyHorizonColor: _skyHorizonC,
      sunGlow: (0.35 + preset.sunHaloOpacity * 0.7) * overcastFade,
      sunRays:
        preset.sunRays * Math.max(0, 1 - this.weatherBlendRain - this.weatherBlendSnow - this.weatherBlendMist),
      cloudOpacity: finalCloudOpacity,
      cloudCoverage,
      cloudQuality: this.isSoftwareGl
        ? 0.0
        : this.graphicsSettings.preset === 'ultra' ||
            this.graphicsSettings.preset === 'cinematic'
          ? 3.0
          : this.graphicsSettings.preset === 'high'
            ? 2.0
            : 1.0,
      fogCover: Math.max(this.weatherBlendMist, this.weatherBlendRain * 0.88, this.weatherBlendSnow * 0.25),
    };
  }

  private initBotsOnGrid(baseSOffset = 0): void {
    if (this.bots.length !== BOT_ROSTER.length) {
      this.clearBotMeshes();
      this.bots = BOT_ROSTER.map((profile, idx) => {
        const initCar = createInitialCarState(this.track);
        return {
          profile,
          car: initCar,
          prevPose: snapshotCarPose(initCar),
          rig: this.createBotCarRig(idx),
          finishTimeSec: null,
          stuckTimer: 0,
        };
      });
      for (const bot of this.bots) {
        if (bot.rig) this.scene.add(bot.rig.group);
      }
    }

    const showBots = !this.freeRoam && this.screen !== 'title';
    for (let i = 0; i < this.bots.length; i++) {
      const bot = this.bots[i];
      const slot = GRID_SLOTS.bots[i];
      bot.car = placeCarOnGridSlot(
        createInitialCarState(this.track),
        this.track,
        { s: slot.s + baseSOffset, lateralOffset: slot.lateralOffset }
      );
      snapshotCarPose(bot.car, bot.prevPose);
      bot.finishTimeSec = null;
      bot.stuckTimer = 0;
      if (bot.rig) {
        bot.rig.group.visible = showBots;
      }
    }
  }

  private createRunId(): string {
    return `run_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  }

  private resetRunState(): void {
    this.activeRunId = this.createRunId();
    this.stageFinishEmitted = false;
    this.track = getSegmentData(this.currentEventId);
    this.car = createInitialCarState(this.track);
    if (!this.freeRoam && this.screen !== 'title') {
      if (this.multiplayerActive) {
        placeCarOnGridSlot(
          this.car,
          this.track,
          getMultiplayerGridSlot(this.multiplayerLocalSlot)
        );
      } else {
        placeCarOnGridSlot(this.car, this.track, GRID_SLOTS.player);
      }
    }
    snapshotCarPose(this.car, this.prevPlayerPose);
    this.accumulator = 0;
    this.smoothedCrestHeight = 0;
    this.smoothedSlopePitch = 0;
    if (!this.multiplayerActive) {
      this.reassignBotModels();
      this.initBotsOnGrid(0);
      this.rebuildBotMeshes();
    } else {
      this.clearBotMeshes();
      this.bots = [];
    }
    this.botImpactCooldown = 0;
    this.playerStuckTimer = 0;
    this.nitroRumbleCooldown = 0;
    this.impactRumbleCooldown = 0;
    this.remoteTelemetryEmitTimer = 0;
    this.nitroController = createNitroControllerState();
    this.rebuildNitroPickups();
    this.nearbyStartEvent =
      this.freeRoam && !this.multiplayerActive
        ? findNearbyStageStart(this.car.x, this.car.z)
        : null;
    this.resetTireTracks();
    this.syncSceneModeVisibility();
    this.world?.setActiveStageGates(this.freeRoam ? null : this.currentEventId);
    if (this.screen !== 'title') {
      this.world?.chunkManager.warmUp(this.car.x, this.car.z);
    }
    const lighting = this.getLighting();
    this.updateRegionalAtmosphere(lighting);
    this.camInitialized = false;
    this.syncCarTransform();
    this.syncBotTransforms();
    this.snapCameraImmediate();
    this.updateSunFollow(lighting);
    this.updateDynamicStreetAndHeadlights(this.car, lighting);
    this.emitHud();
  }

  private snapCameraImmediate(): void {
    if (this.screen === 'title') {
      this.camInitialized = false;
      this.updateWorkshopShowcaseCamera(0.016);
      return;
    }
    const camCfg = RALLY_TUNING.cameraPresets[this.cameraMode];
    const fwdX = -Math.sin(this.car.yaw);
    const fwdZ = -Math.cos(this.car.yaw);
    this.camPos.set(
      this.car.x - fwdX * camCfg.distance,
      this.car.y + camCfg.height,
      this.car.z - fwdZ * camCfg.distance
    );
    this.camLook.set(
      this.car.x + fwdX * camCfg.lookAheadDist,
      this.car.y + camCfg.lookHeightOffset,
      this.car.z + fwdZ * camCfg.lookAheadDist
    );
    this.camInitialized = true;
  }

  public updateCareer(career: CareerState): void {
    const upgradeChanged = career.selectedUpgrade !== this.career.selectedUpgrade;
    const colorChanged =
      !shouldBypassCarColorCustomization(this.isMobilePerf) &&
      career.selectedColor !== this.career.selectedColor;
    const modelChanged = career.selectedCarModel !== this.career.selectedCarModel;
    const glbCarChanged = career.selectedGlbCar !== this.career.selectedGlbCar;
    const timeChanged = career.timeOfDay !== this.career.timeOfDay;
    const prevTime = this.career.timeOfDay;
    const workshopPropsChanged =
      upgradeChanged ||
      career.unlockedUpgrades.length !== this.career.unlockedUpgrades.length ||
      career.completedEvents.length !== this.career.completedEvents.length;
    const eventChanged = career.selectedEvent !== this.currentEventId;

    this.career = career;
    if (career.cameraMode && career.cameraMode !== this.cameraMode) {
      this.cameraMode = career.cameraMode;
      document.body.dataset.cameraMode = this.cameraMode;
    }
    if (career.timeOfDay === 'auto' && prevTime !== 'auto') {
      this.autoCycleElapsedSec = getAutoPhaseStartSeconds(this.lastFixedTimePhase);
    } else if (career.timeOfDay !== 'auto') {
      this.lastFixedTimePhase = career.timeOfDay;
    }

    this.currentEventId = career.selectedEvent;
    this.audio.setMuted(career.muted);
    this.audio.setVolume(career.effectsVolume);
    this.audio.setCarModel(career.selectedGlbCar);

    if (upgradeChanged || colorChanged || modelChanged || glbCarChanged) {
      if (glbCarChanged) {
        this.reassignBotModels();
      }
      this.rebuildCarMesh();
    }
    if (this.world && workshopPropsChanged) {
      this.world.chunkManager.setCareer(career);
      this.world.chunkManager.clearAll();
      this.world.chunkManager.warmUp(this.car.x, this.car.z);
    }
    if (timeChanged) {
      this.beginTimeTransitionIfNeeded(this.getActiveTimeKey());
      const lighting = this.getLighting();
      this.updateRegionalAtmosphere(lighting);
      this.updateSunFollow(lighting);
      this.updateDynamicStreetAndHeadlights(this.car, lighting);
    }
    if (eventChanged && this.screen === 'title') {
      this.resetRunState();
    }
  }

  public selectEvent(eventId: EventId): void {
    if (eventId === this.currentEventId && !this.freeRoam) return;
    this.currentEventId = eventId;
    this.freeRoam = false;
    this.resetRunState();
  }

  public startStage(eventId?: EventId, skipCountdown = false): void {
    this.teardownAttackSession();
    this.multiplayerActive = false;
    this.mpSessionIdActive = false;
    this.mpOverrideTimeOfDay = null;
    this.mpWeather = 'clear';
    this.localHeadlightsManual = null;
    this.remoteController.clear();
    this.clearRemoteRacers();
    if (eventId) {
      this.currentEventId = eventId;
    }
    this.freeRoam = false;
    this.screen = 'playing';
    if (this.weatherOverride === 'random') {
      this.resolvedRandomWeather = pickRandomWeather(this.resolvedRandomWeather);
      this.randomWeatherTimerSec = 0;
      this.syncWeatherVisuals(this.getEffectiveWeather());
    }
    this.previewGlbCarId = null;
    if (this.previewCustomCarTemplate) {
      if (this.previewCustomCarTemplate !== this.activeCustomCarTemplate) {
        disposeObject3DResources(this.previewCustomCarTemplate);
      }
      this.previewCustomCarTemplate = null;
    }
    this.rebuildPlayerCarMeshOnly();
    this.resetRunState();
    this.audio.unlock();
    this.clearInputs();
    this.countdownTimer = skipCountdown ? 0 : 3.0;
    this.lastBeepSecond = skipCountdown ? 0 : 4;
    this.lastScreenChangeAtMs = performance.now();
    document.body.dataset.state = 'playing';
    this.callbacks.onScreenChange('playing');
    this.emitHud();
  }

  public startFreeRoam(startEventId?: EventId): void {
    this.teardownAttackSession();
    this.multiplayerActive = false;
    this.mpSessionIdActive = false;
    this.mpOverrideTimeOfDay = null;
    this.mpWeather = 'clear';
    this.localHeadlightsManual = null;
    this.remoteController.clear();
    this.clearRemoteRacers();
    if (startEventId) {
      this.currentEventId = startEventId;
    }
    this.freeRoam = true;
    this.screen = 'playing';
    if (this.weatherOverride === 'random') {
      this.resolvedRandomWeather = pickRandomWeather(this.resolvedRandomWeather);
      this.randomWeatherTimerSec = 0;
      this.syncWeatherVisuals(this.getEffectiveWeather());
    }
    this.previewGlbCarId = null;
    if (this.previewCustomCarTemplate) {
      if (this.previewCustomCarTemplate !== this.activeCustomCarTemplate) {
        disposeObject3DResources(this.previewCustomCarTemplate);
      }
      this.previewCustomCarTemplate = null;
    }
    this.rebuildPlayerCarMeshOnly();
    this.resetRunState();
    this.audio.unlock();
    this.clearInputs();
    this.countdownTimer = 0;
    this.lastBeepSecond = 0;
    this.lastScreenChangeAtMs = performance.now();
    document.body.dataset.state = 'playing';
    this.callbacks.onScreenChange('playing');
    this.emitHud();
  }

  public startOnlineMultiplayerSession(params: {
    runId: string;
    gameMode: GameModeId;
    attackFormat?: AttackFormatId;
    isHost?: boolean;
    localAbility?: AttackAbilityId;
    mapId: EventId;
    timeOfDay: CareerState['timeOfDay'];
    weather: WeatherModeId;
    collisionsEnabled: boolean;
    spawnProtectionUntilMs: number;
    localPlayerId: string;
    localDisplayName: string;
    localSlotIndex: number;
    localSpawn: PlayerSpawnPoint;
    players: RoomPlayerSnapshot[];
    spawns: Record<string, PlayerSpawnPoint>;
    countdownRemainingSec: number;
  }): void {
    this.teardownAttackSession();
    this.multiplayerActive = true;
    this.mpSessionIdActive = true;
    this.freeRoam =
      params.gameMode === 'free_roam' ||
      (params.gameMode === 'attack' && params.attackFormat === 'free_roam');
    this.multiplayerLocalUid = params.localPlayerId;
    this.multiplayerLocalName = params.localDisplayName || 'Driver';
    this.multiplayerLocalSlot = params.localSlotIndex;
    this.multiplayerDifficulty = 'medium';
    this.mpOverrideTimeOfDay = params.timeOfDay;
    this.mpWeather = params.weather;
    this.mpWeatherSeed = params.runId || params.mapId;
    this.mpWeatherTimerSec = 0;
    this.snapWeatherBlends(this.getEffectiveWeather());
    this.syncWeatherVisuals(this.getEffectiveWeather());
    this.mpCollisionsEnabled =
      params.gameMode === 'attack' ? false : params.collisionsEnabled;
    this.mpSpawnProtectionUntilMs = params.spawnProtectionUntilMs;
    this.mpRoomPlayers = params.players;
    this.localHeadlightsManual = null;
    this.driftAccumulatedScore = 0;
    this.currentEventId = params.mapId;

    this.clearRemoteRacers();
    this.remoteController.clear();
    this.screen = 'playing';
    this.previewGlbCarId = null;
    if (this.previewCustomCarTemplate) {
      if (this.previewCustomCarTemplate !== this.activeCustomCarTemplate) {
        disposeObject3DResources(this.previewCustomCarTemplate);
      }
      this.previewCustomCarTemplate = null;
    }
    this.rebuildPlayerCarMeshOnly();
    this.resetRunState();
    this.activeRunId = params.runId;

    // Position player accurately on their assigned non-overlapping road spawn
    this.car.x = params.localSpawn.x;
    this.car.y = params.localSpawn.y;
    this.car.z = params.localSpawn.z;
    this.car.yaw = params.localSpawn.yaw;
    this.car.vx = 0;
    this.car.vy = 0;
    this.car.vz = 0;
    this.car.speed = 0;
    this.car.currentS = params.localSpawn.s;
    this.car.safeS = params.localSpawn.s;
    this.car.safeX = params.localSpawn.x;
    this.car.safeY = params.localSpawn.y;
    this.car.safeZ = params.localSpawn.z;
    this.car.safeYaw = params.localSpawn.yaw;
    this.car.safeSegmentId = params.localSpawn.segmentId;
    snapshotCarPose(this.car, this.prevPlayerPose);
    this.world?.chunkManager.warmUp(this.car.x, this.car.z);
    this.camInitialized = false;
    this.syncCarTransform();
    this.snapCameraImmediate();

    this.remoteController.syncRoster(
      params.players,
      params.localPlayerId,
      params.spawns
    );

    this.audio.unlock();
    this.clearInputs();
    this.countdownTimer =
      this.freeRoam
        ? 0
        : Math.max(0, params.countdownRemainingSec);
    this.lastBeepSecond = this.countdownTimer > 0 ? Math.ceil(this.countdownTimer) + 1 : 0;

    if (params.gameMode === 'attack') {
      this.configureAttackSession({
        runId: params.runId,
        mapId: params.mapId,
        format: params.attackFormat ?? 'race',
        isHost: Boolean(params.isHost),
        localAbility: params.localAbility ?? ATTACK_DEFAULT_ABILITY,
        players: params.players,
      });
    }

    this.lastScreenChangeAtMs = performance.now();
    document.body.dataset.state = 'playing';
    this.callbacks.onScreenChange('playing');

    this.callbacks.onMultiplayerTelemetry?.(
      0,
      {
        car: this.car,
        headlightsOn: this.isHeadlightsActive(),
        driftScore: 0,
        drifting: false,
        raceStatus: this.countdownTimer > 0 ? 'grid' : 'racing',
        finishTimeSec: null,
        wasRecovery: true,
      },
      true
    );
    this.emitHud();
  }

  public syncOnlineRoster(
    players: RoomPlayerSnapshot[],
    spawns: Record<string, PlayerSpawnPoint>
  ): void {
    if (!this.mpSessionIdActive) return;
    this.mpRoomPlayers = players;
    this.remoteController.syncRoster(
      players,
      this.multiplayerLocalUid,
      spawns
    );
  }

  public handleRemoteHorn(playerId: string, active: boolean): void {
    if (!this.mpSessionIdActive) return;
    this.remoteController.triggerHorn(playerId, active);
    if (active) {
      const rem = this.remoteController
        .getRemotePositions()
        .find((r) => r.playerId === playerId);
      const dist = rem
        ? Math.hypot(rem.x - this.car.x, rem.z - this.car.z)
        : 0;
      if (dist < 140) {
        this.audio.playHorn(true);
      }
    }
  }

  public handleRemoteHeadlights(playerId: string, on: boolean): void {
    if (!this.mpSessionIdActive) return;
    this.remoteController.setHeadlights(playerId, on);
  }

  public toggleHeadlights(): boolean {
    const next = !this.isHeadlightsActive();
    this.localHeadlightsManual = next;
    this.callbacks.onMultiplayerHeadlights?.(next);
    this.emitHud();
    return next;
  }

  public triggerHorn(): void {
    this.audio.unlock();
    this.audio.playHorn(false);
    this.callbacks.onMultiplayerHorn?.(true);
  }

  private isHeadlightsActive(lighting?: EvaluatedTimeLighting): boolean {
    if (this.localHeadlightsManual !== null) {
      return this.localHeadlightsManual;
    }
    const preset = lighting ?? this.getLighting();
    return preset.headlightLevel > 0.05;
  }

  private configureAttackSession(params: {
    runId: string;
    mapId: EventId;
    format: AttackFormatId;
    isHost: boolean;
    localAbility: AttackAbilityId;
    players: RoomPlayerSnapshot[];
  }): void {
    this.mpAttackActive = true;
    this.mpAttackFormat = params.format;
    this.mpAttackIsHost = params.isHost;
    this.mpAttackLocalAbility = params.localAbility;
    this.attackLocalClaimedGroupIds.clear();
    this.attackLocalClaimedBoxIds.clear();
    this.attackSeenEventIds.clear();
    this.attackPrevCarPos.clear();
    this.attackRemoteSnapshot = null;
    this.attackPublishTimer = 0;
    this.attackPublishDirty = false;
    this.attackHudTimer = 0;
    this.attackClaimCooldownSec = 0;
    this.attackWarningBeepCooldownSec = 0;
    this.attackNoLockHintUntilMs = 0;
    this.attackItemHeldDown = false;
    this.attackItemHoldSec = 0;
    this.attackDiscardFired = false;
    this.attackLastKnownItem = null;

    this.attackBoxGroups = generateItemBoxGroups(
      this.track,
      params.mapId,
      ATTACK_RULES_VERSION
    );
    this.attackVisuals = new AttackVisualsManager(this.scene);
    this.attackVisuals.setBoxGroups(this.attackBoxGroups);

    if (params.isHost) {
      const abilities: Record<string, AttackAbilityId> = {};
      for (const p of params.players) {
        abilities[p.playerId] = p.selectedAbility ?? ATTACK_DEFAULT_ABILITY;
      }
      if (this.multiplayerLocalUid) {
        abilities[this.multiplayerLocalUid] = params.localAbility;
      }
      this.attackRunState = createAttackRunState({
        runId: params.runId,
        mapId: params.mapId,
        format: params.format,
        track: this.track,
        isLoop: Boolean(this.track.isLoop),
        playerAbilities: abilities,
      });
      const initialSnap = toCompactAttackSnapshot(this.attackRunState);
      this.attackRemoteSnapshot = initialSnap;
      this.callbacks.onAttackSnapshotPublish?.(initialSnap);
    } else {
      this.attackRunState = null;
    }
    this.emitAttackHud(true);
  }

  private teardownAttackSession(): void {
    const wasActive = this.mpAttackActive || this.attackVisuals !== null;
    this.mpAttackActive = false;
    this.mpAttackIsHost = false;
    this.attackRunState = null;
    this.attackRemoteSnapshot = null;
    this.attackBoxGroups = [];
    this.attackLocalClaimedGroupIds.clear();
    this.attackLocalClaimedBoxIds.clear();
    this.attackSeenEventIds.clear();
    this.attackPrevCarPos.clear();
    this.attackItemHeldDown = false;
    this.attackItemHoldSec = 0;
    this.attackDiscardFired = false;
    this.attackLastKnownItem = null;
    this.attackNoLockHintUntilMs = 0;
    if (this.attackVisuals) {
      this.attackVisuals.dispose();
      this.attackVisuals = null;
    }
    if (wasActive) {
      this.callbacks.onAttackHudUpdate?.(null);
    }
  }

  public setAttackIsHost(isHost: boolean): void {
    if (!this.mpAttackActive) return;
    if (this.mpAttackIsHost === isHost) return;
    this.mpAttackIsHost = isHost;
    if (isHost && !this.attackRunState && this.activeRunId) {
      const abilities: Record<string, AttackAbilityId> = {};
      for (const p of this.mpRoomPlayers) {
        abilities[p.playerId] = p.selectedAbility ?? ATTACK_DEFAULT_ABILITY;
      }
      if (this.multiplayerLocalUid) {
        abilities[this.multiplayerLocalUid] = this.mpAttackLocalAbility;
      }
      this.attackRunState = createAttackRunState({
        runId: this.activeRunId,
        mapId: this.currentEventId,
        format: this.mpAttackFormat,
        track: this.track,
        isLoop: Boolean(this.track.isLoop),
        playerAbilities: abilities,
      });
      this.attackPublishDirty = true;
    }
  }

  public ingestAttackAction(action: AttackActionRequest): void {
    if (!this.mpAttackActive || !this.mpAttackIsHost || !this.attackRunState) return;
    const cars = this.collectAttackCars();
    const res = applyAttackAction(this.attackRunState, action, cars);
    if (res.ok) {
      this.attackPublishDirty = true;
      if (action.playerId === this.multiplayerLocalUid) {
        if (res.itemGranted) {
          this.audio.playAttackPickup();
        } else if (res.itemUsed || res.abilityUsed) {
          this.audio.playAttackUseItem();
        } else if (action.kind === 'discard_item') {
          this.audio.playAttackDiscard();
        }
      }
      this.emitAttackHud(true);
    } else if (action.playerId === this.multiplayerLocalUid && res.reason === 'no_lock') {
      this.attackNoLockHintUntilMs = performance.now() + 1400;
      this.emitAttackHud(true);
    }
  }

  public ingestAttackSnapshot(snapshot: AttackCompactSnapshot): void {
    if (!this.mpAttackActive) return;
    if (this.activeRunId && snapshot.runId !== this.activeRunId) return;
    if (this.mpAttackIsHost) return;
    if (
      this.attackRemoteSnapshot &&
      this.attackRemoteSnapshot.runId === snapshot.runId &&
      snapshot.t + 0.4 < this.attackRemoteSnapshot.t
    ) {
      return;
    }
    this.attackRemoteSnapshot = snapshot;
    const localUid = this.multiplayerLocalUid;
    if (localUid) {
      const ps = snapshot.players[localUid];
      if (ps) {
        if (ps.item !== this.attackLastKnownItem) {
          if (ps.item && !this.attackLastKnownItem) {
            this.audio.playAttackPickup();
          }
          this.attackLastKnownItem = ps.item;
        }
      }
      this.processIncomingAttackEvents(snapshot, localUid);
    }
    this.emitAttackHud(true);
  }

  public triggerAttackItemDown(): void {
    if (!this.mpAttackActive || this.screen !== 'playing' || this.car.finished) return;
    this.attackItemHeldDown = true;
    this.attackItemHoldSec = 0;
    this.attackDiscardFired = false;
  }

  public triggerAttackItemUp(): void {
    if (!this.mpAttackActive) {
      this.attackItemHeldDown = false;
      this.attackItemHoldSec = 0;
      this.attackDiscardFired = false;
      return;
    }
    const wasHeld = this.attackItemHeldDown;
    const wasDiscarded = this.attackDiscardFired;
    this.attackItemHeldDown = false;
    this.attackItemHoldSec = 0;
    this.attackDiscardFired = false;
    if (!wasHeld || wasDiscarded) return;
    if (this.screen !== 'playing' || this.car.finished) return;

    const held = this.getLocalAttackHeldItem();
    if (!held) return;

    // Show immediate no-lock hint when using targeted items without a valid rival ahead
    if (ATTACK_ITEM_DEFS[held].requiresLock && !this.hasLocalLockTarget(held)) {
      this.attackNoLockHintUntilMs = performance.now() + 1400;
      this.emitAttackHud(true);
      return;
    }
    this.emitAttackAction('use_item');
  }

  public triggerAttackAbility(): void {
    if (!this.mpAttackActive || this.screen !== 'playing' || this.car.finished) return;
    this.emitAttackAction('use_ability');
  }

  public getLocalAttackStats(): { hitsLanded: number; blocks: number } {
    const uid = this.multiplayerLocalUid;
    if (!this.mpAttackActive || !uid) return { hitsLanded: 0, blocks: 0 };
    const snap = this.attackRemoteSnapshot;
    const ps = snap?.players[uid];
    return {
      hitsLanded: ps?.hits ?? 0,
      blocks: ps?.blk ?? 0,
    };
  }

  private getLocalAttackHeldItem(): AttackItemId | null {
    const uid = this.multiplayerLocalUid;
    if (!uid) return null;
    if (this.mpAttackIsHost && this.attackRunState) {
      return this.attackRunState.players[uid]?.heldItem ?? null;
    }
    return this.attackRemoteSnapshot?.players[uid]?.item ?? null;
  }

  private hasLocalLockTarget(itemId: AttackItemId): boolean {
    const def = ATTACK_ITEM_DEFS[itemId];
    const rangeM = def.rangeM ?? 100;
    const cars = this.collectAttackCars();
    const localCar = cars.find((c) => c.playerId === this.multiplayerLocalUid);
    if (!localCar) return false;
    if (this.mpAttackIsHost && this.attackRunState) {
      return Boolean(
        findValidLockTarget({
          state: this.attackRunState,
          shooter: localCar,
          candidates: cars,
          rangeM,
          allowDecoy: itemId === 'seeker_missile',
        })
      );
    }
    const fwdX = -Math.sin(localCar.yaw);
    const fwdZ = -Math.cos(localCar.yaw);
    for (const c of cars) {
      if (c.playerId === localCar.playerId || !c.connected || c.finished) continue;
      if (!isWithinVerticalTolerance(localCar.y, c.y)) continue;
      const dx = c.x - localCar.x;
      const dz = c.z - localCar.z;
      const dist = Math.hypot(dx, dz);
      if (dist > rangeM || dist < 1.5) continue;
      const dot = (dx * fwdX + dz * fwdZ) / Math.max(dist, 0.001);
      if (dot >= 0.05) return true;
    }
    return false;
  }

  private emitAttackAction(
    kind: AttackActionRequest['kind'],
    extra?: { boxId?: string }
  ): void {
    const uid = this.multiplayerLocalUid;
    if (!this.mpAttackActive || !uid || !this.activeRunId) return;
    const action: AttackActionRequest = {
      actionId: `${uid}_${this.activeRunId}_${++this.attackActionSeq}`,
      runId: this.activeRunId,
      playerId: uid,
      kind,
      clientTimeSec: this.attackRemoteSnapshot?.t ?? 0,
      ...(extra?.boxId ? { boxId: extra.boxId } : {}),
      selectedAbility: this.mpAttackLocalAbility,
    };
    if (this.mpAttackIsHost && this.attackRunState) {
      this.ingestAttackAction(action);
    } else {
      this.callbacks.onAttackAction?.(action);
    }
  }

  private collectAttackCars(): AttackCarStateInput[] {
    const list: AttackCarStateInput[] = [];
    const localUid = this.multiplayerLocalUid;
    const sampleFn = this.callbacks.sampleRemotePlayer;

    // Approximate race standings positions for weight tiers
    const sorted = this.mpRoomPlayers
      .filter((p) => p.connected)
      .map((p) => {
        if (p.playerId === localUid) {
          return { playerId: p.playerId, s: this.car.currentS };
        }
        const s = sampleFn?.(p.playerId);
        return { playerId: p.playerId, s: s?.currentS ?? 0 };
      })
      .sort((a, b) => b.s - a.s);
    const posMap = new Map<string, number>();
    sorted.forEach((entry, idx) => posMap.set(entry.playerId, idx + 1));

    for (const p of this.mpRoomPlayers) {
      if (p.playerId === localUid) {
        const prev = this.attackPrevCarPos.get(p.playerId);
        list.push({
          playerId: p.playerId,
          x: this.car.x,
          y: this.car.y,
          z: this.car.z,
          prevX: prev?.x ?? this.car.x,
          prevY: prev?.y ?? this.car.y,
          prevZ: prev?.z ?? this.car.z,
          yaw: this.car.yaw,
          vx: this.car.vx,
          vz: this.car.vz,
          speed: this.car.speed,
          currentS: this.car.currentS,
          position: posMap.get(p.playerId) ?? 1,
          connected: true,
          finished: this.car.finished,
          selectedAbility: this.mpAttackLocalAbility,
        });
        continue;
      }
      if (!p.connected) continue;
      const samp = sampleFn?.(p.playerId);
      if (!samp) continue;
      const prev = this.attackPrevCarPos.get(p.playerId);
      list.push({
        playerId: p.playerId,
        x: samp.x,
        y: samp.y,
        z: samp.z,
        prevX: prev?.x ?? samp.x,
        prevY: prev?.y ?? samp.y,
        prevZ: prev?.z ?? samp.z,
        yaw: samp.yaw,
        vx: samp.vx,
        vz: samp.vz,
        speed: samp.speed,
        currentS: samp.currentS,
        position: posMap.get(p.playerId) ?? sorted.length,
        connected: p.connected,
        finished: p.raceStatus === 'finished',
        selectedAbility: p.selectedAbility ?? ATTACK_DEFAULT_ABILITY,
      });
    }
    return list;
  }

  private processIncomingAttackEvents(
    snapshot: AttackCompactSnapshot,
    localUid: string
  ): void {
    for (const ev of snapshot.events) {
      if (this.attackSeenEventIds.has(ev.id)) continue;
      this.attackSeenEventIds.add(ev.id);
      if (this.attackSeenEventIds.size > 160) {
        this.attackSeenEventIds.clear();
      }
      if (ev.targetId === localUid) {
        if (ev.kind === 'shatter') {
          this.audio.playAttackShieldShatter();
        } else if (ev.kind === 'hit') {
          this.audio.playAttackHit();
          if (!this.mpAttackIsHost) {
            // Apply fair client-side slowdown floor when host records a hit on us
            const reduced = applySpeedLossWithFloor(
              this.car.speed,
              0.24,
              RALLY_TUNING.maxForwardSpeed
            );
            if (this.car.speed > 0.25 && reduced < this.car.speed) {
              const ratio = reduced / this.car.speed;
              this.car.vx *= ratio;
              this.car.vz *= ratio;
              this.car.speed = reduced;
            }
          }
        }
      }
    }
  }

  private stepAttackCombat(dtSec: number, canControl: boolean): void {
    const localUid = this.multiplayerLocalUid;
    if (!localUid || !this.mpAttackActive) return;

    const cars = this.collectAttackCars();

    // Handle 0.7 s hold-to-discard for unusable targeted items (e.g. No Lock)
    if (canControl && this.attackItemHeldDown && !this.attackDiscardFired) {
      const held = this.getLocalAttackHeldItem();
      if (held) {
        this.attackItemHoldSec += dtSec;
        if (this.attackItemHoldSec >= ATTACK_CONSTANTS.DISCARD_HOLD_SEC) {
          this.attackDiscardFired = true;
          this.emitAttackAction('discard_item');
        }
      }
    }

    if (this.attackClaimCooldownSec > 0) {
      this.attackClaimCooldownSec = Math.max(0, this.attackClaimCooldownSec - dtSec);
    }
    if (this.attackWarningBeepCooldownSec > 0) {
      this.attackWarningBeepCooldownSec = Math.max(
        0,
        this.attackWarningBeepCooldownSec - dtSec
      );
    }

    // Host-as-referee steps simulation & publishes compact snapshot at ~10 Hz
    if (this.mpAttackIsHost && this.attackRunState) {
      stepAttackState(
        this.attackRunState,
        dtSec,
        cars,
        Math.random,
        (x, z, hintS) => {
          const hit = sampleTrackAtWorld(this.track, x, z, hintS, 90);
          if (hit.distSq > 2600) return null;
          return {
            halfWidth: Math.max(4.5, hit.sample.width * 0.5),
            centerX: hit.sample.point.x,
            centerZ: hit.sample.point.z,
            rightX: hit.sample.right.x,
            rightZ: hit.sample.right.z,
            y: hit.sample.point.y,
          };
        }
      );

      // Apply local host-referee pending combat impacts immediately
      const localCombat = this.attackRunState.players[localUid];
      if (localCombat) {
        if (localCombat.pendingSpeedLossFrac > 0) {
          const reduced = applySpeedLossWithFloor(
            this.car.speed,
            localCombat.pendingSpeedLossFrac,
            RALLY_TUNING.maxForwardSpeed
          );
          if (this.car.speed > 0.25 && reduced < this.car.speed) {
            const ratio = reduced / this.car.speed;
            this.car.vx *= ratio;
            this.car.vz *= ratio;
            this.car.speed = reduced;
          }
          localCombat.pendingSpeedLossFrac = 0;
        }
        if (
          Math.abs(localCombat.pendingLateralPushX) > 0.01 ||
          Math.abs(localCombat.pendingLateralPushZ) > 0.01
        ) {
          this.car.vx += localCombat.pendingLateralPushX;
          this.car.vz += localCombat.pendingLateralPushZ;
          localCombat.pendingLateralPushX = 0;
          localCombat.pendingLateralPushZ = 0;
          // Clamp lateral shove safely within road width
          const proj = sampleTrackAtWorld(
            this.track,
            this.car.x,
            this.car.z,
            this.car.currentS,
            60
          );
          const maxLat = Math.max(3.5, proj.sample.width * 0.5 - 1.2);
          if (Math.abs(proj.lateralOffset) > maxLat) {
            const clamped = Math.sign(proj.lateralOffset) * maxLat;
            this.car.x = proj.sample.point.x + proj.sample.right.x * clamped;
            this.car.z = proj.sample.point.z + proj.sample.right.z * clamped;
          }
        }
        if (localCombat.pendingStripBoosts) {
          this.car.nitroActive = false;
          localCombat.pendingStripBoosts = false;
        }
      }

      const snap = toCompactAttackSnapshot(this.attackRunState);
      this.attackRemoteSnapshot = snap;
      this.processIncomingAttackEvents(snap, localUid);

      // Sync Race claimed group visuals for local host player
      if (this.mpAttackFormat === 'race' && localCombat) {
        for (const g of this.attackBoxGroups) {
          if (localCombat.lastClaimedGroupIds[g.id]) {
            this.attackLocalClaimedGroupIds.add(g.id);
            for (const b of g.boxes) {
              this.attackLocalClaimedBoxIds.add(b.id);
            }
          }
        }
      }

      this.attackPublishTimer += dtSec;
      if (this.attackPublishDirty || this.attackPublishTimer >= 0.1) {
        this.attackPublishTimer = 0;
        this.attackPublishDirty = false;
        this.callbacks.onAttackSnapshotPublish?.(snap);
      }
    }

    // Apply active Attack boost cap (+30%) & oil slip grip effect cleanly to local car
    const snap = this.attackRemoteSnapshot;
    const localSnap = snap?.players[localUid];
    const nowT = snap?.t ?? 0;
    if (localSnap && canControl && !this.car.finished) {
      if (localSnap.bUntil > nowT && localSnap.bFrac > 0) {
        const capped = computeCombinedSpeedBonusFrac([localSnap.bFrac]);
        const targetMax = RALLY_TUNING.maxForwardSpeed * (1 + capped);
        if (this.car.speed > 4 && this.car.speed < targetMax) {
          const boostAccel = targetMax * 0.28 * capped * dtSec;
          const fwdX = -Math.sin(this.car.yaw);
          const fwdZ = -Math.cos(this.car.yaw);
          this.car.vx += fwdX * boostAccel;
          this.car.vz += fwdZ * boostAccel;
          this.car.speed = Math.hypot(this.car.vx, this.car.vz);
        }
      }
      if (localSnap.oil > nowT) {
        // Gentle lateral slip without forced spin-out
        const fwdX = -Math.sin(this.car.yaw);
        const fwdZ = -Math.cos(this.car.yaw);
        const rightX = -fwdZ;
        const rightZ = fwdX;
        const lat = this.car.vx * rightX + this.car.vz * rightZ;
        const extraSlide =
          (1 - ATTACK_CONSTANTS.OIL_LATERAL_GRIP_MULT) * dtSec * 1.4;
        this.car.vx += rightX * lat * extraSlide * 0.18;
        this.car.vz += rightZ * lat * extraSlide * 0.18;
      }
    }

    // Client-side box pickup detection (host also auto-claims in stepAttackState)
    if (
      !this.mpAttackIsHost &&
      canControl &&
      !this.car.finished &&
      this.attackClaimCooldownSec <= 0 &&
      !this.getLocalAttackHeldItem()
    ) {
      const boxesDown = snap?.boxesDown ?? {};
      for (const g of this.attackBoxGroups) {
        if (this.mpAttackFormat === 'race' && this.attackLocalClaimedGroupIds.has(g.id)) {
          continue;
        }
        let hitBoxId: string | null = null;
        for (const b of g.boxes) {
          if (this.mpAttackFormat === 'free_roam' && (boxesDown[b.id] ?? 0) > nowT) {
            continue;
          }
          if (
            isWithinVerticalTolerance(this.car.y, b.y) &&
            Math.hypot(this.car.x - b.x, this.car.z - b.z) <=
              ATTACK_CONSTANTS.BOX_PICKUP_RADIUS_M
          ) {
            hitBoxId = b.id;
            break;
          }
        }
        if (hitBoxId) {
          this.attackClaimCooldownSec = 0.45;
          if (this.mpAttackFormat === 'race') {
            this.attackLocalClaimedGroupIds.add(g.id);
            for (const b of g.boxes) this.attackLocalClaimedBoxIds.add(b.id);
          }
          this.emitAttackAction('claim_box', { boxId: hitBoxId });
          break;
        }
      }
    }

    // Record previous car positions for swept next-frame checks
    this.attackPrevCarPos.clear();
    for (const c of cars) {
      this.attackPrevCarPos.set(c.playerId, { x: c.x, y: c.y, z: c.z });
    }

    // Update Three.js pooled combat visuals
    if (this.attackVisuals) {
      const carPositions = new Map<string, { x: number; y: number; z: number }>();
      for (const c of cars) {
        carPositions.set(c.playerId, { x: c.x, y: c.y, z: c.z });
      }
      this.attackVisuals.update(
        dtSec,
        snap,
        carPositions,
        this.mpAttackFormat === 'race' ? this.attackLocalClaimedBoxIds : undefined
      );
    }

    // Throttled Attack HUD updates (~10 Hz) + incoming missile warning beep
    this.attackHudTimer += dtSec;
    if (this.attackHudTimer >= 0.1) {
      this.attackHudTimer = 0;
      this.emitAttackHud(false);
    }
  }

  private emitAttackHud(force: boolean): void {
    if (!this.mpAttackActive || !this.callbacks.onAttackHudUpdate) return;
    const localUid = this.multiplayerLocalUid;
    const snap = this.attackRemoteSnapshot;
    const nowT = snap?.t ?? 0;
    const ps = localUid ? snap?.players[localUid] : undefined;

    let incomingMissile = false;
    let missileDirRad = 0;
    let missileDistM = 0;
    if (localUid) {
      if (this.mpAttackIsHost && this.attackRunState) {
        const w = computeIncomingMissileWarning(this.attackRunState, {
          playerId: localUid,
          x: this.car.x,
          y: this.car.y,
          z: this.car.z,
          yaw: this.car.yaw,
          vx: this.car.vx,
          vz: this.car.vz,
          speed: this.car.speed,
          currentS: this.car.currentS,
          position: 1,
          connected: true,
        });
        incomingMissile = w.incomingMissile;
        missileDirRad = w.missileDirRad;
        missileDistM = w.missileDistM;
      } else if (snap) {
        let bestDist = Infinity;
        let bx = 0;
        let bz = 0;
        for (const h of snap.hazards) {
          if (h.k !== 'missile' || h.tg !== localUid || h.o === localUid) continue;
          const dist = Math.hypot(h.x - this.car.x, h.z - this.car.z);
          const spd = Math.max(10, Math.hypot(h.vx, h.vz));
          if (dist / spd <= ATTACK_CONSTANTS.MISSILE_WARNING_SEC + 1.4 && dist < bestDist) {
            bestDist = dist;
            bx = h.x;
            bz = h.z;
          }
        }
        if (Number.isFinite(bestDist)) {
          incomingMissile = true;
          missileDistM = bestDist;
          const worldAngle = Math.atan2(-(bx - this.car.x), -(bz - this.car.z));
          let rel = worldAngle - this.car.yaw;
          while (rel > Math.PI) rel -= Math.PI * 2;
          while (rel < -Math.PI) rel += Math.PI * 2;
          missileDirRad = rel;
        }
      }
    }

    if (incomingMissile && this.attackWarningBeepCooldownSec <= 0) {
      this.audio.playAttackMissileWarning();
      this.attackWarningBeepCooldownSec = 0.45;
    }

    const discardProgress =
      this.attackItemHeldDown && ps?.item
        ? Math.min(1, this.attackItemHoldSec / ATTACK_CONSTANTS.DISCARD_HOLD_SEC)
        : 0;
    const armIn =
      snap && !snap.armed
        ? Math.max(0, ATTACK_CONSTANTS.WEAPONS_ARM_AFTER_GO_SEC - nowT)
        : 0;

    if (!force && !this.mpAttackActive) return;
    this.callbacks.onAttackHudUpdate({
      heldItem: ps?.item ?? null,
      selectedAbility: ps?.ab ?? this.mpAttackLocalAbility,
      abilityCooldownSec: ps ? Math.max(0, ps.abCd - nowT) : 0,
      abilityActiveSec: ps ? Math.max(0, ps.abAct - nowT) : 0,
      shieldSec: ps ? Math.max(0, ps.sh - nowT) : 0,
      protectedSec: ps ? Math.max(0, ps.prot - nowT) : 0,
      jammedSec: ps ? Math.max(0, ps.jam - nowT) : 0,
      oilSec: ps ? Math.max(0, ps.oil - nowT) : 0,
      weaponsArmInSec: armIn,
      incomingMissile,
      missileDirRad,
      missileDistM,
      noLockHint: performance.now() < this.attackNoLockHintUntilMs,
      discardProgress,
      hitsLanded: ps?.hits ?? 0,
      blocks: ps?.blk ?? 0,
    });
  }

  public startMultiplayerStage(params: {
    runId: string;
    eventId: EventId;
    difficulty: BotDifficulty;
    localUid: string;
    localDisplayName: string;
    localSlotIndex: number;
    countdownRemainingSec: number;
    initialRemoteRacers: RemoteRacerState[];
    serverNowMs: number;
    reconnectTelemetry?: CompactTelemetryPayload | null;
  }): void {
    this.teardownAttackSession();
    this.multiplayerActive = true;
    this.freeRoam = false;
    this.multiplayerLocalUid = params.localUid;
    this.multiplayerLocalName = params.localDisplayName || 'You';
    this.multiplayerLocalSlot = params.localSlotIndex;
    this.multiplayerDifficulty = params.difficulty;
    this.currentEventId = params.eventId;
    this.clearRemoteRacers();
    this.screen = 'playing';
    this.previewGlbCarId = null;
    if (this.previewCustomCarTemplate) {
      if (this.previewCustomCarTemplate !== this.activeCustomCarTemplate) {
        disposeObject3DResources(this.previewCustomCarTemplate);
      }
      this.previewCustomCarTemplate = null;
    }
    this.rebuildPlayerCarMeshOnly();
    this.resetRunState();
    this.activeRunId = params.runId;

    if (params.reconnectTelemetry && !params.reconnectTelemetry.finished) {
      this.car.x = params.reconnectTelemetry.x;
      this.car.y = params.reconnectTelemetry.y;
      this.car.z = params.reconnectTelemetry.z;
      this.car.yaw = params.reconnectTelemetry.yaw;
      this.car.currentS = params.reconnectTelemetry.currentS;
      this.car.nextCheckpointIndex = params.reconnectTelemetry.checkpointIndex;
      this.car.vx = params.reconnectTelemetry.vx;
      this.car.vz = params.reconnectTelemetry.vz;
      this.car.speed = params.reconnectTelemetry.speed;
      snapshotCarPose(this.car, this.prevPlayerPose);
      this.world?.chunkManager.warmUp(this.car.x, this.car.z);
      this.camInitialized = false;
      this.snapCameraImmediate();
    }

    this.setRemoteRacers(params.initialRemoteRacers, params.serverNowMs);
    this.audio.unlock();
    this.clearInputs();
    this.countdownTimer = Math.max(0, params.countdownRemainingSec);
    this.lastBeepSecond = this.countdownTimer > 0 ? Math.ceil(this.countdownTimer) + 1 : 0;
    document.body.dataset.state = 'playing';
    this.callbacks.onScreenChange('playing');
    this.emitHud();
  }

  public syncMultiplayerCountdown(remainingSec: number): void {
    if (!this.multiplayerActive) return;
    if (remainingSec <= 0) {
      this.countdownTimer = 0;
      return;
    }
    // Keep server-synced countdown aligned within 180ms without visual flicker
    if (Math.abs(this.countdownTimer - remainingSec) > 0.18) {
      this.countdownTimer = remainingSec;
    }
  }

  public setRemoteRacers(racers: RemoteRacerState[], serverNowMs: number): void {
    if (!this.multiplayerActive) return;
    this.serverNowOffsetEstimateMs = serverNowMs - performance.now();
    const seen = new Set<string>();

    for (const racer of racers) {
      if (racer.uid === this.multiplayerLocalUid) continue;
      seen.add(racer.uid);
      let entry = this.remoteRacers.get(racer.uid);
      if (!entry) {
        const slot = getMultiplayerGridSlot(racer.slotIndex);
        const slotCar = placeCarOnGridSlot(
          createInitialCarState(this.track),
          this.track,
          slot
        );
        entry = {
          state: racer,
          prevTelemetry: racer.telemetry,
          telemetryChangedAtMs: serverNowMs,
          rig: null,
          nameSprite: null,
          flameGroup: null,
          flameMat: null,
          renderedX: racer.telemetry?.x ?? slotCar.x,
          renderedY: racer.telemetry?.y ?? slotCar.y,
          renderedZ: racer.telemetry?.z ?? slotCar.z,
          renderedYaw: racer.telemetry?.yaw ?? slotCar.yaw,
          renderedSpeed: racer.telemetry?.speed ?? 0,
          wheelSpinAngle: 0,
        };
        this.attachRemoteRigAndLabel(entry);
        this.remoteRacers.set(racer.uid, entry);
      } else {
        const prevConn = entry.state.connected && entry.state.raceStatus !== 'retired';
        const nextConn = racer.connected && racer.raceStatus !== 'retired';
        const carChanged = entry.state.carId !== racer.carId;
        const nameChanged = entry.state.displayName !== racer.displayName;
        if (
          racer.telemetry &&
          (!entry.state.telemetry ||
            racer.telemetry.updatedAt > entry.state.telemetry.updatedAt)
        ) {
          entry.prevTelemetry = entry.state.telemetry ?? racer.telemetry;
          entry.telemetryChangedAtMs = serverNowMs;
        }
        entry.state = racer;
        if (carChanged) {
          this.disposeRemoteVisualEntry(entry);
          this.attachRemoteRigAndLabel(entry);
        } else if (prevConn !== nextConn || nameChanged) {
          if (entry.rig && entry.nameSprite) {
            entry.rig.group.remove(entry.nameSprite);
            entry.nameSprite.material.map?.dispose();
            entry.nameSprite.material.dispose();
            entry.nameSprite = this.createRemoteNameSprite(racer.displayName, nextConn);
            entry.rig.group.add(entry.nameSprite);
          }
        }
      }
    }

    for (const [uid, entry] of this.remoteRacers.entries()) {
      if (!seen.has(uid)) {
        this.disposeRemoteVisualEntry(entry);
        this.remoteRacers.delete(uid);
      }
    }
  }

  public retryCarModels(): void {
    void this.glbLibrary.retryFailed((statuses, updatedId) => {
      if (this.disposed) return;
      this.callbacks.onCarModelsStatusChange?.(statuses);
      if (
        updatedId === this.career.selectedGlbCar ||
        (this.screen === 'title' && updatedId === this.previewGlbCarId)
      ) {
        this.rebuildPlayerCarMeshOnly();
      }
      this.reassignBotModels();
      this.rebuildBotMeshes();
      this.rebuildRemoteMeshesForCarId(updatedId);
    });
  }

  public startNearbyStage(): void {
    if (this.multiplayerActive) return;
    if (this.freeRoam && this.nearbyStartEvent) {
      this.startStage(this.nearbyStartEvent);
    }
  }

  public jumpToS(s: number, eventId?: EventId, playerStartsAhead = false): void {
    if (eventId && eventId !== this.currentEventId) {
      this.currentEventId = eventId;
    }
    this.activeRunId = this.createRunId();
    this.stageFinishEmitted = false;
    this.track = getSegmentData(this.currentEventId);
    this.car = createInitialCarState(this.track, s);
    while (
      this.car.nextCheckpointIndex < this.track.checkpoints.length - 1 &&
      this.track.checkpoints[this.car.nextCheckpointIndex].s < this.car.currentS - 5
    ) {
      this.car.nextCheckpointIndex++;
    }
    snapshotCarPose(this.car, this.prevPlayerPose);
    this.accumulator = 0;
    this.smoothedCrestHeight = 0;
    this.smoothedSlopePitch = 0;
    if (!this.freeRoam && this.screen !== 'title') {
      const baseOffset = playerStartsAhead
        ? Math.max(0, s - 34)
        : Math.max(0, s - GRID_SLOTS.player.s);
      this.initBotsOnGrid(baseOffset);
      for (const bot of this.bots) {
        while (
          bot.car.nextCheckpointIndex < this.track.checkpoints.length - 1 &&
          this.track.checkpoints[bot.car.nextCheckpointIndex].s < bot.car.currentS - 5
        ) {
          bot.car.nextCheckpointIndex++;
        }
      }
    }
    this.nearbyStartEvent =
      this.freeRoam && !this.multiplayerActive
        ? findNearbyStageStart(this.car.x, this.car.z)
        : null;
    this.resetTireTracks();
    this.syncSceneModeVisibility();
    this.world?.setActiveStageGates(this.freeRoam ? null : this.currentEventId);
    this.world?.chunkManager.warmUp(this.car.x, this.car.z);
    const lighting = this.getLighting();
    this.updateRegionalAtmosphere(lighting);
    this.camInitialized = false;
    this.syncCarTransform();
    this.syncBotTransforms();
    this.snapCameraImmediate();
    this.updateSunFollow(lighting);
    this.updateDynamicStreetAndHeadlights(this.car, lighting);
    this.emitHud();
  }

  public retryStage(): void {
    if (this.freeRoam) {
      this.startFreeRoam(this.currentEventId);
    } else {
      this.startStage(this.currentEventId);
    }
  }

  public pause(): void {
    if (this.screen !== 'playing') return;
    this.screen = 'paused';
    this.lastScreenChangeAtMs = performance.now();
    this.clearInputs();
    this.audio.silence();
    document.body.dataset.state = 'paused';
    this.callbacks.onScreenChange('paused');
    this.emitHud();
  }

  public resume(): void {
    if (this.screen !== 'paused') return;
    this.audio.unlock();
    this.clearInputs();
    this.screen = 'playing';
    this.lastScreenChangeAtMs = performance.now();
    document.body.dataset.state = 'playing';
    this.callbacks.onScreenChange('playing');
    this.emitHud();
  }

  public returnToWorkshop(): void {
    this.clearInputs();
    this.audio.silence();
    this.teardownAttackSession();
    this.multiplayerActive = false;
    this.mpSessionIdActive = false;
    this.mpOverrideTimeOfDay = null;
    this.mpWeather = 'clear';
    this.mpRoomPlayers = [];
    this.localHeadlightsManual = null;
    this.remoteController.clear();
    this.clearRemoteRacers();
    this.freeRoam = false;
    this.screen = 'title';
    this.lastScreenChangeAtMs = performance.now();
    document.body.dataset.state = 'title';
    this.resetRunState();
    this.callbacks.onScreenChange('title');
    this.emitHud();
  }

  public triggerRecover(): void {
    if (
      this.screen !== 'playing' ||
      (!this.freeRoam && this.countdownTimer > 0) ||
      this.car.finished
    ) {
      return;
    }
    recoverCarToSafeRoad(this.car);
    snapshotCarPose(this.car, this.prevPlayerPose);
    this.accumulator = 0;
    this.playerStuckTimer = 0;
    this.track = getSegmentData(this.car.activeSegmentId);
    this.world?.chunkManager.warmUp(this.car.x, this.car.z);
    this.camInitialized = false;
    this.snapCameraImmediate();
    if (this.mpSessionIdActive) {
      this.callbacks.onMultiplayerTelemetry?.(
        0,
        {
          car: this.car,
          headlightsOn: this.isHeadlightsActive(),
          driftScore: this.driftAccumulatedScore,
          drifting: false,
          raceStatus: this.car.finished ? 'finished' : 'racing',
          finishTimeSec: this.car.finished ? this.car.elapsedTime : null,
          wasRecovery: true,
        },
        true
      );
    }
    if (this.mpAttackActive) {
      this.emitAttackAction('respawn_protect');
    }
    this.emitHud();
  }

  public setCameraMode(mode: CameraViewId, emitCareer = false): void {
    if (this.cameraMode === mode) return;
    this.cameraMode = mode;
    this.postProcessor?.resetMotionBlur();
    document.body.dataset.cameraMode = mode;
    if (emitCareer) {
      this.callbacks.onCameraModeChange?.(mode);
    }
    this.emitHud();
  }

  public cycleCameraMode(): void {
    const order: CameraViewId[] = ['chase', 'bird', 'close'];
    const idx = order.indexOf(this.cameraMode);
    const next = order[(idx + 1) % order.length];
    this.setCameraMode(next, true);
  }

  public setTouchNitro(active: boolean): void {
    this.touchNitroPressed = active;
  }

  public setTouchInputs(inputs: MergedTouchInputs): void {
    this.touchInputs = inputs;
  }

  public setTouchSteeringSensitivity(sensitivity: number): void {
    this.touchSteeringSensitivity = Math.max(0.5, Math.min(1.6, sensitivity));
  }

  public getCarDebugState(): CarState {
    return { ...this.car };
  }

  public clearActiveInputs(): void {
    this.clearInputs();
  }

  /**
   * Real staged warm-up executed behind the cinematic LoadingScreen before
   * entering a race, free roam, retry, or synchronized multiplayer session.
   */
  public async prepareSceneForLoad(params: {
    eventId: EventId;
    spawnX?: number;
    spawnZ?: number;
    isMultiplayer?: boolean;
    onStage?: (stageId: LoadingStageId, fraction: number, customLabel?: string) => void;
  }): Promise<void> {
    const report = params.onStage ?? (() => {});
    report('initializing', 0.6);
    await yieldToNextPaint();

    // Assets & textures check
    report('assets', 0.5);
    if (!this.world) {
      throw new Error('World renderer is not ready yet.');
    }
    report('assets', 1);
    await yieldToNextPaint();

    // Vehicle check (give selected GLB a short window if still streaming)
    const selectedId = this.career.selectedGlbCar;
    report('vehicle', 0.4, `Loading vehicle (${GLB_CAR_SPEC_BY_ID[selectedId]?.label ?? 'Rally Car'})...`);
    const maxVehicleWaitMs = 1800;
    const waitStart = performance.now();
    while (performance.now() - waitStart < maxVehicleWaitMs) {
      const st = this.glbLibrary.getStatusList().find((s) => s.id === selectedId);
      if (!st || st.status !== 'loading') break;
      await new Promise((r) => window.setTimeout(r, 60));
    }
    this.previewGlbCarId = null;
    if (this.previewCustomCarTemplate) {
      if (this.previewCustomCarTemplate !== this.activeCustomCarTemplate) {
        disposeObject3DResources(this.previewCustomCarTemplate);
      }
      this.previewCustomCarTemplate = null;
    }
    report('vehicle', 1);
    await yieldToNextPaint();

    // Map & terrain chunk warm-up around real start/spawn coordinate
    report('map_terrain', 0.35);
    const seg = getSegmentData(params.eventId);
    const startPt = seg.samples[0];
    const warmX = Number.isFinite(params.spawnX) ? (params.spawnX as number) : startPt.point.x;
    const warmZ = Number.isFinite(params.spawnZ) ? (params.spawnZ as number) : startPt.point.z;
    this.world.chunkManager.warmUp(warmX, warmZ);
    report('map_terrain', 1);
    await yieldToNextPaint();

    // Mountains, environment & weather sync
    report('environment', 0.45);
    this.syncWeatherVisuals(this.getEffectiveWeather());
    const lighting = this.getLighting();
    this.updateRegionalAtmosphere(lighting);
    this.updateSunFollow(lighting);
    report('environment', 1);
    await yieldToNextPaint();

    // Pre-compile scene shaders to prevent first-frame stalls
    report('materials_shaders', 0.5);
    if (!this.isSoftwareGl) {
      try {
        this.renderer.compile(this.scene, this.camera);
      } catch {
        // Non-fatal on drivers that disallow eager compile
      }
    }
    report('materials_shaders', 1);
    await yieldToNextPaint();

    // Clear stale inputs and reset fixed-step accumulator
    report('physics', 0.7);
    this.clearInputs();
    this.accumulator = 0;
    report('physics', 1);
    await yieldToNextPaint();

    if (!params.isMultiplayer) {
      report('multiplayer_sync', 1, 'Solo session ready...');
      await yieldToNextPaint();
    }

    report('preparing_scene', 0.8);
    this.renderSceneFrame(lighting);
    report('preparing_scene', 1);
    await yieldToNextPaint();
  }

  private clearInputs(): void {
    this.input.throttle = false;
    this.input.brake = false;
    this.input.left = false;
    this.input.right = false;
    this.input.handbrake = false;
    this.input.nitro = false;
    this.touchInputs = {
      throttle: false,
      brake: false,
      left: false,
      right: false,
      handbrake: false,
      nitro: false,
      steerAmount: undefined,
    };
    this.touchNitroPressed = false;
    this.activeBrakeInput = false;
    this.attackItemHeldDown = false;
    this.attackItemHoldSec = 0;
    this.attackDiscardFired = false;
  }

  private handleGamepadChange = (): void => {
    const pads = typeof navigator !== 'undefined' ? navigator.getGamepads?.() : null;
    const connected = Boolean(pads && Array.from(pads).some((p) => p && p.connected));
    if (connected !== this.gamepadConnected) {
      this.gamepadConnected = connected;
      this.emitHud();
    }
  };

  private pollGamepad(): GamepadControlsSnapshot {
    const pads = typeof navigator !== 'undefined' ? navigator.getGamepads?.() : null;
    const firstPad = pads ? Array.from(pads).find((p) => p && p.connected) ?? null : null;
    const snap = sampleStandardGamepad(firstPad);
    const prevConnected = this.gamepadConnected;
    this.gamepadConnected = snap.connected;
    if (snap.connected !== prevConnected) {
      this.emitHud();
    }
    const nowMs = performance.now();
    const pastTransitionCooldown = nowMs - this.lastScreenChangeAtMs > 280;

    if (snap.connected) {
      if (snap.pause && !this.prevPadPause && pastTransitionCooldown) {
        if (this.screen === 'playing') this.pause();
        else if (this.screen === 'paused') this.resume();
      }
      if (
        snap.cameraToggle &&
        !this.prevPadCameraToggle &&
        (this.screen === 'playing' || this.screen === 'paused')
      ) {
        this.cycleCameraMode();
      }
      if (snap.recover && !this.prevPadRecover && this.screen === 'playing') {
        this.triggerRecover();
      }

      if (this.screen !== 'playing') {
        if (pastTransitionCooldown) {
          if (snap.back && !this.prevPadBack) {
            this.callbacks.onGamepadMenuAction?.('back');
          } else if (snap.confirm && !this.prevPadConfirm) {
            this.callbacks.onGamepadMenuAction?.('confirm');
          } else if (snap.lb && !this.prevPadLb) {
            this.callbacks.onGamepadMenuAction?.('lb');
          } else if (snap.rb && !this.prevPadRb) {
            this.callbacks.onGamepadMenuAction?.('rb');
          }

          let activeDir: 'nav_up' | 'nav_down' | 'nav_left' | 'nav_right' | null = null;
          let freshDir = false;
          if (snap.navUp) {
            activeDir = 'nav_up';
            freshDir = !this.prevPadNavUp;
          } else if (snap.navDown) {
            activeDir = 'nav_down';
            freshDir = !this.prevPadNavDown;
          } else if (snap.navLeft) {
            activeDir = 'nav_left';
            freshDir = !this.prevPadNavLeft;
          } else if (snap.navRight) {
            activeDir = 'nav_right';
            freshDir = !this.prevPadNavRight;
          }

          if (activeDir) {
            if (freshDir) {
              this.menuNavHoldDir = activeDir;
              this.menuNavNextRepeatAtMs = nowMs + 340;
              this.callbacks.onGamepadMenuAction?.(activeDir);
            } else if (
              this.menuNavHoldDir === activeDir &&
              nowMs >= this.menuNavNextRepeatAtMs
            ) {
              this.menuNavNextRepeatAtMs = nowMs + 135;
              this.callbacks.onGamepadMenuAction?.(activeDir);
            }
          } else {
            this.menuNavHoldDir = null;
          }
        }
      } else {
        this.menuNavHoldDir = null;
      }
    } else {
      this.menuNavHoldDir = null;
    }

    this.prevPadPause = snap.pause;
    this.prevPadBack = snap.back;
    this.prevPadCameraToggle = snap.cameraToggle;
    this.prevPadRecover = snap.recover;
    this.prevPadPrev = snap.prevCar;
    this.prevPadNext = snap.nextCar;
    this.prevPadConfirm = snap.confirm;
    this.prevPadNavUp = snap.navUp;
    this.prevPadNavDown = snap.navDown;
    this.prevPadNavLeft = snap.navLeft;
    this.prevPadNavRight = snap.navRight;
    this.prevPadLb = snap.lb;
    this.prevPadRb = snap.rb;
    return snap;
  }

  private resizeFollowUpTimers: number[] = [];

  public forceResize(): void {
    this.handleOrientationOrFullscreenResize();
  }

  private handleOrientationOrFullscreenResize = (): void => {
    this.handleResize();
    for (const id of this.resizeFollowUpTimers) {
      window.clearTimeout(id);
    }
    this.resizeFollowUpTimers = [80, 240, 480].map((delay) =>
      window.setTimeout(() => {
        if (!this.disposed) {
          this.handleResize();
        }
      }, delay)
    );
  };

  private applyRendererResolution(width: number, height: number): void {
    const safeW = Math.max(1, Math.round(width));
    const safeH = Math.max(1, Math.round(height));
    const combinedScale = Math.max(
      0.5,
      Math.min(1.25, this.graphicsSettings.resolutionScale * this.adaptiveQualityScale)
    );
    const res = computeRenderResolution({
      cssWidth: safeW,
      cssHeight: safeH,
      devicePixelRatio: typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1,
      isSoftwareGl: this.isSoftwareGl,
      qualityScale: Math.min(1.0, combinedScale),
    });
    const finalRatio = this.isSoftwareGl
      ? res.pixelRatio
      : Math.max(0.5, Math.min(this.graphicsSettings.maxDpr, res.pixelRatio * (combinedScale > 1 ? combinedScale : 1)));
    const nextMetrics: AppliedRendererMetrics = {
      cssWidth: safeW,
      cssHeight: safeH,
      pixelRatio: finalRatio,
    };
    if (!hasRenderResolutionChanged(this.lastAppliedRenderMetrics, nextMetrics)) {
      return;
    }
    this.lastAppliedRenderMetrics = nextMetrics;
    this.renderer.setPixelRatio(finalRatio);
    this.renderer.setSize(safeW, safeH);
    this.postProcessor?.setSize(safeW, safeH, finalRatio);
    if (this.scene && this.camera) {
      this.renderSceneFrame();
    }
  }

  private handleResize = (): void => {
    const vv = window.visualViewport;
    const vvUse = vv && Math.abs((vv.scale || 1) - 1) < 0.05;
    const w =
      this.container.clientWidth ||
      Math.round((vvUse ? vv.width : 0) || window.innerWidth);
    const h =
      this.container.clientHeight ||
      Math.round((vvUse ? vv.height : 0) || window.innerHeight);
    if (w <= 0 || h <= 0) return;
    const nextAspect = w / h;
    if (Math.abs(this.camera.aspect - nextAspect) > 0.0005) {
      this.camera.aspect = nextAspect;
      this.camera.updateProjectionMatrix();
    }
    this.applyRendererResolution(w, h);
  };

  private handleWindowBlur = (): void => {
    this.clearInputs();
  };

  private handleVisibilityChange = (): void => {
    if (document.hidden) {
      this.clearInputs();
      this.audio.silence();
    }
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    const code = e.code;

    if (code === 'F3') {
      e.preventDefault();
      this.callbacks.onTogglePerf?.();
      return;
    }

    if (
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      code === 'Space'
    ) {
      if (this.screen === 'playing') {
        e.preventDefault();
      }
    }

    if (code === 'Escape') {
      if (this.screen === 'playing') {
        this.pause();
      } else if (this.screen === 'paused') {
        const allowResume = this.callbacks.canEscapeResume
          ? this.callbacks.canEscapeResume()
          : true;
        if (allowResume) {
          this.resume();
        }
      }
      return;
    }

    if (this.screen !== 'playing') return;

    if (
      code === 'KeyE' &&
      this.mpAttackActive &&
      !e.repeat
    ) {
      const target = e.target as HTMLElement | null;
      const inField =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT');
      if (!inField) {
        this.triggerAttackItemDown();
        return;
      }
    }

    if (
      code === 'KeyQ' &&
      this.mpAttackActive &&
      !e.repeat
    ) {
      const target = e.target as HTMLElement | null;
      const inField =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT');
      if (!inField) {
        this.triggerAttackAbility();
        return;
      }
    }

    if (
      code === 'KeyE' &&
      this.freeRoam &&
      !this.multiplayerActive &&
      this.nearbyStartEvent &&
      !e.repeat
    ) {
      this.startNearbyStage();
      return;
    }

    if (code === 'KeyC' && !e.repeat) {
      this.cycleCameraMode();
      return;
    }

    if (code === 'KeyR') {
      if (!e.repeat) this.triggerRecover();
      return;
    }
    if (code === 'KeyH' && !e.repeat) {
      this.toggleHeadlights();
      return;
    }
    if (code === 'KeyG' && !e.repeat) {
      this.triggerHorn();
      return;
    }
    if (code === 'KeyW' || code === 'ArrowUp') this.input.throttle = true;
    if (code === 'KeyS' || code === 'ArrowDown') this.input.brake = true;
    if (code === 'KeyA' || code === 'ArrowLeft') this.input.left = true;
    if (code === 'KeyD' || code === 'ArrowRight') this.input.right = true;
    if (code === 'Space') this.input.handbrake = true;
    if (code === 'ShiftLeft' || code === 'ShiftRight' || code === 'KeyN' || code === 'KeyB') {
      this.input.nitro = true;
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    const code = e.code;
    if (code === 'KeyE' && this.mpAttackActive) {
      this.triggerAttackItemUp();
      return;
    }
    if (code === 'KeyW' || code === 'ArrowUp') this.input.throttle = false;
    if (code === 'KeyS' || code === 'ArrowDown') this.input.brake = false;
    if (code === 'KeyA' || code === 'ArrowLeft') this.input.left = false;
    if (code === 'KeyD' || code === 'ArrowRight') this.input.right = false;
    if (code === 'Space') this.input.handbrake = false;
    if (code === 'ShiftLeft' || code === 'ShiftRight' || code === 'KeyN' || code === 'KeyB') {
      this.input.nitro = false;
    }
  };

  private scheduleNextTick(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      this.afterDraw(() => {
        if (!this.disposed) this.tick(performance.now());
      });
      return;
    }
    const minIntervalMs = getTargetFrameIntervalMs(
      this.graphicsSettings.fpsLimit,
      this.graphicsSettings.batterySaver
    );
    if (minIntervalMs > 0) {
      const elapsed = performance.now() - this.lastRenderTickMs;
      const waitMs = Math.max(0, minIntervalMs - elapsed);
      if (waitMs > 2) {
        this.frameId = window.setTimeout(() => {
          if (!this.disposed) {
            this.frameId = requestAnimationFrame((now) => this.tick(now));
          }
        }, waitMs - 1);
        return;
      }
    }
    this.frameId = requestAnimationFrame((now) => this.tick(now));
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    let polls = 0;
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      polls++;
      const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
      if (state === gl.UNSIGNALED && polls < 40) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 130);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private updatePerfStats(rawFrameMs: number): void {
    this.smoothedFrameMs = this.smoothedFrameMs * 0.88 + rawFrameMs * 0.12;
    this.frameMsRing[this.frameMsCursor] = rawFrameMs;
    this.frameMsCursor = (this.frameMsCursor + 1) % this.frameMsRing.length;
    if (this.frameMsFilled < this.frameMsRing.length) this.frameMsFilled++;
    let p95FrameTimeMs = this.smoothedFrameMs;
    if (this.frameMsFilled >= 10) {
      const slice = Array.from(this.frameMsRing.subarray(0, this.frameMsFilled)).sort((a, b) => a - b);
      const idx = Math.min(slice.length - 1, Math.floor(slice.length * 0.95));
      p95FrameTimeMs = Math.round(slice[idx] * 10) / 10;
    }

    this.perfStats.frameTimeMs = Math.round(this.smoothedFrameMs * 10) / 10;
    this.perfStats.fps = Math.max(
      1,
      Math.round(1000 / Math.max(1, this.smoothedFrameMs))
    );
    this.perfStats.drawCalls = this.renderer.info.render.calls;
    this.perfStats.triangles = this.renderer.info.render.triangles;
    this.perfStats.loadedChunks = this.world?.chunkManager.getLoadedChunkCount() ?? 0;
    this.perfStats.renderScale = Math.round(
      this.graphicsSettings.resolutionScale * this.adaptiveQualityScale * 100
    ) / 100;
    this.perfStats.presetLabel = this.graphicsSettings.preset;

    const fallbackList: string[] = [];
    const hdriFb = this.hdriEnv?.getActiveFallback();
    if (hdriFb) fallbackList.push(hdriFb);
    const postFb = this.postProcessor?.getActiveFallback();
    if (postFb) fallbackList.push(postFb);
    if (!this.scene.environment) fallbackList.push('car-metalness-clamp');

    const vegErrors =
      this.vegLibrary?.stats.filter((s) => s.status === 'error').length ?? 0;
    const carErrors =
      this.glbLibrary?.getStatusList().filter((s) => s.status === 'error').length ?? 0;

    let glErrCode = 'OK';
    try {
      const gl = this.renderer.getContext();
      const err = gl.getError();
      if (err !== gl.NO_ERROR) glErrCode = `0x${err.toString(16)}`;
    } catch {
      glErrCode = 'ERR';
    }

    this.perfStats.diag = {
      buildRev: RENDER_BUILD_REV,
      preset: this.graphicsSettings.preset,
      mobileProfile: this.isMobilePerf,
      desktopGlMode: this.desktopGlOverride,
      diagView: this.diagShaderView,
      glError: glErrCode,
      webglVersion: this.gpuCaps.isWebGL2 ? 'WebGL2' : 'WebGL1',
      gpuRenderer: this.gpuCaps.rendererName.slice(0, 42),
      maxTextureSize: this.gpuCaps.maxTextureSize,
      maxTextureUnits: this.gpuCaps.maxTextureUnits,
      floatBuffer: this.gpuCaps.extColorBufferFloat,
      halfFloatBuffer: this.gpuCaps.extColorBufferHalfFloat,
      floatLinear: this.gpuCaps.oesTexFloatLinear,
      halfFloatLinear: this.gpuCaps.oesTexHalfFloatLinear,
      postFxMode: this.postProcessor?.getActiveMode() ?? 'direct-render',
      envMapActive: Boolean(this.scene.environment),
      contextLost: this.contextLost,
      textureCount: this.renderer.info.memory.textures,
      geometryCount: this.renderer.info.memory.geometries,
      weather: this.getEffectiveWeather(),
      timePhase: this.lastFixedTimePhase,
      exposure: Math.round(this.renderer.toneMappingExposure * 100) / 100,
      vegErrors,
      carErrors,
      fallbacks: fallbackList,
      p95FrameTimeMs,
      activeParticles: this.enhancedParticles?.getActiveParticleCount() ?? 0,
      adaptiveLowQuality: this.adaptiveLowQuality,
      net: this.netDiagProvider?.() ?? undefined,
    };

    // Adaptive quality scaling with hysteresis (only when autoOptimize is enabled & hardware GPU)
    if (!this.isSoftwareGl && this.graphicsSettings.autoOptimize) {
      const targetFps =
        this.graphicsSettings.batterySaver
          ? 30
          : typeof this.graphicsSettings.fpsLimit === 'number'
            ? this.graphicsSettings.fpsLimit
            : this.isMobilePerf
              ? 45
              : 60;
      const step = stepAdaptiveScale({
        currentScale: this.adaptiveQualityScale,
        avgFrameMs: this.smoothedFrameMs,
        targetFps,
        dtSec: rawFrameMs / 1000,
        lowTimerSec: this.adaptiveLowTimer,
        highTimerSec: this.adaptiveHighTimer,
      });
      this.adaptiveLowTimer = step.lowTimerSec;
      this.adaptiveHighTimer = step.highTimerSec;
      if (step.changed) {
        this.adaptiveQualityScale = step.nextScale;
        const w = this.container.clientWidth || window.innerWidth;
        const h = this.container.clientHeight || window.innerHeight;
        if (w > 0 && h > 0) {
          this.applyRendererResolution(w, h);
        }
      }
    }

    // Reversible prop density fallback with hysteresis so temporary spikes never lock low quality forever
    if (!this.isSoftwareGl) {
      const lqStep = stepAdaptiveLowQuality({
        currentlyLow: this.adaptiveLowQuality,
        avgFrameMs: this.smoothedFrameMs,
        dtSec: rawFrameMs / 1000,
        slowTimerSec: this.slowFrameSeconds,
        fastTimerSec: this.fastFrameSeconds,
      });
      this.slowFrameSeconds = lqStep.slowTimerSec;
      this.fastFrameSeconds = lqStep.fastTimerSec;
      if (lqStep.changed) {
        this.adaptiveLowQuality = lqStep.nextLow;
        this.world?.chunkManager.setLowQuality(lqStep.nextLow);
      }
    }
  }

  private tick(now: number): void {
    if (this.disposed) return;
    const rawMs = Math.max(1, now - this.lastTimestamp);
    const rawDt = rawMs / 1000;
    this.lastTimestamp = now;
    const dt = Math.min(rawDt, RALLY_TUNING.maxFrameDt);
    if (this.timeTransitionFrom && this.timeTransitionElapsedSec < MANUAL_TIME_TRANSITION_SEC) {
      this.timeTransitionElapsedSec = Math.min(
        MANUAL_TIME_TRANSITION_SEC,
        this.timeTransitionElapsedSec + dt
      );
    }

    const padSnap = this.pollGamepad();

    if (this.screen === 'playing' || (this.screen === 'paused' && this.multiplayerActive)) {
      if (!this.freeRoam && this.countdownTimer > 0) {
        const prevCeil = Math.ceil(this.countdownTimer);
        this.countdownTimer = Math.max(0, this.countdownTimer - dt);
        const nextCeil = Math.ceil(this.countdownTimer);
        if (prevCeil !== this.lastBeepSecond && prevCeil >= 1 && prevCeil <= 3) {
          this.lastBeepSecond = prevCeil;
          this.audio.playCountdownBeep(false);
        }
        if (nextCeil === 0 && this.lastBeepSecond !== 0) {
          this.lastBeepSecond = 0;
          this.audio.playCountdownBeep(true);
        }
      }

      if (this.botImpactCooldown > 0) {
        this.botImpactCooldown = Math.max(0, this.botImpactCooldown - dt);
      }
      if (this.nitroRumbleCooldown > 0) {
        this.nitroRumbleCooldown = Math.max(0, this.nitroRumbleCooldown - dt);
      }
      if (this.impactRumbleCooldown > 0) {
        this.impactRumbleCooldown = Math.max(0, this.impactRumbleCooldown - dt);
      }

      const isPausedMp = this.screen === 'paused';
      const raceActive =
        (this.freeRoam || this.countdownTimer <= 0) && !this.car.finished;
      const mergedInput: InputState = isPausedMp
        ? {
            throttle: false,
            brake: false,
            left: false,
            right: false,
            handbrake: false,
            nitro: false,
          }
        : {
            throttle:
              this.input.throttle ||
              this.touchInputs.throttle ||
              padSnap.throttleAmount > 0.12,
            brake:
              this.input.brake ||
              this.touchInputs.brake ||
              padSnap.brakeAmount > 0.12,
            left:
              this.input.left ||
              this.touchInputs.left ||
              padSnap.steerAmount > 0.15,
            right:
              this.input.right ||
              this.touchInputs.right ||
              padSnap.steerAmount < -0.15,
            handbrake:
              this.input.handbrake ||
              this.touchInputs.handbrake ||
              padSnap.handbrake,
            nitro: Boolean(
              this.input.nitro ||
                this.touchNitroPressed ||
                this.touchInputs.nitro ||
                padSnap.nitro
            ),
            throttleAmount:
              this.input.throttle || this.touchInputs.throttle
                ? 1
                : padSnap.connected
                  ? padSnap.throttleAmount
                  : undefined,
            brakeAmount:
              this.input.brake || this.touchInputs.brake
                ? 1
                : padSnap.connected
                  ? padSnap.brakeAmount
                  : undefined,
            steerAmount:
              this.input.left || this.input.right
                ? (this.input.left ? 1 : 0) - (this.input.right ? 1 : 0)
                : this.touchInputs.steerAmount !== undefined
                  ? Math.max(-1, Math.min(1, this.touchInputs.steerAmount * this.touchSteeringSensitivity))
                  : padSnap.connected
                    ? padSnap.steerAmount
                    : undefined,
          };
      this.activeBrakeInput = Boolean(mergedInput.brake || mergedInput.handbrake);

      this.accumulator += dt;
      while (this.accumulator >= RALLY_TUNING.fixedDt) {
        // Snapshot pre-step pose for sub-step render interpolation (eliminates high-speed frame jitter)
        snapshotCarPose(this.car, this.prevPlayerPose);
        for (let bi = 0; bi < this.bots.length; bi++) {
          snapshotCarPose(this.bots[bi].car, this.bots[bi].prevPose);
        }

        if (raceActive) {
          const drifting =
            this.car.grounded &&
            (Math.abs(this.car.slipAngle) > 0.13 || this.car.handbrake > 0.25);
          const nitroStep = stepAsphaltNitro({
            nitro: this.car.nitro,
            nitroActive: this.car.nitroActive,
            nitroStage: this.car.nitroStage,
            controller: this.nitroController,
            nitroPressed: Boolean(mergedInput.nitro),
            braking: mergedInput.brake,
            drifting,
            airborne: !this.car.grounded,
            speed: this.car.speed,
            dt: RALLY_TUNING.fixedDt,
            nowSec: now * 0.001,
          });
          this.car.nitro = nitroStep.nitro;
          this.car.nitroActive = nitroStep.nitroActive;
          this.car.nitroStage = nitroStep.nitroStage;
          if (nitroStep.activatedStage && nitroStep.activatedStage > 0) {
            this.audio.playNitroActivate(nitroStep.activatedStage);
            if (this.gamepadConnected) {
              const burst =
                nitroStep.activatedStage === 3
                  ? 0.92
                  : nitroStep.activatedStage === 2
                    ? 0.72
                    : 0.56;
              triggerGamepadRumble(burst * 0.75, burst, 175);
              this.nitroRumbleCooldown = 0.14;
            }
          } else if (
            this.gamepadConnected &&
            this.car.nitroActive &&
            this.nitroRumbleCooldown <= 0
          ) {
            const hum =
              this.car.nitroStage === 3
                ? 0.54
                : this.car.nitroStage === 2
                  ? 0.38
                  : 0.26;
            triggerGamepadRumble(hum, hum * 0.45, 110);
            this.nitroRumbleCooldown = 0.09;
          }
        }

        const activeCarPerf =
          !this.activeCustomCarTemplate && !this.previewCustomCarTemplate
            ? GLB_CAR_SPEC_BY_ID[this.career.selectedGlbCar]?.performance
            : undefined;
        const activeStageId = this.freeRoam ? null : this.currentEventId;

        const stepRes = stepCarPhysics(
          this.car,
          mergedInput,
          this.track,
          RALLY_TUNING.fixedDt,
          this.career.selectedUpgrade,
          raceActive,
          this.freeRoam,
          undefined,
          activeCarPerf,
          activeStageId
        );
        this.track = stepRes.activeTrack;

        // Auto-recover if stuck with active drive input for >= 3.0s
        if (raceActive && !this.car.finished) {
          const playerTryingToMove =
            mergedInput.throttle ||
            mergedInput.brake ||
            mergedInput.left ||
            mergedInput.right ||
            Math.abs(mergedInput.steerAmount ?? 0) > 0.2;
          if (playerTryingToMove && this.car.speed < 1.2) {
            this.playerStuckTimer += RALLY_TUNING.fixedDt;
            if (this.playerStuckTimer >= 3.0) {
              this.playerStuckTimer = 0;
              recoverCarToSafeRoad(this.car, this.track);
              snapshotCarPose(this.car, this.prevPlayerPose);
              this.track = getSegmentData(this.car.activeSegmentId);
              this.world?.chunkManager.warmUp(this.car.x, this.car.z);
            }
          } else if (this.car.speed >= 2.2) {
            this.playerStuckTimer = 0;
          }
        } else {
          this.playerStuckTimer = 0;
        }

        if (raceActive) {
          for (let pi = 0; pi < this.nitroPickups.length; pi++) {
            const p = this.nitroPickups[pi];
            if (p.collected || p.segmentId !== this.car.activeSegmentId) continue;
            const dx = p.x - this.car.x;
            const dz = p.z - this.car.z;
            if (dx * dx + dz * dz < 10.5 && Math.abs(p.y - this.car.y) < 3.0) {
              p.collected = true;
              this.car.nitro = Math.min(1, this.car.nitro + 0.35);
              if (this.nitroPickupMeshes[pi]) {
                this.nitroPickupMeshes[pi].visible = false;
              }
              this.audio.playNitroPickup();
            }
          }
        }

        if (!this.freeRoam && !this.multiplayerActive && this.bots.length > 0) {
          const allCars = this.allRaceCarsTmp;
          allCars.length = 0;
          allCars.push(this.car);
          for (let bi = 0; bi < this.bots.length; bi++) {
            allCars.push(this.bots[bi].car);
          }
          const diffProfile = DIFFICULTY_PROFILES[this.career.botDifficulty];
          const botGripScale =
            this.career.botDifficulty === 'hard'
              ? 1.52
              : this.career.botDifficulty === 'medium'
                ? 1.254
                : 1.045;

          for (let bi = 0; bi < this.bots.length; bi++) {
            const bot = this.bots[bi];
            if (!bot.car.finished) {
              const botInput = computeBotDriverInput(
                bot.car,
                this.track,
                allCars,
                this.career.botDifficulty,
                bot.profile
              );
              const botModelId = this.botAssignedModels[bi];
              const botPerf = botModelId ? GLB_CAR_SPEC_BY_ID[botModelId]?.performance : undefined;
              const botCarSpeedBonus = botPerf ? 1 + (botPerf.topSpeedMult - 1) * 0.7 : 1.0;
              const botCarAccelBonus = botPerf ? 1 + (botPerf.accelMult - 1) * 0.7 : 1.0;
              const botRes = stepCarPhysics(
                bot.car,
                botInput,
                this.track,
                RALLY_TUNING.fixedDt,
                this.career.selectedUpgrade,
                raceActive,
                false,
                {
                  accelMult: diffProfile.accelScale * bot.profile.skillBias * botCarAccelBonus,
                  topSpeedMult: diffProfile.maxSpeedScale * bot.profile.skillBias * botCarSpeedBonus,
                  gripMult: botGripScale,
                },
                undefined,
                activeStageId
              );
              if (botRes.stageFinished) {
                bot.finishTimeSec = bot.car.elapsedTime;
              }
              if (raceActive && !bot.car.finished) {
                if (bot.car.speed < 1.2 || bot.car.offRoadFactor > 0.85) {
                  bot.stuckTimer += RALLY_TUNING.fixedDt;
                  if (bot.stuckTimer > 2.6) {
                    recoverCarToSafeRoad(bot.car, this.track);
                    snapshotCarPose(bot.car, bot.prevPose);
                    bot.stuckTimer = 0;
                  }
                } else if (bot.car.speed > 4.0 && bot.car.offRoadFactor < 0.3) {
                  bot.stuckTimer = 0;
                }
              }
            }
          }

          // Two-pass OBB SAT car-to-car collision resolution prevents overlap or collapse
          let maxPlayerBotBump = 0;
          for (let pass = 0; pass < 2; pass++) {
            const colRes = resolveCarToCarCollisions(allCars, this.track, this.car);
            if (colRes.playerImpactStrength > maxPlayerBotBump) {
              maxPlayerBotBump = colRes.playerImpactStrength;
            }
          }
          if (maxPlayerBotBump > 0.14 && this.botImpactCooldown <= 0) {
            this.audio.playWallImpact(maxPlayerBotBump);
            if (this.gamepadConnected) {
              triggerGamepadRumble(
                Math.min(1, maxPlayerBotBump * 0.8),
                Math.min(1, maxPlayerBotBump),
                170
              );
            }
            this.botImpactCooldown = 0.18;
          }
        }

        this.accumulator -= RALLY_TUNING.fixedDt;

        if (stepRes.checkpointCrossed !== null && !stepRes.stageFinished) {
          this.audio.playCheckpointChime();
        }
        if (stepRes.wallImpactStrength > 0.12) {
          this.audio.playWallImpact(stepRes.wallImpactStrength);
          if (this.gamepadConnected && this.impactRumbleCooldown <= 0) {
            triggerGamepadRumble(
              Math.min(1, stepRes.wallImpactStrength * 0.72),
              Math.min(1, stepRes.wallImpactStrength * 0.95),
              165
            );
            this.impactRumbleCooldown = 0.14;
          }
        }
        if (stepRes.stageFinished && !this.freeRoam && !this.stageFinishEmitted) {
          this.stageFinishEmitted = true;
          const playerCarId = this.career.selectedGlbCar;
          const playerCarName =
            GLB_CAR_SPEC_BY_ID[playerCarId]?.label ?? 'Gold Mustang';

          if (this.multiplayerActive) {
            this.callbacks.onMultiplayerTelemetry?.(
              0,
              {
                car: this.car,
                headlightsOn: this.isHeadlightsActive(),
                driftScore: this.driftAccumulatedScore,
                drifting: false,
                raceStatus: 'finished',
                finishTimeSec: this.car.elapsedTime,
              },
              true
            );
            this.callbacks.onLocalTelemetry?.({
              x: this.car.x,
              y: this.car.y,
              z: this.car.z,
              yaw: this.car.yaw,
              vx: this.car.vx,
              vz: this.car.vz,
              speed: this.car.speed,
              steerAngle: this.car.steerAngle,
              brake: this.activeBrakeInput,
              nitroActive: this.car.nitroActive,
              nitroStage: this.car.nitroStage,
              currentS: this.track.totalLength,
              checkpointIndex: this.car.nextCheckpointIndex,
              finished: true,
              finishTimeSec: this.car.elapsedTime,
              raceStatus: 'finished',
            });
            const mpStandings = computeRaceStandings(
              this.getMultiplayerRacerProgressInputs()
            );
            this.audio.playFinishFanfare();
            this.audio.silence();
            const finishPayload: StageFinishPayload = {
              runId: this.activeRunId,
              eventId: this.currentEventId,
              stageTime: this.car.elapsedTime,
              racePosition: mpStandings.playerPosition,
              totalRacers: mpStandings.standings.length,
              standings: mpStandings.standings,
              botDifficulty: this.multiplayerDifficulty,
              playerCarId,
              playerCarName,
            };
            this.callbacks.onMultiplayerFinish?.(finishPayload);
            this.emitHud();
            break;
          }

          const finalStandings = buildFinalRaceStandings(
            this.getRacerProgressInputs(),
            this.track.totalLength,
            this.car.elapsedTime,
            this.career.botDifficulty
          );
          this.audio.playFinishFanfare();
          this.audio.silence();
          this.clearInputs();
          this.screen = 'gameover';
          this.lastScreenChangeAtMs = performance.now();
          document.body.dataset.state = 'gameover';
          this.callbacks.onStageFinished({
            runId: this.activeRunId,
            eventId: this.currentEventId,
            stageTime: this.car.elapsedTime,
            racePosition: finalStandings.playerPosition,
            totalRacers: 1 + this.bots.length,
            standings: finalStandings.standings,
            botDifficulty: this.career.botDifficulty,
            playerCarId,
            playerCarName,
          });
          this.callbacks.onScreenChange('gameover');
          this.emitHud();
          break;
        }
      }

      if (this.getActiveTimeKey() === 'auto') {
        this.autoCycleElapsedSec =
          (this.autoCycleElapsedSec + dt) % AUTO_CYCLE_DURATION_SEC;
      }
      const lighting = this.getLighting();

      // Stream terrain/prop chunks around car & preload ahead by velocity
      this.world?.chunkManager.update(
        this.car.x,
        this.car.z,
        this.car.vx,
        this.car.vz,
        this.car.speed
      );
      this.foliageParticles.setVisible(true);
      this.foliageParticles.update(
        dt,
        this.world?.chunkManager.getWindUniform().value ?? 0,
        this.car.x,
        this.car.y,
        this.car.z
      );
      this.updateRegionalAtmosphere(lighting);

      this.nearbyStartEvent =
        this.freeRoam && !this.multiplayerActive
          ? findNearbyStageStart(this.car.x, this.car.z)
          : null;

      this.updateDustAndTracks(dt);
      this.audio.updateContinuous({
        active: !this.car.finished,
        rpm: this.car.rpm,
        throttle: this.car.throttle,
        speed: this.car.speed,
        slipRatio: Math.abs(this.car.slipAngle),
        surface: this.car.surface,
        grounded: this.car.grounded,
        nitroActive: this.car.nitroActive,
        nitroStage: this.car.nitroStage,
        braking: this.activeBrakeInput,
        gear: this.car.gear,
        carId: this.career.selectedGlbCar,
      });

      const renderAlpha = raceActive
        ? Math.max(0, Math.min(1, this.accumulator / RALLY_TUNING.fixedDt))
        : 1;
      const smoothPlayerPose = interpolatePose(
        this.prevPlayerPose,
        this.car,
        renderAlpha,
        this.renderPoseTmp
      );

      this.syncCarTransform(smoothPlayerPose);
      this.syncBotTransforms(renderAlpha);
      if (this.multiplayerActive) {
        const isDriftingNow =
          this.car.speed > 5.5 && Math.abs(this.car.slipAngle) > 0.22;
        if (isDriftingNow) {
          this.driftAccumulatedScore += dt * this.car.speed * 14;
        }
        if (this.mpSessionIdActive) {
          const sampleFn =
            this.callbacks.sampleRemotePlayer ?? (() => null);
          this.remoteController.update({
            dtSec: dt,
            localCarX: this.car.x,
            localCarY: this.car.y,
            localCarZ: this.car.z,
            visible: true,
            nightFactor: lighting.headlightLevel,
            samplePlayer: sampleFn,
          });
          // Soft separation impulse when Collisions enabled and spawn protection has ended
          // Attack mode always uses ghost car contact (weapon hits stay active).
          if (
            this.mpCollisionsEnabled &&
            !this.mpAttackActive &&
            Date.now() > this.mpSpawnProtectionUntilMs
          ) {
            const others = this.remoteController.getRemotePositions();
            for (const rem of others) {
              const dx = this.car.x - rem.x;
              const dz = this.car.z - rem.z;
              const distSq = dx * dx + dz * dz;
              if (distSq > 0.001 && distSq < 6.2) {
                const dist = Math.sqrt(distSq);
                const push = (2.5 - dist) * 0.45;
                this.car.x += (dx / dist) * push;
                this.car.z += (dz / dist) * push;
                this.car.vx += (dx / dist) * 1.8;
                this.car.vz += (dz / dist) * 1.8;
              }
            }
          }
          if (this.mpAttackActive) {
            this.stepAttackCombat(dt, !isPausedMp);
          }
          this.callbacks.onMultiplayerTelemetry?.(dt, {
            car: this.car,
            headlightsOn: this.isHeadlightsActive(lighting),
            driftScore: this.driftAccumulatedScore,
            drifting: isDriftingNow,
            raceStatus: this.car.finished
              ? 'finished'
              : !this.freeRoam && this.countdownTimer > 0
                ? 'grid'
                : 'racing',
            finishTimeSec: this.car.finished ? this.car.elapsedTime : null,
          });
        } else {
          this.syncRemoteTransforms(dt, now);
          this.remoteTelemetryEmitTimer += dt;
          if (this.remoteTelemetryEmitTimer >= 0.08) {
            this.remoteTelemetryEmitTimer = 0;
            this.callbacks.onLocalTelemetry?.({
              x: this.car.x,
              y: this.car.y,
              z: this.car.z,
              yaw: this.car.yaw,
              vx: this.car.vx,
              vz: this.car.vz,
              speed: this.car.speed,
              steerAngle: this.car.steerAngle,
              brake: this.activeBrakeInput,
              nitroActive: this.car.nitroActive,
              nitroStage: this.car.nitroStage,
              currentS: this.car.currentS,
              checkpointIndex: this.car.nextCheckpointIndex,
              finished: this.car.finished,
              finishTimeSec: this.car.finished ? this.car.elapsedTime : null,
              raceStatus: this.car.finished
                ? 'finished'
                : this.countdownTimer > 0
                  ? 'grid'
                  : 'racing',
            });
          }
        }
      }
      this.updateChaseCamera(dt, smoothPlayerPose);
      this.updateSunFollow(lighting);
      this.updateDynamicStreetAndHeadlights(smoothPlayerPose, lighting);

      for (let pi = 0; pi < this.nitroPickupMeshes.length; pi++) {
        const grp = this.nitroPickupMeshes[pi];
        if (grp.visible) {
          grp.rotation.y += dt * 2.2;
        }
      }

      this.hudTimer += dt;
      const hudInterval = this.isMobilePerf ? 0.1 : 0.066;
      if (this.hudTimer >= hudInterval) {
        this.hudTimer = 0;
        this.emitHud();
      }

      this.world?.updateAnimatedProps(
        now * 0.001,
        this.car.x,
        this.car.z,
        this.getSkyAnimationOptions(lighting)
      );
      this.syncWeatherVisuals(this.getEffectiveWeather());
      this.updateWeatherParticles(dt);
    } else if (this.screen === 'title') {
      this.audio.silence();
      this.titleOrbitAngle = (this.titleOrbitAngle + dt * 0.55) % (Math.PI * 2);
      if (this.career.timeOfDay === 'auto') {
        this.autoCycleElapsedSec =
          (this.autoCycleElapsedSec + dt) % AUTO_CYCLE_DURATION_SEC;
      }
      const lighting = this.getLighting();
      this.updateRegionalAtmosphere(lighting);
      this.updateSunFollow(lighting);
      const showcasePose = this.getTitleShowcasePose();
      this.syncCarTransform(showcasePose);
      this.updateDynamicStreetAndHeadlights(showcasePose, lighting);
      this.updateWorkshopShowcaseCamera(dt);
    } else {
      this.audio.silence();
      if (this.timeTransitionFrom) {
        const lighting = this.getLighting();
        this.updateRegionalAtmosphere(lighting);
        this.updateSunFollow(lighting);
        this.updateDynamicStreetAndHeadlights(this.car, lighting);
        this.world?.updateAnimatedProps(
          now * 0.001,
          this.car.x,
          this.car.z,
          this.getSkyAnimationOptions(lighting)
        );
        if (!this.isSoftwareGl) {
          this.renderSceneFrame(lighting);
        }
      } else if (!this.isSoftwareGl) {
        this.renderSceneFrame();
      }
      this.scheduleNextTick();
      return;
    }

    this.lastRenderTickMs = now;
    this.renderSceneFrame();
    this.updatePerfStats(rawMs);
    this.scheduleNextTick();
  }

  private applyRigTransform(
    rig: RallyCarRig,
    pose: CarRenderPose,
    brakeActive: boolean
  ): void {
    // Visual road ribbon sits +0.025m above mathematical roadbed; lift tires cleanly to match during driving
    const roadDeckClearance = this.screen === 'title' ? 0 : 0.028;
    rig.group.position.set(
      pose.x,
      pose.y + roadDeckClearance + pose.suspensionOffset,
      pose.z
    );
    rig.group.rotation.y = pose.yaw;

    rig.bodyGroup.rotation.z = pose.roll;
    rig.bodyGroup.rotation.x = pose.pitch;

    rig.frontLeftSteer.rotation.y = pose.steerAngle * 0.68;
    rig.frontRightSteer.rotation.y = pose.steerAngle * 0.68;
    for (const wg of rig.wheelSpinGroups) {
      wg.rotation.x = -pose.wheelSpinAngle;
    }

    const brakeEmissive = brakeActive ? 1.32 : 0.14;
    rig.brakeLightsMat.emissive.setHex(0xff0000);
    rig.brakeLightsMat.emissiveIntensity = brakeEmissive;
    if (rig.brakeLightMats) {
      for (const bm of rig.brakeLightMats) {
        bm.emissive.setHex(0xff0000);
        bm.emissiveIntensity = brakeEmissive;
      }
    }
    if (rig.brakeGlowGroup) {
      rig.brakeGlowGroup.visible = brakeActive;
    }

    const clampedSusp = Math.max(-0.08, Math.min(0.08, pose.suspensionOffset));
    rig.shadowDisc.position.y = Math.max(0.044, 0.052 - clampedSusp * 0.5);
  }

  private getTitleShowcasePose(): CarRenderPose {
    const pose = this.renderPoseTmp;
    pose.x = 0;
    pose.y = 0;
    pose.z = 0;
    pose.vx = 0;
    pose.vz = 0;
    pose.speed = 0;
    pose.yaw = this.titleOrbitAngle;
    pose.steerAngle = 0;
    pose.wheelSpinAngle = 0;
    pose.suspensionOffset = 0;
    pose.roll = 0;
    pose.pitch = 0;
    return pose;
  }

  private syncCarTransform(pose?: CarRenderPose): void {
    if (!this.carRig) return;
    const effectivePose =
      pose ?? (this.screen === 'title' ? this.getTitleShowcasePose() : this.car);
    const braking =
      this.screen === 'playing' &&
      (this.car.brake > 0.08 ||
        this.car.handbrake > 0.08 ||
        this.activeBrakeInput ||
        this.input.brake ||
        this.input.handbrake);
    this.applyRigTransform(this.carRig, effectivePose, braking);
    if (this.playerNitroFlames && this.nitroFlameMat) {
      const firing = this.screen === 'playing' && this.car.nitroActive;
      this.playerNitroFlames.visible = firing;
      if (firing) {
        const tierColor = NITRO_TIERS[this.car.nitroStage].colorHex;
        this.nitroFlameMat.uniforms.uColor.value.setHex(tierColor);
        this.nitroFlameMat.uniforms.uTime.value = (performance.now() * 0.001) % 1000;
        const flicker = 0.88 + Math.random() * 0.42 + (this.car.nitroStage - 1) * 0.28;
        this.nitroFlameMat.uniforms.uIntensity.value = 0.92 + (this.car.nitroStage - 1) * 0.14;
        for (const child of this.playerNitroFlames.children) {
          if (child instanceof THREE.Mesh) {
            child.scale.set(1 + (this.car.nitroStage - 1) * 0.14, 1 + (this.car.nitroStage - 1) * 0.14, flicker);
          }
        }
      }
    }
    if (this.screen === 'title') {
      document.body.dataset.previewTurntableAngle = this.titleOrbitAngle.toFixed(3);
    }
  }

  private syncBotTransforms(alpha = 1): void {
    const showBots = !this.freeRoam && !this.multiplayerActive && this.screen !== 'title';
    for (const bot of this.bots) {
      if (!bot.rig) continue;
      bot.rig.group.visible = showBots;
      if (showBots) {
        const pose =
          alpha < 1
            ? interpolatePose(bot.prevPose, bot.car, alpha, this.botRenderPoseTmp)
            : bot.car;
        const braking = bot.car.brake > 0.1 || bot.car.handbrake > 0.1;
        this.applyRigTransform(bot.rig, pose, braking);
      }
    }
  }

  private syncRemoteTransforms(dt: number, nowPerfMs: number): void {
    if (!this.multiplayerActive) return;
    const estServerNow = nowPerfMs + this.serverNowOffsetEstimateMs;
    const pose = this.botRenderPoseTmp;

    for (const entry of this.remoteRacers.values()) {
      if (!entry.rig) continue;
      const isVisible = this.screen !== 'title' && entry.state.raceStatus !== 'retired';
      entry.rig.group.visible = isVisible;
      if (!isVisible) continue;

      const latest = entry.state.telemetry;
      if (latest) {
        const targetTimeMs = entry.state.connected
          ? estServerNow - 65
          : latest.updatedAt;
        const sampled = interpolateTelemetrySample(
          entry.prevTelemetry,
          latest,
          targetTimeMs
        );
        entry.renderedX = sampled.x;
        entry.renderedY = sampled.y;
        entry.renderedZ = sampled.z;
        entry.renderedYaw = sampled.yaw;
        entry.renderedSpeed = sampled.speed;
      }

      entry.wheelSpinAngle += (entry.renderedSpeed / 0.34) * dt;
      pose.x = entry.renderedX;
      pose.y = entry.renderedY;
      pose.z = entry.renderedZ;
      pose.vx = latest?.vx ?? 0;
      pose.vz = latest?.vz ?? 0;
      pose.speed = entry.renderedSpeed;
      pose.yaw = entry.renderedYaw;
      pose.pitch = 0;
      pose.roll = 0;
      pose.suspensionOffset = 0;
      pose.wheelSpinAngle = entry.wheelSpinAngle;
      pose.steerAngle = latest?.steerAngle ?? 0;

      this.applyRigTransform(entry.rig, pose, Boolean(latest?.brake));
      if (entry.flameGroup && entry.flameMat) {
        const firing = Boolean(latest?.nitroActive && entry.state.connected);
        entry.flameGroup.visible = firing;
        if (firing && latest) {
          entry.flameMat.uniforms.uColor.value.setHex(NITRO_TIERS[latest.nitroStage].colorHex);
          entry.flameMat.uniforms.uTime.value = (performance.now() * 0.001) % 1000;
          const flicker = 0.88 + Math.random() * 0.42 + (latest.nitroStage - 1) * 0.28;
          for (const child of entry.flameGroup.children) {
            if (child instanceof THREE.Mesh) {
              child.scale.set(1, 1, flicker);
            }
          }
        }
      }

      // Generate local continuous skid ribbons for nearby remote multiplayer cars (zero Firebase payload)
      const distSqPlayer =
        (entry.renderedX - this.car.x) * (entry.renderedX - this.car.x) +
        (entry.renderedZ - this.car.z) * (entry.renderedZ - this.car.z);
      if (distSqPlayer < 140 * 140 && entry.state.connected && entry.renderedSpeed > 4.0) {
        const velYaw = Math.hypot(pose.vx, pose.vz) > 2.0 ? Math.atan2(-pose.vx, -pose.vz) : pose.yaw;
        let slip = velYaw - pose.yaw;
        while (slip > Math.PI) slip -= Math.PI * 2;
        while (slip < -Math.PI) slip += Math.PI * 2;
        const weatherNow = this.getEffectiveWeather();
        this.skidDecals.sampleVehicle({
          vehicleId: `remote_${entry.state.uid}`,
          x: entry.renderedX,
          y: entry.renderedY,
          z: entry.renderedZ,
          yaw: entry.renderedYaw,
          pitch: 0,
          roll: 0,
          speed: entry.renderedSpeed,
          slipAngle: slip,
          brake: latest?.brake ? 0.9 : 0,
          handbrake: 0,
          grounded: true,
          surface: weatherNow === 'rain' ? 'wet_pavement' : 'dry_pavement',
          isSnowWeather: weatherNow === 'snow',
          isWetWeather: weatherNow === 'rain',
        });
      } else {
        this.skidDecals.breakVehicleTrail(`remote_${entry.state.uid}`);
      }
    }
  }

  private updateSunFollow(lighting?: EvaluatedTimeLighting): void {
    const preset = lighting ?? this.getLighting();
    const [sx, sy, sz] = preset.sunDir;
    const rawX = this.screen === 'title' ? 0 : this.car.x;
    const anchorY = this.screen === 'title' ? 0 : this.car.y;
    const rawZ = this.screen === 'title' ? 0 : this.car.z;
    const texel = this.shadowTexelWorld || 56 / 1024;
    const anchorX = Math.round(rawX / texel) * texel;
    const anchorZ = Math.round(rawZ / texel) * texel;
    this.sunLight.position.set(anchorX + sx, anchorY + sy, anchorZ + sz);
    this.sunLight.target.position.set(anchorX, anchorY, anchorZ);
    this.sunLight.target.updateMatrixWorld();

    this.rimLight.position.set(
      rawX - sx * 0.75,
      anchorY + Math.max(36, sy * 0.9),
      rawZ - sz * 0.75
    );
  }

  private updateDynamicStreetAndHeadlights(
    pose?: CarRenderPose,
    lighting?: EvaluatedTimeLighting
  ): void {
    const p = pose ?? this.car;
    const preset = lighting ?? this.getLighting();
    const streetLvl = preset.streetLightLevel;
    const fwdX = -Math.sin(p.yaw);
    const fwdZ = -Math.cos(p.yaw);

    // Position the pooled warm street PointLights on the nearest street lamps around/ahead of player
    if (streetLvl > 0.02 && this.world) {
      const lamps = this.world.chunkManager.getStreetLamps();
      const focusX = p.x + fwdX * 18;
      const focusZ = p.z + fwdZ * 18;
      const count = this.streetPointLights.length;
      const bestIdx = this.streetLightBestIdx;
      const bestDist = this.streetLightBestDist;
      for (let k = 0; k < count; k++) {
        bestIdx[k] = -1;
        bestDist[k] = Infinity;
      }

      for (let i = 0; i < lamps.length; i++) {
        const lp = lamps[i];
        const dx = lp.headX - focusX;
        const dz = lp.headZ - focusZ;
        const d2 = dx * dx + dz * dz;
        if (d2 > 220 * 220) continue;
        // Insert into small top-K nearest list
        for (let k = 0; k < count; k++) {
          if (d2 < bestDist[k]) {
            for (let m = count - 1; m > k; m--) {
              bestDist[m] = bestDist[m - 1];
              bestIdx[m] = bestIdx[m - 1];
            }
            bestDist[k] = d2;
            bestIdx[k] = i;
            break;
          }
        }
      }

      const intensity = streetLvl * 52;
      for (let k = 0; k < count; k++) {
        const light = this.streetPointLights[k];
        const idx = bestIdx[k];
        if (idx >= 0) {
          const lp = lamps[idx];
          light.intensity = intensity;
          light.position.set(lp.headX, lp.headY - 0.35, lp.headZ);
        } else {
          light.intensity = 0;
        }
      }
    } else {
      for (let k = 0; k < this.streetPointLights.length; k++) {
        this.streetPointLights[k].intensity = 0;
      }
    }

    // Player car forward headlights & lens glow: on at night OR when manually toggled with [H]
    const manualOn = this.localHeadlightsManual;
    const headLvl =
      manualOn === true
        ? Math.max(0.9, preset.headlightLevel)
        : manualOn === false
          ? 0
          : preset.headlightLevel;
    const lensGlow = headLvl > 0.02 ? headLvl * 1.35 : 0;
    if (this.carRig?.headlightMats) {
      for (const m of this.carRig.headlightMats) {
        m.emissiveIntensity = lensGlow;
      }
    }
    for (const bot of this.bots) {
      if (bot.rig?.headlightMats) {
        for (const m of bot.rig.headlightMats) {
          m.emissiveIntensity = preset.headlightLevel > 0.02 ? preset.headlightLevel * 1.35 : 0;
        }
      }
    }

    if (headLvl > 0.02) {
      this.headlightSpot.intensity = headLvl * 78;
      this.headlightSpot.position.set(p.x + fwdX * 1.9, p.y + 0.85, p.z + fwdZ * 1.9);
      this.headlightSpot.target.position.set(
        p.x + fwdX * 28,
        p.y + 0.12,
        p.z + fwdZ * 28
      );
      this.headlightSpot.target.updateMatrixWorld();

      this.headlightFill.intensity = headLvl * 9.0;
      this.headlightFill.position.set(p.x + fwdX * 2.35, p.y + 0.72, p.z + fwdZ * 2.35);

      const isPlaying = this.screen !== 'title';
      this.headlightConeMesh.visible = isPlaying;
      if (isPlaying) {
        this.headlightConeMesh.position.set(
          p.x + fwdX * 1.55,
          p.y + 0.08,
          p.z + fwdZ * 1.55
        );
        this.headlightConeMesh.rotation.y = p.yaw;
        const darknessBoost = 0.24 + smoothstep01(preset.headlightLevel) * 0.32;
        this.headlightConeMat.opacity = headLvl * darknessBoost;
      }
    } else {
      this.headlightSpot.intensity = 0;
      this.headlightFill.intensity = 0;
      this.headlightConeMesh.visible = false;
      this.headlightConeMat.opacity = 0;
    }
  }

  private sampleSurfaceYForRainRipple(wx: number, wz: number): number {
    const nearby = getNearbyRoadSamples(wx, wz, 16);
    let bestDistSq = Infinity;
    let bestY: number | null = null;
    for (let i = 0; i < nearby.length; i++) {
      const samp = nearby[i].sample;
      const dx = wx - samp.point.x;
      const dz = wz - samp.point.z;
      const dSq = dx * dx + dz * dz;
      const halfW = samp.width * 0.5 + 1.0;
      if (dSq < bestDistSq) {
        const lat = dx * samp.right.x + dz * samp.right.z;
        const along = dx * samp.tangent.x + dz * samp.tangent.z;
        if (Math.abs(lat) <= halfW && Math.abs(along) <= 12) {
          bestDistSq = dSq;
          bestY = getRoadSurfaceY(samp, lat) + 0.045;
        }
      }
    }
    if (bestY !== null) return bestY;
    const terrainY = this.world ? this.world.terrainColliderHeightAt(wx, wz) : this.car.y;
    return terrainY + 0.045;
  }

  private updateWeatherParticles(dt: number): void {
    // Rotate random weather smoothly in solo / free roam and deterministically in multiplayer
    if (this.screen === 'playing') {
      if (this.multiplayerActive && this.mpWeather === 'random') {
        this.mpWeatherTimerSec += dt;
      } else if (!this.multiplayerActive && this.weatherOverride === 'random') {
        this.randomWeatherTimerSec += dt;
        if (this.randomWeatherTimerSec >= RANDOM_WEATHER_ROTATE_INTERVAL_SEC) {
          this.randomWeatherTimerSec = 0;
          this.resolvedRandomWeather = pickRandomWeather(this.resolvedRandomWeather);
        }
      }
    }

    const weather = this.getEffectiveWeather();
    this.syncWeatherVisuals(weather);

    // Smoothly blend weather lighting, fog density, volumetric banks, and 10-20% snow dusting
    const blendAlpha = 1 - Math.exp(-dt * 1.45);
    this.weatherBlendRain += ((weather === 'rain' ? 1 : 0) - this.weatherBlendRain) * blendAlpha;
    this.weatherBlendMist += ((weather === 'mist' ? 1 : 0) - this.weatherBlendMist) * blendAlpha;
    this.weatherBlendSnow += ((weather === 'snow' ? 1 : 0) - this.weatherBlendSnow) * blendAlpha;
    if (this.weatherBlendRain < 0.004) this.weatherBlendRain = 0;
    if (this.weatherBlendMist < 0.004) this.weatherBlendMist = 0;
    if (this.weatherBlendSnow < 0.004) this.weatherBlendSnow = 0;
    setWorldSnowDust(this.weatherBlendSnow);

    if (this.screen === 'title') {
      this.rainLines.visible = false;
      this.rainRipples.visible = false;
      this.snowStreakRig.mesh.visible = false;
      this.volumetricFogRig.group.visible = false;
      return;
    }

    const tSec = performance.now() * 0.001;
    const cx = this.camera.position.x;
    const cy = this.camera.position.y;
    const cz = this.camera.position.z;
    const fogColor =
      this.scene.fog instanceof THREE.FogExp2
        ? this.scene.fog.color
        : this._fogColorTmp.setHex(0xcfd8e2);

    // Update volumetric fog banks on road & valleys
    this.volumetricFogRig.update(
      dt,
      tSec,
      this.camera.position,
      this.car,
      fogColor,
      this.weatherBlendMist,
      (x, z) => (this.world ? this.world.terrainColliderHeightAt(x, z) : this.car.y)
    );

    if (this.weatherBlendRain > 0.015) {
      this.rainLines.visible = true;
      this.rainRipples.visible = true;
      this.rainMat.uniforms.uOpacity.value = 0.56 * this.weatherBlendRain;
      this.rainMat.uniforms.uColor.value.copy(fogColor).lerp(_cRainStreakTint, 0.55);

      const activeCount = Math.min(
        this.weatherMaxRain,
        getWeatherParticleLimit(this.graphicsSettings.weatherQuality, true)
      );
      this.rainLines.geometry.setDrawRange(0, activeCount * 2);
      const pos = this.rainPosAttr.array as Float32Array;
      const fallSpeed = 34;
      // Apparent rain velocity relative to moving car gives genuine directional motion blur streaking
      const relVx = -this.car.vx * 0.72 - 3.6;
      const relVy = -fallSpeed - this.car.vy * 0.4;
      const relVz = -this.car.vz * 0.72 + 2.2;
      const speedNorm = Math.min(1, this.car.speed / 44);
      const streakDt = 0.048 + speedNorm * 0.088;

      for (let i = 0; i < activeCount; i++) {
        const oi = i * 3;
        const layer = this.rainLayerDepths[i];
        const spanY = layer === 2 ? 64 : layer === 1 ? 46 : 30;
        const minY = layer === 2 ? -14 : layer === 1 ? -10 : -5;
        let oy = this.rainOffsets[oi + 1] - fallSpeed * (layer === 2 ? 0.9 : 1.0) * dt;
        if (oy < minY) oy += spanY;
        this.rainOffsets[oi + 1] = oy;

        const x = cx + this.rainOffsets[oi];
        const y = cy + oy - 4;
        const z = cz + this.rainOffsets[oi + 2];
        const lenScale = layer === 2 ? streakDt * 1.45 : layer === 1 ? streakDt * 1.2 : streakDt;

        const pi = i * 6;
        // Tail (soft fade behind motion direction)
        pos[pi] = x - relVx * lenScale;
        pos[pi + 1] = y - relVy * lenScale;
        pos[pi + 2] = z - relVz * lenScale;
        // Head (bright leading tip)
        pos[pi + 3] = x;
        pos[pi + 4] = y;
        pos[pi + 5] = z;
      }
      this.rainPosAttr.needsUpdate = true;

      // Update animated raindrop splash ripples extending farther down visible road ahead
      const activeRipples = Math.min(
        this.rainRippleMax,
        getRainRippleLimit(this.graphicsSettings.weatherQuality)
      );
      this.rainRipples.count = activeRipples;
      const fwdX = -Math.sin(this.car.yaw);
      const fwdZ = -Math.cos(this.car.yaw);
      const rightX = Math.cos(this.car.yaw);
      const rightZ = -Math.sin(this.car.yaw);
      const progArr = this.rainRippleProgressAttr.array as Float32Array;
      const opArr = this.rainRippleOpacityAttr.array as Float32Array;
      for (let i = 0; i < activeRipples; i++) {
        const r = this.rainRippleData[i];
        r.age += dt;
        const dxCam = r.x - cx;
        const dzCam = r.z - cz;
        if (r.age >= r.life || dxCam * dxCam + dzCam * dzCam > 64 * 64) {
          r.age = r.age >= r.life ? r.age % r.life : Math.random() * 0.2;
          r.life = 0.42 + Math.random() * 0.36;
          r.baseScale = 0.46 + Math.random() * 0.48;
          if (Math.random() < 0.68) {
            const ahead = -4.0 + Math.random() * 58.0;
            const side = (Math.random() - 0.5) * 22.0;
            r.x = this.car.x + fwdX * ahead + rightX * side;
            r.z = this.car.z + fwdZ * ahead + rightZ * side;
          } else {
            r.x = cx + (Math.random() - 0.5) * 64;
            r.z = cz + (Math.random() - 0.5) * 64;
          }
          r.y = this.sampleSurfaceYForRainRipple(r.x, r.z);
        }
        const progress = Math.min(1, r.age / r.life);
        const env = evaluateRainRippleEnvelope(progress);
        progArr[i] = progress;
        opArr[i] = env.opacity * this.weatherBlendRain;
        this.rainRippleDummy.position.set(r.x, r.y, r.z);
        this.rainRippleDummy.rotation.set(0, 0, 0);
        this.rainRippleDummy.scale.setScalar(r.baseScale * env.scale);
        this.rainRippleDummy.updateMatrix();
        this.rainRipples.setMatrixAt(i, this.rainRippleDummy.matrix);
      }
      this.rainRipples.instanceMatrix.needsUpdate = true;
      this.rainRippleProgressAttr.needsUpdate = true;
      this.rainRippleOpacityAttr.needsUpdate = true;
    } else {
      this.rainLines.visible = false;
      this.rainRipples.visible = false;
    }

    if (this.weatherBlendSnow > 0.015) {
      this.snowStreakRig.mesh.visible = true;
      this._camRightV3.setFromMatrixColumn(this.camera.matrixWorld, 0).normalize();
      this._camUpV3.setFromMatrixColumn(this.camera.matrixWorld, 1).normalize();
      const activeCount = Math.min(
        this.weatherMaxSnow,
        getWeatherParticleLimit(this.graphicsSettings.weatherQuality, false)
      );
      this.snowStreakRig.update(
        dt,
        tSec,
        activeCount,
        this.camera.position,
        this._camRightV3,
        this._camUpV3,
        this.car.vx,
        this.car.vy,
        this.car.vz,
        this.weatherBlendSnow
      );
    } else {
      this.snowStreakRig.mesh.visible = false;
    }
  }

  private updateWorkshopShowcaseCamera(dt: number): void {
    // Low automotive showroom framing: brick wall to right, steel ceiling skylights above, Himalayan bay opening left
    const breath = Math.cos(this.titleOrbitAngle * 2) * 0.025;
    _v3A.set(3.25, 1.18 + breath, -4.75);
    _v3B.set(-0.08, 0.72, 0.2);

    const k = 1 - Math.exp(-3.8 * dt);
    if (!this.camInitialized) {
      this.camPos.copy(_v3A);
      this.camLook.copy(_v3B);
      this.camInitialized = true;
    } else {
      this.camPos.lerp(_v3A, k);
      this.camLook.lerp(_v3B, k);
    }
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
  }

  private updateChaseCamera(dt: number, pose: CarRenderPose): void {
    const cfg = RALLY_TUNING.camera;
    const preset = RALLY_TUNING.cameraPresets[this.cameraMode];
    const fwdX = -Math.sin(pose.yaw);
    const fwdZ = -Math.cos(pose.yaw);

    let travelX = fwdX;
    let travelZ = fwdZ;
    if (pose.speed > 4.0 && this.car.forwardSpeed > -1.0) {
      const invSpd = 1 / pose.speed;
      const vxNorm = pose.vx * invSpd;
      const vzNorm = pose.vz * invSpd;
      const blend = cfg.headingVelocityBlend * Math.min(1, (pose.speed - 4) / 10);
      travelX = fwdX * (1 - blend) + vxNorm * blend;
      travelZ = fwdZ * (1 - blend) + vzNorm * blend;
      const len = Math.hypot(travelX, travelZ) || 1;
      travelX /= len;
      travelZ /= len;
    }

    const aheadSample = getSampleAtS(
      this.track,
      Math.min(this.track.totalLength, this.car.currentS + 22)
    );
    const rawSlopeDrop = aheadSample.point.y - pose.y;
    const rawCrestExtra =
      rawSlopeDrop < -1.5 ? Math.min(0.85, -rawSlopeDrop * 0.11) : 0;
    const rawLookPitch = Math.max(
      -1.25,
      Math.min(1.15, rawSlopeDrop * cfg.crestForwardPitchFactor)
    );
    const crestAlpha = 1 - Math.exp(-7.5 * dt);
    this.smoothedCrestHeight += (rawCrestExtra - this.smoothedCrestHeight) * crestAlpha;
    this.smoothedSlopePitch += (rawLookPitch - this.smoothedSlopePitch) * crestAlpha;

    const speedFrac = Math.min(1, pose.speed / RALLY_TUNING.maxForwardSpeed);
    const distBoost = this.cameraMode === 'bird' ? 0.65 : this.cameraMode === 'close' ? 0.3 : 0.5;
    const dynamicDist = preset.distance + speedFrac * distBoost;

    let targetCamX = pose.x - travelX * dynamicDist;
    let targetCamZ = pose.z - travelZ * dynamicDist;
    let targetCamY = pose.y + preset.height + this.smoothedCrestHeight;

    // Keep camera inside steel bridge headroom cleanly when driving chase/close
    if (
      this.track.id === 'ridge_road' &&
      this.track.bridgeRange &&
      this.car.currentS >= this.track.bridgeRange.startS - 14 &&
      this.car.currentS <= this.track.bridgeRange.endS + 14 &&
      this.cameraMode !== 'bird'
    ) {
      targetCamY = Math.min(targetCamY, pose.y + 4.95);
    }

    if (this.world) {
      const groundAtCam = this.world.terrainColliderHeightAt(targetCamX, targetCamZ);
      const minAllowedY = groundAtCam + cfg.minTerrainClearance;
      if (targetCamY < minAllowedY) {
        targetCamY = minAllowedY;
      }
      if (groundAtCam > pose.y + preset.height - 0.5) {
        targetCamX = (targetCamX + pose.x) * 0.5;
        targetCamZ = (targetCamZ + pose.z) * 0.5;
      }
    }

    _v3A.set(targetCamX, targetCamY, targetCamZ);
    _v3B.set(
      pose.x + travelX * preset.lookAheadDist,
      pose.y + preset.lookHeightOffset + this.smoothedSlopePitch * 0.3,
      pose.z + travelZ * preset.lookAheadDist
    );

    // Advance camera smoothly along interpolated pose velocity to eliminate high-speed frame jitter
    this.camPos.x += pose.vx * dt;
    this.camPos.z += pose.vz * dt;
    this.camLook.x += pose.vx * dt;
    this.camLook.z += pose.vz * dt;

    const posAlpha = 1 - Math.exp(-cfg.positionLag * dt);
    const lookAlpha = 1 - Math.exp(-cfg.lookLag * dt);
    this.camPos.lerp(_v3A, posAlpha);
    this.camLook.lerp(_v3B, lookAlpha);

    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);

    const nitroFovBonus = this.car.nitroActive
      ? this.car.nitroStage === 3
        ? 8.5
        : this.car.nitroStage === 2
          ? 6.2
          : 4.2
      : 0;
    const targetFov = preset.fovBase + speedFrac * cfg.fovSpeedBoost + nitroFovBonus;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov += (targetFov - this.camera.fov) * (1 - Math.exp(-5.5 * dt));
      this.camera.updateProjectionMatrix();
    }
  }

  private updateDustAndTracks(dt: number): void {
    const weather = this.getEffectiveWeather();
    const isSnow = weather === 'snow';
    const isWet = weather === 'rain' || this.car.surface === 'wet_pavement';

    this.enhancedParticles.update(dt, this.camera, {
      x: this.car.x,
      y: this.car.y,
      z: this.car.z,
      vx: this.car.vx,
      vz: this.car.vz,
      yaw: this.car.yaw,
      speed: this.car.speed,
      slipAngle: this.car.slipAngle,
      throttle: this.car.throttle,
      brake: this.car.brake,
      handbrake: this.car.handbrake,
      grounded: this.car.grounded,
      surface: this.car.surface,
      isSnowWeather: isSnow,
      isWetWeather: isWet,
      nitroActive: this.car.nitroActive,
      nitroStage: this.car.nitroStage,
    });

    this.skidDecals.sampleVehicle({
      vehicleId: 'player',
      x: this.car.x,
      y: this.car.y,
      z: this.car.z,
      yaw: this.car.yaw,
      pitch: this.car.pitch,
      roll: this.car.roll,
      speed: this.car.speed,
      slipAngle: this.car.slipAngle,
      brake: this.car.brake,
      handbrake: this.car.handbrake,
      grounded: this.car.grounded,
      surface: this.car.surface,
      isSnowWeather: isSnow,
      isWetWeather: isWet,
    });
    this.skidDecals.update(dt);
  }

  private getRacerProgressInputs(): RacerProgressInput[] {
    const playerCarName =
      GLB_CAR_SPEC_BY_ID[this.career.selectedGlbCar]?.label ?? 'Gold Mustang';
    return [
      {
        id: 'player',
        name: 'You',
        carName: playerCarName,
        number: 7,
        isPlayer: true,
        car: this.car,
        finishTimeSec: this.car.finished ? this.car.elapsedTime : null,
      },
      ...this.bots.map((b, bi) => {
        const botModelId = this.botAssignedModels[bi] ?? 'car_1';
        const botCarName = GLB_CAR_SPEC_BY_ID[botModelId]?.label ?? 'Gold Mustang';
        return {
          id: b.profile.id,
          name: b.profile.name,
          carName: botCarName,
          number: b.profile.number,
          isPlayer: false,
          car: b.car,
          finishTimeSec: b.finishTimeSec,
        };
      }),
    ];
  }

  private getMultiplayerRacerProgressInputs(): RacerProgressInput[] {
    const playerCarName =
      GLB_CAR_SPEC_BY_ID[this.career.selectedGlbCar]?.label ?? 'Gold Mustang';
    const items: RacerProgressInput[] = [
      {
        id: this.multiplayerLocalUid ?? 'player',
        name: this.multiplayerLocalName,
        carName: playerCarName,
        number: this.multiplayerLocalSlot + 1,
        isPlayer: true,
        car: this.car,
        finishTimeSec: this.car.finished ? this.car.elapsedTime : null,
      },
    ];

    if (this.mpSessionIdActive) {
      const remByPos = new Map(
        this.remoteController.getRemotePositions().map((r) => [r.playerId, r])
      );
      for (const rp of this.mpRoomPlayers) {
        if (rp.playerId === this.multiplayerLocalUid) continue;
        const sampled = this.callbacks.sampleRemotePlayer?.(rp.playerId) ?? null;
        const pos = remByPos.get(rp.playerId);
        const carProxy = createInitialCarState(this.track);
        carProxy.x = sampled?.x ?? pos?.x ?? 0;
        carProxy.y = sampled?.y ?? pos?.y ?? 0;
        carProxy.z = sampled?.z ?? pos?.z ?? 0;
        carProxy.yaw = sampled?.yaw ?? 0;
        carProxy.speed = sampled?.speed ?? pos?.speed ?? 0;
        carProxy.currentS = sampled?.currentS ?? 0;
        carProxy.finished = rp.raceStatus === 'finished';
        const carLabel =
          GLB_CAR_SPEC_BY_ID[rp.customization.carId]?.label ?? 'Gold Mustang';
        items.push({
          id: rp.playerId,
          name: rp.connected ? rp.displayName : `${rp.displayName} (Offline)`,
          carName: carLabel,
          number: rp.slotIndex + 1,
          isPlayer: false,
          car: carProxy,
          finishTimeSec: rp.finishTimeSec,
        });
      }
      return items;
    }

    for (const entry of this.remoteRacers.values()) {
      const carProxy = createInitialCarState(this.track);
      carProxy.x = entry.renderedX;
      carProxy.y = entry.renderedY;
      carProxy.z = entry.renderedZ;
      carProxy.yaw = entry.renderedYaw;
      carProxy.speed = entry.renderedSpeed;
      carProxy.currentS = entry.state.telemetry?.currentS ?? 0;
      carProxy.finished =
        entry.state.raceStatus === 'finished' || Boolean(entry.state.telemetry?.finished);
      const carLabel = GLB_CAR_SPEC_BY_ID[entry.state.carId]?.label ?? 'Gold Mustang';
      items.push({
        id: entry.state.uid,
        name: entry.state.connected
          ? entry.state.displayName
          : `${entry.state.displayName} (Offline)`,
        carName: carLabel,
        number: entry.state.slotIndex + 1,
        isPlayer: false,
        car: carProxy,
        finishTimeSec:
          entry.state.finishTimeSec ?? entry.state.telemetry?.finishTimeSec ?? null,
      });
    }
    return items;
  }

  private emitHud(): void {
    const countdownVal = Math.ceil(this.countdownTimer);
    const countdownLabel =
      !this.freeRoam && this.countdownTimer > 0
        ? String(Math.max(1, countdownVal))
        : !this.freeRoam && this.car.elapsedTime < 0.75 && this.screen === 'playing'
          ? 'GO!'
          : '';

    const standingsRes = this.freeRoam
      ? { standings: [], playerPosition: 1 }
      : this.multiplayerActive
        ? computeRaceStandings(this.getMultiplayerRacerProgressInputs())
        : computeRaceStandings(this.getRacerProgressInputs());

    this.syncCarDomDataset();

    this.callbacks.onHudUpdate({
      screen: this.screen,
      freeRoam: this.freeRoam,
      nearbyStartEvent: this.nearbyStartEvent,
      countdown: this.freeRoam ? 0 : this.countdownTimer,
      countdownLabel,
      elapsedTime: this.car.elapsedTime,
      speedKmh: Math.round(this.car.speed * 3.6),
      rpmNorm: Math.max(0, Math.min(1, (this.car.rpm - 1000) / 6200)),
      gear: this.car.gear,
      checkpointIndex: this.car.nextCheckpointIndex,
      totalCheckpoints: this.freeRoam ? 0 : this.track.checkpoints.length,
      progress: Math.max(0, Math.min(1, this.car.currentS / this.track.totalLength)),
      surface: this.car.surface,
      activeSegmentId: this.car.activeSegmentId,
      carProgressS: this.car.currentS,
      carX: this.car.x,
      carZ: this.car.z,
      carYaw: this.car.yaw,
      slipRatio: Math.abs(this.car.slipAngle),
      isReversing: this.car.forwardSpeed < -0.5,
      recoverHintVisible: this.car.offRoadFactor > 0.72 || this.car.recoverFlashTimer > 0,
      racePosition: standingsRes.playerPosition,
      totalRacers: this.freeRoam
        ? 1
        : this.multiplayerActive
          ? Math.max(1, standingsRes.standings.length)
          : 1 + this.bots.length,
      botDifficulty: this.multiplayerActive
        ? this.multiplayerDifficulty
        : this.career.botDifficulty,
      raceStandings: standingsRes.standings,
      nitro: this.car.nitro,
      nitroActive: this.car.nitroActive,
      nitroStage: this.car.nitroStage,
      cameraMode: this.cameraMode,
      gamepadConnected: this.gamepadConnected,
      headlightsOn: this.isHeadlightsActive(),
      perf: { ...this.perfStats },
    });
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    for (const id of this.resizeFollowUpTimers) {
      window.clearTimeout(id);
    }
    this.resizeFollowUpTimers = [];
    this.resizeObserver.disconnect();
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('orientationchange', this.handleOrientationOrFullscreenResize);
    window.visualViewport?.removeEventListener('resize', this.handleResize);
    document.removeEventListener('fullscreenchange', this.handleOrientationOrFullscreenResize);
    document.removeEventListener('webkitfullscreenchange', this.handleOrientationOrFullscreenResize);
    document.removeEventListener('mozfullscreenchange', this.handleOrientationOrFullscreenResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleWindowBlur);
    window.removeEventListener('gamepadconnected', this.handleGamepadChange);
    window.removeEventListener('gamepaddisconnected', this.handleGamepadChange);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.handleContextRestored);

    this.teardownAttackSession();
    this.clearBotMeshes();
    this.clearRemoteRacers();
    this.remoteController.dispose();
    this.glbLibrary.dispose();
    this.mountainLibrary.dispose();
    this.audio.dispose();
    if (this.previewCustomCarTemplate) {
      disposeObject3DResources(this.previewCustomCarTemplate);
      this.previewCustomCarTemplate = null;
    }
    if (this.activeCustomCarTemplate) {
      disposeObject3DResources(this.activeCustomCarTemplate);
      this.activeCustomCarTemplate = null;
    }
    this.plateTextureCache.forEach((pair) => {
      pair.front.dispose();
      pair.rear.dispose();
    });
    this.plateTextureCache.clear();
    this.nitroFlameGeo?.dispose();
    this.nitroFlameMat?.dispose();
    this.nitroPickupGeo?.dispose();
    this.nitroPickupRingGeo?.dispose();
    this.nitroPickupMat?.dispose();
    this.nitroPickupRingMat?.dispose();
    this.showroom?.dispose();
    this.vegLibrary?.dispose();
    this.foliageParticles?.dispose();
    this.world?.dispose();
    this.textures.dispose();
    this.postProcessor?.dispose();
    this.headlightConeMesh.geometry.dispose();
    this.headlightConeMat.dispose();
    this.rainLines.geometry.dispose();
    this.rainMat.dispose();
    this.rainRipples.geometry.dispose();
    (this.rainRipples.material as THREE.Material).dispose();
    this.snowStreakRig.dispose();
    this.volumetricFogRig.dispose();
    this.hdriEnv?.dispose();
    this.enhancedParticles?.dispose();
    this.skidDecals?.dispose();
    this.restoreDiagMaterials();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
