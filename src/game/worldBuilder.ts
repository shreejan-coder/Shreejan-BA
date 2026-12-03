import * as THREE from 'three';
import { ChunkManager } from './ChunkManager';
import {
  type AnimatedNepalFlagRig,
  createLocationBoard,
  createNepalFlagRig,
  createPrayerFlags,
  createRallyStartGantry,
  createSteelBridge,
  createTransmissionTower,
  createVillageGate,
} from './models';
import {
  evaluateMacroMeshVertexY,
  MACRO_DEPTH,
  MACRO_SEGS_X,
  MACRO_SEGS_Z,
  MACRO_WIDTH,
} from './roadAudit';
import {
  getRegionalWeights,
  getRiverSpinePoints,
  getRoadSurfaceY,
  sampleRiverDistance,
  smoothNoise,
  terrainHeightAt,
} from './terrainHeight';
import type { ProceduralTextureSet } from './textures';
import {
  getAllSegments,
  getSampleAtS,
  getSegmentData,
  STAGE_EVENT_IDS,
} from './tracks';
import type { CareerState, EventId, TrackData, TrackSample } from './types';

export interface BuiltWorld {
  root: THREE.Group;
  chunkManager: ChunkManager;
  terrainColliderHeightAt: (x: number, z: number) => number;
  setActiveStageGates: (eventId: EventId | null) => void;
  updateAnimatedProps: (elapsedSec: number) => void;
  dispose: () => void;
}

function placeOnSample(
  obj: THREE.Object3D,
  sample: TrackSample,
  lateralOffset = 0,
  yOffset = 0
): void {
  obj.position.set(
    sample.point.x + sample.right.x * lateralOffset,
    sample.point.y + yOffset,
    sample.point.z + sample.right.z * lateralOffset
  );
  obj.rotation.y = Math.atan2(-sample.tangent.x, -sample.tangent.z);
}

