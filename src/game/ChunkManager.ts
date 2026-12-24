import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  ensureBuildingLayout,
  isNearBuildingExclusion,
  type BuildingPlacement,
} from './buildingLayout';
import {
  createChautara,
  createDistantHouse,
  createDistantVillageCluster,
  createMustangHouse,
  createNepaliPagodaTemple,
  createNepaliStupaChorten,
  createOchreFarmhouse,
  createRoadsidePasal,
  createShrijanKiranaHouse,
  createStoneCottage,
  createTeaShop,
  createTree,
  createTwoStoreyMasonryHome,
  createVillageHouse,
  createWorkshopBuilding,
} from './models';
import {
  createKatunjeBlueGlassBuilding,
  createKatunjeBlueShed,
  createKatunjeFarmPlot,
  createKatunjeRowShophouse,
  createKatunjeSalmonHouse,
  createKatunjeWhiteVilla,
} from './katunjeModels';
import {
  INHABITED_UTILITY_RUNS,
  RETAINING_WALL_EDGE_OFFSET,
  STREET_LAMP_EDGE_OFFSET,
  UTILITY_POLE_EDGE_OFFSET,
  getBollardPlacementForSlice,
  getStreetLampParamsForSeg,
  getStreetLampSide,
} from './obstacles';
import { evaluateChunkTerrainVertexY, sampleChunkTriangleHeightAt } from './roadAudit';
import {
  getNearestRoadDistance,
  getRegionalWeights,
  getRoadSurfaceY,
  sampleNaturalTerrainHeightAt,
  sampleRiverDistance,
  smoothNoise,
  terrainHeightAt,
} from './terrainHeight';
import type { ProceduralTextureSet } from './textures';
import { getAllSegments, getSegmentData } from './tracks';
import { computeGroundedTreePlacement } from './treeGrounding';
import { RALLY_TUNING } from './tuning';
import { getSakuraInfluenceAt } from './foliageParticles';
import type { VegetationCatalogData, VegetationVariant } from './vegetationModels';
import type { CareerState, SegmentId, TrackData, TrackSample } from './types';

/**
 * Builds a slightly curved foliage card plane so angled cards never read razor-flat edge-on.
 */
function createCurvedLeafCard(width: number, height: number, arch = 0.24): THREE.BufferGeometry {
  const p = new THREE.PlaneGeometry(width, height, 2, 2);
  const pos = p.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const nx = pos.getX(i) / (width * 0.5);
    const ny = pos.getY(i) / (height * 0.5);
    pos.setZ(i, -(nx * nx + ny * ny) * arch);
  }
  p.computeVertexNormals();
  return p;
}

/**
 * Branching organic broadleaf trunk with flared base extending below y=0 to grip slopes,
 * slight natural lean, and 4 forked primary limbs supporting painterly leaf cluster cards.
 */
function createBranchingBroadleafTrunkGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const main = new THREE.CylinderGeometry(0.22, 0.42, 3.25, 6);
  main.rotateZ(0.08);
  main.translate(0.08, 0.95, 0);
  parts.push(main);

  const limbDefs = [
    { ang: 0.2, tilt: 0.62, len: 2.3, rTop: 0.08, rBot: 0.16, y: 2.75 },
    { ang: 1.85, tilt: 0.68, len: 2.15, rTop: 0.075, rBot: 0.15, y: 2.55 },
    { ang: 3.35, tilt: 0.58, len: 2.25, rTop: 0.08, rBot: 0.15, y: 2.8 },
    { ang: 4.9, tilt: 0.65, len: 2.0, rTop: 0.07, rBot: 0.14, y: 2.6 },
  ];
  for (const d of limbDefs) {
    const br = new THREE.CylinderGeometry(d.rTop, d.rBot, d.len, 5);
    br.translate(0, d.len * 0.42, 0);
    br.rotateZ(-Math.cos(d.ang) * d.tilt);
    br.rotateX(Math.sin(d.ang) * d.tilt);
    br.translate(0.14, d.y - 0.35, 0);
    parts.push(br);
  }

  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  return merged ?? new THREE.CylinderGeometry(0.18, 0.4, 3.8, 6);
}

/**
 * Tall tapering Himalayan pine trunk extending slightly below y=0 for sloped hills.
 */
function createBranchingPineTrunkGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const main = new THREE.CylinderGeometry(0.07, 0.34, 6.4, 6);
  main.translate(0, 2.55, 0);
  parts.push(main);
  for (let i = 0; i < 4; i++) {
    const ang = i * 1.57 + 0.4;
    const stub = new THREE.CylinderGeometry(0.035, 0.075, 1.35, 4);
    stub.rotateZ(-Math.cos(ang) * 1.15);
    stub.rotateX(Math.sin(ang) * 1.15);
    stub.translate(Math.cos(ang) * 0.45, 2.1 + i * 0.65, Math.sin(ang) * 0.45);
    parts.push(stub);
  }
  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  return merged ?? new THREE.CylinderGeometry(0.1, 0.34, 6.2, 6);
}

/**
 * Layered airy alpha-cutout broadleaf / sakura / rhododendron canopy built from angled curved cards.
 */
function createAnimeCanopyCardsGeometry(seedOffset = 0): THREE.BufferGeometry {
  const cards: THREE.BufferGeometry[] = [];
  const clusterDefs = [
    // Lower mid-fork fullness cards so canopies hug the branches organically (Refs 3, 4 & 5)
    { x: 1.05, y: 3.18, z: -0.52, w: 2.75, h: 2.38, rx: 0.34, ry: 0.8 + seedOffset },
    { x: -1.02, y: 3.12, z: 0.56, w: 2.68, h: 2.34, rx: -0.32, ry: 2.35 + seedOffset },
    // Outer asymmetric branch-tip clusters matching Refs 3, 4 & 5
    { x: 1.48, y: 3.82, z: 0.34, w: 3.28, h: 2.92, rx: 0.38, ry: 0.35 + seedOffset },
    { x: -1.42, y: 3.72, z: -0.48, w: 3.18, h: 2.86, rx: -0.34, ry: 1.45 + seedOffset },
    { x: 0.14, y: 3.62, z: 1.45, w: 3.1, h: 2.8, rx: 0.42, ry: 2.65 + seedOffset },
    { x: -0.24, y: 3.92, z: -1.38, w: 3.04, h: 2.74, rx: -0.36, ry: 3.8 + seedOffset },
    // Cross-planes adding full 360-degree layered depth
    { x: 0.92, y: 4.45, z: -0.62, w: 3.18, h: 2.8, rx: 0.25, ry: 0.95 + seedOffset },
    { x: -0.84, y: 4.35, z: 0.66, w: 3.14, h: 2.76, rx: -0.24, ry: 2.15 + seedOffset },
    // Bright sunlit crown tuft
    { x: 0.08, y: 5.18, z: 0.06, w: 3.55, h: 3.1, rx: 0.22, ry: 0.4 + seedOffset },
    { x: -0.1, y: 5.14, z: -0.05, w: 3.38, h: 2.98, rx: -0.28, ry: 1.98 + seedOffset },
    // Overhead soft canopy cap for top-down rally view (Ref 7)
    { x: 0.0, y: 4.65, z: 0.0, w: 4.35, h: 4.0, rx: -1.28, ry: 0.35 + seedOffset },
  ];
  for (const d of clusterDefs) {
    const c = createCurvedLeafCard(d.w, d.h, 0.28);
    c.rotateX(d.rx);
    c.rotateY(d.ry);
    c.translate(d.x, d.y, d.z);
    cards.push(c);
  }
  const merged = mergeGeometries(cards, false);
  cards.forEach((c) => c.dispose());
  return merged ?? new THREE.PlaneGeometry(3.2, 3.0);
}

/**
 * Tiered Himalayan pine needle fan layers (zero flat plastic cones).
 */
function createAnimePineCardsGeometry(): THREE.BufferGeometry {
  const cards: THREE.BufferGeometry[] = [];
  const tiers = [
    { y: 1.68, w: 4.1, h: 2.48, tilt: 0.26, count: 4 },
    { y: 2.85, w: 3.45, h: 2.25, tilt: 0.22, count: 4 },
    { y: 4.02, w: 2.7, h: 2.02, tilt: 0.18, count: 3 },
    { y: 5.12, w: 1.85, h: 1.8, tilt: 0.12, count: 3 },
  ];
  tiers.forEach((t, tIdx) => {
    for (let k = 0; k < t.count; k++) {
      const ang = (k / t.count) * Math.PI + tIdx * 0.62;
      const c = createCurvedLeafCard(t.w, t.h, 0.22);
      c.rotateX(t.tilt);
      c.rotateY(ang);
      c.translate(0, t.y, 0);
      cards.push(c);
    }
  });
  const merged = mergeGeometries(cards, false);
  cards.forEach((c) => c.dispose());
  return merged ?? new THREE.PlaneGeometry(2.8, 3.8);
}

/**
 * Lightweight 2-plane crossed botanical card pivoted strictly at bottom-center (y = 0)
 * so every tuft of grass, fern, and wildflower sits flush on the ground with 4 tris total.
 */
function createCrossedBotanicalCardGeometry(width: number, height: number): THREE.BufferGeometry {
  const p1 = new THREE.PlaneGeometry(width, height, 1, 2);
  p1.translate(0, height * 0.5, 0);
  const p2 = new THREE.PlaneGeometry(width, height, 1, 2);
  p2.rotateY(Math.PI * 0.5);
  p2.translate(0, height * 0.5, 0);
  const merged = mergeGeometries([p1, p2], false);
  p1.dispose();
  p2.dispose();
  return merged ?? new THREE.PlaneGeometry(width, height);
}

