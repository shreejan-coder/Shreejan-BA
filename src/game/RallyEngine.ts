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
import {
  createBoostPickupMesh,
  createCustomRallyCar,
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

interface BotRacer {
  profile: BotDriverProfile;
  car: CarState;
  rig: RallyCarRig | null;
  finishTimeSec: number | null;
  stuckTimer: number;
}

export interface StageFinishPayload {
  eventId: EventId;
  stageTime: number;
  racePosition: number;
  totalRacers: number;
  standings: BotStandingsEntry[];
  botDifficulty: BotDifficulty;
}

export interface RallyEngineCallbacks {
  onHudUpdate: (hud: HudSnapshot) => void;
  onStageFinished: (payload: StageFinishPayload) => void;
  onScreenChange: (screen: GameScreenState) => void;
  onTogglePerf?: () => void;
}

const _v3A = new THREE.Vector3();
const _v3B = new THREE.Vector3();
const _dummy = new THREE.Object3D();
const _cA = new THREE.Color();
const _cB = new THREE.Color();
const _cC = new THREE.Color();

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
  private hemiLight: THREE.HemisphereLight;
  private world: BuiltWorld | null = null;
  private carRig: RallyCarRig | null = null;
  private bots: BotRacer[] = [];
  private botImpactCooldown = 0;
  private boostState: BoostRuntimeState = createInitialBoostState();
  private boostPickups: BoostPickupDef[] = [];
  private boostPickupGroup = new THREE.Group();
  private boostPickupMeshes: THREE.Group[] = [];
  private boostAnimSec = 0;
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
    this.currentEventId = initialCareer.selectedEvent;
    this.track = getTrackData(this.currentEventId);
    this.car = createInitialCarState(this.track);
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
      5400
    );

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.52;
    pmrem.dispose();

    this.textures = createProceduralTextures(
      this.renderer.capabilities.getMaxAnisotropy()
    );

    // Warm morning sun + crisp sky hemisphere fill
    this.hemiLight = new THREE.HemisphereLight(0x9fd0f5, 0x6a5a3a, 0.92);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xffebc7, 2.1);
    this.sunLight.position.set(130, 62, 75);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.width = 1024;
    this.sunLight.shadow.mapSize.height = 1024;
    const d = 55;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.camera.near = 5;
    this.sunLight.shadow.camera.far = 260;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.02;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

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

    this.rebuildCarMesh();
    this.resetRunState();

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

  private createMatchingCarRig(colorOverride?: CarColorId): RallyCarRig {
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
    return createRallyCar(
      this.textures,
      this.career.selectedUpgrade,
      colorOverride ?? this.career.selectedColor,
      this.career.selectedCarModel
    );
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

  private rebuildBotMeshes(): void {
    this.clearBotMeshes();
    const visible = !this.freeRoam && this.screen !== 'title';
    for (let i = 0; i < this.bots.length; i++) {
      const bot = this.bots[i];
      bot.rig = this.createMatchingCarRig(this.getBotColor(i));
      bot.rig.group.visible = visible;
      this.scene.add(bot.rig.group);
    }
    this.syncBotTransforms();
  }

  private rebuildCarMesh(): void {
    if (this.carRig) {
      this.scene.remove(this.carRig.group);
      this.carRig = null;
    }
    this.carRig = this.createMatchingCarRig(this.career.selectedColor);
    this.scene.add(this.carRig.group);
    this.syncCarTransform();
    this.rebuildBotMeshes();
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

  private updateRegionalAtmosphere(): void {
    const reg = getRegionalWeights(this.car.x, this.car.z);
    const total = reg.mustang + reg.ridge + reg.rain || 1;
    const wm = reg.mustang / total;
    const wr = reg.ridge / total;
    const wn = reg.rain / total;

    // Blend sky color between morning_hills, rain_hills, and mustang_valley
    _cA.setHex(0x9ad0f5); // crisp morning Himalayan sky
    _cB.setHex(0x889fb5); // monsoon hills mist
    _cC.setHex(0xc4d8e8); // clear high-altitude Mustang sky

    const sky = this.scene.background as THREE.Color;
    sky.setRGB(
      _cA.r * wr + _cB.r * wn + _cC.r * wm,
      _cA.g * wr + _cB.g * wn + _cC.g * wm,
      _cA.b * wr + _cB.b * wn + _cC.b * wm
    );

    if (this.scene.fog instanceof THREE.FogExp2) {
      _cA.setHex(0xb8dbf0);
      _cB.setHex(0x90a6b8);
      _cC.setHex(0xd6cfc2);
      this.scene.fog.color.setRGB(
        _cA.r * wr + _cB.r * wn + _cC.r * wm,
        _cA.g * wr + _cB.g * wn + _cC.g * wm,
        _cA.b * wr + _cB.b * wn + _cC.b * wm
      );
      this.scene.fog.density = 0.00032 * wr + 0.00068 * wn + 0.00036 * wm;
    }

    this.sunLight.intensity = 2.1 * wr + 1.5 * wn + 2.2 * wm;
  }

  private initBotsOnGrid(baseSOffset = 0): void {
    if (this.bots.length !== BOT_ROSTER.length) {
      this.clearBotMeshes();
      this.bots = BOT_ROSTER.map((profile, idx) => ({
        profile,
        car: createInitialCarState(this.track),
        rig: this.createMatchingCarRig(this.getBotColor(idx)),
        finishTimeSec: null,
        stuckTimer: 0,
      }));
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
      bot.finishTimeSec = null;
      bot.stuckTimer = 0;
      if (bot.rig) {
        bot.rig.group.visible = showBots;
      }
    }
  }

  private resetRunState(): void {
    this.track = getSegmentData(this.currentEventId);
    this.car = createInitialCarState(this.track);
    if (!this.freeRoam && this.screen !== 'title') {
      placeCarOnGridSlot(this.car, this.track, GRID_SLOTS.player);
    }
    this.initBotsOnGrid(0);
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
    this.updateRegionalAtmosphere();
    this.camInitialized = false;
    this.syncCarTransform();
    this.syncBotTransforms();
    this.snapCameraImmediate();
    this.updateSunFollow();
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
    const workshopPropsChanged =
      upgradeChanged ||
      career.unlockedUpgrades.length !== this.career.unlockedUpgrades.length ||
      career.completedEvents.length !== this.career.completedEvents.length;
    const eventChanged = career.selectedEvent !== this.currentEventId;

    this.career = career;
    this.currentEventId = career.selectedEvent;
    this.audio.setMuted(career.muted);
    this.audio.setVolume(career.effectsVolume);

    if (upgradeChanged || colorChanged || modelChanged) {
      this.rebuildCarMesh();
    }
    if (this.world && workshopPropsChanged) {
      this.world.chunkManager.setCareer(career);
      this.world.chunkManager.clearAll();
      this.world.chunkManager.warmUp(this.car.x, this.car.z);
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
    if (this.previewCustomCarTemplate) {
      if (this.previewCustomCarTemplate !== this.activeCustomCarTemplate) {
        disposeObject3DResources(this.previewCustomCarTemplate);
      }
      this.previewCustomCarTemplate = null;
      this.rebuildCarMesh();
    }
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
    if (this.previewCustomCarTemplate) {
      if (this.previewCustomCarTemplate !== this.activeCustomCarTemplate) {
        disposeObject3DResources(this.previewCustomCarTemplate);
      }
      this.previewCustomCarTemplate = null;
      this.rebuildCarMesh();
    }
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

  public jumpToS(s: number, eventId?: EventId): void {
    if (eventId && eventId !== this.currentEventId) {
      this.currentEventId = eventId;
    }
    this.track = getSegmentData(this.currentEventId);
    this.car = createInitialCarState(this.track, s);
    if (!this.freeRoam && this.screen !== 'title') {
      this.initBotsOnGrid(Math.max(0, s - GRID_SLOTS.player.s));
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
    this.updateRegionalAtmosphere();
    this.camInitialized = false;
    this.syncCarTransform();
    this.syncBotTransforms();
    this.snapCameraImmediate();
    this.updateSunFollow();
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

        const stepRes = stepCarPhysics(
          this.car,
          this.input,
          this.track,
          RALLY_TUNING.fixedDt,
          this.career.selectedUpgrade,
          raceActive,
          this.freeRoam,
          boostPace
        );
        this.track = stepRes.activeTrack;

        if (!this.freeRoam && this.bots.length > 0) {
          const allCars = [this.car, ...this.bots.map((b) => b.car)];
          const diffProfile = DIFFICULTY_PROFILES[this.career.botDifficulty];

          for (const bot of this.bots) {
            if (!bot.car.finished) {
              const botInput = computeBotDriverInput(
                bot.car,
                this.track,
                allCars,
                this.career.botDifficulty,
                bot.profile
              );
              const botRes = stepCarPhysics(
                bot.car,
                botInput,
                this.track,
                RALLY_TUNING.fixedDt,
                this.career.selectedUpgrade,
                raceActive,
                false,
                {
                  accelMult: diffProfile.accelScale * bot.profile.skillBias,
                  topSpeedMult: diffProfile.maxSpeedScale * bot.profile.skillBias,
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
        if (stepRes.stageFinished && !this.freeRoam) {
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
            eventId: this.currentEventId,
            stageTime: this.car.elapsedTime,
            racePosition: finalStandings.playerPosition,
            totalRacers: 1 + this.bots.length,
            standings: finalStandings.standings,
            botDifficulty: this.career.botDifficulty,
          });
          this.callbacks.onScreenChange('gameover');
          this.emitHud();
          break;
        }
      }

      // Stream terrain/prop chunks around car & preload ahead by velocity
      this.world?.chunkManager.update(
        this.car.x,
        this.car.z,
        this.car.vx,
        this.car.vz,
        this.car.speed
      );
      this.updateRegionalAtmosphere();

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

      this.syncCarTransform();
      this.syncBotTransforms();
      this.updateChaseCamera(dt);
      this.updateSunFollow();

      this.hudTimer += dt;
      if (this.hudTimer >= 0.066) {
        this.hudTimer = 0;
        this.emitHud();
      }
    } else if (this.screen === 'title') {
      this.audio.silence();
      this.titleOrbitAngle += dt * 0.18;
      this.updateWorkshopShowcaseCamera(dt);
    } else {
      this.audio.silence();
      this.scheduleNextTick();
      return;
    }

    this.world?.updateAnimatedProps(now * 0.001);
    this.renderer.render(this.scene, this.camera);
    this.updatePerfStats(rawMs);
    this.scheduleNextTick();
  }

  private applyRigTransform(
    rig: RallyCarRig,
    car: CarState,
    isBoosting = false
  ): void {
    rig.group.position.set(car.x, car.y + car.suspensionOffset, car.z);
    rig.group.rotation.y = car.yaw;

    rig.bodyGroup.rotation.z = car.roll;
    rig.bodyGroup.rotation.x = car.pitch;

    rig.frontLeftSteer.rotation.y = car.steerAngle * 0.68;
    rig.frontRightSteer.rotation.y = car.steerAngle * 0.68;
    for (const wg of rig.wheelSpinGroups) {
      wg.rotation.x = -car.wheelSpinAngle;
    }

    rig.brakeLightsMat.emissiveIntensity =
      car.brake > 0.1 || car.handbrake > 0.1 ? 2.2 : 0.45;

    const flameVisible = isBoosting;
    for (const flame of rig.boostFlames) {
      flame.visible = flameVisible;
      if (flameVisible) {
        const pulse = 0.85 + Math.random() * 0.45;
        flame.scale.set(0.95, 0.95, pulse);
      }
    }
  }

  private syncCarTransform(): void {
    if (!this.carRig) return;
    this.applyRigTransform(this.carRig, this.car, this.boostState.activeTimer > 0);
  }

  private syncBotTransforms(): void {
    const showBots = !this.freeRoam && this.screen !== 'title';
    for (const bot of this.bots) {
      if (!bot.rig) continue;
      bot.rig.group.visible = showBots;
      if (showBots) {
        this.applyRigTransform(bot.rig, bot.car);
      }
    }
  }

  private updateSunFollow(): void {
    const offset =
      this.track.theme === 'morning_hills'
        ? _v3A.set(110, 58, 70)
        : this.track.theme === 'rain_hills'
          ? _v3A.set(-60, 85, 50)
          : _v3A.set(90, 100, 55);
    this.sunLight.position.set(
      this.car.x + offset.x,
      this.car.y + offset.y,
      this.car.z + offset.z
    );
    this.sunLight.target.position.set(this.car.x, this.car.y, this.car.z);
    this.sunLight.target.updateMatrixWorld();
  }

  private updateWorkshopShowcaseCamera(dt: number): void {
    const fwdX = -Math.sin(this.car.yaw);
    const fwdZ = -Math.cos(this.car.yaw);
    const rightX = Math.cos(this.car.yaw);
    const rightZ = -Math.sin(this.car.yaw);

    const sway = Math.sin(this.titleOrbitAngle) * 0.65;
    const camRightOff = 4.6 + sway * 0.35;
    const camBackOff = 6.2;
    _v3A.set(
      this.car.x + rightX * camRightOff - fwdX * camBackOff,
      this.car.y + 1.95 + Math.cos(this.titleOrbitAngle * 0.7) * 0.1,
      this.car.z + rightZ * camRightOff - fwdZ * camBackOff
    );

    // Camera-right vector in XZ so shifting look target left places the car in the open upper-right road gap
    const len = Math.hypot(camRightOff, camBackOff) || 1;
    const camRightX = (camBackOff * rightX + camRightOff * fwdX) / len;
    const camRightZ = (camBackOff * rightZ + camRightOff * fwdZ) / len;
    _v3B.set(
      this.car.x - camRightX * 1.45,
      this.car.y - 0.65,
      this.car.z - camRightZ * 1.45
    );

    const k = 1 - Math.exp(-3.5 * dt);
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

  private updateChaseCamera(dt: number): void {
    const cfg = RALLY_TUNING.camera;
    const fwdX = -Math.sin(this.car.yaw);
    const fwdZ = -Math.cos(this.car.yaw);

    let travelX = fwdX;
    let travelZ = fwdZ;
    if (this.car.speed > 4.0 && this.car.forwardSpeed > -1.0) {
      const invSpd = 1 / this.car.speed;
      const vxNorm = this.car.vx * invSpd;
      const vzNorm = this.car.vz * invSpd;
      const blend = cfg.headingVelocityBlend * Math.min(1, (this.car.speed - 4) / 10);
      travelX = fwdX * (1 - blend) + vxNorm * blend;
      travelZ = fwdZ * (1 - blend) + vzNorm * blend;
      const len = Math.hypot(travelX, travelZ) || 1;
      travelX /= len;
      travelZ /= len;
    }

    const aheadSample = getSampleAtS(
      this.track,
      Math.min(this.track.totalLength, this.car.currentS + 24)
    );
    const slopeDrop = aheadSample.point.y - this.car.y;
    const crestExtraHeight = slopeDrop < -1.5 ? Math.min(1.1, -slopeDrop * 0.14) : 0;

    let targetCamX = this.car.x - travelX * cfg.distance;
    let targetCamZ = this.car.z - travelZ * cfg.distance;
    let targetCamY = this.car.y + cfg.height + crestExtraHeight;

    if (this.world) {
      const groundAtCam = this.world.terrainColliderHeightAt(targetCamX, targetCamZ);
      const minAllowedY = groundAtCam + cfg.minTerrainClearance;
      if (targetCamY < minAllowedY) {
        targetCamY = minAllowedY;
      }
      if (groundAtCam > this.car.y + 3.2) {
        targetCamX = (targetCamX + this.car.x) * 0.5;
        targetCamZ = (targetCamZ + this.car.z) * 0.5;
      }
    }

    const lookPitchDrop = Math.max(-2.6, Math.min(1.4, slopeDrop * cfg.crestForwardPitchFactor));
    _v3A.set(targetCamX, targetCamY, targetCamZ);
    _v3B.set(
      this.car.x + travelX * cfg.lookAheadDist,
      this.car.y + cfg.lookHeightOffset + lookPitchDrop * 0.35,
      this.car.z + travelZ * cfg.lookAheadDist
    );

    const posAlpha = 1 - Math.exp(-cfg.positionLag * dt);
    const lookAlpha = 1 - Math.exp(-cfg.lookLag * dt);
    this.camPos.lerp(_v3A, posAlpha);
    this.camLook.lerp(_v3B, lookAlpha);

    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);

    const boostFov = this.boostState.activeTimer > 0 ? 7.0 : 0;
    const targetFov =
      cfg.fovBase +
      Math.min(1, this.car.speed / RALLY_TUNING.maxForwardSpeed) * cfg.fovSpeedBoost +
      boostFov;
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
    return [
      {
        id: 'player',
        name: 'You',
        number: 7,
        isPlayer: true,
        car: this.car,
        finishTimeSec: this.car.finished ? this.car.elapsedTime : null,
      },
      ...this.bots.map((b) => ({
        id: b.profile.id,
        name: b.profile.name,
        number: b.profile.number,
        isPlayer: false,
        car: b.car,
        finishTimeSec: b.finishTimeSec,
      })),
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