export function buildHighlandsWorld(
  textures: ProceduralTextureSet,
  career: CareerState,
  isSoftwareGl: boolean
): BuiltWorld {
  const root = new THREE.Group();
  const disposables: { dispose: () => void }[] = [];

  const chunkManager = new ChunkManager(textures, career, isSoftwareGl);
  root.add(chunkManager.root);

  const allSegments = getAllSegments();

  // 1. Continuous Road Ribbons & Gravel/Mud Shoulders across all 5 connected segments (5 draw calls total!)
  const roadMaterials: Record<
    'dry_pavement' | 'wet_pavement' | 'gravel' | 'mustang_gravel' | 'bridge',
    THREE.MeshStandardMaterial
  > = {
    dry_pavement: new THREE.MeshStandardMaterial({
      map: textures.dryPavement,
      color: 0xffffff,
      roughness: 0.78,
      metalness: 0.04,
    }),
    wet_pavement: new THREE.MeshStandardMaterial({
      map: textures.wetPavement,
      color: 0xffffff,
      roughness: 0.17,
      metalness: 0.18,
    }),
    gravel: new THREE.MeshStandardMaterial({
      map: textures.gravelRoad,
      color: 0xffffff,
      roughness: 0.94,
      metalness: 0.0,
    }),
    mustang_gravel: new THREE.MeshStandardMaterial({
      map: textures.gravelRoad,
      color: 0xebd9be,
      roughness: 0.94,
      metalness: 0.0,
    }),
    bridge: new THREE.MeshStandardMaterial({
      map: textures.bridgeDeck,
      color: 0xffffff,
      roughness: 0.64,
      metalness: 0.25,
    }),
  };
  Object.values(roadMaterials).forEach((m) => disposables.push(m));

  const roadBuckets: Record<
    keyof typeof roadMaterials,
    { seg: TrackData; i: number }[]
  > = {
    dry_pavement: [],
    wet_pavement: [],
    gravel: [],
    mustang_gravel: [],
    bridge: [],
  };

  const shoulderPos: number[] = [];
  const shoulderUv: number[] = [];
  const shoulderIdx: number[] = [];
  let shV = 0;

  for (const seg of allSegments) {
    const samples = seg.samples;
    for (let i = 0; i < samples.length - 1; i++) {
      const a = samples[i];
      const b = samples[i + 1];
      const surf = a.surface;
      if (surf === 'dry_pavement') roadBuckets.dry_pavement.push({ seg, i });
      else if (surf === 'wet_pavement') roadBuckets.wet_pavement.push({ seg, i });
      else if (surf === 'bridge') roadBuckets.bridge.push({ seg, i });
      else if (seg.theme === 'mustang_valley')
        roadBuckets.mustang_gravel.push({ seg, i });
      else roadBuckets.gravel.push({ seg, i });

      if (a.surface === 'bridge' && b.surface === 'bridge') continue;

      const shWidth = 2.25;
      const ha = a.width * 0.5;
      const hb = b.width * 0.5;
      const va = a.s / 12;
      const vb = b.s / 12;

      for (const side of [-1, 1]) {
        const inA = ha * side;
        const outA = (ha + shWidth) * side;
        const skirtA = (ha + shWidth + 0.55) * side;
        const inB = hb * side;
        const outB = (hb + shWidth) * side;
        const skirtB = (hb + shWidth + 0.55) * side;

        const edgeYa = getRoadSurfaceY(a, inA);
        const edgeYb = getRoadSurfaceY(b, inB);

        // Top gravel shoulder sloping gently out from road edge
        shoulderPos.push(
          a.point.x + a.right.x * inA,
          edgeYa + 0.005,
          a.point.z + a.right.z * inA,

          a.point.x + a.right.x * outA,
          edgeYa - 0.14,
          a.point.z + a.right.z * outA,

          b.point.x + b.right.x * inB,
          edgeYb + 0.005,
          b.point.z + b.right.z * inB,

          b.point.x + b.right.x * outB,
          edgeYb - 0.14,
          b.point.z + b.right.z * outB
        );
        shoulderUv.push(0, va, 0.78, va, 0, vb, 0.78, vb);

        if (side === 1) {
          shoulderIdx.push(shV, shV + 1, shV + 2, shV + 1, shV + 3, shV + 2);
        } else {
          shoulderIdx.push(shV, shV + 2, shV + 1, shV + 1, shV + 2, shV + 3);
        }
        shV += 4;

        // Downward roadbed skirt anchoring shoulder cleanly into carved terrain so edges never float
        shoulderPos.push(
          a.point.x + a.right.x * outA,
          edgeYa - 0.14,
          a.point.z + a.right.z * outA,

          a.point.x + a.right.x * skirtA,
          edgeYa - 0.65,
          a.point.z + a.right.z * skirtA,

          b.point.x + b.right.x * outB,
          edgeYb - 0.14,
          b.point.z + b.right.z * outB,

          b.point.x + b.right.x * skirtB,
          edgeYb - 0.65,
          b.point.z + b.right.z * skirtB
        );
        shoulderUv.push(0.78, va, 1, va, 0.78, vb, 1, vb);

        if (side === 1) {
          shoulderIdx.push(shV, shV + 1, shV + 2, shV + 1, shV + 3, shV + 2);
        } else {
          shoulderIdx.push(shV, shV + 2, shV + 1, shV + 1, shV + 2, shV + 3);
        }
        shV += 4;
      }
    }
  }

  (Object.keys(roadBuckets) as (keyof typeof roadBuckets)[]).forEach((key) => {
    const list = roadBuckets[key];
    if (list.length === 0) return;

    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    let vCursor = 0;

    for (const item of list) {
      const a = item.seg.samples[item.i];
      const b = item.seg.samples[item.i + 1];
      const ha = a.width * 0.5;
      const hb = b.width * 0.5;
      const yLa = getRoadSurfaceY(a, -ha);
      const yRa = getRoadSurfaceY(a, ha);
      const yLb = getRoadSurfaceY(b, -hb);
      const yRb = getRoadSurfaceY(b, hb);

      positions.push(
        a.point.x - a.right.x * ha,
        yLa + 0.025,
        a.point.z - a.right.z * ha,

        a.point.x + a.right.x * ha,
        yRa + 0.025,
        a.point.z + a.right.z * ha,

        b.point.x - b.right.x * hb,
        yLb + 0.025,
        b.point.z - b.right.z * hb,

        b.point.x + b.right.x * hb,
        yRb + 0.025,
        b.point.z + b.right.z * hb
      );
      const va = a.s / 14;
      const vb = b.s / 14;
      uvs.push(0, va, 1, va, 0, vb, 1, vb);

      indices.push(
        vCursor,
        vCursor + 1,
        vCursor + 2,
        vCursor + 1,
        vCursor + 3,
        vCursor + 2
      );
      vCursor += 4;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    disposables.push(geo);

    const mesh = new THREE.Mesh(geo, roadMaterials[key]);
    mesh.receiveShadow = true;
    root.add(mesh);
  });

  if (shoulderPos.length > 0) {
    const shMat = new THREE.MeshStandardMaterial({
      map: textures.gravelRoad,
      color: 0xc5ae89,
      roughness: 0.95,
    });
    const shGeo = new THREE.BufferGeometry();
    shGeo.setAttribute('position', new THREE.Float32BufferAttribute(shoulderPos, 3));
    shGeo.setAttribute('uv', new THREE.Float32BufferAttribute(shoulderUv, 2));
    shGeo.setIndex(shoulderIdx);
    shGeo.computeVertexNormals();
    disposables.push(shMat, shGeo);

    const shMesh = new THREE.Mesh(shGeo, shMat);
    shMesh.receiveShadow = true;
    root.add(shMesh);
  }

  // 2. Coarse Distant Macro Landscape Skirt (covers full 6 km x 4 km beneath streamed 250m chunks, audited strictly below all roads/river)
  {
    const macroGeo = new THREE.PlaneGeometry(
      MACRO_WIDTH,
      MACRO_DEPTH,
      MACRO_SEGS_X,
      MACRO_SEGS_Z
    );
    macroGeo.rotateX(-Math.PI / 2);
    const pos = macroGeo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const uvs = new Float32Array(pos.count * 2);
    const c = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const wx = pos.getX(i);
      const wz = pos.getZ(i);
      uvs[i * 2] = wx / 22;
      uvs[i * 2 + 1] = wz / 22;

      const riv = sampleRiverDistance(wx, wz);
      const hy = evaluateMacroMeshVertexY(wx, wz);
      pos.setY(i, hy);

      const reg = getRegionalWeights(wx, wz);
      const n = smoothNoise(wx * 0.012, wz * 0.012);

      if (riv.dist < riv.halfWidth + 28) c.setHex(0x847b6e);
      else if (reg.mustang > 0.55) c.setHex(n > 0.45 ? 0xc7925e : 0xae7949);
      else if (reg.rain > 0.5) c.setHex(n > 0.5 ? 0x3b7133 : 0x4d843c);
      else c.setHex(n > 0.58 ? 0xd4a428 : 0x588a32);

      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }

    macroGeo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    macroGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    macroGeo.computeVertexNormals();
    const macroMat = new THREE.MeshStandardMaterial({
      map: textures.terrainGround,
      vertexColors: true,
      roughness: 0.95,
      flatShading: false,
    });
    disposables.push(macroGeo, macroMat);

    const macroMesh = new THREE.Mesh(macroGeo, macroMat);
    root.add(macroMesh);
  }

  // 3. Continuous Blue-Green River Gorge + Braided Mustang River Channels (environment.png & map.png)
  {
    const riverMat = new THREE.MeshStandardMaterial({
      map: textures.riverWater,
      color: 0xffffff,
      roughness: 0.16,
      metalness: 0.28,
    });
    const spine = getRiverSpinePoints();
    const rPos: number[] = [];
    const rUv: number[] = [];
    const rIdx: number[] = [];
    let rv = 0;

    // Main river ribbon
    for (let i = 0; i < spine.length - 1; i++) {
      const a = spine[i];
      const b = spine[i + 1];
      const tx = b.x - a.x;
      const tz = b.z - a.z;
      const len = Math.hypot(tx, tz) || 1;
      const rx = -tz / len;
      const rz = tx / len;
      const hwA = a.isBraided ? 18 : a.halfWidth * 0.72;
      const hwB = b.isBraided ? 18 : b.halfWidth * 0.72;
      const v0 = i * 0.85;
      const v1 = (i + 1) * 0.85;

      rPos.push(
        a.x - rx * hwA,
        a.y,
        a.z - rz * hwA,
        a.x + rx * hwA,
        a.y,
        a.z + rz * hwA,
        b.x - rx * hwB,
        b.y,
        b.z - rz * hwB,
        b.x + rx * hwB,
        b.y,
        b.z + rz * hwB
      );
      rUv.push(0, v0, 1, v0, 0, v1, 1, v1);
      rIdx.push(rv, rv + 1, rv + 2, rv + 1, rv + 3, rv + 2);
      rv += 4;

      // Secondary braided river stream in Wind Valley
      if (a.isBraided && b.isBraided) {
        const shiftA = Math.sin(i * 0.55) * 42 + 24;
        const shiftB = Math.sin((i + 1) * 0.55) * 42 + 24;
        const bw = 11;
        rPos.push(
          a.x + rx * (shiftA - bw),
          a.y + 0.08,
          a.z + rz * (shiftA - bw),
          a.x + rx * (shiftA + bw),
          a.y + 0.08,
          a.z + rz * (shiftA + bw),
          b.x + rx * (shiftB - bw),
          b.y + 0.08,
          b.z + rz * (shiftB - bw),
          b.x + rx * (shiftB + bw),
          b.y + 0.08,
          b.z + rz * (shiftB + bw)
        );
        rUv.push(0, v0, 1, v0, 0, v1, 1, v1);
        rIdx.push(rv, rv + 1, rv + 2, rv + 1, rv + 3, rv + 2);
        rv += 4;
      }
    }

    const rGeo = new THREE.BufferGeometry();
    rGeo.setAttribute('position', new THREE.Float32BufferAttribute(rPos, 3));
    rGeo.setAttribute('uv', new THREE.Float32BufferAttribute(rUv, 2));
    rGeo.setIndex(rIdx);
    rGeo.computeVertexNormals();
    disposables.push(riverMat, rGeo);
    const riverMesh = new THREE.Mesh(rGeo, riverMat);
    root.add(riverMesh);
  }

  // 4. Steel Truss Gorge Bridge, Village Entry Gates, Location Boards, Start Gantries, Animated Nepal Flags & High-Voltage Grid
  const animatedFlags: AnimatedNepalFlagRig[] = [];
  {
    const ridge = getSegmentData('ridge_road');
    if (ridge.bridgeRange) {
      const { startS, endS } = ridge.bridgeRange;
      const midS = (startS + endS) * 0.5;
      const midSample = getSampleAtS(ridge, midS);
      const bridgeLen = endS - startS + 6;
      const bridge = createSteelBridge(bridgeLen, midSample.width, textures);
      placeOnSample(bridge, midSample, 0, -0.02);
      root.add(bridge);
    }

    // Prayer flags across village gates, passes, bridge approach, and settlements
    const addPrayerSpan = (seg: TrackData, s: number, span: number) => {
      const flags = createPrayerFlags(span);
      placeOnSample(flags, getSampleAtS(seg, s));
      root.add(flags);
    };

    addPrayerSpan(ridge, 610, 12);
    addPrayerSpan(ridge, ridge.totalLength * 0.39, 13);
    addPrayerSpan(ridge, 2690, 12);

    const rain = getSegmentData('after_the_rain');
    addPrayerSpan(rain, 95, 12);
    addPrayerSpan(rain, rain.totalLength * 0.45, 12);
    addPrayerSpan(rain, rain.totalLength - 180, 12);

    const wind = getSegmentData('wind_valley');
    addPrayerSpan(wind, 85, 14);
    addPrayerSpan(wind, 1180, 14);
    addPrayerSpan(wind, wind.totalLength - 110, 13);

    const connNorth = getSegmentData('connector_north');
    addPrayerSpan(connNorth, connNorth.totalLength * 0.48, 12);

    // Lighter tubular Rally Start Gantries (visually distinct from Dandagaun masonry village gate)
    const ridgeGantry = createRallyStartGantry(textures, ridge.samples[0].width);
    placeOnSample(ridgeGantry, getSampleAtS(ridge, 22), 0, -0.05);
    root.add(ridgeGantry);

    const rainGantry = createRallyStartGantry(textures, rain.samples[0].width);
    placeOnSample(rainGantry, getSampleAtS(rain, 14), 0, -0.05);
    root.add(rainGantry);

    const windGantry = createRallyStartGantry(textures, wind.samples[0].width);
    placeOnSample(windGantry, getSampleAtS(wind, 14), 0, -0.05);
    root.add(windGantry);

    // Readable Village Location Boards angled slightly toward oncoming drivers
    const placeBoard = (seg: TrackData, s: number, lat: number, tex: THREE.CanvasTexture) => {
      const samp = getSampleAtS(seg, s);
      const board = createLocationBoard(tex);
      placeOnSample(board, samp, lat, 0);
      board.rotation.y += lat > 0 ? -0.32 : 0.32;
      root.add(board);
    };
    placeBoard(ridge, 38, 6.1, textures.dandagaunBoard);
    placeBoard(rain, 26, 5.9, textures.pakhobariBoard);
    placeBoard(rain, 535, 6.0, textures.pakhobariBoard);
    placeBoard(wind, 28, 6.4, textures.hawakholaBoard);

    // Dandagaun Masonry Village Entry Gate (comfortable 10.6m clear width & 5.45m headroom)
    const dandagaunGate = createVillageGate(textures, 8.4);
    placeOnSample(dandagaunGate, getSampleAtS(ridge, 54), 0, -0.08);
    root.add(dandagaunGate);

    // Authentic Animated Nepal National Flags at Workshop, Dandagaun Gate, Pulbazaar Bridge Town & Pakhobari
    const addNepalFlagAt = (seg: TrackData, s: number, lat: number, h: number, scale: number, rotOff: number) => {
      const rig = createNepalFlagRig(textures, h, scale);
      placeOnSample(rig.group, getSampleAtS(seg, s), lat, -0.05);
      rig.group.rotation.y += rotOff;
      root.add(rig.group);
      animatedFlags.push(rig);
    };
    addNepalFlagAt(ridge, 28, -7.2, 6.2, 1.05, -0.32);
    addNepalFlagAt(ridge, 54, -7.1, 6.8, 1.0, -0.45);
    addNepalFlagAt(ridge, 2720, 6.9, 6.4, 1.0, 0.35);
    addNepalFlagAt(rain, rain.totalLength * 0.44, -6.8, 6.2, 0.95, -0.3);
    addNepalFlagAt(wind, wind.totalLength - 48, 7.2, 6.2, 0.95, 0.3);

    // Two Tall Galvanized Lattice Transmission Towers on opposite gorge ridges with high-voltage span wires
    const towerPositions = [
      { x: -460, z: 390, h: 42 },
      { x: 390, z: 620, h: 40 },
    ];
    const towers: { pos: THREE.Vector3; h: number; yaw: number }[] = [];
    const wireYaw = Math.atan2(390 - -460, 620 - 390) + Math.PI * 0.5;
    for (const tp of towerPositions) {
      const ty = terrainHeightAt(tp.x, tp.z) - 0.6;
      const tower = createTransmissionTower(tp.h);
      tower.position.set(tp.x, ty, tp.z);
      tower.rotation.y = wireYaw;
      root.add(tower);
      towers.push({ pos: new THREE.Vector3(tp.x, ty, tp.z), h: tp.h, yaw: wireYaw });
    }

    // Catenary high-voltage span conductors between transmission towers across the gorge
    const hvPoints: number[] = [];
    const tA = towers[0];
    const tB = towers[1];
    const armDefs = [
      { yFrac: 0.74, span: 6.2 },
      { yFrac: 0.89, span: 4.6 },
    ];
    const rightVec = new THREE.Vector3(Math.cos(wireYaw), 0, -Math.sin(wireYaw));
    for (const arm of armDefs) {
      for (const side of [-1, 1]) {
        const p1 = tA.pos
          .clone()
          .addScaledVector(rightVec, arm.span * side)
          .add(new THREE.Vector3(0, tA.h * arm.yFrac - 1.3, 0));
        const p2 = tB.pos
          .clone()
          .addScaledVector(rightVec, arm.span * side)
          .add(new THREE.Vector3(0, tB.h * arm.yFrac - 1.3, 0));
        const segs = 12;
        for (let i = 0; i < segs; i++) {
          const u0 = i / segs;
          const u1 = (i + 1) / segs;
          const sag0 = Math.sin(u0 * Math.PI) * 26;
          const sag1 = Math.sin(u1 * Math.PI) * 26;
          hvPoints.push(
            THREE.MathUtils.lerp(p1.x, p2.x, u0),
            THREE.MathUtils.lerp(p1.y, p2.y, u0) - sag0,
            THREE.MathUtils.lerp(p1.z, p2.z, u0),
            THREE.MathUtils.lerp(p1.x, p2.x, u1),
            THREE.MathUtils.lerp(p1.y, p2.y, u1) - sag1,
            THREE.MathUtils.lerp(p1.z, p2.z, u1)
          );
        }
      }
    }
    const hvGeo = new THREE.BufferGeometry();
    hvGeo.setAttribute('position', new THREE.Float32BufferAttribute(hvPoints, 3));
    const hvMat = new THREE.LineBasicMaterial({ color: 0x1e293b });
    disposables.push(hvGeo, hvMat);
    root.add(new THREE.LineSegments(hvGeo, hvMat));
  }

  // 5. Layered Forested Ridges, Overlapping Blue Hills & Northern Snow-Covered Himalayan Skyline
  {
    const hillGreenMat = new THREE.MeshStandardMaterial({
      color: 0x3e714f,
      roughness: 0.92,
      flatShading: true,
    });
    const hillSageMat = new THREE.MeshStandardMaterial({
      color: 0x4e847e,
      roughness: 0.9,
      flatShading: true,
    });
    const hillBlueMat = new THREE.MeshStandardMaterial({
      color: 0x5b89ad,
      roughness: 0.88,
      flatShading: true,
    });
    const peakMat = new THREE.MeshStandardMaterial({
      color: 0x496d99,
      roughness: 0.86,
      flatShading: true,
      fog: false,
    });
    const snowMat = new THREE.MeshStandardMaterial({
      color: 0xf8fcff,
      roughness: 0.5,
      flatShading: true,
      fog: false,
    });
    disposables.push(hillGreenMat, hillSageMat, hillBlueMat, peakMat, snowMat);

    // Outer forested & misty blue ridgelines placed strictly outside the 6 km x 4 km playable basin
    for (let i = 0; i < 36; i++) {
      const ang = (i / 36) * Math.PI * 2;
      const ring = i % 2;
      const distX = (ring === 0 ? 3950 : 4750) + (i % 3) * 260;
      const distZ = (ring === 0 ? 2950 : 3620) + (i % 2) * 260;
      const h = (ring === 0 ? 340 : 520) + (i % 4) * 85;
      const mat =
        ring === 1 ? hillBlueMat : Math.sin(ang) < 0 ? hillSageMat : hillGreenMat;
      const ridge = new THREE.Mesh(
        new THREE.ConeGeometry(700 + (i % 3) * 140, h, 6),
        mat
      );
      ridge.position.set(Math.cos(ang) * distX, h * 0.36, Math.sin(ang) * distZ);
      ridge.rotation.y = i * 0.55;
      root.add(ridge);
    }

    // Northern layered misty blue foothills bridging playable terrain to the snowy Himalayan skyline
    for (let i = 0; i < 12; i++) {
      const fx = -3100 + i * 560;
      const fz = -2550 - (i % 2) * 320;
      const fh = 320 + (i % 3) * 85;
      const foothill = new THREE.Mesh(
        new THREE.ConeGeometry(620 + (i % 2) * 120, fh, 6),
        i % 2 === 0 ? hillSageMat : hillBlueMat
      );
      foothill.position.set(fx, fh * 0.34, fz);
      foothill.rotation.y = i * 0.9;
      root.add(foothill);
    }

    // Grand snow-capped Himalayan skyline massifs across the northern (-Z) horizon
    const peaks = [
      { x: -3250, z: -3350, r: 780, h: 920 },
      { x: -2350, z: -3480, r: 860, h: 1120 },
      { x: -1450, z: -3600, r: 920, h: 1280 },
      { x: -450, z: -3680, r: 980, h: 1380 },
      { x: 520, z: -3580, r: 930, h: 1290 },
      { x: 1480, z: -3500, r: 880, h: 1180 },
      { x: 2450, z: -3380, r: 840, h: 1050 },
      { x: 3280, z: -3240, r: 760, h: 900 },
    ];
    for (let idx = 0; idx < peaks.length; idx++) {
      const pk = peaks[idx];
      const base = new THREE.Mesh(new THREE.ConeGeometry(pk.r, pk.h, 7), peakMat);
      base.position.set(pk.x, pk.h * 0.42 + 40, pk.z);
      base.rotation.y = pk.x * 0.005;
      root.add(base);

      const snow = new THREE.Mesh(
        new THREE.ConeGeometry(pk.r * 0.56, pk.h * 0.54, 7),
        snowMat
      );
      snow.position.set(pk.x, pk.h * 0.42 + 40 + pk.h * 0.26, pk.z);
      snow.rotation.y = pk.x * 0.005;
      root.add(snow);

      // Flanking alpine shoulder ridges for rugged multi-peak silhouette
      const shoulder = new THREE.Mesh(
        new THREE.ConeGeometry(pk.r * 0.62, pk.h * 0.72, 6),
        snowMat
      );
      shoulder.position.set(
        pk.x + (idx % 2 === 0 ? 340 : -340),
        pk.h * 0.34 + 30,
        pk.z + 180
      );
      shoulder.rotation.y = idx * 0.7;
      root.add(shoulder);
    }
  }

  // 6. Permanent Stage Start Markers (visible in Free Roam so driver can spot stage entrances)
  const startBeaconGroup = new THREE.Group();
  root.add(startBeaconGroup);
  for (const evId of STAGE_EVENT_IDS) {
    const seg = getSegmentData(evId);
    const samp = seg.samples[0];
    const halfW = samp.width * 0.5 + 0.7;
    const markerColor =
      evId === 'ridge_road' ? 0xf59e0b : evId === 'after_the_rain' ? 0x14b8a6 : 0xef4444;
    const mat = new THREE.MeshStandardMaterial({ color: markerColor, roughness: 0.45 });
    disposables.push(mat);

    const g = new THREE.Group();
    placeOnSample(g, samp, 0, 0);
    [-halfW, halfW].forEach((px) => {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 3.6, 8), mat);
      pole.position.set(px, 1.8, 0);
      g.add(pole);
    });
    startBeaconGroup.add(g);
  }

  // 7. Dynamic Checkpoint Gates & Finish Arch for Active Timed Stage
  const activeGatesGroup = new THREE.Group();
  root.add(activeGatesGroup);
  const gatePostMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.5 });
  const finishArchMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.45 });
  const bannerMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.6 });
  disposables.push(gatePostMat, finishArchMat, bannerMat);

  const setActiveStageGates = (eventId: EventId | null) => {
    while (activeGatesGroup.children.length > 0) {
      const child = activeGatesGroup.children[0];
      activeGatesGroup.remove(child);
    }
    if (!eventId) return;

    const track = getSegmentData(eventId);
    track.checkpoints.forEach((cp, idx) => {
      const samp = getSampleAtS(track, cp.s);
      const isFinish = idx === track.checkpoints.length - 1;
      const halfW = samp.width * 0.5 + 0.55;
      const gate = new THREE.Group();
      placeOnSample(gate, samp, 0, 0);

      [-halfW, halfW].forEach((gx) => {
        const pole = new THREE.Mesh(
          new THREE.CylinderGeometry(0.11, 0.14, isFinish ? 4.6 : 2.6, 8),
          isFinish ? finishArchMat : gatePostMat
        );
        pole.position.set(gx, isFinish ? 2.3 : 1.3, 0);
        gate.add(pole);
      });

      if (isFinish) {
        const crossbar = new THREE.Mesh(
          new THREE.BoxGeometry(halfW * 2 + 0.7, 0.95, 0.36),
          bannerMat
        );
        crossbar.position.set(0, 4.3, 0);
        gate.add(crossbar);

        const stripe = new THREE.Mesh(
          new THREE.BoxGeometry(halfW * 2 + 0.72, 0.24, 0.38),
          gatePostMat
        );
        stripe.position.set(0, 3.98, 0);
        gate.add(stripe);
      }

      activeGatesGroup.add(gate);
    });
  };

  setActiveStageGates(career.selectedEvent);

  const updateAnimatedProps = (elapsedSec: number) => {
    for (let f = 0; f < animatedFlags.length; f++) {
      const rig = animatedFlags[f];
      const pos = rig.clothMesh.geometry.attributes.position;
      const base = rig.basePositions;
      const arr = pos.array as Float32Array;
      for (let i = 0; i < arr.length; i += 3) {
        const bx = base[i];
        const by = base[i + 1];
        const hoistWeight = Math.max(0, bx / 1.55);
        arr[i + 2] =
          Math.sin(bx * 4.1 - elapsedSec * 5.2 + by * 1.4 + f * 1.3) *
          0.16 *
          hoistWeight;
        arr[i + 1] =
          by + Math.cos(bx * 3.0 - elapsedSec * 3.8 + f) * 0.03 * hoistWeight;
      }
      pos.needsUpdate = true;
    }
  };

  return {
    root,
    chunkManager,
    terrainColliderHeightAt: terrainHeightAt,
    setActiveStageGates,
    updateAnimatedProps,
    dispose: () => {
      chunkManager.dispose();
      disposables.forEach((d) => d.dispose());
    },
  };
}