function attachWindSwayShader(
  mat: THREE.MeshStandardMaterial,
  windUniform: { value: number },
  swayAmp: number,
  cacheKey: string,
  minSwayY = 0.0
): void {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = windUniform;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>\nuniform float uWindTime;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float swayMask = clamp((position.y - ${minSwayY.toFixed(2)}) * 0.85, 0.0, 1.5);
        float phase = position.x * 0.85 + position.z * 0.78;
        #ifdef USE_INSTANCING
          phase += instanceMatrix[3].x * 0.21 + instanceMatrix[3].z * 0.23;
        #endif
        transformed.x += sin(uWindTime * 1.9 + phase) * ${swayAmp.toFixed(3)} * swayMask * swayMask;
        transformed.z += cos(uWindTime * 1.55 + phase * 1.15) * ${(swayAmp * 0.55).toFixed(3)} * swayMask * swayMask;`
      );
  };
  mat.customProgramCacheKey = () => cacheKey;
}

interface ChunkRoadSlice {
  segmentId: SegmentId;
  index: number;
  sample: TrackSample;
}

interface StreamedChunk {
  key: string;
  cx: number;
  cz: number;
  group: THREE.Group;
  disposables: { dispose: () => void }[];
}

interface SharedChunkAssets {
  terrainMat: THREE.MeshStandardMaterial;
  wallMat: THREE.MeshStandardMaterial;
  ditchMat: THREE.MeshStandardMaterial;
  culvertMat: THREE.MeshStandardMaterial;
  bollardGeo: THREE.BoxGeometry;
  bollardMat: THREE.MeshStandardMaterial;
  culvertGeo: THREE.BoxGeometry;
  rockGeo: THREE.DodecahedronGeometry;
  rockMat: THREE.MeshStandardMaterial;
  trunkGeo: THREE.BufferGeometry;
  pineTrunkGeo: THREE.BufferGeometry;
  trunkMat: THREE.MeshStandardMaterial;
  broadleafGeo: THREE.BufferGeometry;
  broadleafMat: THREE.MeshStandardMaterial;
  broadleafDepthMat: THREE.MeshDepthMaterial;
  pineGeo: THREE.BufferGeometry;
  pineMat: THREE.MeshStandardMaterial;
  pineDepthMat: THREE.MeshDepthMaterial;
  blossomGeo: THREE.BufferGeometry;
  blossomMat: THREE.MeshStandardMaterial;
  blossomDepthMat: THREE.MeshDepthMaterial;
  rhodoMat: THREE.MeshStandardMaterial;
  rhodoDepthMat: THREE.MeshDepthMaterial;
  scrubGeo: THREE.DodecahedronGeometry;
  scrubMat: THREE.MeshStandardMaterial;
  grassGeo: THREE.BufferGeometry;
  grassMat: THREE.MeshStandardMaterial;
  fernGeo: THREE.BufferGeometry;
  fernMat: THREE.MeshStandardMaterial;
  flowerGeo: THREE.BufferGeometry;
  flowerMat: THREE.MeshStandardMaterial;
  poleGeo: THREE.CylinderGeometry;
  poleMat: THREE.MeshStandardMaterial;
  armGeo: THREE.BoxGeometry;
  armMat: THREE.MeshStandardMaterial;
  wireMat: THREE.LineBasicMaterial;
  streetPostGeo: THREE.CylinderGeometry;
  streetPostMat: THREE.MeshStandardMaterial;
  streetArmGeo: THREE.BoxGeometry;
  streetHeadGeo: THREE.BoxGeometry;
  streetBulbGeo: THREE.BoxGeometry;
  streetBulbMat: THREE.MeshStandardMaterial;
  streetPoolGeo: THREE.PlaneGeometry;
  streetPoolMat: THREE.MeshBasicMaterial;
  fallenPetalGeo: THREE.PlaneGeometry;
  fallenPetalMat: THREE.MeshBasicMaterial;
}

interface UtilityPoleNode {
  x: number;
  y: number;
  z: number;
  topY: number;
  rightX: number;
  rightZ: number;
  yaw: number;
  s: number;
  segmentId: SegmentId;
  runIndex: number;
}

export interface StreetLampNode {
  baseX: number;
  baseY: number;
  baseZ: number;
  armX: number;
  armZ: number;
  headX: number;
  headY: number;
  headZ: number;
  poolX: number;
  poolZ: number;
  groundY: number;
  yaw: number;
  slopePitch: number;
  segmentId: SegmentId;
}

export class ChunkManager {
  public readonly root = new THREE.Group();
  private chunkSize = RALLY_TUNING.chunkSize;
  private chunks = new Map<string, StreamedChunk>();
  private roadByChunk = new Map<string, ChunkRoadSlice[]>();
  private utilityRuns: UtilityPoleNode[][] = [];
  private streetLamps: StreetLampNode[] = [];
  private assets: SharedChunkAssets;
  private textures: ProceduralTextureSet;
  private career: CareerState;
  private isSoftwareGl: boolean;
  private isMobilePerf: boolean;
  private lowQualityMode = false;
  private windUniform = { value: 0 };
  private grassDensityScale = 1.0;
  private renderDistanceScale = 1.0;
  private foliageInstancedMeshes: Set<THREE.InstancedMesh> = new Set();
  private flowerInstancedMeshes: Set<THREE.InstancedMesh> = new Set();
  private vegData: VegetationCatalogData | null = null;

  constructor(
    textures: ProceduralTextureSet,
    career: CareerState,
    isSoftwareGl: boolean,
    isMobilePerf = false
  ) {
    this.textures = textures;
    this.career = career;
    this.isSoftwareGl = isSoftwareGl;
    this.isMobilePerf = isMobilePerf;
    this.lowQualityMode = isSoftwareGl;
    this.root.name = 'World_Chunks';

    this.assets = {
      terrainMat: new THREE.MeshStandardMaterial({
        map: textures.terrainGround,
        normalMap: textures.terrainNormal,
        normalScale: new THREE.Vector2(0.24, 0.24),
        vertexColors: true,
        roughness: 0.96,
        metalness: 0.0,
        flatShading: false,
      }),
      wallMat: new THREE.MeshStandardMaterial({
        map: textures.stoneWall,
        normalMap: textures.stoneWallNormal,
        normalScale: new THREE.Vector2(0.75, 0.75),
        color: 0xd9cbb6,
        roughness: 0.9,
        side: THREE.DoubleSide,
      }),
      ditchMat: new THREE.MeshStandardMaterial({
        map: textures.stoneWall,
        color: 0x9b8e7c,
        roughness: 0.94,
      }),
      culvertMat: new THREE.MeshStandardMaterial({
        color: 0xb7aa96,
        roughness: 0.9,
      }),
      bollardGeo: new THREE.BoxGeometry(0.32, 0.88, 0.32),
      bollardMat: new THREE.MeshStandardMaterial({
        map: textures.bollardStripe,
        roughness: 0.65,
      }),
      culvertGeo: new THREE.BoxGeometry(1.05, 0.22, 1.35),
      rockGeo: new THREE.DodecahedronGeometry(0.45, 0),
      rockMat: new THREE.MeshStandardMaterial({
        color: 0x8d8273,
        roughness: 0.94,
        flatShading: true,
      }),
      trunkGeo: createBranchingBroadleafTrunkGeometry(),
      pineTrunkGeo: createBranchingPineTrunkGeometry(),
      trunkMat: new THREE.MeshStandardMaterial({
        map: textures.barkTexture,
        color: 0xffffff,
        roughness: 0.92,
      }),
      broadleafGeo: createAnimeCanopyCardsGeometry(0),
      broadleafMat: (() => {
        const m = new THREE.MeshStandardMaterial({
          map: textures.broadleafLeafCard,
          alphaTest: 0.42,
          side: THREE.DoubleSide,
          roughness: 0.86,
          metalness: 0.0,
        });
        attachWindSwayShader(m, this.windUniform, 0.11, 'wind_broadleaf_card', 2.2);
        return m;
      })(),
      broadleafDepthMat: new THREE.MeshDepthMaterial({
        depthPacking: THREE.RGBADepthPacking,
        map: textures.broadleafLeafCard,
        alphaTest: 0.42,
      }),
      pineGeo: createAnimePineCardsGeometry(),
      pineMat: (() => {
        const m = new THREE.MeshStandardMaterial({
          map: textures.pineNeedleCard,
          alphaTest: 0.4,
          side: THREE.DoubleSide,
          roughness: 0.88,
          metalness: 0.0,
        });
        attachWindSwayShader(m, this.windUniform, 0.08, 'wind_pine_card', 1.8);
        return m;
      })(),
      pineDepthMat: new THREE.MeshDepthMaterial({
        depthPacking: THREE.RGBADepthPacking,
        map: textures.pineNeedleCard,
        alphaTest: 0.4,
      }),
      blossomGeo: createAnimeCanopyCardsGeometry(0.85),
      blossomMat: (() => {
        const m = new THREE.MeshStandardMaterial({
          map: textures.blossomLeafCard,
          alphaTest: 0.42,
          side: THREE.DoubleSide,
          roughness: 0.82,
          metalness: 0.0,
        });
        attachWindSwayShader(m, this.windUniform, 0.11, 'wind_blossom_card', 2.2);
        return m;
      })(),
      blossomDepthMat: new THREE.MeshDepthMaterial({
        depthPacking: THREE.RGBADepthPacking,
        map: textures.blossomLeafCard,
        alphaTest: 0.42,
      }),
      rhodoMat: (() => {
        const m = new THREE.MeshStandardMaterial({
          map: textures.rhodoLeafCard,
          alphaTest: 0.42,
          side: THREE.DoubleSide,
          roughness: 0.82,
          metalness: 0.0,
        });
        attachWindSwayShader(m, this.windUniform, 0.11, 'wind_rhodo_card', 2.2);
        return m;
      })(),
      rhodoDepthMat: new THREE.MeshDepthMaterial({
        depthPacking: THREE.RGBADepthPacking,
        map: textures.rhodoLeafCard,
        alphaTest: 0.42,
      }),
      scrubGeo: new THREE.DodecahedronGeometry(0.95, 0),
      scrubMat: new THREE.MeshStandardMaterial({
        color: 0x8a834e,
        roughness: 0.94,
        flatShading: true,
      }),
      grassGeo: createCrossedBotanicalCardGeometry(1.22, 0.42),
      grassMat: (() => {
        const m = new THREE.MeshStandardMaterial({
          map: textures.grassTuftCard,
          alphaTest: 0.34,
          side: THREE.DoubleSide,
          roughness: 0.94,
          metalness: 0.0,
        });
        attachWindSwayShader(m, this.windUniform, 0.055, 'wind_grass_card', 0.0);
        return m;
      })(),
      fernGeo: createCrossedBotanicalCardGeometry(0.98, 0.56),
      fernMat: (() => {
        const m = new THREE.MeshStandardMaterial({
          map: textures.fernCard,
          alphaTest: 0.32,
          side: THREE.DoubleSide,
          roughness: 0.92,
          metalness: 0.0,
        });
        attachWindSwayShader(m, this.windUniform, 0.06, 'wind_fern_card', 0.0);
        return m;
      })(),
      flowerGeo: createCrossedBotanicalCardGeometry(0.78, 0.44),
      flowerMat: (() => {
        const m = new THREE.MeshStandardMaterial({
          map: textures.wildflowerCard,
          alphaTest: 0.32,
          side: THREE.DoubleSide,
          roughness: 0.9,
          metalness: 0.0,
        });
        attachWindSwayShader(m, this.windUniform, 0.075, 'wind_flower_card', 0.0);
        return m;
      })(),
      poleGeo: new THREE.CylinderGeometry(0.09, 0.14, 8.8, 6),
      poleMat: new THREE.MeshStandardMaterial({
        color: 0x5c4738,
        roughness: 0.88,
      }),
      armGeo: new THREE.BoxGeometry(1.7, 0.12, 0.12),
      armMat: new THREE.MeshStandardMaterial({
        color: 0x94a3b8,
        roughness: 0.5,
        metalness: 0.55,
      }),
      wireMat: new THREE.LineBasicMaterial({
        color: 0x1e293b,
      }),
      streetPostGeo: new THREE.CylinderGeometry(0.065, 0.105, 6.4, 6),
      streetPostMat: new THREE.MeshStandardMaterial({
        color: 0x334155,
        roughness: 0.5,
        metalness: 0.58,
      }),
      streetArmGeo: new THREE.BoxGeometry(1.45, 0.09, 0.1),
      streetHeadGeo: new THREE.BoxGeometry(0.58, 0.14, 0.34),
      streetBulbGeo: new THREE.BoxGeometry(0.46, 0.08, 0.24),
      streetBulbMat: new THREE.MeshStandardMaterial({
        color: 0x94a3b8,
        emissive: 0xffb347,
        emissiveIntensity: 0,
        roughness: 0.25,
      }),
      streetPoolGeo: (() => {
        const g = new THREE.PlaneGeometry(11.5, 11.5);
        g.rotateX(-Math.PI / 2);
        return g;
      })(),
      streetPoolMat: new THREE.MeshBasicMaterial({
        map: textures.streetLightPool,
        color: 0xffd185,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }),
      fallenPetalGeo: (() => {
        const g = new THREE.PlaneGeometry(0.14, 0.09);
        g.rotateX(-Math.PI / 2);
        return g;
      })(),
      fallenPetalMat: new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.86,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }),
    };

    this.indexRoadSlicesByChunk();
    this.buildUtilityRuns();
    this.buildStreetLamps();
  }

  public setLowQuality(low: boolean): void {
    this.lowQualityMode = low;
  }

  public setWindTime(sec: number): void {
    this.windUniform.value = sec;
  }

  public getWindUniform(): { value: number } {
    return this.windUniform;
  }

  public setVegetationData(data: VegetationCatalogData): void {
    this.vegData = data;
    // Rebuild currently loaded chunks immediately so imported GLB vegetation swaps in cleanly
    const existing = Array.from(this.chunks.values()).map((ch) => ({
      cx: ch.cx,
      cz: ch.cz,
      key: ch.key,
    }));
    if (existing.length === 0) return;
    this.clearAll();
    for (const item of existing) {
      const built = this.buildChunk(item.cx, item.cz, item.key);
      this.chunks.set(item.key, built);
      this.root.add(built.group);
    }
  }

  public setGrassDensityScale(scale: number): void {
    const clamped = Math.max(0, Math.min(1, scale));
    this.grassDensityScale = clamped;
    this.foliageInstancedMeshes.forEach((m) => {
      const full = (m.userData.fullCount as number) || m.count;
      m.count = Math.floor(full * clamped);
      m.visible = m.count > 0;
    });
    this.flowerInstancedMeshes.forEach((m) => {
      const full = (m.userData.fullCount as number) || m.count;
      m.count = Math.floor(full * clamped);
      m.visible = m.count > 0;
    });
  }

  public setRenderDistanceScale(scale: number): void {
    this.renderDistanceScale = Math.max(0.5, Math.min(1.4, scale));
  }

  public setCareer(career: CareerState): void {
    this.career = career;
  }

  public getLoadedChunkCount(): number {
    return this.chunks.size;
  }

  public getStreetLamps(): readonly StreetLampNode[] {
    return this.streetLamps;
  }

  public setStreetLightLevel(level: number): void {
    const clamped = Math.max(0, Math.min(1, level));
    if (clamped <= 0.01) {
      this.assets.streetBulbMat.color.setHex(0x94a3b8);
      this.assets.streetBulbMat.emissiveIntensity = 0;
      this.assets.streetPoolMat.opacity = 0;
    } else {
      this.assets.streetBulbMat.color.setHex(0xfff5d6);
      this.assets.streetBulbMat.emissiveIntensity = clamped * 2.6;
      this.assets.streetPoolMat.opacity = clamped * 0.45;
    }
  }

  private indexRoadSlicesByChunk(): void {
    const segments = getAllSegments();
    for (const seg of segments) {
      for (let i = 0; i < seg.samples.length - 1; i++) {
        const p = seg.samples[i].point;
        const cx = Math.floor(p.x / this.chunkSize);
        const cz = Math.floor(p.z / this.chunkSize);
        const key = `${cx},${cz}`;
        let list = this.roadByChunk.get(key);
        if (!list) {
          list = [];
          this.roadByChunk.set(key, list);
        }
        list.push({ segmentId: seg.id, index: i, sample: seg.samples[i] });
      }
    }
  }

  private buildUtilityRuns(): void {
    this.utilityRuns = INHABITED_UTILITY_RUNS.map((run, runIndex) => {
      const seg: TrackData = getSegmentData(run.segmentId);
      const nodes: UtilityPoleNode[] = [];
      for (let s = run.startS; s <= run.endS; s += run.spacing) {
        if (run.segmentId === 'ridge_road' && s >= 42 && s <= 66) continue;
        const samp = seg.samples.find((p) => p.s >= s) ?? seg.samples[0];
        if (samp.surface === 'bridge') continue;
        // Place solid roadside utility pole right along edge corridor
        const poleSide = run.segmentId === 'ridge_road' && s < 260 ? 1 : -1;
        const lat = (samp.width * 0.5 + UTILITY_POLE_EDGE_OFFSET) * poleSide;
        const wx = samp.point.x + samp.right.x * lat;
        const wz = samp.point.z + samp.right.z * lat;
        const baseY =
          Math.min(
            sampleChunkTriangleHeightAt(wx, wz, 32),
            terrainHeightAt(wx, wz)
          ) - 0.18;
        nodes.push({
          x: wx,
          y: baseY,
          z: wz,
          topY: baseY + 8.35,
          rightX: samp.right.x,
          rightZ: samp.right.z,
          yaw: Math.atan2(-samp.tangent.x, -samp.tangent.z),
          s,
          segmentId: run.segmentId,
          runIndex,
        });
      }
      return nodes;
    });
  }

  private buildStreetLamps(): void {
    const lamps: StreetLampNode[] = [];
    for (const seg of getAllSegments()) {
      const { spacing, startS, endS } = getStreetLampParamsForSeg(seg);
      for (let s = startS; s < endS; s += spacing) {
        if (seg.id === 'ridge_road' && s >= 42 && s <= 66) continue; // Keep Dandagaun village gate unobstructed
        const samp = seg.samples.find((p) => p.s >= s) ?? seg.samples[0];
        if (samp.surface === 'bridge') continue;

        const halfW = samp.width * 0.5;
        const lampSide = getStreetLampSide(seg.id, s, samp.wallSide);
        const postLat = (halfW + STREET_LAMP_EDGE_OFFSET) * lampSide;
        const armLat = (halfW + STREET_LAMP_EDGE_OFFSET - 0.62) * lampSide;
        const headLat = (halfW + 0.15) * lampSide;
        const poolLat = halfW * 0.36 * lampSide;

        const baseX = samp.point.x + samp.right.x * postLat;
        const baseZ = samp.point.z + samp.right.z * postLat;
        const armX = samp.point.x + samp.right.x * armLat;
        const armZ = samp.point.z + samp.right.z * armLat;
        const headX = samp.point.x + samp.right.x * headLat;
        const headZ = samp.point.z + samp.right.z * headLat;
        const poolX = samp.point.x + samp.right.x * poolLat;
        const poolZ = samp.point.z + samp.right.z * poolLat;

        const roadEdgeY = getRoadSurfaceY(samp, halfW * lampSide);
        const terrY = Math.min(sampleChunkTriangleHeightAt(baseX, baseZ, 32), terrainHeightAt(baseX, baseZ));
        const baseY = Math.min(roadEdgeY - 0.08, terrY) - 0.1;
        const headY = roadEdgeY + 6.05;
        const groundY = getRoadSurfaceY(samp, poolLat) + 0.065;
        const yaw = Math.atan2(-samp.tangent.x, -samp.tangent.z);

        lamps.push({
          baseX,
          baseY,
          baseZ,
          armX,
          armZ,
          headX,
          headY,
          headZ,
          poolX,
          poolZ,
          groundY,
          yaw,
          slopePitch: Math.atan(samp.slope),
          segmentId: seg.id,
        });
      }
    }
    this.streetLamps = lamps;
  }

  public warmUp(carX: number, carZ: number): void {
    this.update(carX, carZ, 0, 0, 0, true);
  }

  public clearAll(): void {
    for (const chunk of this.chunks.values()) {
      chunk.group.traverse((obj) => {
        if (obj instanceof THREE.InstancedMesh) {
          this.foliageInstancedMeshes.delete(obj);
          this.flowerInstancedMeshes.delete(obj);
        }
      });
      this.root.remove(chunk.group);
      chunk.disposables.forEach((d) => d.dispose());
    }
    this.chunks.clear();
  }

  public update(
    carX: number,
    carZ: number,
    vx: number,
    vz: number,
    speed: number,
    forceAll = false
  ): void {
    const baseRadius =
      this.isSoftwareGl || this.lowQualityMode
        ? RALLY_TUNING.streamRadiusSoftwareGl
        : this.isMobilePerf
          ? RALLY_TUNING.streamRadiusMobile
          : RALLY_TUNING.streamRadiusDesktop;
    const radius = baseRadius * this.renderDistanceScale;
    const unloadRadius = radius + 160;

    // Preload ahead along velocity vector when moving fast
    let aheadX = carX;
    let aheadZ = carZ;
    if (speed > 6) {
      const look = Math.min(1, speed / 32) * RALLY_TUNING.preloadLookAheadDist;
      aheadX += (vx / speed) * look;
      aheadZ += (vz / speed) * look;
    }

    const minCx = Math.max(
      -13,
      Math.floor((Math.min(carX, aheadX) - radius) / this.chunkSize)
    );
    const maxCx = Math.min(
      12,
      Math.floor((Math.max(carX, aheadX) + radius) / this.chunkSize)
    );
    const minCz = Math.max(
      -9,
      Math.floor((Math.min(carZ, aheadZ) - radius) / this.chunkSize)
    );
    const maxCz = Math.min(
      8,
      Math.floor((Math.max(carZ, aheadZ) + radius) / this.chunkSize)
    );

    // Unload distant chunks
    for (const [key, chunk] of this.chunks) {
      const centerX = (chunk.cx + 0.5) * this.chunkSize;
      const centerZ = (chunk.cz + 0.5) * this.chunkSize;
      const dCar = Math.hypot(centerX - carX, centerZ - carZ);
      const dAhead = Math.hypot(centerX - aheadX, centerZ - aheadZ);
      if (dCar > unloadRadius && dAhead > unloadRadius) {
        chunk.group.traverse((obj) => {
          if (obj instanceof THREE.InstancedMesh) {
            this.foliageInstancedMeshes.delete(obj);
            this.flowerInstancedMeshes.delete(obj);
          }
        });
        this.root.remove(chunk.group);
        chunk.disposables.forEach((d) => d.dispose());
        this.chunks.delete(key);
      }
    }

    // Collect needed chunks sorted nearest-first
    const needed: { cx: number; cz: number; dist: number; key: string }[] = [];
    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cz = minCz; cz <= maxCz; cz++) {
        const key = `${cx},${cz}`;
        if (this.chunks.has(key)) continue;
        const centerX = (cx + 0.5) * this.chunkSize;
        const centerZ = (cz + 0.5) * this.chunkSize;
        const dCar = Math.hypot(centerX - carX, centerZ - carZ);
        const dAhead = Math.hypot(centerX - aheadX, centerZ - aheadZ);
        const minD = Math.min(dCar, dAhead);
        if (dCar <= radius || dAhead <= radius * 0.78) {
          needed.push({ cx, cz, dist: minD, key });
        }
      }
    }

    needed.sort((a, b) => a.dist - b.dist);
    // Cap incremental streaming builds to at most 1 chunk per frame to prevent gameplay freezes
    const maxBuilds = forceAll ? needed.length : 1;
    for (let i = 0; i < Math.min(maxBuilds, needed.length); i++) {
      const item = needed[i];
      const built = this.buildChunk(item.cx, item.cz, item.key);
      this.chunks.set(item.key, built);
      this.root.add(built.group);
    }
  }

  public buildChunkForExport(
    cx: number,
    cz: number,
    options?: { terrainOnly?: boolean }
  ): { group: THREE.Group; disposables: { dispose: () => void }[] } {
    const built = this.buildChunk(cx, cz, `${cx},${cz}`, options);
    return { group: built.group, disposables: built.disposables };
  }

  public getChunkSize(): number {
    return this.chunkSize;
  }

  private buildChunk(
    cx: number,
    cz: number,
    key: string,
    exportOptions?: { terrainOnly?: boolean }
  ): StreamedChunk {
    const group = new THREE.Group();
    group.name = `Chunk_${cx}_${cz}`;
    group.userData.chunkCoords = { cx, cz };
    const disposables: { dispose: () => void }[] = [];
    const size = this.chunkSize;
    const minX = cx * size;
    const maxX = minX + size;
    const minZ = cz * size;
    const maxZ = minZ + size;
    const centerX = minX + size * 0.5;
    const centerZ = minZ + size * 0.5;

    // 1. High-resolution Contoured Terrain Tile using cross-boundary audited clamping
    const segs = this.lowQualityMode || this.isMobilePerf ? 32 : 44;
    const terrGeo = new THREE.PlaneGeometry(size, size, segs, segs);
    terrGeo.rotateX(-Math.PI / 2);

    const pos = terrGeo.attributes.position;
    const cols = segs + 1;
    const terrHeights = new Float32Array(pos.count);
    const colors = new Float32Array(pos.count * 3);
    const uvs = new Float32Array(pos.count * 2);
    const c = new THREE.Color();
    const roadSlices = this.roadByChunk.get(key) ?? [];

    for (let i = 0; i < pos.count; i++) {
      const wx = pos.getX(i) + centerX;
      const wz = pos.getZ(i) + centerZ;
      pos.setX(i, wx);
      pos.setZ(i, wz);
      uvs[i * 2] = wx / 16;
      uvs[i * 2 + 1] = wz / 16;

      const hy = evaluateChunkTerrainVertexY(wx, wz, segs);
      pos.setY(i, hy);
      terrHeights[i] = hy;

      const reg = getRegionalWeights(wx, wz);
      const riv = sampleRiverDistance(wx, wz);
      const n = smoothNoise(wx * 0.024, wz * 0.024);
      const nFine = smoothNoise(wx * 0.075 + 11.2, wz * 0.075 - 7.4);
      const nearRoadDist = getNearestRoadDistance(wx, wz);
      // Approximate local slope for natural rock/soil transitions on steep cuts
      const slopeApprox = Math.hypot(
        sampleNaturalTerrainHeightAt(wx + 3.0, wz) - sampleNaturalTerrainHeightAt(wx - 3.0, wz),
        sampleNaturalTerrainHeightAt(wx, wz + 3.0) - sampleNaturalTerrainHeightAt(wx, wz - 3.0)
      ) / 6.0;

      if (riv.dist < riv.halfWidth + 24 && hy < riv.riverY + 5.5) {
        c.setHex(riv.isBraided ? 0xaba295 : 0x8b8172);
      } else if (riv.dist < riv.halfWidth + 46 && hy < riv.riverY + 26 && reg.mustang <= 0.55) {
        c.setHex(n > 0.5 ? 0x7a6e60 : 0x675e53); // rocky river gorge canyon cliff walls
      } else if (reg.mustang > 0.55) {
        c.setHex(n > 0.48 ? 0xcd9760 : 0xb37e4e);
      } else if (reg.rain > 0.5) {
        const terraceFrac = ((hy / 3.6) % 1 + 1) % 1;
        if (slopeApprox > 1.02) c.setHex(nFine > 0.5 ? 0x5d6854 : 0x4f5a48);
        else if (terraceFrac > 0.82 && nearRoadDist > 22) c.setHex(0x466d3e);
        else c.setHex(n > 0.52 ? 0x3b7339 : 0x4d883f);
      } else {
        // Soft painterly anime hillsides: natural sage, meadow, and olive greens (zero neon)
        const band = Math.floor(hy / 4.2);
        const frac = ((hy / 4.2) % 1 + 1) % 1;
        const plotGold = smoothNoise(Math.floor(wx / 60) * 0.7 + band * 0.37, Math.floor(wz / 60) * 0.7);
        if (slopeApprox > 1.04) {
          c.setHex(nFine > 0.52 ? 0x5d6854 : 0x4f5a48); // muted mossy-slate cliff cut
        } else if (frac > 0.82 && nearRoadDist > 24 && slopeApprox < 0.65) {
          c.setHex(0x467635); // soft mossy terrace riser
        } else if (
          nearRoadDist > 34 &&
          slopeApprox < 0.48 &&
          hy > 40 &&
          hy < 122 &&
          (Math.abs(band) % 2 === 1 ? plotGold > 0.44 : plotGold > 0.68)
        ) {
          c.setHex(n > 0.5 ? 0xb5a454 : 0xa39348); // gentle dry meadow patch far from road
        } else {
          const grassBlend = n * 0.65 + nFine * 0.35;
          if (nearRoadDist < 12.0) {
            c.setHex(grassBlend > 0.48 ? 0x55893d : 0x467635); // soft natural green verge
          } else if (grassBlend > 0.62) {
            c.setHex(0x5c9140); // sunlit sage meadow green
          } else if (grassBlend > 0.34) {
            c.setHex(0x4b8038); // balanced mid-hill green
          } else {
            c.setHex(0x3b6a38); // cool olive-moss shaded hollows
          }
        }
      }

      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }

    const sampleLocalChunkHeight = (wx: number, wz: number): number => {
      if (wx >= minX && wx < maxX && wz >= minZ && wz < maxZ) {
        const fx = ((wx - minX) / size) * segs;
        const fz = ((wz - minZ) / size) * segs;
        const ix = Math.min(segs - 1, Math.max(0, Math.floor(fx)));
        const iz = Math.min(segs - 1, Math.max(0, Math.floor(fz)));
        const u = fx - ix;
        const v = fz - iz;
        const h00 = terrHeights[iz * cols + ix];
        const h10 = terrHeights[iz * cols + ix + 1];
        const h01 = terrHeights[(iz + 1) * cols + ix];
        const h11 = terrHeights[(iz + 1) * cols + ix + 1];
        if (u + v <= 1) {
          return h00 + u * (h10 - h00) + v * (h01 - h00);
        }
        return h11 + (1 - u) * (h01 - h11) + (1 - v) * (h10 - h11);
      }
      return sampleChunkTriangleHeightAt(wx, wz, segs);
    };

    terrGeo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    terrGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    terrGeo.computeVertexNormals();
    disposables.push(terrGeo);

    const terrMesh = new THREE.Mesh(terrGeo, this.assets.terrainMat);
    terrMesh.name = `Terrain_Tile_${cx}_${cz}`;
    terrMesh.userData.exportCategory = 'terrain';
    terrMesh.receiveShadow = true;
    group.add(terrMesh);

    if (exportOptions?.terrainOnly) {
      return { key, cx, cz, group, disposables };
    }

    // 2. Road-associated Chunk Details: Deep Retaining Walls, Uphill Drains, Cut Rock Crags, Culverts & Bollards
    const dummy = new THREE.Object3D();
    if (roadSlices.length > 0) {
      const wallPos: number[] = [];
      const wallUv: number[] = [];
      const wallIdx: number[] = [];
      let wallV = 0;

      const ditchPos: number[] = [];
      const ditchUv: number[] = [];
      const ditchIdx: number[] = [];
      let ditchV = 0;

      const culvertTransforms: { x: number; y: number; z: number; yaw: number }[] = [];
      const bollardTransforms: { x: number; y: number; z: number; yaw: number }[] = [];
      const rockTransforms: {
        x: number;
        y: number;
        z: number;
        sx: number;
        sy: number;
        sz: number;
        ry: number;
      }[] = [];

      for (const slice of roadSlices) {
        const seg = getSegmentData(slice.segmentId);
        const a = seg.samples[slice.index];
        const b = seg.samples[slice.index + 1];
        if (!b || a.surface === 'bridge' || b.surface === 'bridge') continue;

        const ha = a.width * 0.5;
        const hb = b.width * 0.5;
        const va = a.s / 12;
        const vb = b.s / 12;
        const yawA = Math.atan2(-a.tangent.x, -a.tangent.z);

        // Coursed Stone Retaining Wall supporting roadbed from BELOW with a low 0.26m parapet curb
        if (a.wallSide !== 0) {
          const ws = a.wallSide;
          const wOffA = (ha + RETAINING_WALL_EDGE_OFFSET) * ws;
          const wOffB = (hb + RETAINING_WALL_EDGE_OFFSET) * ws;
          const topCurb = 0.26;
          const wallBottom = seg.theme === 'mustang_valley' ? 5.5 : 10.5;

          wallPos.push(
            a.point.x + a.right.x * (wOffA + ws * 0.45),
            a.point.y - wallBottom,
            a.point.z + a.right.z * (wOffA + ws * 0.45),
            a.point.x + a.right.x * wOffA,
            a.point.y + topCurb,
            a.point.z + a.right.z * wOffA,
            b.point.x + b.right.x * (wOffB + ws * 0.45),
            b.point.y - wallBottom,
            b.point.z + b.right.z * (wOffB + ws * 0.45),
            b.point.x + b.right.x * wOffB,
            b.point.y + topCurb,
            b.point.z + b.right.z * wOffB
          );
          wallUv.push(va, 0, va, 2.5, vb, 0, vb, 2.5);
          if (ws === 1) {
            wallIdx.push(wallV, wallV + 2, wallV + 1, wallV + 1, wallV + 2, wallV + 3);
          } else {
            wallIdx.push(wallV, wallV + 1, wallV + 2, wallV + 1, wallV + 3, wallV + 2);
          }
          wallV += 4;
        }

        // Stone-lined Uphill Drainage Ditch + Culvert Slabs + Cut-Bank Crag Rocks
        if (a.ditchSide !== 0) {
          const ds = a.ditchSide;
          const dInA = (ha + 1.05) * ds;
          const dOutA = (ha + 2.05) * ds;
          const dInB = (hb + 1.05) * ds;
          const dOutB = (hb + 2.05) * ds;

          ditchPos.push(
            a.point.x + a.right.x * dInA,
            a.point.y - 0.28,
            a.point.z + a.right.z * dInA,
            a.point.x + a.right.x * dOutA,
            a.point.y - 0.14,
            a.point.z + a.right.z * dOutA,
            b.point.x + b.right.x * dInB,
            b.point.y - 0.28,
            b.point.z + b.right.z * dInB,
            b.point.x + b.right.x * dOutB,
            b.point.y - 0.14,
            b.point.z + b.right.z * dOutB
          );
          ditchUv.push(0, va, 1, va, 0, vb, 1, vb);
          if (ds === 1) {
            ditchIdx.push(ditchV, ditchV + 1, ditchV + 2, ditchV + 1, ditchV + 3, ditchV + 2);
          } else {
            ditchIdx.push(ditchV, ditchV + 2, ditchV + 1, ditchV + 1, ditchV + 2, ditchV + 3);
          }
          ditchV += 4;

          if (slice.index % 14 === 5) {
            const cLat = (ha + 1.48) * ds;
            culvertTransforms.push({
              x: a.point.x + a.right.x * cLat,
              y: a.point.y - 0.08,
              z: a.point.z + a.right.z * cLat,
              yaw: yawA,
            });
          }

          // Cut-rock crags firmly embedded into the rendered uphill cut slope, never inside buildings
          if (!this.lowQualityMode && slice.index % 4 === 1) {
            const cLat = (ha + 3.9 + (slice.index % 3) * 0.7) * ds;
            const crx = a.point.x + a.right.x * cLat;
            const crz = a.point.z + a.right.z * cLat;
            if (!isNearBuildingExclusion(crx, crz, sampleNaturalTerrainHeightAt, 1.2)) {
              const groundY = sampleLocalChunkHeight(crx, crz);
              const cry = Math.max(a.point.y + 0.16, groundY - 0.24);
              rockTransforms.push({
                x: crx,
                y: cry,
                z: crz,
                sx: 1.5 + (slice.index % 3) * 0.65,
                sy: 1.05 + (slice.index % 2) * 0.65,
                sz: 1.4 + ((slice.index + 1) % 3) * 0.6,
                ry: slice.index * 0.7,
              });
            }
          }
        }

        // Rhythmic roadside white-and-black bollards aligned 1:1 with solid obstacle colliders
        const bollardPos = getBollardPlacementForSlice(seg, slice.index);
        if (bollardPos) {
          bollardTransforms.push({
            x: bollardPos.x,
            y: bollardPos.y + 0.38,
            z: bollardPos.z,
            yaw: bollardPos.yaw,
          });
        }

        // Loose chunky gravel stones seated cleanly along both verges, excluded near houses/temples
        if (!this.lowQualityMode && a.surface === 'gravel' && slice.index % 3 === 0) {
          for (const side of [-1, 1]) {
            const lat = (ha + 0.56 + ((slice.index * 7) % 8) * 0.11) * side;
            const rx = a.point.x + a.right.x * lat;
            const rz = a.point.z + a.right.z * lat;
            if (isNearBuildingExclusion(rx, rz, sampleNaturalTerrainHeightAt, 1.0)) {
              continue;
            }
            const vergeY = Math.min(a.point.y - 0.04, sampleLocalChunkHeight(rx, rz) + 0.02);
            rockTransforms.push({
              x: rx,
              y: vergeY,
              z: rz,
              sx: 0.42 + ((slice.index * 3) % 5) * 0.16,
              sy: 0.24 + ((slice.index * 5) % 3) * 0.12,
              sz: 0.42 + ((slice.index * 7) % 4) * 0.15,
              ry: slice.index * 0.9 + side,
            });
          }
        }
      }

      if (wallPos.length > 0) {
        const wGeo = new THREE.BufferGeometry();
        wGeo.setAttribute('position', new THREE.Float32BufferAttribute(wallPos, 3));
        wGeo.setAttribute('uv', new THREE.Float32BufferAttribute(wallUv, 2));
        wGeo.setIndex(wallIdx);
        wGeo.computeVertexNormals();
        disposables.push(wGeo);
        const wallMesh = new THREE.Mesh(wGeo, this.assets.wallMat);
        wallMesh.name = `Retaining_Wall_${cx}_${cz}`;
        wallMesh.userData.exportCategory = 'walls_and_gates';
        wallMesh.castShadow = !this.isSoftwareGl && !this.isMobilePerf;
        wallMesh.receiveShadow = true;
        group.add(wallMesh);
      }

      if (ditchPos.length > 0) {
        const dGeo = new THREE.BufferGeometry();
        dGeo.setAttribute('position', new THREE.Float32BufferAttribute(ditchPos, 3));
        dGeo.setAttribute('uv', new THREE.Float32BufferAttribute(ditchUv, 2));
        dGeo.setIndex(ditchIdx);
        dGeo.computeVertexNormals();
        disposables.push(dGeo);
        const ditchMesh = new THREE.Mesh(dGeo, this.assets.ditchMat);
        ditchMesh.name = `Drainage_Ditch_${cx}_${cz}`;
        ditchMesh.userData.exportCategory = 'roads';
        ditchMesh.receiveShadow = true;
        group.add(ditchMesh);
      }

      if (culvertTransforms.length > 0) {
        const cInst = new THREE.InstancedMesh(
          this.assets.culvertGeo,
          this.assets.culvertMat,
          culvertTransforms.length
        );
        cInst.name = `Culverts_${cx}_${cz}`;
        cInst.userData.exportRole = 'culvert';
        culvertTransforms.forEach((ct, idx) => {
          dummy.position.set(ct.x, ct.y, ct.z);
          dummy.rotation.set(0, ct.yaw, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          cInst.setMatrixAt(idx, dummy.matrix);
        });
        cInst.instanceMatrix.needsUpdate = true;
        cInst.computeBoundingSphere();
        group.add(cInst);
      }

      if (bollardTransforms.length > 0) {
        const bInst = new THREE.InstancedMesh(
          this.assets.bollardGeo,
          this.assets.bollardMat,
          bollardTransforms.length
        );
        bInst.name = `Bollards_${cx}_${cz}`;
        bInst.userData.exportRole = 'bollard';
        bollardTransforms.forEach((bt, idx) => {
          dummy.position.set(bt.x, bt.y, bt.z);
          dummy.rotation.set(0, bt.yaw, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          bInst.setMatrixAt(idx, dummy.matrix);
        });
        bInst.instanceMatrix.needsUpdate = true;
        bInst.computeBoundingSphere();
        bInst.castShadow = !this.isSoftwareGl && !this.isMobilePerf;
        group.add(bInst);
      }

      if (rockTransforms.length > 0) {
        const rInst = new THREE.InstancedMesh(
          this.assets.rockGeo,
          this.assets.rockMat,
          rockTransforms.length
        );
        rInst.name = `Rocks_${cx}_${cz}`;
        rInst.userData.exportRole = 'rock';
        rockTransforms.forEach((rt, idx) => {
          dummy.position.set(rt.x, rt.y, rt.z);
          dummy.rotation.set(0, rt.ry, 0);
          dummy.scale.set(rt.sx, rt.sy, rt.sz);
          dummy.updateMatrix();
          rInst.setMatrixAt(idx, dummy.matrix);
        });
        rInst.instanceMatrix.needsUpdate = true;
        rInst.computeBoundingSphere();
        group.add(rInst);
      }
    }

    // 3. Local Roadside Utility Poles, Crossarms, Overhead Sagging Conductors & House Service Drops
    {
      const polesInChunk: UtilityPoleNode[] = [];
      const wireVerts: number[] = [];

      for (const run of this.utilityRuns) {
        for (let i = 0; i < run.length; i++) {
          const p = run[i];
          if (p.x >= minX && p.x < maxX && p.z >= minZ && p.z < maxZ) {
            polesInChunk.push(p);
            if (i + 1 < run.length) {
              const nextP = run[i + 1];
              for (const armOff of [-0.65, 0.65]) {
                const ax0 = p.x + p.rightX * armOff;
                const az0 = p.z + p.rightZ * armOff;
                const ax1 = nextP.x + nextP.rightX * armOff;
                const az1 = nextP.z + nextP.rightZ * armOff;
                const subSegs = 4;
                for (let k = 0; k < subSegs; k++) {
                  const u0 = k / subSegs;
                  const u1 = (k + 1) / subSegs;
                  const sag0 = Math.sin(u0 * Math.PI) * 0.85;
                  const sag1 = Math.sin(u1 * Math.PI) * 0.85;
                  wireVerts.push(
                    THREE.MathUtils.lerp(ax0, ax1, u0),
                    THREE.MathUtils.lerp(p.topY, nextP.topY, u0) - sag0,
                    THREE.MathUtils.lerp(az0, az1, u0),
                    THREE.MathUtils.lerp(ax0, ax1, u1),
                    THREE.MathUtils.lerp(p.topY, nextP.topY, u1) - sag1,
                    THREE.MathUtils.lerp(az0, az1, u1)
                  );
                }
              }
            }
          }
        }
      }

      if (polesInChunk.length > 0) {
        const poleInst = new THREE.InstancedMesh(
          this.assets.poleGeo,
          this.assets.poleMat,
          polesInChunk.length
        );
        poleInst.name = `UtilityPoles_${cx}_${cz}`;
        poleInst.userData.exportRole = 'utility_pole';
        const armInst = new THREE.InstancedMesh(
          this.assets.armGeo,
          this.assets.armMat,
          polesInChunk.length
        );
        armInst.name = `UtilityCrossarms_${cx}_${cz}`;
        armInst.userData.exportRole = 'utility_arm';
        polesInChunk.forEach((p, idx) => {
          dummy.position.set(p.x, p.y + 4.1, p.z);
          dummy.rotation.set(0, p.yaw, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          poleInst.setMatrixAt(idx, dummy.matrix);

          dummy.position.set(p.x, p.topY, p.z);
          dummy.updateMatrix();
          armInst.setMatrixAt(idx, dummy.matrix);
        });
        poleInst.instanceMatrix.needsUpdate = true;
        armInst.instanceMatrix.needsUpdate = true;
        poleInst.computeBoundingSphere();
        armInst.computeBoundingSphere();
        group.add(poleInst, armInst);
      }

      // House service drops within inhabited chunks
      const ridge = getSegmentData('ridge_road');
      if (polesInChunk.length > 0 && polesInChunk[0].segmentId === 'ridge_road') {
        const addServiceDrop = (poleIdx: number, houseS: number, houseLat: number, roofH: number) => {
          const run = this.utilityRuns[0];
          const p = run[poleIdx];
          if (!p || p.x < minX || p.x >= maxX || p.z < minZ || p.z >= maxZ) return;
          const hs = ridge.samples.find((s) => s.s >= houseS) ?? ridge.samples[0];
          const extraHalfW = hs.width * 0.5 * (1 - 1 / 1.3);
          const adjHouseLat = houseLat + Math.sign(houseLat || 1) * extraHalfW;
          const hx = hs.point.x + hs.right.x * adjHouseLat;
          const hz = hs.point.z + hs.right.z * adjHouseLat;
          const hy = Math.max(hs.point.y, terrainHeightAt(hx, hz)) + roofH;
          const midX = (p.x + hx) * 0.5;
          const midY = (p.topY + hy) * 0.5 - 0.45;
          const midZ = (p.z + hz) * 0.5;
          wireVerts.push(p.x, p.topY, p.z, midX, midY, midZ, midX, midY, midZ, hx, hy, hz);
        };
        addServiceDrop(0, 12, -8.5, 3.6);
        addServiceDrop(1, 46, 9.2, 4.1);
        addServiceDrop(2, 70.5, -11.4, 5.4);
        addServiceDrop(2, 100, 8.8, 2.8);
      }

      if (wireVerts.length > 0) {
        const wGeo = new THREE.BufferGeometry();
        wGeo.setAttribute('position', new THREE.Float32BufferAttribute(wireVerts, 3));
        disposables.push(wGeo);
        const wireLines = new THREE.LineSegments(wGeo, this.assets.wireMat);
        wireLines.name = `UtilityWires_${cx}_${cz}`;
        wireLines.userData.exportCategory = 'utilities';
        wireLines.userData.wireRadius = 0.025;
        group.add(wireLines);
      }

      // 3b. Roadside Street Lamps, Glowing Lantern Heads & Warm Light Pools
      const lampsInChunk = this.streetLamps.filter(
        (lp) => lp.baseX >= minX && lp.baseX < maxX && lp.baseZ >= minZ && lp.baseZ < maxZ
      );
      if (lampsInChunk.length > 0) {
        const postInst = new THREE.InstancedMesh(
          this.assets.streetPostGeo,
          this.assets.streetPostMat,
          lampsInChunk.length
        );
        postInst.name = `StreetLampPosts_${cx}_${cz}`;
        postInst.userData.exportRole = 'streetlamp_post';
        const sArmInst = new THREE.InstancedMesh(
          this.assets.streetArmGeo,
          this.assets.streetPostMat,
          lampsInChunk.length
        );
        sArmInst.name = `StreetLampArms_${cx}_${cz}`;
        sArmInst.userData.exportRole = 'streetlamp_arm';
        const headInst = new THREE.InstancedMesh(
          this.assets.streetHeadGeo,
          this.assets.streetPostMat,
          lampsInChunk.length
        );
        headInst.name = `StreetLampHeads_${cx}_${cz}`;
        headInst.userData.exportRole = 'streetlamp_head';
        const bulbInst = new THREE.InstancedMesh(
          this.assets.streetBulbGeo,
          this.assets.streetBulbMat,
          lampsInChunk.length
        );
        bulbInst.name = `StreetLampBulbs_${cx}_${cz}`;
        bulbInst.userData.exportRole = 'streetlamp_bulb';
        const poolInst = new THREE.InstancedMesh(
          this.assets.streetPoolGeo,
          this.assets.streetPoolMat,
          lampsInChunk.length
        );
        poolInst.name = `StreetLampLightPools_${cx}_${cz}`;
        poolInst.userData.exportExclude = true;

        lampsInChunk.forEach((lp, idx) => {
          const postH = Math.max(4.6, lp.headY + 0.18 - lp.baseY);
          dummy.position.set(lp.baseX, lp.baseY + postH * 0.5, lp.baseZ);
          dummy.rotation.set(0, lp.yaw, 0);
          dummy.scale.set(1, postH / 6.4, 1);
          dummy.updateMatrix();
          postInst.setMatrixAt(idx, dummy.matrix);

          dummy.position.set(lp.armX, lp.headY + 0.14, lp.armZ);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          sArmInst.setMatrixAt(idx, dummy.matrix);

          dummy.position.set(lp.headX, lp.headY + 0.08, lp.headZ);
          dummy.updateMatrix();
          headInst.setMatrixAt(idx, dummy.matrix);

          dummy.position.set(lp.headX, lp.headY - 0.01, lp.headZ);
          dummy.updateMatrix();
          bulbInst.setMatrixAt(idx, dummy.matrix);

          dummy.position.set(lp.poolX, lp.groundY, lp.poolZ);
          dummy.rotation.order = 'YXZ';
          dummy.rotation.set(lp.slopePitch, lp.yaw, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          dummy.rotation.order = 'XYZ';
          poolInst.setMatrixAt(idx, dummy.matrix);
        });

        [postInst, sArmInst, headInst, bulbInst, poolInst].forEach((inst) => {
          inst.instanceMatrix.needsUpdate = true;
          inst.computeBoundingSphere();
        });
        poolInst.renderOrder = 2;
        group.add(postInst, sArmInst, headInst, bulbInst, poolInst);
      }
    }

    // 4. Imported Anime GLB Vegetation (Natural Green Broadleaf, Curated Sakura Blossom Zones, Bushes, Short Grass & Fallen Petals)
    {
      const clusterCenters = this.lowQualityMode ? 40 : this.isMobilePerf ? 48 : 66;
      type TreePt = {
        x: number;
        y: number;
        z: number;
        s: number;
        trunkScaleY: number;
        ry: number;
        color: number;
        variantIdx: number;
      };
      const pinePts: TreePt[] = [];
      const broadPts: TreePt[] = [];
      const blossomPts: TreePt[] = [];
      const bushPts: TreePt[] = [];
      const scrubPts: { x: number; y: number; z: number; s: number; ry: number }[] = [];
      const grassPts: { x: number; y: number; z: number; s: number; ry: number }[] = [];
      const fernPts: { x: number; y: number; z: number; s: number; ry: number }[] = [];
      const flowerPts: { x: number; y: number; z: number; s: number; ry: number; color: number }[] = [];
      const fallenPetalPts: { x: number; y: number; z: number; s: number; ry: number; color: number }[] = [];

      const leafShades = [0xffffff, 0xf6fbf0, 0xedf6e8, 0xfbfdf4];
      const pineShades = [0xffffff, 0xe7f2e3, 0xd8ead6];
      const flowerShades = [0xfffef5, 0xf9faf0, 0xfdf2f6];
      const petalShades = [0xffc7d8, 0xffdbe7, 0xfff0f5, 0xf5b0c7];

      const isVegetationBlocked = (wx: number, wz: number): boolean => {
        const riv = sampleRiverDistance(wx, wz);
        if (riv.dist < riv.halfWidth + 9) return true;
        // Keep all widened driving corridors & shoulders clear while letting trees frame nearby slopes
        if (getNearestRoadDistance(wx, wz, 32) < 10.6) return true;
        if (isNearBuildingExclusion(wx, wz, sampleNaturalTerrainHeightAt, 1.0)) return true;
        // Preserve Dandagaun plaza & Workshop courtyard + Ridge Hairpin center island
        if (Math.hypot(wx + 2212, wz - 1120) < 28) return true;
        if (Math.hypot(wx + 1020, wz - 876) < 42) return true;
        return false;
      };

      const isRoadsideFoliageBlocked = (wx: number, wz: number): boolean => {
        const riv = sampleRiverDistance(wx, wz);
        if (riv.dist < riv.halfWidth + 6) return true;
        if (isNearBuildingExclusion(wx, wz, sampleNaturalTerrainHeightAt, 0.7)) return true;
        return false;
      };

      for (let cIdx = 0; cIdx < clusterCenters; cIdx++) {
        const h1 = Math.abs(Math.sin((cx * 73 + cz * 37 + cIdx * 19) * 12.9898) * 43758.5) % 1;
        const h2 = Math.abs(Math.sin((cx * 41 + cz * 97 + cIdx * 53) * 78.233) * 19341.7) % 1;
        const anchorX = minX + 12 + h1 * (size - 24);
        const anchorZ = minZ + 12 + h2 * (size - 24);
        const reg = getRegionalWeights(anchorX, anchorZ);

        const members = reg.mustang > 0.55 ? 3 : reg.rain > 0.4 ? 7 : 6;
        for (let m = 0; m < members; m++) {
          const ang = cIdx * 2.1 + m * 1.65;
          const rad = m === 0 ? 0 : 4.2 + (m % 3) * 3.5;
          const wx = anchorX + Math.cos(ang) * rad;
          const wz = anchorZ + Math.sin(ang) * rad;
          if (wx < minX + 5 || wx >= maxX - 5 || wz < minZ + 5 || wz >= maxZ - 5) continue;
          if (isVegetationBlocked(wx, wz)) continue;

          const groundY = sampleLocalChunkHeight(wx, wz);
          const dxSlope =
            Math.abs(
              sampleLocalChunkHeight(wx + 1.8, wz) -
                sampleLocalChunkHeight(wx - 1.8, wz)
            ) / 3.6;
          const dzSlope =
            Math.abs(
              sampleLocalChunkHeight(wx, wz + 1.8) -
                sampleLocalChunkHeight(wx, wz - 1.8)
            ) / 3.6;
          const localSlope = Math.hypot(dxSlope, dzSlope);
          if (localSlope > 1.48) continue;

          const scale = 1.08 + ((cIdx * 3 + m) % 5) * 0.11;
          const ry = cIdx * 1.1 + m * 0.87;
          const treeScale =
            reg.mustang > 0.55
              ? Math.min(1.05, scale * 0.72)
              : reg.rain > 0.45 && (cIdx + m) % 3 !== 0
                ? scale * 1.12
                : scale * 1.06;

          const grounded = computeGroundedTreePlacement({
            centerY: groundY,
            northY: sampleLocalChunkHeight(wx, wz + 1.35),
            southY: sampleLocalChunkHeight(wx, wz - 1.35),
            eastY: sampleLocalChunkHeight(wx + 1.35, wz),
            westY: sampleLocalChunkHeight(wx - 1.35, wz),
            scale: treeScale,
          });
          const wy = grounded.wy;
          const kindRoll = (cIdx * 7 + m * 3) % 10;
          const sakuraInf = getSakuraInfluenceAt(wx, wz);
          const variantIdx = Math.abs(cIdx * 5 + m * 3 + cx * 7 + cz * 11);

          if (reg.mustang > 0.55) {
            if (localSlope < 0.52) {
              const scrubBaseY = Math.min(
                groundY,
                sampleLocalChunkHeight(wx + 1.1, wz),
                sampleLocalChunkHeight(wx - 1.1, wz),
                sampleLocalChunkHeight(wx, wz + 1.1),
                sampleLocalChunkHeight(wx, wz - 1.1)
              );
              scrubPts.push({ x: wx, y: scrubBaseY - 0.14, z: wz, s: treeScale, ry });
            }
          } else if (sakuraInf > 0.3 && (kindRoll < 7 || sakuraInf > 0.62)) {
            blossomPts.push({
              x: wx,
              y: Math.min(groundY, wy + 0.04),
              z: wz,
              s: treeScale * 1.02,
              trunkScaleY: grounded.trunkScaleY,
              ry,
              color: 0xffffff,
              variantIdx,
            });
          } else if (reg.rain > 0.45) {
            if (kindRoll < 5) {
              pinePts.push({
                x: wx,
                y: wy,
                z: wz,
                s: treeScale,
                trunkScaleY: grounded.trunkScaleY,
                ry,
                color: pineShades[(cIdx + m) % pineShades.length],
                variantIdx,
              });
            } else {
              broadPts.push({
                x: wx,
                y: Math.min(groundY, wy + 0.04),
                z: wz,
                s: treeScale,
                trunkScaleY: grounded.trunkScaleY,
                ry,
                color: leafShades[(cIdx + m) % leafShades.length],
                variantIdx,
              });
            }
          } else {
            if (kindRoll < 2) {
              pinePts.push({
                x: wx,
                y: wy,
                z: wz,
                s: treeScale,
                trunkScaleY: grounded.trunkScaleY,
                ry,
                color: pineShades[(cIdx + m) % pineShades.length],
                variantIdx,
              });
            } else {
              broadPts.push({
                x: wx,
                y: Math.min(groundY, wy + 0.04),
                z: wz,
                s: treeScale,
                trunkScaleY: grounded.trunkScaleY,
                ry,
                color: leafShades[(cIdx + m) % leafShades.length],
                variantIdx,
              });
            }
          }

          // Irregular small bush clusters anchored naturally around trees & hillsides (never in Mustang desert)
          if (reg.mustang <= 0.5 && m < 3 && (cIdx + m) % 2 === 0) {
            const bCount = 1 + ((cIdx + m) % 2);
            for (let b = 0; b < bCount; b++) {
              const bAng = ang + 0.9 + b * 2.1;
              const bRad = 1.9 + ((cIdx + b) % 3) * 0.95;
              const bx = wx + Math.cos(bAng) * bRad;
              const bz = wz + Math.sin(bAng) * bRad;
              if (bx < minX + 2 || bx >= maxX - 2 || bz < minZ + 2 || bz >= maxZ - 2) continue;
              if (getNearestRoadDistance(bx, bz, 32) < 9.2) continue;
              if (isRoadsideFoliageBlocked(bx, bz)) continue;
              const by = sampleLocalChunkHeight(bx, bz);
              bushPts.push({
                x: bx,
                y: by - 0.06,
                z: bz,
                s: 0.78 + ((cIdx + m + b) % 5) * 0.12,
                trunkScaleY: 1,
                ry: bAng,
                color: leafShades[(cIdx + b) % leafShades.length],
                variantIdx: variantIdx + b,
              });
            }
          }

          // Short base grass, ferns & sparse wildflowers around non-Mustang trees
          if (reg.mustang <= 0.5 && this.grassDensityScale > 0 && m < 3) {
            const gx = wx + Math.cos(ang + 1.1) * 2.4;
            const gz = wz + Math.sin(ang + 1.1) * 2.4;
            if (!isVegetationBlocked(gx, gz)) {
              const gy = sampleLocalChunkHeight(gx, gz);
              grassPts.push({ x: gx, y: gy, z: gz, s: 0.95 + (m % 2) * 0.18, ry: ang });
              if (m === 0) {
                fernPts.push({
                  x: wx - Math.cos(ang) * 1.5,
                  y: groundY,
                  z: wz - Math.sin(ang) * 1.5,
                  s: 0.85 + (cIdx % 3) * 0.14,
                  ry: ang + 0.8,
                });
              }
              if ((cIdx + m) % 3 === 0) {
                flowerPts.push({
                  x: gx + 0.7,
                  y: gy,
                  z: gz - 0.5,
                  s: 0.82,
                  ry: ang * 1.3,
                  color: flowerShades[(cIdx + m) % flowerShades.length],
                });
              }
            }
          }
        }
      }

      // 4b. Soft Short Anime Roadside Grass, Irregular GLB Bushes & Fallen Sakura Petals
      if (roadSlices.length > 0) {
        const step = this.lowQualityMode || this.isMobilePerf ? 2 : 1;
        for (let rIdx = 0; rIdx < roadSlices.length; rIdx += step) {
          const slice = roadSlices[rIdx];
          const seg = getSegmentData(slice.segmentId);
          if (seg.theme === 'mustang_valley') continue;
          const samp = slice.sample;
          if (samp.surface === 'bridge') continue;
          const hw = samp.width * 0.5;
          for (const side of [-1, 1]) {
            const hBase = Math.abs(Math.sin((slice.index * 12.9898 + side * 78.233) * 43.1)) % 1;
            const lat = (hw + 1.05 + hBase * 3.4) * side;
            const gx = samp.point.x + samp.right.x * lat;
            const gz = samp.point.z + samp.right.z * lat;
            if (gx < minX + 1 || gx >= maxX - 1 || gz < minZ + 1 || gz >= maxZ - 1) continue;
            if (isRoadsideFoliageBlocked(gx, gz)) continue;
            const reg = getRegionalWeights(gx, gz);
            if (reg.mustang > 0.5) continue;
            const gy = sampleLocalChunkHeight(gx, gz);
            if (gy < samp.point.y - 3.8) continue;

            if (this.grassDensityScale > 0) {
              // Lush short soft anime grass verge strip
              const gCount = this.lowQualityMode ? 1 : 2;
              for (let g = 0; g < gCount; g++) {
                const gHash = Math.abs(Math.sin((slice.index * 19.3 + side * 41.7 + g * 13.1) * 31.4)) % 1;
                const gLat = (hw + 0.9 + gHash * 3.1 + g * 2.2) * side;
                const ggx = samp.point.x + samp.right.x * gLat;
                const ggz = samp.point.z + samp.right.z * gLat;
                if (ggx < minX + 1 || ggx >= maxX - 1 || ggz < minZ + 1 || ggz >= maxZ - 1) continue;
                if (isRoadsideFoliageBlocked(ggx, ggz)) continue;
                const ggy = sampleLocalChunkHeight(ggx, ggz);
                if (ggy >= samp.point.y - 3.6) {
                  grassPts.push({
                    x: ggx,
                    y: ggy,
                    z: ggz,
                    s: 0.95 + gHash * 0.42,
                    ry: slice.index * 1.37 + side * 0.9 + g * 1.4,
                  });
                }
              }
              if (slice.index % 3 === 0) {
                const fLat = (hw + 1.65 + (1 - hBase) * 3.1) * side;
                const fx = samp.point.x + samp.right.x * fLat;
                const fz = samp.point.z + samp.right.z * fLat;
                if (
                  fx >= minX + 1 &&
                  fx < maxX - 1 &&
                  fz >= minZ + 1 &&
                  fz < maxZ - 1 &&
                  !isRoadsideFoliageBlocked(fx, fz)
                ) {
                  const fy = sampleLocalChunkHeight(fx, fz);
                  if (fy >= samp.point.y - 3.5) {
                    fernPts.push({
                      x: fx,
                      y: fy,
                      z: fz,
                      s: 0.88 + hBase * 0.34,
                      ry: slice.index * 2.1 + side,
                    });
                  }
                }
              }
              if (slice.index % 5 === 1) {
                flowerPts.push({
                  x: gx + samp.right.x * side * 0.45,
                  y: gy,
                  z: gz + samp.right.z * side * 0.45,
                  s: 0.8 + hBase * 0.25,
                  ry: slice.index * 0.83,
                  color: flowerShades[(slice.index + (side > 0 ? 1 : 0)) % flowerShades.length],
                });
              }
            }

            // Scenic roadside GLB trees framing bends & straightaways (clear of buildings & retaining walls)
            if (slice.index % 6 === 0 && hBase > 0.28) {
              const tLat = (hw + 6.4 + hBase * 4.8) * side;
              const tx = samp.point.x + samp.right.x * tLat;
              const tz = samp.point.z + samp.right.z * tLat;
              if (
                tx >= minX + 4 &&
                tx < maxX - 4 &&
                tz >= minZ + 4 &&
                tz < maxZ - 4 &&
                !isVegetationBlocked(tx, tz)
              ) {
                const ty = sampleLocalChunkHeight(tx, tz);
                if (ty >= samp.point.y - 3.0) {
                  const sakuraRoad = getSakuraInfluenceAt(tx, tz);
                  const tScale = 1.05 + hBase * 0.32;
                  const tEntry: TreePt = {
                    x: tx,
                    y: ty - 0.14,
                    z: tz,
                    s: tScale,
                    trunkScaleY: 1,
                    ry: slice.index * 1.43 + side * 0.7,
                    color: sakuraRoad > 0.35 ? 0xffffff : leafShades[(slice.index + (side > 0 ? 1 : 0)) % leafShades.length],
                    variantIdx: Math.abs(slice.index * 5 + side),
                  };
                  if (sakuraRoad > 0.35) blossomPts.push(tEntry);
                  else broadPts.push(tEntry);
                }
              }
            }

            // Irregular roadside GLB bush clusters (hugging verges, completely clear of road & buildings)
            if (slice.index % 3 === 1 && hBase > 0.18) {
              const bCluster = hBase > 0.62 ? 2 : 1;
              for (let bc = 0; bc < bCluster; bc++) {
                const bLat = (hw + 1.85 + hBase * 3.1 + bc * 1.45) * side;
                const bx = samp.point.x + samp.right.x * bLat + samp.tangent.x * (bc * 1.2 - 0.4);
                const bz = samp.point.z + samp.right.z * bLat + samp.tangent.z * (bc * 1.2 - 0.4);
                if (
                  bx >= minX + 2 &&
                  bx < maxX - 2 &&
                  bz >= minZ + 2 &&
                  bz < maxZ - 2 &&
                  !isRoadsideFoliageBlocked(bx, bz)
                ) {
                  const by = sampleLocalChunkHeight(bx, bz);
                  if (by >= samp.point.y - 2.6) {
                    bushPts.push({
                      x: bx,
                      y: by - 0.1,
                      z: bz,
                      s: 0.92 + ((slice.index + bc) % 4) * 0.18,
                      trunkScaleY: 1,
                      ry: slice.index * 1.9 + side + bc * 2.1,
                      color: leafShades[(slice.index + bc + (side > 0 ? 1 : 0)) % leafShades.length],
                      variantIdx: Math.abs(slice.index * 3 + side + bc),
                    });
                  }
                }
              }
            }

            // Subtle small flat matte fallen sakura petals along roadsides strictly inside curated sakura zones
            const sakuraRoadInf = getSakuraInfluenceAt(samp.point.x, samp.point.z);
            if (sakuraRoadInf > 0.25) {
              const pCount = sakuraRoadInf > 0.58 ? 3 : 2;
              for (let k = 0; k < pCount; k++) {
                const pHash = Math.abs(Math.sin((slice.index * 31 + side * 17 + k * 7) * 53.7)) % 1;
                const pLat = (hw - 0.65 + pHash * 2.4) * side;
                const px = samp.point.x + samp.right.x * pLat;
                const pz = samp.point.z + samp.right.z * pLat;
                if (px < minX + 1 || px >= maxX - 1 || pz < minZ + 1 || pz >= maxZ - 1) continue;
                const roadY = getRoadSurfaceY(samp, Math.max(-hw, Math.min(hw, pLat)));
                const onVerge = Math.abs(pLat) > hw + 0.15;
                const py = (onVerge ? sampleLocalChunkHeight(px, pz) : roadY) + 0.045;
                fallenPetalPts.push({
                  x: px,
                  y: py,
                  z: pz,
                  s: 0.75 + pHash * 0.65,
                  ry: pHash * Math.PI * 2,
                  color: petalShades[(slice.index + k) % petalShades.length],
                });
              }
            }
          }
        }
      }

      const castOrganicShadow = !this.isSoftwareGl && !this.isMobilePerf;
      const col = new THREE.Color();

      const addGlbVariantInstances = (
        label: string,
        role: string,
        pts: TreePt[],
        variants: VegetationVariant[],
        receiveShadow: boolean,
        allowLowShadow: boolean
      ) => {
        if (pts.length === 0 || variants.length === 0) return;
        const buckets: TreePt[][] = variants.map(() => []);
        for (const pt of pts) {
          buckets[pt.variantIdx % variants.length].push(pt);
        }
        buckets.forEach((bPts, vIdx) => {
          if (bPts.length === 0) return;
          const variant = variants[vIdx];
          variant.parts.forEach((part, pIdx) => {
            const inst = new THREE.InstancedMesh(part.geometry, part.material, bPts.length);
            inst.name = `${label}_${vIdx}_${pIdx}_${cx}_${cz}`;
            inst.userData.exportRole = role;
            bPts.forEach((pt, idx) => {
              dummy.position.set(pt.x, pt.y, pt.z);
              dummy.rotation.set(0, pt.ry, 0);
              dummy.scale.setScalar(pt.s);
              dummy.updateMatrix();
              inst.setMatrixAt(idx, dummy.matrix);
              inst.setColorAt(idx, col.setHex(pt.color));
            });
            inst.instanceMatrix.needsUpdate = true;
            if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
            inst.computeBoundingSphere();
            inst.castShadow = castOrganicShadow && (allowLowShadow || part.isFoliage);
            inst.receiveShadow = receiveShadow;
            if (inst.castShadow && part.depthMaterial) {
              inst.customDepthMaterial = part.depthMaterial;
            }
            group.add(inst);
          });
        });
      };

      const hasGlbGreen = Boolean(this.vegData && this.vegData.greenTrees.length > 0);
      const hasGlbSakura = Boolean(this.vegData && this.vegData.sakuraTrees.length > 0);
      const hasGlbBushes = Boolean(this.vegData && this.vegData.bushes.length > 0);

      // Imported GLB Green Trees (v3 / v4 / v5)
      if (hasGlbGreen && this.vegData) {
        addGlbVariantInstances(
          'GlbGreenTree',
          'tree_broadleaf',
          broadPts,
          this.vegData.greenTrees,
          true,
          true
        );
      }

      // Imported GLB Curated Sakura Trees (3 split variants)
      if (hasGlbSakura && this.vegData) {
        addGlbVariantInstances(
          'GlbSakuraTree',
          'tree_blossom',
          blossomPts,
          this.vegData.sakuraTrees,
          true,
          true
        );
      }

      // Imported GLB Bushes (4 split variants)
      if (hasGlbBushes && this.vegData) {
        addGlbVariantInstances(
          'GlbBush',
          'shrub',
          bushPts,
          this.vegData.bushes,
          true,
          false
        );
      }

      // Safe temporary fallback ONLY while GLBs are still fetching or if a GLB failed to load
      const fallbackBroadTrees: TreePt[] = [
        ...(hasGlbGreen ? [] : broadPts),
        ...(hasGlbSakura ? [] : blossomPts),
      ];
      if (fallbackBroadTrees.length > 0) {
        const bTrunkInst = new THREE.InstancedMesh(
          this.assets.trunkGeo,
          this.assets.trunkMat,
          fallbackBroadTrees.length
        );
        bTrunkInst.name = `TreeTrunksBroad_${cx}_${cz}`;
        bTrunkInst.userData.exportRole = 'tree_trunk';
        fallbackBroadTrees.forEach((pt, idx) => {
          dummy.position.set(pt.x, pt.y, pt.z);
          dummy.rotation.set(0, pt.ry, 0);
          dummy.scale.set(pt.s, pt.trunkScaleY, pt.s);
          dummy.updateMatrix();
          bTrunkInst.setMatrixAt(idx, dummy.matrix);
        });
        bTrunkInst.instanceMatrix.needsUpdate = true;
        bTrunkInst.computeBoundingSphere();
        bTrunkInst.castShadow = castOrganicShadow;
        group.add(bTrunkInst);
      }

      if (pinePts.length > 0) {
        const pTrunkInst = new THREE.InstancedMesh(
          this.assets.pineTrunkGeo,
          this.assets.trunkMat,
          pinePts.length
        );
        pTrunkInst.name = `TreeTrunksPine_${cx}_${cz}`;
        pTrunkInst.userData.exportRole = 'tree_trunk';
        pinePts.forEach((pt, idx) => {
          dummy.position.set(pt.x, pt.y, pt.z);
          dummy.rotation.set(0, pt.ry, 0);
          dummy.scale.set(pt.s, pt.trunkScaleY, pt.s);
          dummy.updateMatrix();
          pTrunkInst.setMatrixAt(idx, dummy.matrix);
        });
        pTrunkInst.instanceMatrix.needsUpdate = true;
        pTrunkInst.computeBoundingSphere();
        pTrunkInst.castShadow = castOrganicShadow;
        group.add(pTrunkInst);
      }

      const addCanopyInst = (
        name: string,
        role: string,
        pts: TreePt[],
        geo: THREE.BufferGeometry,
        mat: THREE.MeshStandardMaterial,
        depthMat: THREE.MeshDepthMaterial
      ) => {
        if (pts.length === 0) return;
        const inst = new THREE.InstancedMesh(geo, mat, pts.length);
        inst.name = name;
        inst.userData.exportRole = role;
        pts.forEach((pt, idx) => {
          dummy.position.set(pt.x, pt.y, pt.z);
          dummy.rotation.set(0, pt.ry, 0);
          dummy.scale.setScalar(pt.s);
          dummy.updateMatrix();
          inst.setMatrixAt(idx, dummy.matrix);
          inst.setColorAt(idx, col.setHex(pt.color));
        });
        inst.instanceMatrix.needsUpdate = true;
        if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
        inst.computeBoundingSphere();
        inst.castShadow = castOrganicShadow;
        inst.receiveShadow = true;
        if (castOrganicShadow) inst.customDepthMaterial = depthMat;
        group.add(inst);
      };

      addCanopyInst(
        `TreePineCanopies_${cx}_${cz}`,
        'tree_pine',
        pinePts,
        this.assets.pineGeo,
        this.assets.pineMat,
        this.assets.pineDepthMat
      );
      if (!hasGlbGreen) {
        addCanopyInst(
          `TreeBroadleafCanopies_${cx}_${cz}`,
          'tree_broadleaf',
          broadPts,
          this.assets.broadleafGeo,
          this.assets.broadleafMat,
          this.assets.broadleafDepthMat
        );
      }
      if (!hasGlbSakura) {
        addCanopyInst(
          `TreeBlossomCanopies_${cx}_${cz}`,
          'tree_blossom',
          blossomPts,
          this.assets.blossomGeo,
          this.assets.blossomMat,
          this.assets.blossomDepthMat
        );
      }

      if (scrubPts.length > 0) {
        const scrubInst = new THREE.InstancedMesh(
          this.assets.scrubGeo,
          this.assets.scrubMat,
          scrubPts.length
        );
        scrubInst.name = `ShrubsMustang_${cx}_${cz}`;
        scrubInst.userData.exportRole = 'shrub';
        scrubPts.forEach((pt, idx) => {
          dummy.position.set(pt.x, pt.y + 0.22 * pt.s, pt.z);
          dummy.rotation.set(0, pt.ry, 0);
          dummy.scale.set(pt.s * 1.15, pt.s * 0.62, pt.s * 1.15);
          dummy.updateMatrix();
          scrubInst.setMatrixAt(idx, dummy.matrix);
        });
        scrubInst.instanceMatrix.needsUpdate = true;
        scrubInst.computeBoundingSphere();
        group.add(scrubInst);
      }

      if (fallenPetalPts.length > 0) {
        const petalInst = new THREE.InstancedMesh(
          this.assets.fallenPetalGeo,
          this.assets.fallenPetalMat,
          fallenPetalPts.length
        );
        petalInst.name = `FallenSakuraPetals_${cx}_${cz}`;
        petalInst.userData.exportExclude = true;
        fallenPetalPts.forEach((pt, idx) => {
          dummy.position.set(pt.x, pt.y, pt.z);
          dummy.rotation.set(0, pt.ry, 0);
          dummy.scale.setScalar(pt.s);
          dummy.updateMatrix();
          petalInst.setMatrixAt(idx, dummy.matrix);
          petalInst.setColorAt(idx, col.setHex(pt.color));
        });
        petalInst.instanceMatrix.needsUpdate = true;
        if (petalInst.instanceColor) petalInst.instanceColor.needsUpdate = true;
        petalInst.computeBoundingSphere();
        group.add(petalInst);
      }

      if (grassPts.length > 0) {
        const grassInst = new THREE.InstancedMesh(
          this.assets.grassGeo,
          this.assets.grassMat,
          grassPts.length
        );
        grassInst.name = `GrassTufts_${cx}_${cz}`;
        grassInst.userData.exportRole = 'grass';
        grassInst.userData.fullCount = grassPts.length;
        grassPts.forEach((pt, idx) => {
          dummy.position.set(pt.x, pt.y - 0.04, pt.z);
          dummy.rotation.set(0, pt.ry, 0);
          const hScale = pt.s * (0.72 + ((idx * 17) % 10) * 0.032);
          dummy.scale.set(pt.s * 1.15, hScale, pt.s * 1.15);
          dummy.updateMatrix();
          grassInst.setMatrixAt(idx, dummy.matrix);
          const tint = 0.88 + ((idx * 31) % 9) * 0.022;
          grassInst.setColorAt(idx, col.setRGB(tint * 0.96, tint, tint * 0.9));
        });
        grassInst.count = Math.floor(grassPts.length * this.grassDensityScale);
        grassInst.visible = grassInst.count > 0;
        grassInst.instanceMatrix.needsUpdate = true;
        if (grassInst.instanceColor) grassInst.instanceColor.needsUpdate = true;
        grassInst.computeBoundingSphere();
        this.foliageInstancedMeshes.add(grassInst);
        group.add(grassInst);
      }

      if (fernPts.length > 0) {
        const fernInst = new THREE.InstancedMesh(
          this.assets.fernGeo,
          this.assets.fernMat,
          fernPts.length
        );
        fernInst.name = `Ferns_${cx}_${cz}`;
        fernInst.userData.exportRole = 'fern';
        fernInst.userData.fullCount = fernPts.length;
        fernPts.forEach((pt, idx) => {
          dummy.position.set(pt.x, pt.y - 0.04, pt.z);
          dummy.rotation.set(0, pt.ry, 0);
          dummy.scale.set(pt.s * 1.05, pt.s * 0.82, pt.s * 1.05);
          dummy.updateMatrix();
          fernInst.setMatrixAt(idx, dummy.matrix);
          const tone = 0.88 + ((idx * 23) % 7) * 0.022;
          fernInst.setColorAt(idx, col.setRGB(tone * 0.95, tone, tone * 0.9));
        });
        fernInst.count = Math.floor(fernPts.length * this.grassDensityScale);
        fernInst.visible = fernInst.count > 0;
        fernInst.instanceMatrix.needsUpdate = true;
        if (fernInst.instanceColor) fernInst.instanceColor.needsUpdate = true;
        fernInst.computeBoundingSphere();
        this.foliageInstancedMeshes.add(fernInst);
        group.add(fernInst);
      }

      if (flowerPts.length > 0) {
        const flowerInst = new THREE.InstancedMesh(
          this.assets.flowerGeo,
          this.assets.flowerMat,
          flowerPts.length
        );
        flowerInst.name = `Wildflowers_${cx}_${cz}`;
        flowerInst.userData.exportRole = 'flower';
        flowerInst.userData.fullCount = flowerPts.length;
        flowerPts.forEach((pt, idx) => {
          dummy.position.set(pt.x, pt.y - 0.04, pt.z);
          dummy.rotation.set(0, pt.ry, 0);
          dummy.scale.set(pt.s * 0.96, pt.s * 0.84, pt.s * 0.96);
          dummy.updateMatrix();
          flowerInst.setMatrixAt(idx, dummy.matrix);
          flowerInst.setColorAt(idx, col.setHex(pt.color));
        });
        flowerInst.count = Math.floor(flowerPts.length * this.grassDensityScale);
        flowerInst.visible = flowerInst.count > 0;
        flowerInst.instanceMatrix.needsUpdate = true;
        if (flowerInst.instanceColor) flowerInst.instanceColor.needsUpdate = true;
        flowerInst.computeBoundingSphere();
        this.flowerInstancedMeshes.add(flowerInst);
        group.add(flowerInst);
      }
    }

    // 5. Chunked Hero Landmarks, Clustered Nepali Towns & Distant Valley Settlements
    this.populateLandmarksInChunk(cx, cz, sampleLocalChunkHeight, group, disposables);

    return { key, cx, cz, group, disposables };
  }

  private createLandmarkObject(placement: BuildingPlacement): THREE.Object3D {
    switch (placement.kind) {
      case 'workshop':
        return createWorkshopBuilding(this.textures, this.career);
      case 'tea_shop':
        return createTeaShop(this.textures);
      case 'ochre_farmhouse':
        return createOchreFarmhouse(this.textures);
      case 'stone_cottage':
        return createStoneCottage(this.textures);
      case 'two_storey_home':
        return createTwoStoreyMasonryHome(this.textures, placement.withScooter);
      case 'village_house':
        return createVillageHouse(this.textures, placement.variant);
      case 'mustang_house':
        return createMustangHouse(placement.variant);
      case 'pagoda_temple':
        return createNepaliPagodaTemple(this.textures, placement.variant);
      case 'stupa_chorten':
        return createNepaliStupaChorten(placement.variant);
      case 'chautara':
        return createChautara(this.textures);
      case 'roadside_pasal':
        return createRoadsidePasal(this.textures, placement.variant);
      case 'shrijan_house':
        return createShrijanKiranaHouse(this.textures);
      case 'katunje_row_house':
        return createKatunjeRowShophouse(this.textures, placement.variant);
      case 'katunje_blue_glass':
        return createKatunjeBlueGlassBuilding(this.textures, placement.variant);
      case 'katunje_white_villa':
        return createKatunjeWhiteVilla(this.textures, placement.variant);
      case 'katunje_salmon_house':
        return createKatunjeSalmonHouse(this.textures);
      case 'katunje_farm_plot':
        return createKatunjeFarmPlot(this.textures, placement.variant);
      case 'katunje_blue_shed':
        return createKatunjeBlueShed(this.textures);
      case 'distant_cluster':
        return createDistantVillageCluster(placement.variant);
      case 'distant_house':
        return createDistantHouse(placement.variant);
    }
  }

  private populateLandmarksInChunk(
    cx: number,
    cz: number,
    sampleLocalHeight: (wx: number, wz: number) => number,
    group: THREE.Group,
    disposables: { dispose: () => void }[]
  ): void {
    const minX = cx * this.chunkSize;
    const maxX = minX + this.chunkSize;
    const minZ = cz * this.chunkSize;
    const maxZ = minZ + this.chunkSize;
    const inChunk = (x: number, z: number) =>
      x >= minX && x < maxX && z >= minZ && z < maxZ;

    const collectGeometries = (obj: THREE.Object3D) => {
      obj.traverse((child) => {
        if (child instanceof THREE.Mesh && child.geometry) {
          disposables.push(child.geometry);
        }
      });
    };

    const placements = ensureBuildingLayout(sampleNaturalTerrainHeightAt);
    for (let i = 0; i < placements.length; i++) {
      const b = placements[i];
      if (!inChunk(b.x, b.z)) continue;
      const obj = this.createLandmarkObject(b);
      obj.name = `${b.kind}_${b.id}`;
      obj.userData.exportCategory = 'buildings';
      obj.userData.exportBuildingKind = b.kind;
      obj.userData.exportBuildingId = b.id;
      obj.position.set(b.x, b.padY, b.z);
      obj.rotation.y = b.yaw;
      collectGeometries(obj);
      group.add(obj);
    }

    // Signature sakura landmark tree at (-1020, 876) inside Ridge Road hairpin (uses imported GLB when loaded)
    if (inChunk(-1020, 876)) {
      const groundY = sampleLocalHeight(-1020, 876) - 0.06;
      if (this.vegData && this.vegData.sakuraTrees.length > 0) {
        const sakuraVariant = this.vegData.sakuraTrees[2 % this.vegData.sakuraTrees.length];
        const hpGroup = new THREE.Group();
        hpGroup.name = 'Landmark_Hairpin_Sakura_Tree';
        hpGroup.userData.exportCategory = 'vegetation';
        const castLandmarkShadow = !this.isSoftwareGl && !this.isMobilePerf;
        for (const part of sakuraVariant.parts) {
          const m = new THREE.Mesh(part.geometry, part.material);
          m.castShadow = castLandmarkShadow;
          m.receiveShadow = true;
          if (castLandmarkShadow && part.depthMaterial) {
            m.customDepthMaterial = part.depthMaterial;
          }
          hpGroup.add(m);
        }
        hpGroup.position.set(-1020, groundY, 876);
        hpGroup.scale.setScalar(1.38);
        group.add(hpGroup);
      } else {
        const hpTree = createTree('hairpin_flowering', {
          rhodoLeafCard: this.textures.rhodoLeafCard,
          broadleafLeafCard: this.textures.broadleafLeafCard,
          barkTexture: this.textures.barkTexture,
        });
        hpTree.name = 'Landmark_Hairpin_Flowering_Tree';
        hpTree.userData.exportCategory = 'vegetation';
        hpTree.position.set(-1020, groundY - 0.12, 876);
        hpTree.scale.setScalar(1.24);
        collectGeometries(hpTree);
        group.add(hpTree);
      }
    }
  }

  public dispose(): void {
    this.clearAll();
    Object.values(this.assets).forEach((asset) => {
      if (asset && typeof asset.dispose === 'function') {
        asset.dispose();
      }
    });
  }
}
