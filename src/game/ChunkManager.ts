import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  createChautara,
  createDistantHouse,
  createDistantVillageCluster,
  createMustangHouse,
  createNepaliPagodaTemple,
  createNepaliStupaChorten,
  createOchreFarmhouse,
  createRoadsidePasal,
  createStoneCottage,
  createTeaShop,
  createTree,
  createTwoStoreyMasonryHome,
  createVillageHouse,
  createWorkshopBuilding,
} from './models';
import { evaluateChunkTerrainVertexY, sampleChunkTriangleHeightAt } from './roadAudit';
import {
  getNearestRoadDistance,
  getRegionalWeights,
  getRoadSurfaceY,
  sampleRiverDistance,
  smoothNoise,
  terrainHeightAt,
} from './terrainHeight';
import type { ProceduralTextureSet } from './textures';
import { getAllSegments, getSegmentData } from './tracks';
import { RALLY_TUNING } from './tuning';
import type { CareerState, SegmentId, TrackData, TrackSample } from './types';

function createMergedPineGeometry(): THREE.BufferGeometry {
  const t1 = new THREE.ConeGeometry(1.75, 2.7, 6);
  t1.translate(0, 1.85, 0);
  const t2 = new THREE.ConeGeometry(1.32, 2.3, 6);
  t2.rotateY(0.52);
  t2.translate(0, 3.15, 0);
  const t3 = new THREE.ConeGeometry(0.86, 1.85, 6);
  t3.rotateY(1.04);
  t3.translate(0, 4.3, 0);
  const merged = mergeGeometries([t1, t2, t3], false);
  t1.dispose();
  t2.dispose();
  t3.dispose();
  return merged ?? new THREE.ConeGeometry(1.65, 3.8, 6);
}

function createMergedBroadleafGeometry(): THREE.BufferGeometry {
  const c1 = new THREE.DodecahedronGeometry(1.65, 0);
  c1.scale(1.12, 0.85, 1.12);
  c1.translate(0, 3.0, 0);
  const c2 = new THREE.DodecahedronGeometry(1.15, 0);
  c2.scale(1.05, 0.82, 1.05);
  c2.translate(0.95, 2.65, 0.45);
  const c3 = new THREE.DodecahedronGeometry(1.08, 0);
  c3.scale(1.05, 0.82, 1.05);
  c3.translate(-0.85, 2.75, -0.55);
  const merged = mergeGeometries([c1, c2, c3], false);
  c1.dispose();
  c2.dispose();
  c3.dispose();
  return merged ?? new THREE.DodecahedronGeometry(1.85, 0);
}

