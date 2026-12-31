import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { attachSnowDustingShader } from './weatherShaders';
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
  domainWarpedFbm,
  getNearestRoadDistance,
  getRegionalWeights,
  getRoadSurfaceY,
  ridgedFbm,
  sampleNaturalTerrainHeightAt,
  sampleRiverDistance,
  smoothNoise,
  terrainHeightAt,
} from './terrainHeight';
import type { ProceduralTextureSet } from './textures';
import { getAllSegments, getSegmentData } from './tracks';
import { computeGroundedTreePlacement } from './treeGrounding';
import {
  BUSH_TO_TREE_MIN_DIST,
  TREE_CANOPY_GAP,
  TreeSpacingGrid,
  computeTreeFootprintRadius,
  type TreeFootprint,
} from './treeSpacing';
import { RALLY_TUNING } from './tuning';
import { getSakuraInfluenceAt } from './foliageParticles';
import type { VegetationCatalogData, VegetationVariant } from './vegetationModels';
import type { CareerState, SegmentId, TrackData, TrackSample } from './types';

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
  farTreeTrunkGeo: THREE.BufferGeometry;
  farTreeTrunkMat: THREE.MeshLambertMaterial;
  farTreeBroadGeo: THREE.BufferGeometry;
  farTreePineGeo: THREE.BufferGeometry;
  farTreeCanopyMat: THREE.MeshLambertMaterial;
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
  private chunkTreeFootprints = new Map<string, TreeFootprint[]>();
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
  private sunDirUniform = { value: new THREE.Vector3(0.65, 0.5, 0.3).normalize() };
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
      terrainMat: (() => {
        const m = new THREE.MeshStandardMaterial({
          map: textures.terrainGround,
          normalMap: textures.terrainNormal,
          normalScale: new THREE.Vector2(0.28, 0.28),
          vertexColors: true,
          roughness: 0.97,
          metalness: 0.0,
          envMapIntensity: 0.08,
          emissive: new THREE.Color(0xcde0f2),
          emissiveMap: textures.snowTerrainMask,
          emissiveIntensity: 0.0,
          flatShading: false,
          side: THREE.DoubleSide,
        });
        if (!isSoftwareGl) {
          const uWind = this.windUniform;
          m.onBeforeCompile = (shader) => {
            shader.uniforms.uCloudShadowTime = uWind;
            shader.vertexShader = shader.vertexShader
              .replace(
                '#include <common>',
                `#include <common>
                varying vec2 vCloudShadowPos;`
              )
              .replace(
                '#include <worldpos_vertex>',
                `#include <worldpos_vertex>
                vec4 csWorldPos = vec4(transformed, 1.0);
                #ifdef USE_INSTANCING
                  csWorldPos = instanceMatrix * csWorldPos;
                #endif
                csWorldPos = modelMatrix * csWorldPos;
                vCloudShadowPos = csWorldPos.xz;`
              );
            shader.fragmentShader = shader.fragmentShader
              .replace(
                '#include <common>',
                `#include <common>
                uniform float uCloudShadowTime;
                varying vec2 vCloudShadowPos;`
              )
              .replace(
                '#include <dithering_fragment>',
                `{
                  vec2 csUv = vCloudShadowPos * 0.0022 + vec2(uCloudShadowTime * 0.011, uCloudShadowTime * 0.004);
                  float csPatch = sin(csUv.x * 2.1 + sin(csUv.y * 1.6)) * 0.5 + 0.5;
                  csPatch *= sin(csUv.y * 2.5 - csUv.x * 0.9 + 1.4) * 0.5 + 0.5;
                  float cloudShade = mix(1.0, 0.91, smoothstep(0.46, 0.80, csPatch));
                  gl_FragColor.rgb *= cloudShade;
                }
                #include <dithering_fragment>`
              );
          };
          m.customProgramCacheKey = () => 'terrain_cloud_shadow_v1';
        }
        return m;
      })(),
      wallMat: new THREE.MeshStandardMaterial({
        map: textures.stoneWall,
        normalMap: textures.stoneWallNormal,
        normalScale: new THREE.Vector2(0.75, 0.75),
        color: 0xd9cbb6,
        roughness: 0.9,
        metalness: 0.0,
        envMapIntensity: 0.08,
        side: THREE.DoubleSide,
      }),
      ditchMat: new THREE.MeshStandardMaterial({
        map: textures.stoneWall,
        color: 0x9b8e7c,
        roughness: 0.94,
        metalness: 0.0,
        envMapIntensity: 0.06,
      }),
      culvertMat: new THREE.MeshStandardMaterial({
        color: 0xb7aa96,
        roughness: 0.9,
        metalness: 0.0,
        envMapIntensity: 0.06,
      }),
      bollardGeo: new THREE.BoxGeometry(0.32, 0.88, 0.32),
      bollardMat: new THREE.MeshStandardMaterial({
        map: textures.bollardStripe,
        roughness: 0.65,
        metalness: 0.0,
        envMapIntensity: 0.1,
      }),
      culvertGeo: new THREE.BoxGeometry(1.05, 0.22, 1.35),
      rockGeo: new THREE.DodecahedronGeometry(0.45, 0),
      rockMat: new THREE.MeshStandardMaterial({
        color: 0x8d8273,
        roughness: 0.94,
        metalness: 0.0,
        envMapIntensity: 0.08,
        flatShading: true,
      }),
      scrubGeo: new THREE.DodecahedronGeometry(0.95, 1),
      scrubMat: (() => {
        const m = new THREE.MeshStandardMaterial({
          color: 0x8c8256,
          roughness: 0.95,
          metalness: 0.0,
          envMapIntensity: 0.12,
          flatShading: false,
        });
        attachSnowDustingShader(m, { kind: 'foliage', cacheKey: 'chunk_scrub' });
        return m;
      })(),
      grassGeo: createCrossedBotanicalCardGeometry(1.22, 0.42),
      grassMat: (() => {
        const m = new THREE.MeshStandardMaterial({
          map: textures.grassTuftCard,
          alphaTest: 0.34,
          side: THREE.DoubleSide,
          roughness: 0.94,
          metalness: 0.0,
          envMapIntensity: 0.08,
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
          envMapIntensity: 0.08,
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
          envMapIntensity: 0.08,
        });
        attachWindSwayShader(m, this.windUniform, 0.075, 'wind_flower_card', 0.0);
        return m;
      })(),
      poleGeo: new THREE.CylinderGeometry(0.09, 0.14, 8.8, 6),
      poleMat: new THREE.MeshStandardMaterial({
        color: 0x5c4738,
        roughness: 0.88,
        metalness: 0.0,
        envMapIntensity: 0.08,
      }),
      armGeo: new THREE.BoxGeometry(1.7, 0.12, 0.12),
      armMat: new THREE.MeshStandardMaterial({
        color: 0x94a3b8,
        roughness: 0.5,
        metalness: 0.32,
        envMapIntensity: 0.18,
      }),
      wireMat: new THREE.LineBasicMaterial({
        color: 0x1e293b,
      }),
      streetPostGeo: new THREE.CylinderGeometry(0.065, 0.105, 6.4, 6),
      streetPostMat: new THREE.MeshStandardMaterial({
        color: 0x334155,
        roughness: 0.55,
        metalness: 0.32,
        envMapIntensity: 0.18,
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
      farTreeTrunkGeo: (() => {
        const g = new THREE.CylinderGeometry(0.16, 0.28, 3.4, 5);
        g.translate(0, 1.45, 0);
        return g;
      })(),
      farTreeTrunkMat: new THREE.MeshLambertMaterial({
        color: 0x5c4632,
      }),
      farTreeBroadGeo: (() => {
        const g = new THREE.IcosahedronGeometry(2.35, 0);
        g.scale(1.06, 0.94, 1.06);
        g.translate(0, 4.15, 0);
        return g;
      })(),
      farTreePineGeo: (() => {
        const c1 = new THREE.ConeGeometry(2.15, 4.0, 5);
        c1.translate(0, 3.55, 0);
        const c2 = new THREE.ConeGeometry(1.5, 3.4, 5);
        c2.translate(0, 5.45, 0);
        const merged = mergeGeometries([c1, c2], false);
        c1.dispose();
        c2.dispose();
        return merged ?? new THREE.ConeGeometry(2.0, 5.5, 5);
      })(),
      farTreeCanopyMat: (() => {
        const m = new THREE.MeshLambertMaterial({
          color: 0xffffff,
          flatShading: true,
        });
        attachSnowDustingShader(m, { kind: 'foliage', cacheKey: 'chunk_far_tree' });
        return m;
      })(),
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

  public getSunDirUniform(): { value: THREE.Vector3 } {
    return this.sunDirUniform;
  }

  public setSunDirection(dir: THREE.Vector3): void {
    this.sunDirUniform.value.copy(dir).normalize();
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
    this.chunkTreeFootprints.clear();
  }

  public setWeatherMode(weather: 'clear' | 'rain' | 'mist' | 'snow'): void {
    const isSnow = weather === 'snow';
    this.assets.terrainMat.emissiveIntensity = isSnow ? 0.50 : 0.0;
    this.assets.terrainMat.roughness = weather === 'rain' ? 0.88 : 0.97;
    this.assets.terrainMat.color.setHex(
      isSnow ? 0xf2f7fc : weather === 'rain' ? 0xedf2f6 : 0xffffff
    );
    this.assets.rockMat.color.setHex(isSnow ? 0xc2d0dc : 0x8d8273);
    this.assets.ditchMat.color.setHex(isSnow ? 0xd2dee9 : 0x9b8e7c);
    this.assets.culvertMat.color.setHex(isSnow ? 0xdce6f0 : 0xb7aa96);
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
        this.chunkTreeFootprints.delete(key);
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
        const strata = domainWarpedFbm(wx * 0.018, hy * 0.09);
        c.setHex(strata > 0.52 ? 0x7a6e60 : 0x62594e); // rocky river gorge canyon cliff walls
      } else if (reg.mustang > 0.55) {
        const strata = ridgedFbm(wx * 0.012, hy * 0.08 + wz * 0.008, 3);
        if (slopeApprox > 0.72) {
          c.setHex(strata > 0.54 ? 0xb58152 : 0x936946); // dramatic Mustang sandstone cliff strata
        } else {
          c.setHex(n > 0.48 ? 0xcd9760 : 0xb37e4e);
        }
      } else if (reg.rain > 0.5) {
        const terraceFrac = ((hy / 3.6) % 1 + 1) % 1;
        const ridgeAccent = ridgedFbm(wx * 0.009, wz * 0.009, 3);
        if (slopeApprox > 0.96) c.setHex(ridgeAccent > 0.52 ? 0x69705b : 0x505a48);
        else if (terraceFrac > 0.82 && nearRoadDist > 22) c.setHex(0x3f763c);
        else c.setHex(n > 0.52 ? 0x3f763c : 0x5f8f42);
      } else {
        // Painterly anime hillsides tuned to #7DA84D sunlit grass, #3F763C foliage, #345747 shadow hollows
        const band = Math.floor(hy / 4.2);
        const frac = ((hy / 4.2) % 1 + 1) % 1;
        const plotGold = smoothNoise(Math.floor(wx / 60) * 0.7 + band * 0.37, Math.floor(wz / 60) * 0.7);
        const ridgeMix = ridgedFbm(wx * 0.0085, wz * 0.0085, 3);
        if (slopeApprox > 0.98) {
          c.setHex(ridgeMix > 0.55 ? 0x6d725e : 0x525b49); // muted mossy-slate cliff cut
        } else if (frac > 0.82 && nearRoadDist > 24 && slopeApprox < 0.65) {
          c.setHex(0x3f763c); // natural mossy terrace riser
        } else if (
          nearRoadDist > 34 &&
          slopeApprox < 0.48 &&
          hy > 40 &&
          hy < 122 &&
          (Math.abs(band) % 2 === 1 ? plotGold > 0.44 : plotGold > 0.68)
        ) {
          c.setHex(n > 0.5 ? 0xb5a454 : 0xa39348); // gentle dry meadow patch far from road
        } else {
          const grassBlend = n * 0.5 + nFine * 0.25 + ridgeMix * 0.25;
          if (nearRoadDist < 12.0) {
            c.setHex(grassBlend > 0.48 ? 0x709c48 : 0x52823d); // natural warm grass verge
          } else if (grassBlend > 0.64) {
            c.setHex(0x7da84d); // exact sunlit meadow grass #7DA84D
          } else if (grassBlend > 0.36) {
            c.setHex(0x5c8f42); // balanced mid-hill green
          } else {
            c.setHex(0x345747); // deep shaded vegetation hollow #345747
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

    // 1b. Deep 18m vertical edge skirts around all 4 chunk borders so zero seams/holes ever show sky through
    {
      const skirtDepth = 18.0;
      const skirtPos: number[] = [];
      const skirtUv: number[] = [];
      const skirtCol: number[] = [];
      const skirtIdx: number[] = [];
      let sv = 0;

      const pushSkirtStrip = (edgeIndices: number[], flip: boolean) => {
        for (let k = 0; k < edgeIndices.length - 1; k++) {
          const i0 = edgeIndices[k];
          const i1 = edgeIndices[k + 1];
          const x0 = pos.getX(i0);
          const y0 = pos.getY(i0);
          const z0 = pos.getZ(i0);
          const x1 = pos.getX(i1);
          const y1 = pos.getY(i1);
          const z1 = pos.getZ(i1);
          const r0 = colors[i0 * 3];
          const g0 = colors[i0 * 3 + 1];
          const b0 = colors[i0 * 3 + 2];
          const r1 = colors[i1 * 3];
          const g1 = colors[i1 * 3 + 1];
          const b1 = colors[i1 * 3 + 2];
          const u0 = uvs[i0 * 2];
          const v0 = uvs[i0 * 2 + 1];
          const u1 = uvs[i1 * 2];
          const v1 = uvs[i1 * 2 + 1];

          skirtPos.push(
            x0, y0 + 0.05, z0,
            x0, y0 - skirtDepth, z0,
            x1, y1 + 0.05, z1,
            x1, y1 - skirtDepth, z1
          );
          skirtUv.push(u0, v0, u0, v0 - 1.1, u1, v1, u1, v1 - 1.1);
          skirtCol.push(
            r0, g0, b0,
            r0 * 0.72, g0 * 0.72, b0 * 0.72,
            r1, g1, b1,
            r1 * 0.72, g1 * 0.72, b1 * 0.72
          );
          if (flip) {
            skirtIdx.push(sv, sv + 2, sv + 1, sv + 1, sv + 2, sv + 3);
          } else {
            skirtIdx.push(sv, sv + 1, sv + 2, sv + 1, sv + 3, sv + 2);
          }
          sv += 4;
        }
      };

      const northEdge: number[] = [];
      const southEdge: number[] = [];
      const westEdge: number[] = [];
      const eastEdge: number[] = [];
      for (let i = 0; i <= segs; i++) {
        northEdge.push(i);
        southEdge.push(segs * cols + i);
        westEdge.push(i * cols);
        eastEdge.push(i * cols + segs);
      }
      pushSkirtStrip(northEdge, false);
      pushSkirtStrip(southEdge, true);
      pushSkirtStrip(westEdge, true);
      pushSkirtStrip(eastEdge, false);

      const sGeo = new THREE.BufferGeometry();
      sGeo.setAttribute('position', new THREE.Float32BufferAttribute(skirtPos, 3));
      sGeo.setAttribute('uv', new THREE.Float32BufferAttribute(skirtUv, 2));
      sGeo.setAttribute('color', new THREE.Float32BufferAttribute(skirtCol, 3));
      sGeo.setIndex(skirtIdx);
      sGeo.computeVertexNormals();
      disposables.push(sGeo);
      const skirtMesh = new THREE.Mesh(sGeo, this.assets.terrainMat);
      skirtMesh.name = `Terrain_Skirt_${cx}_${cz}`;
      skirtMesh.userData.exportCategory = 'terrain';
      skirtMesh.receiveShadow = true;
      group.add(skirtMesh);
    }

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
        wallMesh.castShadow = !this.isSoftwareGl && !this.lowQualityMode;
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
        bInst.castShadow = !this.isSoftwareGl && !this.lowQualityMode;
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

    // 4. Imported Anime GLB Vegetation near roads (<=34m), Low-Poly Far Trees (34-92m), None beyond 92m
    {
      const clusterCenters = this.lowQualityMode ? 24 : this.isMobilePerf ? 29 : 40;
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
      const broadShadowPts: TreePt[] = [];
      const broadMidPts: TreePt[] = [];
      const blossomPts: TreePt[] = [];
      const farBroadPts: TreePt[] = [];
      const farPinePts: TreePt[] = [];
      const bushPts: TreePt[] = [];
      const scrubPts: { x: number; y: number; z: number; s: number; ry: number }[] = [];
      const grassPts: { x: number; y: number; z: number; s: number; ry: number }[] = [];
      const fernPts: { x: number; y: number; z: number; s: number; ry: number }[] = [];
      const flowerPts: { x: number; y: number; z: number; s: number; ry: number; color: number }[] = [];
      const fallenPetalPts: { x: number; y: number; z: number; s: number; ry: number; color: number }[] = [];

      const leafShades = [0xffffff, 0xf6fbf0, 0xedf6e8, 0xfbfdf4];
      const forestShades = [0xffffff, 0xe7f2e3, 0xd8ead6, 0xf0f6e8];
      const farBroadShades = [0x4c8238, 0x568d3d, 0x417335, 0x5c9240];
      const farPineShades = [0x2e6438, 0x356d3d, 0x295932, 0x3a7340];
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

      const treeGrid = new TreeSpacingGrid(16);
      const chunkAcceptedTrees: TreeFootprint[] = [];
      const padBound = 24;

      // Seed loaded neighboring chunks so trees never overlap across chunk seams
      for (let ndx = -1; ndx <= 1; ndx++) {
        for (let ndz = -1; ndz <= 1; ndz++) {
          if (ndx === 0 && ndz === 0) continue;
          const neighborTrees = this.chunkTreeFootprints.get(`${cx + ndx},${cz + ndz}`);
          if (!neighborTrees) continue;
          for (let i = 0; i < neighborTrees.length; i++) {
            const nt = neighborTrees[i];
            if (
              nt.x >= minX - padBound &&
              nt.x <= maxX + padBound &&
              nt.z >= minZ - padBound &&
              nt.z <= maxZ + padBound
            ) {
              treeGrid.add(nt.x, nt.z, nt.radius);
            }
          }
        }
      }

      // Reserve Chautara platform trees and the signature Ridge Hairpin sakura landmark
      const layoutPlacements = ensureBuildingLayout(sampleNaturalTerrainHeightAt);
      for (let i = 0; i < layoutPlacements.length; i++) {
        const b = layoutPlacements[i];
        if (b.kind !== 'chautara') continue;
        if (
          b.x >= minX - padBound &&
          b.x <= maxX + padBound &&
          b.z >= minZ - padBound &&
          b.z <= maxZ + padBound
        ) {
          const chVar =
            this.vegData && this.vegData.greenTrees.length > 0
              ? this.vegData.greenTrees[i % this.vegData.greenTrees.length]
              : undefined;
          const chRad = computeTreeFootprintRadius('glb_green', 1.08, chVar?.radius);
          treeGrid.add(b.x, b.z, chRad);
        }
      }
      if (
        -1020 >= minX - padBound &&
        -1020 <= maxX + padBound &&
        876 >= minZ - padBound &&
        876 <= maxZ + padBound
      ) {
        const hpVar =
          this.vegData && this.vegData.sakuraTrees.length > 0
            ? this.vegData.sakuraTrees[2 % this.vegData.sakuraTrees.length]
            : undefined;
        const hpRad = computeTreeFootprintRadius('glb_sakura', 1.38, hpVar?.radius);
        treeGrid.add(-1020, 876, hpRad);
      }

      const tryReserveTree = (x: number, z: number, radius: number): boolean => {
        if (!treeGrid.canPlace(x, z, radius, TREE_CANOPY_GAP)) return false;
        const fp = treeGrid.add(x, z, radius);
        chunkAcceptedTrees.push(fp);
        return true;
      };

      const getGreenVariantRadius = (variantIdx: number): number | undefined => {
        if (!this.vegData || this.vegData.greenTrees.length === 0) return undefined;
        return this.vegData.greenTrees[variantIdx % this.vegData.greenTrees.length].radius;
      };
      const getSakuraVariantRadius = (variantIdx: number): number | undefined => {
        if (!this.vegData || this.vegData.sakuraTrees.length === 0) return undefined;
        return this.vegData.sakuraTrees[variantIdx % this.vegData.sakuraTrees.length].radius;
      };

      for (let cIdx = 0; cIdx < clusterCenters; cIdx++) {
        const h1 = Math.abs(Math.sin((cx * 73 + cz * 37 + cIdx * 19) * 12.9898) * 43758.5) % 1;
        const h2 = Math.abs(Math.sin((cx * 41 + cz * 97 + cIdx * 53) * 78.233) * 19341.7) % 1;
        const anchorX = minX + 12 + h1 * (size - 24);
        const anchorZ = minZ + 12 + h2 * (size - 24);
        const reg = getRegionalWeights(anchorX, anchorZ);

        const members = reg.mustang > 0.55 ? 2 : reg.rain > 0.4 ? 5 : 4;
        for (let m = 0; m < members; m++) {
          const ang = cIdx * 2.1 + m * 1.65;
          const rad = m === 0 ? 0 : 10.2 + (m % 3) * 4.8;
          const wx = anchorX + Math.cos(ang) * rad;
          const wz = anchorZ + Math.sin(ang) * rad;
          if (wx < minX + 5 || wx >= maxX - 5 || wz < minZ + 5 || wz >= maxZ - 5) continue;
          const nearRoadDist = getNearestRoadDistance(wx, wz, 32);
          // Skip trees far away from roads (>92m) to keep hills open & frame rate smooth
          if (nearRoadDist > 92 || nearRoadDist < 10.6) continue;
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

          const rootRad = 1.65 * Math.min(1.4, treeScale);
          const nY = sampleLocalChunkHeight(wx, wz + rootRad);
          const sY = sampleLocalChunkHeight(wx, wz - rootRad);
          const eY = sampleLocalChunkHeight(wx + rootRad, wz);
          const wY = sampleLocalChunkHeight(wx - rootRad, wz);
          const neY = sampleLocalChunkHeight(wx + rootRad * 0.72, wz + rootRad * 0.72);
          const nwY = sampleLocalChunkHeight(wx - rootRad * 0.72, wz + rootRad * 0.72);
          const seY = sampleLocalChunkHeight(wx + rootRad * 0.72, wz - rootRad * 0.72);
          const swY = sampleLocalChunkHeight(wx - rootRad * 0.72, wz - rootRad * 0.72);
          const minFootprintY = Math.min(groundY, nY, sY, eY, wY, neY, nwY, seY, swY);

          const grounded = computeGroundedTreePlacement({
            centerY: groundY,
            northY: nY,
            southY: sY,
            eastY: eY,
            westY: wY,
            scale: treeScale,
          });
          // Embed every tree base firmly into the lowest hillside edge so trunks/roots never float on steep slopes
          const embeddedY = minFootprintY - 0.58;
          const kindRoll = (cIdx * 7 + m * 3) % 10;
          const sakuraInf = getSakuraInfluenceAt(wx, wz);
          const variantIdx = Math.abs(cIdx * 5 + m * 3 + cx * 7 + cz * 11);

          if (reg.mustang > 0.55) {
            if (localSlope < 0.52 && nearRoadDist <= 55) {
              const scrubBaseY = Math.min(
                groundY,
                sampleLocalChunkHeight(wx + 1.1, wz),
                sampleLocalChunkHeight(wx - 1.1, wz),
                sampleLocalChunkHeight(wx, wz + 1.1),
                sampleLocalChunkHeight(wx, wz - 1.1)
              );
              scrubPts.push({ x: wx, y: scrubBaseY - 0.2, z: wz, s: treeScale, ry });
            }
          } else if (nearRoadDist > 34) {
            // Far from roads (34m - 92m): ultra-lightweight low-poly trees grounded firmly into hillside
            const isFarPine = !(sakuraInf > 0.45 && kindRoll < 6) && kindRoll < 4;
            const farScale = treeScale * 1.02;
            const farRad = computeTreeFootprintRadius(
              isFarPine ? 'far_pine' : 'far_broad',
              farScale
            );
            if (!tryReserveTree(wx, wz, farRad)) continue;
            const farEntry: TreePt = {
              x: wx,
              y: embeddedY,
              z: wz,
              s: farScale,
              trunkScaleY: grounded.trunkScaleY,
              ry,
              color:
                kindRoll < 4
                  ? farPineShades[(cIdx + m) % farPineShades.length]
                  : farBroadShades[(cIdx + m) % farBroadShades.length],
              variantIdx,
            };
            if (sakuraInf > 0.45 && kindRoll < 6) {
              farEntry.color = 0xf2b5c9;
              farBroadPts.push(farEntry);
            } else if (kindRoll < 4) {
              farPinePts.push(farEntry);
            } else {
              farBroadPts.push(farEntry);
            }
          } else if (sakuraInf > 0.3 && (kindRoll < 7 || sakuraInf > 0.62)) {
            const blScale = treeScale * 1.02;
            const blRad = computeTreeFootprintRadius(
              'glb_sakura',
              blScale,
              getSakuraVariantRadius(variantIdx)
            );
            if (!tryReserveTree(wx, wz, blRad)) continue;
            blossomPts.push({
              x: wx,
              y: embeddedY,
              z: wz,
              s: blScale,
              trunkScaleY: grounded.trunkScaleY,
              ry,
              color: 0xffffff,
              variantIdx,
            });
          } else {
            // Close to roads (<=34m): detailed imported GLB anime green trees (shadows only <=22m)
            const gScale = reg.rain > 0.45 && kindRoll < 4 ? treeScale * 1.12 : treeScale;
            const gRad = computeTreeFootprintRadius(
              'glb_green',
              gScale,
              getGreenVariantRadius(variantIdx)
            );
            if (!tryReserveTree(wx, wz, gRad)) continue;
            const shadePool = reg.rain > 0.45 ? forestShades : leafShades;
            const entry: TreePt = {
              x: wx,
              y: embeddedY,
              z: wz,
              s: gScale,
              trunkScaleY: grounded.trunkScaleY,
              ry,
              color: shadePool[(cIdx + m) % shadePool.length],
              variantIdx,
            };
            if (nearRoadDist <= 22) broadShadowPts.push(entry);
            else broadMidPts.push(entry);
          }

          // Bushes strictly near the road corridor (<=28m) to eliminate distant overdraw
          if (reg.mustang <= 0.5 && nearRoadDist <= 28 && m < 2 && (cIdx + m) % 2 === 0) {
            const bAng = ang + 0.9;
            const bRad = 2.0 + (cIdx % 3) * 0.95;
            const bx = wx + Math.cos(bAng) * bRad;
            const bz = wz + Math.sin(bAng) * bRad;
            if (bx >= minX + 2 && bx < maxX - 2 && bz >= minZ + 2 && bz < maxZ - 2) {
              if (
                getNearestRoadDistance(bx, bz, 32) >= 9.2 &&
                !isRoadsideFoliageBlocked(bx, bz) &&
                treeGrid.clearsTreeTrunks(bx, bz, BUSH_TO_TREE_MIN_DIST)
              ) {
                const by = Math.min(
                  sampleLocalChunkHeight(bx, bz),
                  sampleLocalChunkHeight(bx + 0.75, bz),
                  sampleLocalChunkHeight(bx - 0.75, bz),
                  sampleLocalChunkHeight(bx, bz + 0.75),
                  sampleLocalChunkHeight(bx, bz - 0.75)
                );
                bushPts.push({
                  x: bx,
                  y: by - 0.32,
                  z: bz,
                  s: 0.78 + ((cIdx + m) % 5) * 0.12,
                  trunkScaleY: 1,
                  ry: bAng,
                  color: leafShades[cIdx % leafShades.length],
                  variantIdx,
                });
              }
            }
          }

          // Short base grass, ferns & sparse wildflowers strictly near roads (<=22m)
          if (reg.mustang <= 0.5 && nearRoadDist <= 22 && this.grassDensityScale > 0 && m < 2) {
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

            // Scenic roadside GLB trees framing bends & straightaways (further thinned for smoother FPS)
            if (slice.index % 6 === 0 && hBase > 0.56) {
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
                  const tScale = 1.05 + hBase * 0.32;
                  const rFoot = 1.65 * Math.min(1.4, tScale);
                  const minRoadTreeY = Math.min(
                    ty,
                    sampleLocalChunkHeight(tx + rFoot, tz),
                    sampleLocalChunkHeight(tx - rFoot, tz),
                    sampleLocalChunkHeight(tx, tz + rFoot),
                    sampleLocalChunkHeight(tx, tz - rFoot),
                    sampleLocalChunkHeight(tx + rFoot * 0.72, tz + rFoot * 0.72),
                    sampleLocalChunkHeight(tx - rFoot * 0.72, tz + rFoot * 0.72),
                    sampleLocalChunkHeight(tx + rFoot * 0.72, tz - rFoot * 0.72),
                    sampleLocalChunkHeight(tx - rFoot * 0.72, tz - rFoot * 0.72)
                  );
                  const sakuraRoad = getSakuraInfluenceAt(tx, tz);
                  const rVariantIdx = Math.abs(slice.index * 5 + side);
                  const rKind = sakuraRoad > 0.35 ? 'glb_sakura' : 'glb_green';
                  const rRad = computeTreeFootprintRadius(
                    rKind,
                    tScale,
                    rKind === 'glb_sakura'
                      ? getSakuraVariantRadius(rVariantIdx)
                      : getGreenVariantRadius(rVariantIdx)
                  );
                  if (tryReserveTree(tx, tz, rRad)) {
                    const tEntry: TreePt = {
                      x: tx,
                      y: minRoadTreeY - 0.34,
                      z: tz,
                      s: tScale,
                      trunkScaleY: 1,
                      ry: slice.index * 1.43 + side * 0.7,
                      color:
                        sakuraRoad > 0.35
                          ? 0xffffff
                          : leafShades[(slice.index + (side > 0 ? 1 : 0)) % leafShades.length],
                      variantIdx: rVariantIdx,
                    };
                    if (sakuraRoad > 0.35) blossomPts.push(tEntry);
                    else broadShadowPts.push(tEntry);
                  }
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
                  !isRoadsideFoliageBlocked(bx, bz) &&
                  treeGrid.clearsTreeTrunks(bx, bz, BUSH_TO_TREE_MIN_DIST)
                ) {
                  const bushScale = 0.92 + ((slice.index + bc) % 4) * 0.18;
                  const bRad = 0.95 * bushScale;
                  const byCenter = sampleLocalChunkHeight(bx, bz);
                  if (byCenter >= samp.point.y - 2.6) {
                    const minBushY = Math.min(
                      byCenter,
                      sampleLocalChunkHeight(bx + bRad, bz),
                      sampleLocalChunkHeight(bx - bRad, bz),
                      sampleLocalChunkHeight(bx, bz + bRad),
                      sampleLocalChunkHeight(bx, bz - bRad)
                    );
                    bushPts.push({
                      x: bx,
                      y: minBushY - 0.24,
                      z: bz,
                      s: bushScale,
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

      this.chunkTreeFootprints.set(`${cx},${cz}`, chunkAcceptedTrees);

      const castOrganicShadow = !this.isSoftwareGl && !this.lowQualityMode;
      const col = new THREE.Color();

      const addGlbVariantInstances = (
        label: string,
        role: string,
        pts: TreePt[],
        variants: VegetationVariant[],
        receiveShadow: boolean,
        castShadowEnabled: boolean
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
            inst.matrixAutoUpdate = false;
            inst.updateMatrix();
            inst.computeBoundingSphere();
            inst.castShadow = castOrganicShadow && castShadowEnabled;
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

      // Imported GLB Green Trees — shadows ONLY on close roadside band (<=22m)
      if (hasGlbGreen && this.vegData) {
        addGlbVariantInstances(
          'GlbGreenTreeClose',
          'tree_broadleaf',
          broadShadowPts,
          this.vegData.greenTrees,
          true,
          true
        );
        addGlbVariantInstances(
          'GlbGreenTreeMid',
          'tree_broadleaf',
          broadMidPts,
          this.vegData.greenTrees,
          true,
          false
        );
      }

      // Imported GLB Curated Sakura Trees (close to road only)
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

      // Imported GLB Bushes (no shadow casting to save alpha-test depth passes)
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

      // Ultra-lightweight low-poly far trees (34m - 92m from roads, zero alphaTest, zero shadows)
      const allFarPts = [...farBroadPts, ...farPinePts];
      if (allFarPts.length > 0) {
        const trunkInst = new THREE.InstancedMesh(
          this.assets.farTreeTrunkGeo,
          this.assets.farTreeTrunkMat,
          allFarPts.length
        );
        trunkInst.name = `LowPolyFarTrunks_${cx}_${cz}`;
        trunkInst.userData.exportRole = 'tree_far';
        allFarPts.forEach((pt, idx) => {
          dummy.position.set(pt.x, pt.y, pt.z);
          dummy.rotation.set(0, pt.ry, 0);
          dummy.scale.set(pt.s, pt.s * pt.trunkScaleY, pt.s);
          dummy.updateMatrix();
          trunkInst.setMatrixAt(idx, dummy.matrix);
        });
        trunkInst.instanceMatrix.needsUpdate = true;
        trunkInst.matrixAutoUpdate = false;
        trunkInst.updateMatrix();
        trunkInst.computeBoundingSphere();
        trunkInst.castShadow = false;
        trunkInst.receiveShadow = false;
        group.add(trunkInst);
      }
      if (farBroadPts.length > 0) {
        const bInst = new THREE.InstancedMesh(
          this.assets.farTreeBroadGeo,
          this.assets.farTreeCanopyMat,
          farBroadPts.length
        );
        bInst.name = `LowPolyFarBroad_${cx}_${cz}`;
        bInst.userData.exportRole = 'tree_far';
        farBroadPts.forEach((pt, idx) => {
          dummy.position.set(pt.x, pt.y, pt.z);
          dummy.rotation.set(0, pt.ry, 0);
          dummy.scale.setScalar(pt.s);
          dummy.updateMatrix();
          bInst.setMatrixAt(idx, dummy.matrix);
          bInst.setColorAt(idx, col.setHex(pt.color));
        });
        bInst.instanceMatrix.needsUpdate = true;
        if (bInst.instanceColor) bInst.instanceColor.needsUpdate = true;
        bInst.matrixAutoUpdate = false;
        bInst.updateMatrix();
        bInst.computeBoundingSphere();
        bInst.castShadow = false;
        bInst.receiveShadow = false;
        group.add(bInst);
      }
      if (farPinePts.length > 0) {
        const pInst = new THREE.InstancedMesh(
          this.assets.farTreePineGeo,
          this.assets.farTreeCanopyMat,
          farPinePts.length
        );
        pInst.name = `LowPolyFarPine_${cx}_${cz}`;
        pInst.userData.exportRole = 'tree_far';
        farPinePts.forEach((pt, idx) => {
          dummy.position.set(pt.x, pt.y, pt.z);
          dummy.rotation.set(0, pt.ry, 0);
          dummy.scale.setScalar(pt.s);
          dummy.updateMatrix();
          pInst.setMatrixAt(idx, dummy.matrix);
          pInst.setColorAt(idx, col.setHex(pt.color));
        });
        pInst.instanceMatrix.needsUpdate = true;
        if (pInst.instanceColor) pInst.instanceColor.needsUpdate = true;
        pInst.matrixAutoUpdate = false;
        pInst.updateMatrix();
        pInst.computeBoundingSphere();
        pInst.castShadow = false;
        pInst.receiveShadow = false;
        group.add(pInst);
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

      // Mount an approved GLB anime green tree centered atop every chautara stone platform
      if (b.kind === 'chautara' && this.vegData && this.vegData.greenTrees.length > 0) {
        const chVariant = this.vegData.greenTrees[i % this.vegData.greenTrees.length];
        const chTree = new THREE.Group();
        chTree.name = `Chautara_Glb_Tree_${b.id}`;
        chTree.userData.exportCategory = 'vegetation';
        const castChShadow = !this.isSoftwareGl && !this.lowQualityMode;
        for (const part of chVariant.parts) {
          const m = new THREE.Mesh(part.geometry, part.material);
          m.castShadow = castChShadow;
          m.receiveShadow = true;
          if (castChShadow && part.depthMaterial) {
            m.customDepthMaterial = part.depthMaterial;
          }
          chTree.add(m);
        }
        chTree.position.set(b.x, b.padY + 0.56, b.z);
        chTree.rotation.y = b.yaw + 0.6;
        chTree.scale.setScalar(1.08);
        group.add(chTree);
      }
    }

    // Signature sakura landmark tree at (-1020, 876) inside Ridge Road hairpin (approved GLB only)
    if (inChunk(-1020, 876) && this.vegData && this.vegData.sakuraTrees.length > 0) {
      const groundY = Math.min(
        sampleLocalHeight(-1020, 876),
        sampleLocalHeight(-1018.4, 876),
        sampleLocalHeight(-1021.6, 876),
        sampleLocalHeight(-1020, 877.6),
        sampleLocalHeight(-1020, 874.4)
      ) - 0.3;
      const sakuraVariant = this.vegData.sakuraTrees[2 % this.vegData.sakuraTrees.length];
      const hpGroup = new THREE.Group();
      hpGroup.name = 'Landmark_Hairpin_Sakura_Tree';
      hpGroup.userData.exportCategory = 'vegetation';
      const castLandmarkShadow = !this.isSoftwareGl && !this.lowQualityMode;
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
