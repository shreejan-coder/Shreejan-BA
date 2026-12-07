import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RallyAudio } from './audio';
import {
  BOOST_DURATION_SEC,
  checkBoostPickupClaims,
  createInitialBoostState,
  generateBoostPickupsForTrack,
  MAX_BOOST_CHARGES,
  stepBoostTimer,
  tryActivateBoost,
  type BoostPickupDef,
  type BoostRuntimeState,
} from './boost';
import { CAR_COLOR_OPTIONS } from './career';
import { disposeObject3DResources } from './customCarStore';
import { DEFAULT_CUSTOM_CAR_ADJUSTMENTS } from './customCarTransform';
import { assignBotCarModels, GLB_CAR_SPEC_BY_ID } from './glbCarCatalog';
import { GlbCarLibrary } from './glbCarLoader';
import {
  createBoostPickupMesh,
  createCustomRallyCar,
  createGlbRallyCar,
  createRallyCar,
  type RallyCarRig,
} from './models';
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
import { getRegionalWeights } from './terrainHeight';
import { createProceduralTextures, type ProceduralTextureSet } from './textures';
import {
  AUTO_CYCLE_DURATION_SEC,
  evaluateTimeLighting,
  getAutoPhaseStartSeconds,
  type EvaluatedTimeLighting,
  type FixedTimeOfDayId,
} from './timeCycle';
import {
  findNearbyStageStart,
  getSampleAtS,
  getSegmentData,
  getTrackData,
} from './tracks';
import { RALLY_TUNING } from './tuning';
import type {
  BotDifficulty,
  BotStandingsEntry,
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
  PaceNoteTrigger,
  PerfStats,
} from './types';
import { buildHighlandsWorld, type BuiltWorld } from './worldBuilder';

interface DustParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  maxAge: number;
  size: number;
}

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

export interface RallyEngineCallbacks {
  onHudUpdate: (hud: HudSnapshot) => void;
  onStageFinished: (payload: StageFinishPayload) => void;
  onScreenChange: (screen: GameScreenState) => void;
  onTogglePerf?: () => void;
  onCarModelsStatusChange?: (statuses: GlbCarLoadInfo[]) => void;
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
const _cloudDiff = new THREE.Color();
const _cloudEmiss = new THREE.Color();
const _sunCore = new THREE.Color();
const _sunHalo = new THREE.Color();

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
  private frameId = 0;
  private disposed = false;
  private lastTimestamp = 0;
  private accumulator = 0;
  private hudTimer = 0;

  private sunLight: THREE.DirectionalLight;
  private rimLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private streetPointLights: THREE.PointLight[] = [];
  private headlightSpot: THREE.SpotLight;
  private headlightFill: THREE.PointLight;
  private autoCycleElapsedSec = 0;
  private lastFixedTimePhase: FixedTimeOfDayId = 'morning';
  private world: BuiltWorld | null = null;
  private carRig: RallyCarRig | null = null;
  private bots: BotRacer[] = [];
  private glbLibrary: GlbCarLibrary;
  private botAssignedModels: (GlbCarId | null)[] = [];
  private botImpactCooldown = 0;
  private boostState: BoostRuntimeState = createInitialBoostState();
  private boostPickups: BoostPickupDef[] = [];
  private boostPickupGroup = new THREE.Group();
  private boostPickupMeshes: THREE.Group[] = [];
  private boostAnimSec = 0;
  private activeRunId = `run_${Date.now()}_init`;
  private stageFinishEmitted = false;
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

  private activePaceNote: PaceNoteTrigger | null = null;
  private paceNoteTimer = 0;
  private triggeredPaceIds = new Set<string>();

  private input: InputState = {
    throttle: false,
    brake: false,
    left: false,
    right: false,
    handbrake: false,
  };

  // Smooth chase camera state
  private camPos = new THREE.Vector3();
  private camLook = new THREE.Vector3();
  private camInitialized = false;
  private smoothedCrestHeight = 0;
  private smoothedSlopePitch = 0;
  private titleOrbitAngle = 0;

  // Performance telemetry & adaptive quality
  private smoothedFrameMs = 16.6;
  private slowFrameSeconds = 0;
  private adaptiveLowQuality = false;
  private perfStats: PerfStats = {
    fps: 60,
    frameTimeMs: 16.6,
    drawCalls: 0,
    loadedChunks: 0,
    triangles: 0,
  };

  // Pooled gravel dust InstancedMesh
  private dustPool: DustParticle[] = [];
  private dustCursor = 0;
  private dustMesh: THREE.InstancedMesh;
  private dustEmitTimer = 0;

  // Paired tire tracks InstancedMesh ring buffer
  private trackMarkCount = 240;
  private trackMarkCursor = 0;
  private trackMarkMesh: THREE.InstancedMesh;
  private trackEmitDist = 0;

  private resizeObserver: ResizeObserver;