function createMergedBlossomGeometry(): THREE.BufferGeometry {
  const b1 = new THREE.DodecahedronGeometry(0.68, 0);
  b1.translate(0.45, 3.65, 0.25);
  const b2 = new THREE.DodecahedronGeometry(0.58, 0);
  b2.translate(-0.65, 3.35, -0.35);
  const b3 = new THREE.DodecahedronGeometry(0.54, 0);
  b3.translate(0.15, 3.25, -0.75);
  const merged = mergeGeometries([b1, b2, b3], false);
  b1.dispose();
  b2.dispose();
  b3.dispose();
  return merged ?? new THREE.DodecahedronGeometry(0.7, 0);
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
  trunkGeo: THREE.CylinderGeometry;
  trunkMat: THREE.MeshStandardMaterial;
  broadleafGeo: THREE.BufferGeometry;
  broadleafMat: THREE.MeshStandardMaterial;
  pineGeo: THREE.BufferGeometry;
  pineMat: THREE.MeshStandardMaterial;
  blossomGeo: THREE.BufferGeometry;
  blossomMat: THREE.MeshStandardMaterial;
  scrubGeo: THREE.DodecahedronGeometry;
  scrubMat: THREE.MeshStandardMaterial;
  grassGeo: THREE.DodecahedronGeometry;
  grassMat: THREE.MeshStandardMaterial;
  flowerGeo: THREE.DodecahedronGeometry;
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

const INHABITED_RUNS: { segmentId: SegmentId; startS: number; endS: number; spacing: number }[] = [
  { segmentId: 'ridge_road', startS: 10, endS: 250, spacing: 36 },
  { segmentId: 'ridge_road', startS: 545, endS: 725, spacing: 38 },
  { segmentId: 'ridge_road', startS: 1715, endS: 1900, spacing: 38 },
  { segmentId: 'ridge_road', startS: 2595, endS: 2860, spacing: 38 },
  { segmentId: 'ridge_road', startS: 3165, endS: 3440, spacing: 40 },
  { segmentId: 'after_the_rain', startS: 18, endS: 165, spacing: 38 },
  { segmentId: 'after_the_rain', startS: 500, endS: 940, spacing: 38 },
  { segmentId: 'after_the_rain', startS: 1740, endS: 2040, spacing: 40 },
  { segmentId: 'wind_valley', startS: 10, endS: 215, spacing: 40 },
  { segmentId: 'wind_valley', startS: 2100, endS: 2400, spacing: 42 },
];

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
  private lowQualityMode = false;

  constructor(
    textures: ProceduralTextureSet,
    career: CareerState,
    isSoftwareGl: boolean
  ) {
    this.textures = textures;
    this.career = career;
    this.isSoftwareGl = isSoftwareGl;
    this.lowQualityMode = isSoftwareGl;

    this.assets = {
      terrainMat: new THREE.MeshStandardMaterial({
        map: textures.terrainGround,
        vertexColors: true,
        roughness: 0.93,
        metalness: 0.0,
        flatShading: false,
      }),
      wallMat: new THREE.MeshStandardMaterial({
        map: textures.stoneWall,
        color: 0xd9cbb6,
        roughness: 0.92,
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
      trunkGeo: new THREE.CylinderGeometry(0.18, 0.36, 3.8, 6),
      trunkMat: new THREE.MeshStandardMaterial({
        color: 0x5b4230,
        roughness: 0.92,
      }),
      broadleafGeo: createMergedBroadleafGeometry(),
      broadleafMat: new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.86,
        flatShading: true,
      }),
      pineGeo: createMergedPineGeometry(),
      pineMat: new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.88,
        flatShading: true,
      }),
      blossomGeo: createMergedBlossomGeometry(),
      blossomMat: new THREE.MeshStandardMaterial({
        color: 0xd9322c,
        roughness: 0.72,
        flatShading: true,
      }),
      scrubGeo: new THREE.DodecahedronGeometry(0.95, 0),
      scrubMat: new THREE.MeshStandardMaterial({
        color: 0x827b4b,
        roughness: 0.94,
        flatShading: true,
      }),
      grassGeo: new THREE.DodecahedronGeometry(0.55, 0),
      grassMat: new THREE.MeshStandardMaterial({
        color: 0x629634,
        roughness: 0.88,
        flatShading: true,
      }),
      flowerGeo: new THREE.DodecahedronGeometry(0.32, 0),
      flowerMat: new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.72,
        flatShading: true,
      }),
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
    };

    this.indexRoadSlicesByChunk();
    this.buildUtilityRuns();
    this.buildStreetLamps();
  }

  public setLowQuality(low: boolean): void {
    this.lowQualityMode = low;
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
    this.utilityRuns = INHABITED_RUNS.map((run, runIndex) => {
      const seg: TrackData = getSegmentData(run.segmentId);
      const nodes: UtilityPoleNode[] = [];
      for (let s = run.startS; s <= run.endS; s += run.spacing) {
        const samp = seg.samples.find((p) => p.s >= s) ?? seg.samples[0];
        if (samp.surface === 'bridge') continue;
        // Keep pole safely outside shoulder & clear of Workshop / Gate footprints
        const poleSide = run.segmentId === 'ridge_road' && s < 260 ? 1 : -1;
        const lat = (samp.width * 0.5 + 3.25) * poleSide;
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
      const spacing = seg.isConnector ? 80 : 54;
      for (let s = 16; s < seg.totalLength - 18; s += spacing) {
        if (seg.id === 'ridge_road' && s >= 42 && s <= 66) continue; // Keep Dandagaun village gate unobstructed
        const samp = seg.samples.find((p) => p.s >= s) ?? seg.samples[0];
        if (samp.surface === 'bridge') continue;

        const halfW = samp.width * 0.5;
        // Put street lamps on the cleaner open side (or right side in Dandagaun opposite the workshop)
        const lampSide: -1 | 1 =
          seg.id === 'ridge_road' && s < 260
            ? 1
            : samp.wallSide !== 0
              ? (-samp.wallSide as -1 | 1)
              : 1;
        const postLat = (halfW + 1.48) * lampSide;
        const armLat = (halfW + 0.85) * lampSide;
        const headLat = (halfW + 0.18) * lampSide;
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
    const radius =
      this.isSoftwareGl || this.lowQualityMode
        ? RALLY_TUNING.streamRadiusSoftwareGl
        : RALLY_TUNING.streamRadiusDesktop;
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
    const maxBuilds = forceAll ? needed.length : this.isSoftwareGl ? 2 : 4;
    for (let i = 0; i < Math.min(maxBuilds, needed.length); i++) {
      const item = needed[i];
      const built = this.buildChunk(item.cx, item.cz, item.key);
      this.chunks.set(item.key, built);
      this.root.add(built.group);
    }
  }

  private buildChunk(cx: number, cz: number, key: string): StreamedChunk {
    const group = new THREE.Group();
    const disposables: { dispose: () => void }[] = [];
    const size = this.chunkSize;
    const minX = cx * size;
    const maxX = minX + size;
    const minZ = cz * size;
    const maxZ = minZ + size;
    const centerX = minX + size * 0.5;
    const centerZ = minZ + size * 0.5;

    // 1. High-resolution Contoured Terrain Tile using cross-boundary audited clamping
    const segs = this.lowQualityMode ? 32 : 44;
    const terrGeo = new THREE.PlaneGeometry(size, size, segs, segs);
    terrGeo.rotateX(-Math.PI / 2);

    const pos = terrGeo.attributes.position;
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

      const reg = getRegionalWeights(wx, wz);
      const riv = sampleRiverDistance(wx, wz);
      const n = smoothNoise(wx * 0.025, wz * 0.025);
      const nearRoadDist = getNearestRoadDistance(wx, wz);

      if (riv.dist < riv.halfWidth + 24 && hy < riv.riverY + 5.5) {
        c.setHex(riv.isBraided ? 0xa39c93 : 0x857c6e);
      } else if (riv.dist < riv.halfWidth + 46 && hy < riv.riverY + 26 && reg.mustang <= 0.55) {
        c.setHex(n > 0.5 ? 0x72685b : 0x625a4f); // rocky river gorge canyon cliff walls
      } else if (reg.mustang > 0.55) {
        c.setHex(n > 0.48 ? 0xc9935c : 0xae7949);
      } else if (reg.rain > 0.5) {
        const terraceFrac = ((hy / 3.6) % 1 + 1) % 1;
        if (terraceFrac > 0.78) c.setHex(0x526348);
        else c.setHex(n > 0.52 ? 0x3b7133 : 0x4d843c);
      } else {
        // Mid-hills Ridge Road & opposite gorge terraces: lush meadow greens & golden harvest plots
        const band = Math.floor(hy / 4.0);
        const frac = ((hy / 4.0) % 1 + 1) % 1;
        const plotGold = smoothNoise(Math.floor(wx / 60) * 0.7 + band * 0.37, Math.floor(wz / 60) * 0.7);
        if (frac > 0.73) {
          c.setHex(0x756752); // warm stone terrace riser
        } else if (
          nearRoadDist > 11 &&
          hy > 36 &&
          hy < 126 &&
          (Math.abs(band) % 2 === 1 ? plotGold > 0.34 : plotGold > 0.62)
        ) {
          c.setHex(n > 0.52 ? 0xe3b133 : 0xd09b22); // sunlit golden harvest terrace
        } else {
          c.setHex(n > 0.48 ? 0x649936 : 0x50812c);
        }
      }

      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }

    terrGeo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    terrGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    terrGeo.computeVertexNormals();
    disposables.push(terrGeo);

    const terrMesh = new THREE.Mesh(terrGeo, this.assets.terrainMat);
    terrMesh.receiveShadow = true;
    group.add(terrMesh);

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

        // Coursed Stone Retaining Wall supporting roadbed from BELOW with a low 0.28m parapet curb
        if (a.wallSide !== 0) {
          const ws = a.wallSide;
          const wOffA = (ha + 1.95) * ws;
          const wOffB = (hb + 1.95) * ws;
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
          const dInA = (ha + 1.1) * ds;
          const dOutA = (ha + 2.15) * ds;
          const dInB = (hb + 1.1) * ds;
          const dOutB = (hb + 2.15) * ds;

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
            const cLat = (ha + 1.55) * ds;
            culvertTransforms.push({
              x: a.point.x + a.right.x * cLat,
              y: a.point.y - 0.08,
              z: a.point.z + a.right.z * cLat,
              yaw: yawA,
            });
          }

          // Cut-rock crags firmly embedded into the rendered uphill cut slope
          if (!this.lowQualityMode && slice.index % 4 === 1) {
            const cLat = (ha + 3.9 + (slice.index % 3) * 0.7) * ds;
            const crx = a.point.x + a.right.x * cLat;
            const crz = a.point.z + a.right.z * cLat;
            const groundY = sampleChunkTriangleHeightAt(crx, crz, segs);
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

        // Rhythmic roadside white-and-black bollards on valley drop-off side
        const outerSide = a.wallSide !== 0 ? -a.wallSide : 1;
        const bollardMod = a.curvature > 0.015 ? 7 : 11;
        if (slice.index % bollardMod === 0 && a.s > 36 && a.s < seg.totalLength - 36) {
          const lat = (ha + 0.72) * outerSide;
          bollardTransforms.push({
            x: a.point.x + a.right.x * lat,
            y: a.point.y + 0.38,
            z: a.point.z + a.right.z * lat,
            yaw: yawA,
          });
        }

        // Loose chunky gravel stones seated cleanly along both verges
        if (!this.lowQualityMode && a.surface === 'gravel' && slice.index % 3 === 0) {
          for (const side of [-1, 1]) {
            const lat = (ha + 0.56 + ((slice.index * 7) % 8) * 0.11) * side;
            const rx = a.point.x + a.right.x * lat;
            const rz = a.point.z + a.right.z * lat;
            const vergeY = Math.min(a.point.y - 0.04, sampleChunkTriangleHeightAt(rx, rz, segs) + 0.02);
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
        wallMesh.castShadow = true;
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
        ditchMesh.receiveShadow = true;
        group.add(ditchMesh);
      }

      if (culvertTransforms.length > 0) {
        const cInst = new THREE.InstancedMesh(
          this.assets.culvertGeo,
          this.assets.culvertMat,
          culvertTransforms.length
        );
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
        bollardTransforms.forEach((bt, idx) => {
          dummy.position.set(bt.x, bt.y, bt.z);
          dummy.rotation.set(0, bt.yaw, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          bInst.setMatrixAt(idx, dummy.matrix);
        });
        bInst.instanceMatrix.needsUpdate = true;
        bInst.computeBoundingSphere();
        bInst.castShadow = !this.isSoftwareGl;
        group.add(bInst);
      }

      if (rockTransforms.length > 0) {
        const rInst = new THREE.InstancedMesh(
          this.assets.rockGeo,
          this.assets.rockMat,
          rockTransforms.length
        );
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
        const armInst = new THREE.InstancedMesh(
          this.assets.armGeo,
          this.assets.armMat,
          polesInChunk.length
        );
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
          const hx = hs.point.x + hs.right.x * houseLat;
          const hz = hs.point.z + hs.right.z * houseLat;
          const hy = Math.max(hs.point.y, terrainHeightAt(hx, hz)) + roofH;
          const midX = (p.x + hx) * 0.5;
          const midY = (p.topY + hy) * 0.5 - 0.45;
          const midZ = (p.z + hz) * 0.5;
          wireVerts.push(p.x, p.topY, p.z, midX, midY, midZ, midX, midY, midZ, hx, hy, hz);
        };
        addServiceDrop(0, 12, -8.5, 3.6);
        addServiceDrop(1, 46, 9.2, 4.1);
        addServiceDrop(2, 72, -9.2, 4.4);
        addServiceDrop(2, 100, 8.8, 2.8);
      }

      if (wireVerts.length > 0) {
        const wGeo = new THREE.BufferGeometry();
        wGeo.setAttribute('position', new THREE.Float32BufferAttribute(wireVerts, 3));
        disposables.push(wGeo);
        group.add(new THREE.LineSegments(wGeo, this.assets.wireMat));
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
        const sArmInst = new THREE.InstancedMesh(
          this.assets.streetArmGeo,
          this.assets.streetPostMat,
          lampsInChunk.length
        );
        const headInst = new THREE.InstancedMesh(
          this.assets.streetHeadGeo,
          this.assets.streetPostMat,
          lampsInChunk.length
        );
        const bulbInst = new THREE.InstancedMesh(
          this.assets.streetBulbGeo,
          this.assets.streetBulbMat,
          lampsInChunk.length
        );
        const poolInst = new THREE.InstancedMesh(
          this.assets.streetPoolGeo,
          this.assets.streetPoolMat,
          lampsInChunk.length
        );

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

    // 4. Lush Himalayan Forest Groves, 3-Tiered Pines, Broadleaf & Laligurans Rhododendron Trees
    {
      const clusterCenters = this.lowQualityMode ? 40 : 62;
      const pinePts: { x: number; y: number; z: number; s: number; ry: number; color: number }[] = [];
      const broadPts: { x: number; y: number; z: number; s: number; ry: number; color: number; rhodo: boolean }[] = [];
      const scrubPts: { x: number; y: number; z: number; s: number; ry: number }[] = [];
      const grassPts: { x: number; y: number; z: number; s: number; ry: number }[] = [];
      const flowerPts: { x: number; y: number; z: number; s: number; ry: number; color: number }[] = [];

      const leafShades = [0x5d8d32, 0x72a338, 0x4d7827, 0x7ea83d];
      const pineShades = [0x366128, 0x427030, 0x2c5220];
      const flowerShades = [0xfacc15, 0xf97316, 0xe11d48, 0xfde047];

      const isVegetationBlocked = (wx: number, wz: number): boolean => {
        const riv = sampleRiverDistance(wx, wz);
        if (riv.dist < riv.halfWidth + 9) return true;
        // Keep all driving corridors & shoulders clear while letting trees line nearby slopes
        if (getNearestRoadDistance(wx, wz, 32) < 10.9) return true;
        // Preserve Dandagaun plaza & Workshop courtyard + Ridge Hairpin center island
        if (Math.hypot(wx + 2212, wz - 1120) < 28) return true;
        if (Math.hypot(wx + 1020, wz - 876) < 44) return true;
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
          const rad = m === 0 ? 0 : 4.0 + (m % 3) * 3.4;
          const wx = anchorX + Math.cos(ang) * rad;
          const wz = anchorZ + Math.sin(ang) * rad;
          if (wx < minX + 5 || wx >= maxX - 5 || wz < minZ + 5 || wz >= maxZ - 5) continue;
          if (isVegetationBlocked(wx, wz)) continue;

          const groundY = sampleChunkTriangleHeightAt(wx, wz, segs);
          const dxSlope =
            Math.abs(
              sampleChunkTriangleHeightAt(wx + 1.8, wz, segs) -
                sampleChunkTriangleHeightAt(wx - 1.8, wz, segs)
            ) / 3.6;
          const dzSlope =
            Math.abs(
              sampleChunkTriangleHeightAt(wx, wz + 1.8, segs) -
                sampleChunkTriangleHeightAt(wx, wz - 1.8, segs)
            ) / 3.6;
          const localSlope = Math.hypot(dxSlope, dzSlope);
          if (localSlope > 1.48) continue;

          const wy = groundY - 0.25 - Math.min(0.95, localSlope * 0.72);
          const scale = 0.92 + ((cIdx + m) % 4) * 0.26;
          const ry = cIdx * 1.1 + m * 0.8;

          if (reg.mustang > 0.55) {
            scrubPts.push({ x: wx, y: wy, z: wz, s: scale * 0.92, ry });
          } else if (reg.rain > 0.45) {
            if ((cIdx + m) % 3 !== 0) {
              pinePts.push({
                x: wx,
                y: wy,
                z: wz,
                s: scale * 1.15,
                ry,
                color: pineShades[(cIdx + m) % pineShades.length],
              });
            } else {
              broadPts.push({
                x: wx,
                y: wy,
                z: wz,
                s: scale,
                ry,
                color: leafShades[(cIdx + m) % leafShades.length],
                rhodo: (cIdx + m) % 3 === 1,
              });
            }
          } else {
            if ((cIdx + m) % 3 === 0) {
              pinePts.push({
                x: wx,
                y: wy,
                z: wz,
                s: scale * 1.05,
                ry,
                color: pineShades[(cIdx + m) % pineShades.length],
              });
            } else {
              broadPts.push({
                x: wx,
                y: wy,
                z: wz,
                s: scale,
                ry,
                color: leafShades[(cIdx + m) % leafShades.length],
                rhodo: (cIdx + m) % 3 === 1,
              });
            }
            // Add clearing-edge grass tufts & wildflower blooms around trees
            if (!this.lowQualityMode && m < 2) {
              const gx = wx + Math.cos(ang + 1.1) * 2.8;
              const gz = wz + Math.sin(ang + 1.1) * 2.8;
              if (!isVegetationBlocked(gx, gz)) {
                const gy = sampleChunkTriangleHeightAt(gx, gz, segs) - 0.14;
                grassPts.push({
                  x: gx,
                  y: gy,
                  z: gz,
                  s: 0.9,
                  ry: ang,
                });
                if ((cIdx + m) % 2 === 0) {
                  flowerPts.push({
                    x: gx + 0.65,
                    y: gy + 0.08,
                    z: gz - 0.45,
                    s: 0.85,
                    ry: ang * 1.3,
                    color: flowerShades[(cIdx + m) % flowerShades.length],
                  });
                }
              }
            }
          }
        }
      }

      const totalTrunks = pinePts.length + broadPts.length;
      if (totalTrunks > 0) {
        const trunkInst = new THREE.InstancedMesh(
          this.assets.trunkGeo,
          this.assets.trunkMat,
          totalTrunks
        );
        let idx = 0;
        for (const pt of [...pinePts, ...broadPts]) {
          dummy.position.set(pt.x, pt.y + 0.45 * pt.s, pt.z);
          dummy.rotation.set(0, pt.ry, 0);
          dummy.scale.setScalar(pt.s);
          dummy.updateMatrix();
          trunkInst.setMatrixAt(idx++, dummy.matrix);
        }
        trunkInst.instanceMatrix.needsUpdate = true;
        trunkInst.computeBoundingSphere();
        group.add(trunkInst);
      }

      const col = new THREE.Color();
      if (pinePts.length > 0) {
        const pineInst = new THREE.InstancedMesh(
          this.assets.pineGeo,
          this.assets.pineMat,
          pinePts.length
        );
        pinePts.forEach((pt, idx) => {
          dummy.position.set(pt.x, pt.y, pt.z);
          dummy.rotation.set(0, pt.ry, 0);
          dummy.scale.setScalar(pt.s);
          dummy.updateMatrix();
          pineInst.setMatrixAt(idx, dummy.matrix);
          pineInst.setColorAt(idx, col.setHex(pt.color));
        });
        pineInst.instanceMatrix.needsUpdate = true;
        if (pineInst.instanceColor) pineInst.instanceColor.needsUpdate = true;
        pineInst.computeBoundingSphere();
        group.add(pineInst);
      }

      if (broadPts.length > 0) {
        const broadInst = new THREE.InstancedMesh(
          this.assets.broadleafGeo,
          this.assets.broadleafMat,
          broadPts.length
        );
        const rhodoList = broadPts.filter((p) => p.rhodo);
        broadPts.forEach((pt, idx) => {
          dummy.position.set(pt.x, pt.y, pt.z);
          dummy.rotation.set(0, pt.ry, 0);
          dummy.scale.setScalar(pt.s);
          dummy.updateMatrix();
          broadInst.setMatrixAt(idx, dummy.matrix);
          broadInst.setColorAt(idx, col.setHex(pt.color));
        });
        broadInst.instanceMatrix.needsUpdate = true;
        if (broadInst.instanceColor) broadInst.instanceColor.needsUpdate = true;
        broadInst.computeBoundingSphere();
        group.add(broadInst);

        if (rhodoList.length > 0) {
          const rhodoInst = new THREE.InstancedMesh(
            this.assets.blossomGeo,
            this.assets.blossomMat,
            rhodoList.length
          );
          rhodoList.forEach((pt, idx) => {
            dummy.position.set(pt.x, pt.y, pt.z);
            dummy.rotation.set(0, pt.ry, 0);
            dummy.scale.setScalar(pt.s);
            dummy.updateMatrix();
            rhodoInst.setMatrixAt(idx, dummy.matrix);
          });
          rhodoInst.instanceMatrix.needsUpdate = true;
          rhodoInst.computeBoundingSphere();
          group.add(rhodoInst);
        }
      }

      if (scrubPts.length > 0) {
        const scrubInst = new THREE.InstancedMesh(
          this.assets.scrubGeo,
          this.assets.scrubMat,
          scrubPts.length
        );
        scrubPts.forEach((pt, idx) => {
          dummy.position.set(pt.x, pt.y + 0.65 * pt.s, pt.z);
          dummy.rotation.set(0, pt.ry, 0);
          dummy.scale.set(pt.s * 1.2, pt.s * 0.78, pt.s * 1.2);
          dummy.updateMatrix();
          scrubInst.setMatrixAt(idx, dummy.matrix);
        });
        scrubInst.instanceMatrix.needsUpdate = true;
        scrubInst.computeBoundingSphere();
        group.add(scrubInst);
      }

      if (grassPts.length > 0) {
        const grassInst = new THREE.InstancedMesh(
          this.assets.grassGeo,
          this.assets.grassMat,
          grassPts.length
        );
        grassPts.forEach((pt, idx) => {
          dummy.position.set(pt.x, pt.y + 0.25 * pt.s, pt.z);
          dummy.rotation.set(0, pt.ry, 0);
          dummy.scale.set(pt.s * 1.1, pt.s * 0.6, pt.s * 1.1);
          dummy.updateMatrix();
          grassInst.setMatrixAt(idx, dummy.matrix);
        });
        grassInst.instanceMatrix.needsUpdate = true;
        grassInst.computeBoundingSphere();
        group.add(grassInst);
      }

      if (flowerPts.length > 0) {
        const flowerInst = new THREE.InstancedMesh(
          this.assets.flowerGeo,
          this.assets.flowerMat,
          flowerPts.length
        );
        flowerPts.forEach((pt, idx) => {
          dummy.position.set(pt.x, pt.y + 0.22 * pt.s, pt.z);
          dummy.rotation.set(0, pt.ry, 0);
          dummy.scale.set(pt.s * 1.2, pt.s * 0.72, pt.s * 1.2);
          dummy.updateMatrix();
          flowerInst.setMatrixAt(idx, dummy.matrix);
          flowerInst.setColorAt(idx, col.setHex(pt.color));
        });
        flowerInst.instanceMatrix.needsUpdate = true;
        if (flowerInst.instanceColor) flowerInst.instanceColor.needsUpdate = true;
        flowerInst.computeBoundingSphere();
        group.add(flowerInst);
      }
    }

    // 5. Chunked Hero Landmarks, Clustered Nepali Towns & Distant Valley Settlements
    this.populateLandmarksInChunk(cx, cz, segs, group);

    return { key, cx, cz, group, disposables };
  }

  private populateLandmarksInChunk(
    cx: number,
    cz: number,
    segs: number,
    group: THREE.Group
  ): void {
    const minX = cx * this.chunkSize;
    const maxX = minX + this.chunkSize;
    const minZ = cz * this.chunkSize;
    const maxZ = minZ + this.chunkSize;
    const inChunk = (x: number, z: number) =>
      x >= minX && x < maxX && z >= minZ && z < maxZ;

    const placeOnSeg = (
      segId: SegmentId,
      factory: () => THREE.Object3D,
      s: number,
      lat: number,
      rotOffset: number,
      yOffset = 0.04,
      clampToRoadFloor = false
    ) => {
      const seg = getSegmentData(segId);
      const samp = seg.samples.find((p) => p.s >= s) ?? seg.samples[0];
      const wx = samp.point.x + samp.right.x * lat;
      const wz = samp.point.z + samp.right.z * lat;
      if (!inChunk(wx, wz)) return;
      const obj = factory();
      const terrY = sampleChunkTriangleHeightAt(wx, wz, segs);
      const wy = clampToRoadFloor
        ? Math.max(samp.point.y + yOffset, terrY + 0.02)
        : terrY + yOffset;
      obj.position.set(wx, wy, wz);
      obj.rotation.y = Math.atan2(-samp.tangent.x, -samp.tangent.z) + rotOffset;
      group.add(obj);
    };

    // A. Ridge Road Towns, Temples, Lookout Towers & Hillside Settlement Belt
    // 1) Dandagaun Village Start (s=12..255)
    placeOnSeg('ridge_road', () => createWorkshopBuilding(this.textures, this.career), 12, -10.0, 0, 0.02, true);
    placeOnSeg('ridge_road', () => createOchreFarmhouse(this.textures), 46, 10.8, -Math.PI / 2, 0.25, true);
    placeOnSeg('ridge_road', () => createStoneCottage(this.textures), 67, 16.4, -Math.PI / 2, 0.35);
    placeOnSeg('ridge_road', () => createTwoStoreyMasonryHome(this.textures, true), 74, -11.4, Math.PI / 2, 0.05, true);
    placeOnSeg('ridge_road', () => createTeaShop(this.textures), 102, 9.8, 0, 0.15, true);
    placeOnSeg('ridge_road', () => createOchreFarmhouse(this.textures), 128, -12.2, Math.PI / 2 - 0.18, 0.15);
    placeOnSeg('ridge_road', () => createStoneCottage(this.textures), 146, 12.6, -Math.PI / 2 + 0.15, 0.2);
    placeOnSeg('ridge_road', () => createNepaliPagodaTemple(this.textures, 0), 156, -15.4, Math.PI / 2, 0.1);
    placeOnSeg('ridge_road', () => createChautara(this.textures), 174, -11.4, Math.PI / 2, 0.05);
    placeOnSeg('ridge_road', () => createRoadsidePasal(this.textures, 0), 198, 11.2, -Math.PI / 2, 0.12);
    placeOnSeg('ridge_road', () => createVillageHouse(this.textures, 0), 232, 13.6, -Math.PI / 2, 0.14);
    placeOnSeg('ridge_road', () => createStoneCottage(this.textures), 255, -13.2, Math.PI / 2, 0.16);

    // 1b) Ridge Lower Climb Residences & Shrines (s=310..520)
    placeOnSeg('ridge_road', () => createOchreFarmhouse(this.textures), 315, 13.8, -Math.PI / 2, 0.18);
    placeOnSeg('ridge_road', () => createRoadsidePasal(this.textures, 2), 392, 11.8, -Math.PI / 2, 0.12);
    placeOnSeg('ridge_road', () => createVillageHouse(this.textures, 2), 438, -13.2, Math.PI / 2, 0.15);
    placeOnSeg('ridge_road', () => createStoneCottage(this.textures), 485, 13.4, -Math.PI / 2, 0.16);
    placeOnSeg('ridge_road', () => createChautara(this.textures), 518, -12.0, Math.PI / 2, 0.08);

    // 2) Kafaldanda Mid-Climb Terrace Bazaar & Pagoda Mandir (s=550..740)
    placeOnSeg('ridge_road', () => createRoadsidePasal(this.textures, 1), 560, -11.4, Math.PI / 2, 0.1);
    placeOnSeg('ridge_road', () => createOchreFarmhouse(this.textures), 595, 12.6, -Math.PI / 2, 0.15);
    placeOnSeg('ridge_road', () => createChautara(this.textures), 630, -11.6, Math.PI / 2, 0.08);
    placeOnSeg('ridge_road', () => createNepaliPagodaTemple(this.textures, 1), 648, 15.2, -Math.PI / 2, 0.1);
    placeOnSeg('ridge_road', () => createStoneCottage(this.textures), 665, 13.0, -Math.PI / 2, 0.2);
    placeOnSeg('ridge_road', () => createTwoStoreyMasonryHome(this.textures, false), 705, -12.8, Math.PI / 2, 0.12);
    placeOnSeg('ridge_road', () => createVillageHouse(this.textures, 1), 745, 13.4, -Math.PI / 2, 0.14);

    // 2b) Upper Pine Ridge Houses (s=820..1120)
    placeOnSeg('ridge_road', () => createStoneCottage(this.textures), 835, -13.2, Math.PI / 2, 0.15);
    placeOnSeg('ridge_road', () => createRoadsidePasal(this.textures, 0), 915, 12.2, -Math.PI / 2, 0.1);
    placeOnSeg('ridge_road', () => createOchreFarmhouse(this.textures), 1045, 13.5, -Math.PI / 2, 0.15);
    placeOnSeg('ridge_road', () => createVillageHouse(this.textures, 3), 1105, -13.0, Math.PI / 2, 0.12);

    // 3) Ridge Crest Summit Pass Temple Complex (s=1160..1245)
    placeOnSeg('ridge_road', () => createNepaliStupaChorten(0), 1175, -12.4, Math.PI / 2, 0.1);
    placeOnSeg('ridge_road', () => createNepaliPagodaTemple(this.textures, 0), 1196, 15.5, -Math.PI / 2, 0.1);
    placeOnSeg('ridge_road', () => createChautara(this.textures), 1210, 12.6, -Math.PI / 2, 0.1);
    placeOnSeg('ridge_road', () => createRoadsidePasal(this.textures, 2), 1235, -11.4, Math.PI / 2, 0.1);

    // 4) Lower Hairpin Overlook Hamlet (s=1330..1920)
    placeOnSeg('ridge_road', () => createStoneCottage(this.textures), 1345, -13.2, Math.PI / 2, 0.14);
    placeOnSeg('ridge_road', () => createOchreFarmhouse(this.textures), 1410, 13.6, -Math.PI / 2, 0.14);
    placeOnSeg('ridge_road', () => createChautara(this.textures), 1470, 12.6, -Math.PI / 2, 0.1);
    placeOnSeg('ridge_road', () => createRoadsidePasal(this.textures, 2), 1495, 11.6, -Math.PI / 2, 0.1);
    placeOnSeg('ridge_road', () => createVillageHouse(this.textures, 0), 1645, 13.4, -Math.PI / 2, 0.14);
    placeOnSeg('ridge_road', () => createTwoStoreyMasonryHome(this.textures, false), 1735, -12.6, Math.PI / 2, 0.15);
    placeOnSeg('ridge_road', () => createOchreFarmhouse(this.textures), 1772, 12.6, -Math.PI / 2, 0.18);
    placeOnSeg('ridge_road', () => createNepaliPagodaTemple(this.textures, 1), 1796, -15.6, Math.PI / 2, 0.12);
    placeOnSeg('ridge_road', () => createStoneCottage(this.textures), 1815, 13.4, -Math.PI / 2, 0.2);
    placeOnSeg('ridge_road', () => createRoadsidePasal(this.textures, 0), 1858, -11.4, Math.PI / 2, 0.12);
    placeOnSeg('ridge_road', () => createOchreFarmhouse(this.textures), 1898, 13.8, -Math.PI / 2, 0.15);

    // 4b) Gorge Approach Cottages (s=2010..2520)
    placeOnSeg('ridge_road', () => createVillageHouse(this.textures, 2), 2030, -13.2, Math.PI / 2, 0.14);
    placeOnSeg('ridge_road', () => createRoadsidePasal(this.textures, 1), 2140, 12.0, -Math.PI / 2, 0.12);
    placeOnSeg('ridge_road', () => createStoneCottage(this.textures), 2260, -13.4, Math.PI / 2, 0.14);
    placeOnSeg('ridge_road', () => createOchreFarmhouse(this.textures), 2485, -13.2, Math.PI / 2, 0.12);

    // 5) Pulbazaar Riverfront Bridge Town & Pagoda Temple (s=2600..2855 & s=3165..3450)
    placeOnSeg('ridge_road', () => createChautara(this.textures), 2610, -11.8, Math.PI / 2, 0.08);
    placeOnSeg('ridge_road', () => createOchreFarmhouse(this.textures), 2645, 12.8, -Math.PI / 2, 0.12);
    placeOnSeg('ridge_road', () => createRoadsidePasal(this.textures, 1), 2685, -11.4, Math.PI / 2, 0.1);
    placeOnSeg('ridge_road', () => createNepaliPagodaTemple(this.textures, 0), 2708, -15.4, Math.PI / 2, 0.1);
    placeOnSeg('ridge_road', () => createTwoStoreyMasonryHome(this.textures, true), 2730, 12.4, -Math.PI / 2, 0.1);
    placeOnSeg('ridge_road', () => createTeaShop(this.textures), 2775, -11.2, Math.PI, 0.1);
    placeOnSeg('ridge_road', () => createStoneCottage(this.textures), 2820, 12.8, -Math.PI / 2, 0.15);

    placeOnSeg('ridge_road', () => createNepaliStupaChorten(1), 3175, -12.0, Math.PI / 2, 0.08);
    placeOnSeg('ridge_road', () => createRoadsidePasal(this.textures, 2), 3220, 11.4, -Math.PI / 2, 0.08);
    placeOnSeg('ridge_road', () => createTwoStoreyMasonryHome(this.textures, false), 3265, -12.6, Math.PI / 2, 0.1);
    placeOnSeg('ridge_road', () => createOchreFarmhouse(this.textures), 3315, 12.8, -Math.PI / 2, 0.1);
    placeOnSeg('ridge_road', () => createStoneCottage(this.textures), 3365, -12.4, Math.PI / 2, 0.1);
    placeOnSeg('ridge_road', () => createTeaShop(this.textures), 3415, 10.8, 0, 0.1);

    // Signature red-blossomed spreading landmark tree at (-1020, 876) inside Ridge Road hairpin!
    if (inChunk(-1020, 876)) {
      const hpTree = createTree('hairpin_flowering');
      hpTree.position.set(-1020, sampleChunkTriangleHeightAt(-1020, 876, segs) - 0.18, 876);
      hpTree.scale.setScalar(1.24);
      group.add(hpTree);
    }

    // Distant hillside village clusters & scenic towers perched on opposite gorge terraces & valley spurs
    const distantClusters = [
      { x: 375, z: 610, rot: -1.1, seed: 0 },
      { x: 435, z: 685, rot: -1.3, seed: 2 },
      { x: -120, z: 520, rot: 0.4, seed: 1 },
      { x: -460, z: 750, rot: 0.8, seed: 3 },
      { x: -640, z: 1290, rot: -0.5, seed: 0 },
      { x: -140, z: 1380, rot: 0.3, seed: 2 },
      { x: 485, z: 960, rot: -1.6, seed: 1 },
      { x: 640, z: 860, rot: -1.1, seed: 3 },
      { x: 1320, z: 420, rot: 0.7, seed: 0 },
      { x: 1620, z: -120, rot: -0.9, seed: 2 },
      { x: 2040, z: -480, rot: 0.5, seed: 1 },
      { x: 520, z: -980, rot: 1.2, seed: 3 },
      { x: -1620, z: 760, rot: 0.2, seed: 0 },
      { x: -1880, z: 1260, rot: -0.6, seed: 2 },
      { x: -840, z: 930, rot: -0.7, seed: 1 },
      { x: -720, z: 740, rot: 0.4, seed: 3 },
      { x: -2060, z: 960, rot: -0.5, seed: 1 },
      { x: -1950, z: 1180, rot: 0.8, seed: 3 },
      { x: -1480, z: 1120, rot: -0.3, seed: 2 },
      { x: -1150, z: 620, rot: 0.9, seed: 0 },
      { x: -320, z: 940, rot: -0.8, seed: 1 },
      { x: 180, z: 1120, rot: 0.4, seed: 2 },
      { x: 960, z: 1150, rot: -1.2, seed: 0 },
      { x: 1120, z: 240, rot: 0.6, seed: 3 },
      { x: 1450, z: -640, rot: -0.4, seed: 1 },
    ];
    for (const dc of distantClusters) {
      if (!inChunk(dc.x, dc.z)) continue;
      const obj = createDistantVillageCluster(dc.seed);
      obj.position.set(dc.x, sampleChunkTriangleHeightAt(dc.x, dc.z, segs) + 0.1, dc.z);
      obj.rotation.y = dc.rot;
      group.add(obj);
    }
    const soloDistant = [
      { x: 480, z: 580, rot: -0.9, v: 3 },
      { x: -75, z: 545, rot: 0.6, v: 1 },
      { x: -820, z: 1240, rot: 0.2, v: 0 },
      { x: 920, z: 820, rot: -0.8, v: 2 },
      { x: -1990, z: 995, rot: 0.5, v: 0 },
      { x: -1760, z: 890, rot: -0.4, v: 2 },
    ];
    for (const dh of soloDistant) {
      if (!inChunk(dh.x, dh.z)) continue;
      const obj = createDistantHouse(dh.v);
      obj.position.set(dh.x, sampleChunkTriangleHeightAt(dh.x, dh.z, segs) + 0.1, dh.z);
      obj.rotation.y = dh.rot;
      group.add(obj);
    }

    // Hilltop Pagoda Shrines overlooking valleys and opposite gorge slopes
    const hilltopLandmarks: { x: number; z: number; rot: number; v: number }[] = [
      { x: -1690, z: 980, rot: -0.4, v: 0 },
      { x: -580, z: 980, rot: -0.6, v: 1 },
      { x: 840, z: 680, rot: 0.4, v: 0 },
      { x: 1780, z: -420, rot: 0.3, v: 1 },
    ];
    for (const hl of hilltopLandmarks) {
      if (!inChunk(hl.x, hl.z)) continue;
      const obj = createNepaliPagodaTemple(this.textures, hl.v);
      obj.position.set(hl.x, sampleChunkTriangleHeightAt(hl.x, hl.z, segs) + 0.08, hl.z);
      obj.rotation.y = hl.rot;
      group.add(obj);
    }

    // B. Pakhobari & Eastern Monsoon Ridge Towns (After the Rain)
    const rain = getSegmentData('after_the_rain');
    placeOnSeg('after_the_rain', () => createNepaliStupaChorten(0), 22, 11.4, -Math.PI / 2, 0.08);
    placeOnSeg('after_the_rain', () => createVillageHouse(this.textures, 1), 36, -10.8, Math.PI / 2, 0.08);
    placeOnSeg('after_the_rain', () => createRoadsidePasal(this.textures, 0), 75, 11.2, -Math.PI / 2, 0.08);
    placeOnSeg('after_the_rain', () => createChautara(this.textures), 125, -11.4, Math.PI / 2, 0.06);
    placeOnSeg('after_the_rain', () => createOchreFarmhouse(this.textures), 245, 13.0, -Math.PI / 2, 0.12);
    placeOnSeg('after_the_rain', () => createStoneCottage(this.textures), 445, 12.6, -Math.PI / 2, 0.12);

    const rainVillageSpots = [
      { s: rain.totalLength * 0.28, lat: -12.0, rot: Math.PI / 2, v: 2 },
      { s: rain.totalLength * 0.35, lat: 12.6, rot: -Math.PI / 2, v: 1 },
      { s: rain.totalLength * 0.38, lat: 18.2, rot: -Math.PI / 2 + 0.15, v: 3 },
      { s: rain.totalLength * 0.42, lat: -13.0, rot: Math.PI / 2, v: 1 },
      { s: rain.totalLength * 0.46, lat: 13.5, rot: -Math.PI / 2, v: 0 },
      { s: rain.totalLength * 0.50, lat: -12.4, rot: Math.PI / 2 - 0.12, v: 2 },
      { s: rain.totalLength * 0.54, lat: 12.8, rot: -Math.PI / 2, v: 3 },
      { s: rain.totalLength * 0.68, lat: -12.6, rot: Math.PI / 2, v: 0 },
      { s: rain.totalLength * 0.75, lat: 12.4, rot: -Math.PI / 2, v: 2 },
      { s: rain.totalLength * 0.84, lat: -12.4, rot: Math.PI / 2, v: 0 },
      { s: rain.totalLength * 0.89, lat: 12.2, rot: -Math.PI / 2, v: 1 },
      { s: rain.totalLength * 0.94, lat: 11.4, rot: -Math.PI / 2, v: 3 },
      { s: rain.totalLength * 0.97, lat: -11.6, rot: Math.PI / 2, v: 2 },
    ];
    for (const rv of rainVillageSpots) {
      placeOnSeg('after_the_rain', () => createVillageHouse(this.textures, rv.v), rv.s, rv.lat, rv.rot, 0.08);
    }
    placeOnSeg('after_the_rain', () => createTeaShop(this.textures), rain.totalLength * 0.40, 11.6, 0, 0.1);
    placeOnSeg('after_the_rain', () => createNepaliPagodaTemple(this.textures, 0), rain.totalLength * 0.43, -15.8, Math.PI / 2, 0.1);
    placeOnSeg('after_the_rain', () => createChautara(this.textures), rain.totalLength * 0.44, -11.8, Math.PI / 2, 0.06);
    placeOnSeg('after_the_rain', () => createRoadsidePasal(this.textures, 2), rain.totalLength * 0.48, 11.4, -Math.PI / 2, 0.08);
    placeOnSeg('after_the_rain', () => createNepaliStupaChorten(1), rain.totalLength * 0.91, -12.0, Math.PI / 2, 0.08);

    // C. Hawakhola & Mustang Valley Towns & Monasteries (Wind Valley)
    const wind = getSegmentData('wind_valley');
    const mustangSpots = [
      { s: 18, lat: -11.6, rot: Math.PI / 2, v: 0 },
      { s: 44, lat: 11.2, rot: -Math.PI / 2, v: 1 },
      { s: 68, lat: -11.8, rot: Math.PI / 2, v: 2 },
      { s: 94, lat: 11.6, rot: -Math.PI / 2, v: 0 },
      { s: 122, lat: -12.2, rot: Math.PI / 2, v: 1 },
      { s: 152, lat: 12.4, rot: -Math.PI / 2, v: 2 },
      { s: 420, lat: -12.6, rot: Math.PI / 2, v: 0 },
      { s: 780, lat: 12.6, rot: -Math.PI / 2, v: 1 },
      { s: 1135, lat: 12.2, rot: -Math.PI / 2, v: 0 },
      { s: 1190, lat: 13.0, rot: -Math.PI / 2, v: 1 },
      { s: 1540, lat: -12.6, rot: Math.PI / 2, v: 2 },
      { s: 1860, lat: 12.4, rot: -Math.PI / 2, v: 0 },
      { s: wind.totalLength - 220, lat: -11.8, rot: Math.PI / 2, v: 2 },
      { s: wind.totalLength - 165, lat: 11.6, rot: -Math.PI / 2, v: 0 },
      { s: wind.totalLength - 115, lat: -11.4, rot: Math.PI / 2, v: 1 },
      { s: wind.totalLength - 65, lat: 11.4, rot: -Math.PI / 2, v: 2 },
      { s: wind.totalLength - 35, lat: -11.0, rot: Math.PI / 2, v: 0 },
    ];
    for (const ms of mustangSpots) {
      placeOnSeg('wind_valley', () => createMustangHouse(ms.v), ms.s, ms.lat, ms.rot, 0.06);
    }
    placeOnSeg('wind_valley', () => createNepaliPagodaTemple(this.textures, 1), 158, -15.6, Math.PI / 2, 0.08);
    placeOnSeg('wind_valley', () => createNepaliStupaChorten(0), 178, -12.2, Math.PI / 2, 0.06);
    placeOnSeg('wind_valley', () => createNepaliStupaChorten(1), 1160, -12.4, Math.PI / 2, 0.06);
    placeOnSeg('wind_valley', () => createNepaliPagodaTemple(this.textures, 0), 1175, 15.6, -Math.PI / 2, 0.08);
    placeOnSeg('wind_valley', () => createRoadsidePasal(this.textures, 0), 1215, -11.4, Math.PI / 2, 0.08);
    placeOnSeg('wind_valley', () => createNepaliStupaChorten(0), wind.totalLength - 90, 12.2, -Math.PI / 2, 0.06);

    // D. Connector Transfer Roads: Scenic Nepali Roadside Hamlets, Temples & Mountain Pass Chorten
    const connSouth = getSegmentData('connector_south');
    placeOnSeg('connector_south', () => createRoadsidePasal(this.textures, 1), connSouth.totalLength * 0.25, -11.4, Math.PI / 2, 0.1);
    placeOnSeg('connector_south', () => createStoneCottage(this.textures), connSouth.totalLength * 0.28, 12.4, -Math.PI / 2, 0.12);
    placeOnSeg('connector_south', () => createNepaliPagodaTemple(this.textures, 0), connSouth.totalLength * 0.49, 15.6, -Math.PI / 2, 0.1);
    placeOnSeg('connector_south', () => createChautara(this.textures), connSouth.totalLength * 0.52, -11.8, Math.PI / 2, 0.06);
    placeOnSeg('connector_south', () => createOchreFarmhouse(this.textures), connSouth.totalLength * 0.55, 12.6, -Math.PI / 2, 0.12);
    placeOnSeg('connector_south', () => createRoadsidePasal(this.textures, 2), connSouth.totalLength * 0.78, -11.4, Math.PI / 2, 0.1);
    placeOnSeg('connector_south', () => createTwoStoreyMasonryHome(this.textures, false), connSouth.totalLength * 0.81, 12.4, -Math.PI / 2, 0.12);

    const connNorth = getSegmentData('connector_north');
    placeOnSeg('connector_north', () => createMustangHouse(1), connNorth.totalLength * 0.22, -12.0, Math.PI / 2, 0.08);
    placeOnSeg('connector_north', () => createNepaliStupaChorten(0), connNorth.totalLength * 0.48, -12.2, Math.PI / 2, 0.08);
    placeOnSeg('connector_north', () => createRoadsidePasal(this.textures, 0), connNorth.totalLength * 0.51, 11.4, -Math.PI / 2, 0.1);
    placeOnSeg('connector_north', () => createNepaliPagodaTemple(this.textures, 1), connNorth.totalLength * 0.64, 15.4, -Math.PI / 2, 0.1);
    placeOnSeg('connector_north', () => createStoneCottage(this.textures), connNorth.totalLength * 0.78, -12.0, Math.PI / 2, 0.12);
    placeOnSeg('connector_north', () => createChautara(this.textures), connNorth.totalLength * 0.81, 12.2, -Math.PI / 2, 0.08);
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