  constructor(
    container: HTMLElement,
    initialCareer: CareerState,
    callbacks: RallyEngineCallbacks
  ) {
    this.container = container;
    this.callbacks = callbacks;
    this.career = initialCareer;
    if (initialCareer.timeOfDay !== 'auto') {
      this.lastFixedTimePhase = initialCareer.timeOfDay;
    }
    this.currentEventId = initialCareer.selectedEvent;
    this.track = getTrackData(this.currentEventId);
    this.car = createInitialCarState(this.track);
    this.prevPlayerPose = snapshotCarPose(this.car);
    this.renderPoseTmp = snapshotCarPose(this.car);
    this.botRenderPoseTmp = snapshotCarPose(this.car);
    this.audio = new RallyAudio();
    this.audio.setMuted(initialCareer.muted);
    this.audio.setVolume(initialCareer.effectsVolume);

    this.isSoftwareGl = detectSoftwareGl();

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: this.isSoftwareGl,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 0.85 : Math.min(window.devicePixelRatio, 2)
    );
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x9ad0f5);
    this.scene.fog = new THREE.FogExp2(0xb8dbf0, 0.00038);

    this.camera = new THREE.PerspectiveCamera(
      RALLY_TUNING.camera.fovBase,
      width / height,
      0.25,
      6200
    );

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.54;
    pmrem.dispose();

    this.textures = createProceduralTextures(
      this.renderer.capabilities.getMaxAnisotropy()
    );

    // Cinematic 3-point atmospheric rig: Hemisphere fill + Key Sun/Moon + Opposite Rim light
    this.hemiLight = new THREE.HemisphereLight(0x8cc8f5, 0x6b583d, 0.94);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xffdca8, 2.3);
    this.sunLight.position.set(152, 46, -54);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.width = this.isSoftwareGl ? 1024 : 2048;
    this.sunLight.shadow.mapSize.height = this.isSoftwareGl ? 1024 : 2048;
    const d = 68;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.camera.near = 5;
    this.sunLight.shadow.camera.far = 340;
    this.sunLight.shadow.bias = -0.00045;
    this.sunLight.shadow.normalBias = 0.02;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.rimLight = new THREE.DirectionalLight(0x93c5fd, 0.42);
    this.rimLight.position.set(-110, 48, 80);
    this.scene.add(this.rimLight);

    // Dynamic pooled street-lamp illumination lights that latch onto nearest street lights
    // (kept permanently visible=true and modulated via intensity to avoid shader recompilation)
    const streetLightCount = this.isSoftwareGl ? 2 : 5;
    for (let i = 0; i < streetLightCount; i++) {
      const pt = new THREE.PointLight(0xffb85c, 0, 50, 1.35);
      this.scene.add(pt);
      this.streetPointLights.push(pt);
    }

    // Player car forward night headlight beam & bumper spill
    this.headlightSpot = new THREE.SpotLight(0xfff4d6, 0, 86, Math.PI * 0.25, 0.52, 1.25);
    this.scene.add(this.headlightSpot);
    this.scene.add(this.headlightSpot.target);

    this.headlightFill = new THREE.PointLight(0xffe8bd, 0, 18, 1.45);
    this.scene.add(this.headlightFill);

    // Pooled dust InstancedMesh
    const dustGeo = new THREE.DodecahedronGeometry(0.32, 0);
    const dustMat = new THREE.MeshStandardMaterial({
      color: 0xd9c3a3,
      roughness: 0.96,
      transparent: true,
      opacity: 0.58,
      depthWrite: false,
    });
    const dustCapacity = 140;
    this.dustMesh = new THREE.InstancedMesh(dustGeo, dustMat, dustCapacity);
    this.dustMesh.frustumCulled = false;
    for (let i = 0; i < dustCapacity; i++) {
      this.dustPool.push({
        active: false,
        x: 0,
        y: -999,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        age: 0,
        maxAge: 0.6,
        size: 1,
      });
      _dummy.position.set(0, -999, 0);
      _dummy.scale.setScalar(0.001);
      _dummy.updateMatrix();
      this.dustMesh.setMatrixAt(i, _dummy.matrix);
    }
    this.scene.add(this.dustMesh);

    // Paired tire tracks InstancedMesh
    const trackGeo = new THREE.PlaneGeometry(0.34, 1.05);
    trackGeo.rotateX(-Math.PI / 2);
    const trackMat = new THREE.MeshBasicMaterial({
      map: this.textures.tireTrack,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    this.trackMarkMesh = new THREE.InstancedMesh(
      trackGeo,
      trackMat,
      this.trackMarkCount
    );
    this.trackMarkMesh.frustumCulled = false;
    this.resetTireTracks();
    this.scene.add(this.trackMarkMesh);

    // Build connected 6 km x 4 km world & car once
    this.world = buildHighlandsWorld(this.textures, this.career, this.isSoftwareGl);
    this.scene.add(this.world.root);
    this.scene.add(this.boostPickupGroup);

    this.glbLibrary = new GlbCarLibrary();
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
    });

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleWindowBlur);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);

    this.renderer.domElement.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
    });

    this.lastTimestamp = performance.now();
    this.updateWorkshopShowcaseCamera(0.016);
    this.renderer.render(this.scene, this.camera);
    this.updatePerfStats(16.6);
    this.scheduleNextTick();
  }

  private resetTireTracks(): void {
    _dummy.position.set(0, -999, 0);
    _dummy.scale.setScalar(0.001);
    _dummy.updateMatrix();
    for (let i = 0; i < this.trackMarkCount; i++) {
      this.trackMarkMesh.setMatrixAt(i, _dummy.matrix);
    }
    this.trackMarkMesh.instanceMatrix.needsUpdate = true;
    this.trackMarkCursor = 0;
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

  private createPlayerCarRig(): RallyCarRig {
    if (this.screen === 'title' && this.previewCustomCarTemplate) {
      return createCustomRallyCar(
        this.textures,
        this.previewCustomCarTemplate,
        this.previewCustomCarAdj
      );
    }
    if (this.activeCustomCarTemplate) {
      return createCustomRallyCar(
        this.textures,
        this.activeCustomCarTemplate,
        this.activeCustomCarAdj
      );
    }
    const glbEntry = this.glbLibrary.getTemplate(this.getDisplayGlbCarId());
    if (glbEntry) {
      return createGlbRallyCar(
        this.textures,
        glbEntry.template,
        glbEntry.scaledWidthX,
        glbEntry.scaledLengthZ,
        glbEntry.plateAnchors
      );
    }
    // Fallback to existing procedural car while loading or if GLB load failed
    return createRallyCar(
      this.textures,
      this.career.selectedUpgrade,
      this.career.selectedColor,
      this.career.selectedCarModel
    );
  }

  private createBotCarRig(botIndex: number): RallyCarRig {
    const modelId = this.botAssignedModels[botIndex] ?? null;
    const glbEntry = modelId ? this.glbLibrary.getTemplate(modelId) : null;
    if (glbEntry) {
      return createGlbRallyCar(
        this.textures,
        glbEntry.template,
        glbEntry.scaledWidthX,
        glbEntry.scaledLengthZ,
        glbEntry.plateAnchors
      );
    }
    // Fallback to existing procedural car if GLB model is unavailable
    return createRallyCar(
      this.textures,
      this.career.selectedUpgrade,
      this.getBotColor(botIndex),
      this.career.selectedCarModel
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

  private clearBoostPickups(): void {
    for (const mesh of this.boostPickupMeshes) {
      this.boostPickupGroup.remove(mesh);
      disposeObject3DResources(mesh);
    }
    this.boostPickupMeshes = [];
    this.boostPickups = [];
  }

  private rebuildBoostPickups(): void {
    this.clearBoostPickups();
    this.boostPickups = generateBoostPickupsForTrack(this.track);
    for (const p of this.boostPickups) {
      const m = createBoostPickupMesh();
      m.position.set(p.x, p.y, p.z);
      m.rotation.y = p.yaw;
      this.boostPickupGroup.add(m);
      this.boostPickupMeshes.push(m);
    }
    this.boostPickupGroup.visible = this.screen !== 'title';
  }

  private clearBotMeshes(): void {
    for (const bot of this.bots) {
      if (bot.rig) {
        this.scene.remove(bot.rig.group);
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
    const visible = !this.freeRoam && this.screen !== 'title';
    for (let i = 0; i < this.bots.length; i++) {
      const bot = this.bots[i];
      bot.rig = this.createBotCarRig(i);
      bot.rig.group.visible = visible;
      this.scene.add(bot.rig.group);
    }
    this.syncBotTransforms();
    this.syncCarDomDataset();
  }

  private rebuildPlayerCarMeshOnly(): void {
    if (this.carRig) {
      this.scene.remove(this.carRig.group);
      this.carRig = null;
    }
    this.carRig = this.createPlayerCarRig();
    this.scene.add(this.carRig.group);
    this.syncCarTransform();
    this.syncCarDomDataset();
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

  private getLighting(): EvaluatedTimeLighting {
    return evaluateTimeLighting(this.career.timeOfDay, this.autoCycleElapsedSec);
  }

  public setAutoCyclePhaseSeconds(sec: number): void {
    this.autoCycleElapsedSec =
      ((sec % AUTO_CYCLE_DURATION_SEC) + AUTO_CYCLE_DURATION_SEC) %
      AUTO_CYCLE_DURATION_SEC;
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
      this.scene.fog.density = baseDensity * preset.fogDensityScale;
    }

    this.sunLight.color.setHex(preset.sunColor);
    const regionalSunScale = 1.0 * wr + 0.8 * wn + 1.04 * wm;
    this.sunLight.intensity = preset.sunIntensity * regionalSunScale;

    this.hemiLight.color.setHex(preset.hemiSky);
    this.hemiLight.groundColor.setHex(preset.hemiGround);
    this.hemiLight.intensity = preset.hemiIntensity;

    this.rimLight.color.setHex(preset.rimColor);
    this.rimLight.intensity = preset.rimIntensity;

    this.renderer.toneMappingExposure = preset.exposure;
    this.scene.environmentIntensity = preset.envIntensity;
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

    return {
      skyTintColor: _skyTint,
      cloudDiffuseColor: _cloudDiff,
      cloudEmissiveColor: _cloudEmiss,
      cloudEmissiveIntensity: preset.cloudEmissiveIntensity,
      sunDirection: _sunDirV3,
      sunCoreColor: _sunCore,
      sunHaloColor: _sunHalo,
      sunHaloOpacity: preset.sunHaloOpacity,
      sunOpacity: preset.sunOpacity,
      moonDirection: _moonDirV3,
      moonOpacity: preset.moonOpacity,
      starOpacity: preset.starOpacity,
      streetLightLevel: preset.streetLightLevel,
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
      placeCarOnGridSlot(this.car, this.track, GRID_SLOTS.player);
    }
    snapshotCarPose(this.car, this.prevPlayerPose);
    this.accumulator = 0;
    this.smoothedCrestHeight = 0;
    this.smoothedSlopePitch = 0;
    this.reassignBotModels();
    this.initBotsOnGrid(0);
    this.rebuildBotMeshes();
    this.botImpactCooldown = 0;
    this.boostState = createInitialBoostState();
    this.rebuildBoostPickups();

    this.activePaceNote = null;
    this.paceNoteTimer = 0;
    this.triggeredPaceIds.clear();
    this.nearbyStartEvent = this.freeRoam
      ? findNearbyStageStart(this.car.x, this.car.z)
      : null;
    this.resetTireTracks();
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

  private snapCameraImmediate(): void {
    if (this.screen === 'title') {
      this.camInitialized = false;
      this.updateWorkshopShowcaseCamera(0.016);
      return;
    }
    const fwdX = -Math.sin(this.car.yaw);
    const fwdZ = -Math.cos(this.car.yaw);
    this.camPos.set(
      this.car.x - fwdX * RALLY_TUNING.camera.distance,
      this.car.y + RALLY_TUNING.camera.height,
      this.car.z - fwdZ * RALLY_TUNING.camera.distance
    );
    this.camLook.set(
      this.car.x + fwdX * RALLY_TUNING.camera.lookAheadDist,
      this.car.y + RALLY_TUNING.camera.lookHeightOffset,
      this.car.z + fwdZ * RALLY_TUNING.camera.lookAheadDist
    );
    this.camInitialized = true;
  }

  public updateCareer(career: CareerState): void {
    const upgradeChanged = career.selectedUpgrade !== this.career.selectedUpgrade;
    const colorChanged = career.selectedColor !== this.career.selectedColor;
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
    if (career.timeOfDay === 'auto' && prevTime !== 'auto') {
      this.autoCycleElapsedSec = getAutoPhaseStartSeconds(this.lastFixedTimePhase);
    } else if (career.timeOfDay !== 'auto') {
      this.lastFixedTimePhase = career.timeOfDay;
    }

    this.currentEventId = career.selectedEvent;
    this.audio.setMuted(career.muted);
    this.audio.setVolume(career.effectsVolume);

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
    if (eventId) {
      this.currentEventId = eventId;
    }
    this.freeRoam = false;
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
    this.audio.unlock();
    this.clearInputs();
    this.countdownTimer = skipCountdown ? 0 : 3.0;
    this.lastBeepSecond = skipCountdown ? 0 : 4;
    document.body.dataset.state = 'playing';
    this.callbacks.onScreenChange('playing');
    this.emitHud();
  }

  public startFreeRoam(startEventId?: EventId): void {
    if (startEventId) {
      this.currentEventId = startEventId;
    }
    this.freeRoam = true;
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
    this.audio.unlock();
    this.clearInputs();
    this.countdownTimer = 0;
    this.lastBeepSecond = 0;
    document.body.dataset.state = 'playing';
    this.callbacks.onScreenChange('playing');
    this.emitHud();
  }

  public startNearbyStage(): void {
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
    this.boostState = createInitialBoostState();
    this.rebuildBoostPickups();
    this.activePaceNote = null;
    this.paceNoteTimer = 0;
    this.triggeredPaceIds.clear();
    this.nearbyStartEvent = this.freeRoam
      ? findNearbyStageStart(this.car.x, this.car.z)
      : null;
    this.resetTireTracks();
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
    document.body.dataset.state = 'playing';
    this.callbacks.onScreenChange('playing');
    this.emitHud();
  }

  public returnToWorkshop(): void {
    this.clearInputs();
    this.audio.silence();
    this.freeRoam = false;
    this.screen = 'title';
    document.body.dataset.state = 'title';
    this.resetRunState();
    this.callbacks.onScreenChange('title');
    this.emitHud();
  }

  public triggerBoost(): void {
    if (
      this.screen !== 'playing' ||
      (!this.freeRoam && this.countdownTimer > 0) ||
      this.car.finished
    ) {
      return;
    }
    const res = tryActivateBoost(this.boostState);
    if (!res.activated) return;
    this.boostState = res.state;
    this.audio.playBoostActivate();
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
    this.track = getSegmentData(this.car.activeSegmentId);
    this.world?.chunkManager.warmUp(this.car.x, this.car.z);
    this.camInitialized = false;
    this.snapCameraImmediate();
    this.emitHud();
  }

  public getCarDebugState(): CarState {
    return { ...this.car };
  }

  private clearInputs(): void {
    this.input.throttle = false;
    this.input.brake = false;
    this.input.left = false;
    this.input.right = false;
    this.input.handbrake = false;
  }

  private handleResize(): void {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    if (w <= 0 || h <= 0) return;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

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
        this.resume();
      }
      return;
    }

    if (this.screen !== 'playing') return;

    if (code === 'KeyE' && this.freeRoam && this.nearbyStartEvent && !e.repeat) {
      this.startNearbyStage();
      return;
    }

    if (code === 'KeyR') {
      if (!e.repeat) this.triggerRecover();
      return;
    }
    if (code === 'ShiftLeft' || code === 'ShiftRight' || code === 'KeyB') {
      if (!e.repeat) this.triggerBoost();
      return;
    }
    if (code === 'KeyW' || code === 'ArrowUp') this.input.throttle = true;
    if (code === 'KeyS' || code === 'ArrowDown') this.input.brake = true;
    if (code === 'KeyA' || code === 'ArrowLeft') this.input.left = true;
    if (code === 'KeyD' || code === 'ArrowRight') this.input.right = true;
    if (code === 'Space') this.input.handbrake = true;
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    const code = e.code;
    if (code === 'KeyW' || code === 'ArrowUp') this.input.throttle = false;
    if (code === 'KeyS' || code === 'ArrowDown') this.input.brake = false;
    if (code === 'KeyA' || code === 'ArrowLeft') this.input.left = false;
    if (code === 'KeyD' || code === 'ArrowRight') this.input.right = false;
    if (code === 'Space') this.input.handbrake = false;
  };

  private scheduleNextTick(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      this.afterDraw(() => {
        if (!this.disposed) this.tick(performance.now());
      });
    } else {
      this.frameId = requestAnimationFrame((now) => this.tick(now));
    }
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
    this.perfStats.frameTimeMs = Math.round(this.smoothedFrameMs * 10) / 10;
    this.perfStats.fps = Math.max(
      1,
      Math.round(1000 / Math.max(1, this.smoothedFrameMs))
    );
    this.perfStats.drawCalls = this.renderer.info.render.calls;
    this.perfStats.triangles = this.renderer.info.render.triangles;
    this.perfStats.loadedChunks = this.world?.chunkManager.getLoadedChunkCount() ?? 0;

    // Adaptive quality scaling on slower hardware GPUs (never lowers road or collision fidelity)
    if (!this.isSoftwareGl && !this.adaptiveLowQuality) {
      if (this.smoothedFrameMs > 28) {
        this.slowFrameSeconds += rawFrameMs / 1000;
        if (this.slowFrameSeconds > 3.0) {
          this.adaptiveLowQuality = true;
          this.renderer.setPixelRatio(1);
          this.renderer.shadowMap.enabled = false;
          this.sunLight.castShadow = false;
          this.world?.chunkManager.setLowQuality(true);
        }
      } else {
        this.slowFrameSeconds = 0;
      }
    }
  }

  private tick(now: number): void {
    if (this.disposed) return;
    const rawMs = Math.max(1, now - this.lastTimestamp);
    const rawDt = rawMs / 1000;
    this.lastTimestamp = now;
    const dt = Math.min(rawDt, RALLY_TUNING.maxFrameDt);

    if (this.screen === 'playing') {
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

      this.boostAnimSec += dt;
      const raceActive =
        (this.freeRoam || this.countdownTimer <= 0) && !this.car.finished;
      this.accumulator += dt;
      while (this.accumulator >= RALLY_TUNING.fixedDt) {
        // Snapshot pre-step pose for sub-step render interpolation (eliminates high-speed frame jitter)
        snapshotCarPose(this.car, this.prevPlayerPose);
        for (let bi = 0; bi < this.bots.length; bi++) {
          snapshotCarPose(this.bots[bi].car, this.bots[bi].prevPose);
        }

        let boostPace: { accelMult: number; topSpeedMult: number } | undefined;
        if (raceActive) {
          const claimRes = checkBoostPickupClaims(
            this.car,
            this.boostPickups,
            this.boostState,
            RALLY_TUNING.fixedDt
          );
          this.boostState = claimRes.state;
          if (claimRes.claimedPickup) {
            this.audio.playBoostClaim();
          }
          const boostStep = stepBoostTimer(this.boostState, RALLY_TUNING.fixedDt);
          this.boostState = boostStep.state;
          if (boostStep.isBoosting) {
            boostPace = {
              accelMult: boostStep.accelMult,
              topSpeedMult: boostStep.topSpeedMult,
            };
          }
        }

        const activeCarPerf =
          !this.activeCustomCarTemplate && !this.previewCustomCarTemplate
            ? GLB_CAR_SPEC_BY_ID[this.career.selectedGlbCar]?.performance
            : undefined;

        const stepRes = stepCarPhysics(
          this.car,
          this.input,
          this.track,
          RALLY_TUNING.fixedDt,
          this.career.selectedUpgrade,
          raceActive,
          this.freeRoam,
          boostPace,
          activeCarPerf
        );
        this.track = stepRes.activeTrack;

        if (!this.freeRoam && this.bots.length > 0) {
          const allCars = [this.car, ...this.bots.map((b) => b.car)];
          const diffProfile = DIFFICULTY_PROFILES[this.career.botDifficulty];
          const botGripScale =
            this.career.botDifficulty === 'hard'
              ? 1.24
              : this.career.botDifficulty === 'medium'
                ? 1.05
                : 0.96;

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
              const botCarSpeedBonus = botPerf ? 1 + (botPerf.topSpeedMult - 1) * 0.45 : 1.0;
              const botCarAccelBonus = botPerf ? 1 + (botPerf.accelMult - 1) * 0.45 : 1.0;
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
                }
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
            this.botImpactCooldown = 0.18;
          }
        }

        this.accumulator -= RALLY_TUNING.fixedDt;

        if (stepRes.checkpointCrossed !== null && !stepRes.stageFinished) {
          this.audio.playCheckpointChime();
        }
        if (stepRes.wallImpactStrength > 0.12) {
          this.audio.playWallImpact(stepRes.wallImpactStrength);
        }
        if (stepRes.stageFinished && !this.freeRoam && !this.stageFinishEmitted) {
          this.stageFinishEmitted = true;
          const playerCarId = this.career.selectedGlbCar;
          const playerCarName =
            GLB_CAR_SPEC_BY_ID[playerCarId]?.label ?? 'Gold Mustang';
          const finalStandings = buildFinalRaceStandings(
            this.getRacerProgressInputs(),
            this.track.totalLength,
            this.car.elapsedTime,
            this.career.botDifficulty
          );
          this.audio.playFinishFanfare();
          this.audio.silence();
          this.screen = 'gameover';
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

      if (this.career.timeOfDay === 'auto') {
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
      this.updateRegionalAtmosphere(lighting);

      if (this.freeRoam) {
        this.nearbyStartEvent = findNearbyStageStart(this.car.x, this.car.z);
        this.activePaceNote = null;
      } else {
        this.nearbyStartEvent = null;
        for (const note of this.track.paceNotes) {
          if (
            !this.triggeredPaceIds.has(note.id) &&
            this.car.currentS >= note.s &&
            this.car.currentS < note.s + 30
          ) {
            this.triggeredPaceIds.add(note.id);
            this.activePaceNote = note;
            this.paceNoteTimer = note.durationSec;
            this.audio.playPaceNoteCue(note.text);
          }
        }
        if (this.paceNoteTimer > 0) {
          this.paceNoteTimer = Math.max(0, this.paceNoteTimer - dt);
          if (this.paceNoteTimer === 0) {
            this.activePaceNote = null;
          }
        }
      }

      this.updateDustAndTracks(dt);
      this.audio.updateContinuous({
        active: !this.car.finished,
        rpm: this.car.rpm,
        throttle: this.car.throttle,
        speed: this.car.speed,
        slipRatio: Math.abs(this.car.slipAngle),
        surface: this.car.surface,
        grounded: this.car.grounded,
      });

      for (let i = 0; i < this.boostPickups.length; i++) {
        const p = this.boostPickups[i];
        const m = this.boostPickupMeshes[i];
        if (!m) continue;
        m.visible = p.cooldown <= 0;
        if (m.visible) {
          m.position.y = p.y + Math.sin(this.boostAnimSec * 3.4 + i) * 0.08;
          if (m.children[0]) {
            m.children[0].rotation.y = this.boostAnimSec * 2.2 + i * 0.7;
          }
          if (m.children[1]) {
            m.children[1].rotation.z = -this.boostAnimSec * 1.8;
          }
        }
      }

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
      this.updateChaseCamera(dt, smoothPlayerPose);
      this.updateSunFollow(lighting);
      this.updateDynamicStreetAndHeadlights(smoothPlayerPose, lighting);

      this.hudTimer += dt;
      if (this.hudTimer >= 0.066) {
        this.hudTimer = 0;
        this.emitHud();
      }

      this.world?.updateAnimatedProps(
        now * 0.001,
        this.car.x,
        this.car.z,
        this.getSkyAnimationOptions(lighting)
      );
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
      this.world?.updateAnimatedProps(
        now * 0.001,
        this.car.x,
        this.car.z,
        this.getSkyAnimationOptions(lighting)
      );
    } else {
      this.audio.silence();
      this.scheduleNextTick();
      return;
    }

    this.renderer.render(this.scene, this.camera);
    this.updatePerfStats(rawMs);
    this.scheduleNextTick();
  }

  private applyRigTransform(
    rig: RallyCarRig,
    pose: CarRenderPose,
    brakeActive: boolean,
    isBoosting = false
  ): void {
    rig.group.position.set(pose.x, pose.y + pose.suspensionOffset, pose.z);
    rig.group.rotation.y = pose.yaw;

    rig.bodyGroup.rotation.z = pose.roll;
    rig.bodyGroup.rotation.x = pose.pitch;

    rig.frontLeftSteer.rotation.y = pose.steerAngle * 0.68;
    rig.frontRightSteer.rotation.y = pose.steerAngle * 0.68;
    for (const wg of rig.wheelSpinGroups) {
      wg.rotation.x = -pose.wheelSpinAngle;
    }

    rig.brakeLightsMat.emissiveIntensity = brakeActive ? 2.2 : 0.45;

    const flameVisible = isBoosting;
    for (const flame of rig.boostFlames) {
      flame.visible = flameVisible;
      if (flameVisible) {
        const pulse = 0.85 + Math.random() * 0.45;
        flame.scale.set(0.95, 0.95, pulse);
      }
    }
  }

  private getTitleShowcasePose(): CarRenderPose {
    const pose = this.renderPoseTmp;
    pose.x = this.car.x;
    pose.y = this.car.y;
    pose.z = this.car.z;
    pose.vx = 0;
    pose.vz = 0;
    pose.speed = 0;
    pose.yaw = this.car.yaw + this.titleOrbitAngle;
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
    const braking = this.car.brake > 0.1 || this.car.handbrake > 0.1;
    this.applyRigTransform(
      this.carRig,
      effectivePose,
      braking,
      this.boostState.activeTimer > 0
    );
    if (this.screen === 'title') {
      document.body.dataset.previewTurntableAngle = this.titleOrbitAngle.toFixed(3);
    }
  }

  private syncBotTransforms(alpha = 1): void {
    const showBots = !this.freeRoam && this.screen !== 'title';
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

  private updateSunFollow(lighting?: EvaluatedTimeLighting): void {
    const preset = lighting ?? this.getLighting();
    const [sx, sy, sz] = preset.sunDir;
    this.sunLight.position.set(
      this.car.x + sx,
      this.car.y + sy,
      this.car.z + sz
    );
    this.sunLight.target.position.set(this.car.x, this.car.y, this.car.z);
    this.sunLight.target.updateMatrixWorld();

    this.rimLight.position.set(
      this.car.x - sx * 0.75,
      this.car.y + Math.max(36, sy * 0.9),
      this.car.z - sz * 0.75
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
      const bestIdx = new Int32Array(count).fill(-1);
      const bestDist = new Float32Array(count).fill(Infinity);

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

    // Player car forward headlights & lens glow: strictly OFF during daytime, ON only at night
    const headLvl = preset.headlightLevel;
    const lensGlow = headLvl > 0.02 ? headLvl * 1.35 : 0;
    if (this.carRig?.headlightMats) {
      for (const m of this.carRig.headlightMats) {
        m.emissiveIntensity = lensGlow;
      }
    }
    for (const bot of this.bots) {
      if (bot.rig?.headlightMats) {
        for (const m of bot.rig.headlightMats) {
          m.emissiveIntensity = lensGlow;
        }
      }
    }

    if (headLvl > 0.02) {
      this.headlightSpot.intensity = headLvl * 68;
      this.headlightSpot.position.set(p.x + fwdX * 1.9, p.y + 0.85, p.z + fwdZ * 1.9);
      this.headlightSpot.target.position.set(
        p.x + fwdX * 28,
        p.y + 0.12,
        p.z + fwdZ * 28
      );
      this.headlightSpot.target.updateMatrixWorld();

      this.headlightFill.intensity = headLvl * 7.5;
      this.headlightFill.position.set(p.x + fwdX * 2.35, p.y + 0.72, p.z + fwdZ * 2.35);
    } else {
      this.headlightSpot.intensity = 0;
      this.headlightFill.intensity = 0;
    }
  }

  private updateWorkshopShowcaseCamera(dt: number): void {
    const fwdX = -Math.sin(this.car.yaw);
    const fwdZ = -Math.cos(this.car.yaw);
    const rightX = Math.cos(this.car.yaw);
    const rightZ = -Math.sin(this.car.yaw);

    // Front three-quarter hero angle centered cleanly between left Stage panel and right Stats panel while car rotates 360°
    const breath = Math.cos(this.titleOrbitAngle * 2) * 0.04;
    const camRightOff = 3.25;
    const camFwdOff = 4.95;
    _v3A.set(
      this.car.x + rightX * camRightOff + fwdX * camFwdOff,
      this.car.y + 1.52 + breath,
      this.car.z + rightZ * camRightOff + fwdZ * camFwdOff
    );

    // Center car horizontally in the open middle showcase viewport, lifted slightly above bottom car dock
    _v3B.set(this.car.x, this.car.y + 0.14, this.car.z);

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

    // Smoothly frame car further back while keeping upper sky, clouds, and birds in view
    const speedFrac = Math.min(1, pose.speed / RALLY_TUNING.maxForwardSpeed);
    const isBoosting = this.boostState.activeTimer > 0;
    const dynamicDist =
      cfg.distance + speedFrac * 0.5 + (isBoosting ? 0.35 : 0);

    let targetCamX = pose.x - travelX * dynamicDist;
    let targetCamZ = pose.z - travelZ * dynamicDist;
    let targetCamY = pose.y + cfg.height + this.smoothedCrestHeight;

    if (this.world) {
      const groundAtCam = this.world.terrainColliderHeightAt(targetCamX, targetCamZ);
      const minAllowedY = groundAtCam + cfg.minTerrainClearance;
      if (targetCamY < minAllowedY) {
        targetCamY = minAllowedY;
      }
      if (groundAtCam > pose.y + cfg.height - 0.5) {
        targetCamX = (targetCamX + pose.x) * 0.5;
        targetCamZ = (targetCamZ + pose.z) * 0.5;
      }
    }

    _v3A.set(targetCamX, targetCamY, targetCamZ);
    _v3B.set(
      pose.x + travelX * cfg.lookAheadDist,
      pose.y + cfg.lookHeightOffset + this.smoothedSlopePitch * 0.3,
      pose.z + travelZ * cfg.lookAheadDist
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

    const boostFov = isBoosting ? 2.5 : 0;
    const targetFov = cfg.fovBase + speedFrac * cfg.fovSpeedBoost + boostFov;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov += (targetFov - this.camera.fov) * (1 - Math.exp(-5 * dt));
      this.camera.updateProjectionMatrix();
    }
  }

  private updateDustAndTracks(dt: number): void {
    const absSlip = Math.abs(this.car.slipAngle);
    const isGravelOrMud =
      this.car.surface === 'gravel' || this.car.surface === 'mud';
    const slipEmit =
      this.car.grounded &&
      this.car.speed > 4.5 &&
      (isGravelOrMud || absSlip > 0.16 || this.car.handbrake > 0.2);

    this.dustEmitTimer += dt;
    const emitInterval = absSlip > 0.2 ? 0.025 : 0.055;
    if (slipEmit && this.dustEmitTimer >= emitInterval) {
      this.dustEmitTimer = 0;
      const rightX = Math.cos(this.car.yaw);
      const rightZ = -Math.sin(this.car.yaw);
      const fwdX = -Math.sin(this.car.yaw);
      const fwdZ = -Math.cos(this.car.yaw);

      for (const side of [-0.82, 0.82]) {
        const p = this.dustPool[this.dustCursor];
        this.dustCursor = (this.dustCursor + 1) % this.dustPool.length;
        p.active = true;
        p.age = 0;
        p.maxAge = 0.48 + Math.random() * 0.25;
        p.size = (isGravelOrMud ? 0.85 : 0.55) + Math.min(0.8, absSlip * 1.4);
        p.x = this.car.x + rightX * side - fwdX * 1.45;
        p.y = this.car.y + 0.22;
        p.z = this.car.z + rightZ * side - fwdZ * 1.45;
        p.vx = (Math.random() - 0.5) * 1.4 - fwdX * 1.6;
        p.vy = 0.9 + Math.random() * 0.9;
        p.vz = (Math.random() - 0.5) * 1.4 - fwdZ * 1.6;
      }
    }

    let dustDirty = false;
    for (let i = 0; i < this.dustPool.length; i++) {
      const p = this.dustPool[i];
      if (!p.active) continue;
      dustDirty = true;
      p.age += dt;
      if (p.age >= p.maxAge) {
        p.active = false;
        _dummy.position.set(0, -999, 0);
        _dummy.scale.setScalar(0.001);
        _dummy.updateMatrix();
        this.dustMesh.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      const t = p.age / p.maxAge;
      const s = p.size * (0.45 + t * 1.35) * (1 - t * 0.5);
      _dummy.position.set(p.x, p.y, p.z);
      _dummy.rotation.set(p.age * 1.5, p.age * 2.1, 0);
      _dummy.scale.setScalar(Math.max(0.01, s));
      _dummy.updateMatrix();
      this.dustMesh.setMatrixAt(i, _dummy.matrix);
    }
    if (dustDirty) {
      this.dustMesh.instanceMatrix.needsUpdate = true;
    }

    this.trackEmitDist += this.car.speed * dt;
    const leavingTracks =
      this.car.grounded &&
      this.car.speed > 3.5 &&
      (absSlip > 0.14 ||
        this.car.handbrake > 0.3 ||
        this.car.brake > 0.5 ||
        isGravelOrMud);

    if (leavingTracks && this.trackEmitDist >= 0.72) {
      this.trackEmitDist = 0;
      const rightX = Math.cos(this.car.yaw);
      const rightZ = -Math.sin(this.car.yaw);
      const fwdX = -Math.sin(this.car.yaw);
      const fwdZ = -Math.cos(this.car.yaw);
      const trackYaw =
        this.car.speed > 2.0
          ? Math.atan2(-this.car.vx, -this.car.vz)
          : this.car.yaw;

      for (const side of [-0.82, 0.82]) {
        const idx = this.trackMarkCursor;
        this.trackMarkCursor = (this.trackMarkCursor + 1) % this.trackMarkCount;
        _dummy.position.set(
          this.car.x + rightX * side - fwdX * 1.15,
          this.car.y + 0.035,
          this.car.z + rightZ * side - fwdZ * 1.15
        );
        _dummy.rotation.set(0, trackYaw, 0);
        _dummy.scale.set(1, 1, 1);
        _dummy.updateMatrix();
        this.trackMarkMesh.setMatrixAt(idx, _dummy.matrix);
      }
      this.trackMarkMesh.instanceMatrix.needsUpdate = true;
    }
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
      activePaceNote: this.activePaceNote
        ? { text: this.activePaceNote.text, sign: this.activePaceNote.sign }
        : null,
      activeSegmentId: this.car.activeSegmentId,
      carProgressS: this.car.currentS,
      carX: this.car.x,
      carZ: this.car.z,
      carYaw: this.car.yaw,
      slipRatio: Math.abs(this.car.slipAngle),
      isReversing: this.car.forwardSpeed < -0.5,
      recoverHintVisible: this.car.offRoadFactor > 0.72 || this.car.recoverFlashTimer > 0,
      racePosition: standingsRes.playerPosition,
      totalRacers: this.freeRoam ? 1 : 1 + this.bots.length,
      botDifficulty: this.career.botDifficulty,
      raceStandings: standingsRes.standings,
      boostCharges: this.boostState.charges,
      maxBoostCharges: MAX_BOOST_CHARGES,
      boostActive: this.boostState.activeTimer > 0,
      boostProgress:
        this.boostState.activeTimer > 0
          ? Math.min(1, this.boostState.activeTimer / BOOST_DURATION_SEC)
          : 0,
      perf: { ...this.perfStats },
    });
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.resizeObserver.disconnect();
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleWindowBlur);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);

    this.clearBotMeshes();
    this.clearBoostPickups();
    this.glbLibrary.dispose();
    this.audio.dispose();
    if (this.previewCustomCarTemplate) {
      disposeObject3DResources(this.previewCustomCarTemplate);
      this.previewCustomCarTemplate = null;
    }
    if (this.activeCustomCarTemplate) {
      disposeObject3DResources(this.activeCustomCarTemplate);
      this.activeCustomCarTemplate = null;
    }
    this.world?.dispose();
    this.textures.dispose();
    this.dustMesh.geometry.dispose();
    (this.dustMesh.material as THREE.Material).dispose();
    this.trackMarkMesh.geometry.dispose();
    (this.trackMarkMesh.material as THREE.Material).dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
