import * as THREE from 'three';
import { ChunkManager } from './ChunkManager';
import {
  type AnimatedNepalFlagRig,
  createFinishLineArch,
  createLocationBoard,
  createNepalFlagRig,
  createPrayerFlags,
  createRallyStartGantry,
  createSteelBridge,
  createTransmissionTower,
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
import {
  collectSurfaceTransitions,
  smoothstep01,
  SURFACE_BLEND_LEAD_IN_M,
  SURFACE_BLEND_SPAN_M,
  SURFACE_BLEND_STEPS,
} from './surfaceBlend';
import {
  buildInstancedMountainRanges,
  type LoadedMountainAsset,
} from './mountainModels';
import { createAtmosphericSkyMaterial, type SkyShaderUniforms } from './skyShader';
import type { CareerState, EventId, TrackData, TrackSample } from './types';

export interface SkyAnimationOptions {
  skyTintColor?: THREE.Color;
  cloudDiffuseColor?: THREE.Color;
  cloudEmissiveColor?: THREE.Color;
  cloudEmissiveIntensity?: number;
  sunDirection?: THREE.Vector3;
  sunCoreColor?: THREE.Color;
  sunHaloColor?: THREE.Color;
  sunHaloOpacity?: number;
  sunOpacity?: number;
  moonDirection?: THREE.Vector3;
  moonOpacity?: number;
  starOpacity?: number;
  streetLightLevel?: number;
  skyTopColor?: THREE.Color;
  skyMidColor?: THREE.Color;
  skyHorizonColor?: THREE.Color;
  sunGlow?: number;
  sunRays?: number;
  cloudOpacity?: number;
  cloudCoverage?: number;
  cloudQuality?: number;
  fogCover?: number;
}

export interface BuiltWorld {
  root: THREE.Group;
  chunkManager: ChunkManager;
  terrainColliderHeightAt: (x: number, z: number) => number;
  setActiveStageGates: (eventId: EventId | null) => void;
  setRoadWeatherVisuals: (weather: 'clear' | 'rain' | 'mist' | 'snow') => void;
  setImportedMountainAsset: (asset: LoadedMountainAsset) => void;
  updateAnimatedProps: (
    elapsedSec: number,
    focusX?: number,
    focusZ?: number,
    options?: SkyAnimationOptions
  ) => void;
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
  isSoftwareGl: boolean,
  isMobilePerf = false
): BuiltWorld {
  const root = new THREE.Group();
  const disposables: { dispose: () => void }[] = [];

  const chunkManager = new ChunkManager(textures, career, isSoftwareGl, isMobilePerf);
  root.add(chunkManager.root);

  const allSegments = getAllSegments();

  // 1. Continuous Road Ribbons & Gravel/Mud Shoulders across all 5 connected segments
  // Upgraded to balanced PBR MeshStandardMaterial: matte dry asphalt, reflective puddle wet tarmac, gritty gravel normal relief
  const roadMaterials: Record<
    'dry_pavement' | 'wet_pavement' | 'gravel' | 'mustang_gravel' | 'bridge',
    THREE.MeshStandardMaterial
  > = {
    dry_pavement: new THREE.MeshStandardMaterial({
      map: textures.dryPavement,
      normalMap: textures.dryPavementNormal,
      normalScale: new THREE.Vector2(0.34, 0.34),
      roughnessMap: textures.dryPavementRoughness,
      roughness: 1.0,
      metalness: 0.0,
      envMapIntensity: 0.02,
      color: 0xffffff,
    }),
    wet_pavement: new THREE.MeshStandardMaterial({
      map: textures.wetPavement,
      normalMap: textures.wetPavementNormal,
      normalScale: new THREE.Vector2(0.32, 0.32),
      roughnessMap: textures.wetPavementRoughness,
      roughness: 1.0,
      metalness: 0.0,
      envMapIntensity: 0.02,
      color: 0xffffff,
    }),
    gravel: new THREE.MeshStandardMaterial({
      map: textures.gravelRoad,
      normalMap: textures.gravelNormal,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughnessMap: textures.gravelRoughness,
      roughness: 1.0,
      metalness: 0.0,
      envMapIntensity: 0.0,
      color: 0xffffff,
    }),
    mustang_gravel: new THREE.MeshStandardMaterial({
      map: textures.gravelRoad,
      normalMap: textures.gravelNormal,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughnessMap: textures.gravelRoughness,
      roughness: 1.0,
      metalness: 0.0,
      envMapIntensity: 0.0,
      color: 0xf4ece0,
    }),
    bridge: new THREE.MeshStandardMaterial({
      map: textures.bridgeDeck,
      roughness: 0.88,
      metalness: 0.08,
      envMapIntensity: 0.14,
      color: 0xffffff,
    }),
  };
  Object.values(roadMaterials).forEach((m) => disposables.push(m));

  const transMaterials = new Map<keyof typeof roadMaterials, THREE.MeshStandardMaterial>();
  let shoulderMaterialRef: THREE.MeshLambertMaterial | null = null;
  let macroMaterialRef: THREE.MeshStandardMaterial | null = null;

  const applyMaterialWeather = (
    key: keyof typeof roadMaterials,
    mat: THREE.MeshStandardMaterial,
    weather: 'clear' | 'rain' | 'mist' | 'snow'
  ) => {
    if (key === 'dry_pavement') {
      if (weather === 'snow') {
        mat.map = textures.snowPavement;
        mat.normalMap = textures.dryPavementNormal;
        mat.normalScale.set(0.18, 0.18);
        mat.roughnessMap = textures.dryPavementRoughness;
        mat.roughness = 0.92;
        mat.metalness = 0.0;
        mat.envMapIntensity = 0.0;
      } else if (weather === 'rain') {
        mat.map = textures.wetPavement;
        mat.normalMap = textures.wetPavementNormal;
        mat.normalScale.set(0.32, 0.32);
        mat.roughnessMap = textures.wetPavementRoughness;
        mat.roughness = 0.72;
        mat.metalness = 0.0;
        mat.envMapIntensity = 0.20;
      } else {
        mat.map = textures.dryPavement;
        mat.normalMap = textures.dryPavementNormal;
        mat.normalScale.set(0.34, 0.34);
        mat.roughnessMap = textures.dryPavementRoughness;
        mat.roughness = 1.0;
        mat.metalness = 0.0;
        mat.envMapIntensity = 0.0;
      }
      mat.color.setHex(weather === 'snow' ? 0xfafcff : 0xffffff);
      mat.needsUpdate = true;
    } else if (key === 'wet_pavement') {
      if (weather === 'snow') {
        mat.map = textures.snowWetPavement;
        mat.normalMap = textures.wetPavementNormal;
        mat.normalScale.set(0.18, 0.18);
        mat.roughnessMap = textures.wetPavementRoughness;
        mat.roughness = 0.92;
        mat.metalness = 0.0;
        mat.envMapIntensity = 0.0;
      } else if (weather === 'rain') {
        mat.map = textures.wetPavement;
        mat.normalMap = textures.wetPavementNormal;
        mat.normalScale.set(0.32, 0.32);
        mat.roughnessMap = textures.wetPavementRoughness;
        mat.roughness = 0.68;
        mat.metalness = 0.0;
        mat.envMapIntensity = 0.24;
      } else {
        mat.map = textures.wetPavement;
        mat.normalMap = textures.wetPavementNormal;
        mat.normalScale.set(0.32, 0.32);
        mat.roughnessMap = textures.wetPavementRoughness;
        mat.roughness = 1.0;
        mat.metalness = 0.0;
        mat.envMapIntensity = weather === 'mist' ? 0.04 : 0.0;
      }
      mat.color.setHex(weather === 'snow' ? 0xfafcff : 0xffffff);
      mat.needsUpdate = true;
    } else if (key === 'gravel' || key === 'mustang_gravel') {
      const isMustang = key === 'mustang_gravel';
      if (weather === 'snow') {
        mat.map = textures.snowGravel;
        mat.color.setHex(isMustang ? 0xf7f2eb : 0xffffff);
        mat.roughness = 0.92;
        mat.envMapIntensity = 0.0;
      } else if (weather === 'rain') {
        mat.map = textures.gravelRoad;
        mat.color.setHex(isMustang ? 0xb8b0a3 : 0xbab1a6);
        mat.roughness = 0.72;
        mat.envMapIntensity = 0.14;
      } else {
        mat.map = textures.gravelRoad;
        mat.color.setHex(isMustang ? 0xf4ece0 : 0xffffff);
        mat.roughness = 1.0;
        mat.envMapIntensity = 0.0;
      }
      mat.needsUpdate = true;
    } else if (key === 'bridge') {
      if (weather === 'snow') {
        mat.map = textures.snowBridgeDeck;
        mat.roughness = 0.88;
        mat.metalness = 0.04;
        mat.envMapIntensity = 0.04;
      } else if (weather === 'rain') {
        mat.map = textures.bridgeDeck;
        mat.roughness = 0.68;
        mat.metalness = 0.10;
        mat.envMapIntensity = 0.18;
      } else {
        mat.map = textures.bridgeDeck;
        mat.roughness = 0.88;
        mat.metalness = 0.06;
        mat.envMapIntensity = 0.10;
      }
      mat.color.setHex(0xffffff);
      mat.needsUpdate = true;
    }
  };

  const setRoadWeatherVisuals = (weather: 'clear' | 'rain' | 'mist' | 'snow') => {
    (Object.keys(roadMaterials) as (keyof typeof roadMaterials)[]).forEach((key) => {
      applyMaterialWeather(key, roadMaterials[key], weather);
      const trans = transMaterials.get(key);
      if (trans) {
        applyMaterialWeather(key, trans, weather);
      }
    });
    if (shoulderMaterialRef) {
      if (weather === 'snow') {
        shoulderMaterialRef.map = textures.snowShoulder;
        shoulderMaterialRef.color.setHex(0xf4f9ff);
      } else if (weather === 'rain') {
        shoulderMaterialRef.map = textures.gravelRoad;
        shoulderMaterialRef.color.setHex(0xa89272);
      } else {
        shoulderMaterialRef.map = textures.gravelRoad;
        shoulderMaterialRef.color.setHex(0xc5ae89);
      }
      shoulderMaterialRef.needsUpdate = true;
    }
    if (macroMaterialRef) {
      macroMaterialRef.emissiveIntensity = weather === 'snow' ? 0.44 : 0.0;
      macroMaterialRef.roughness = weather === 'rain' ? 0.90 : 0.96;
      macroMaterialRef.color.setHex(weather === 'snow' ? 0xf2f7fc : 0xffffff);
    }
    chunkManager.setWeatherMode(weather);
  };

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

      const shWidth = 1.2;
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

        // Top gravel shoulder tucking cleanly beneath road deck edge to avoid corner z-fighting
        shoulderPos.push(
          a.point.x + a.right.x * inA,
          edgeYa - 0.012,
          a.point.z + a.right.z * inA,

          a.point.x + a.right.x * outA,
          edgeYa - 0.14,
          a.point.z + a.right.z * outA,

          b.point.x + b.right.x * inB,
          edgeYb - 0.012,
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

        // Deep downward roadbed skirt anchoring shoulder cleanly into carved terrain so edges never reveal gaps
        shoulderPos.push(
          a.point.x + a.right.x * outA,
          edgeYa - 0.14,
          a.point.z + a.right.z * outA,

          a.point.x + a.right.x * skirtA,
          edgeYa - 4.5,
          a.point.z + a.right.z * skirtA,

          b.point.x + b.right.x * outB,
          edgeYb - 0.14,
          b.point.z + b.right.z * outB,

          b.point.x + b.right.x * skirtB,
          edgeYb - 4.5,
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
    mesh.name = `Road_${key}`;
    mesh.userData.exportCategory = 'roads';
    mesh.receiveShadow = true;
    root.add(mesh);
  });

  // 1b. Seam-anchored 16m smoothstep gradient overlays across paved/wet/gravel transitions
  {
    const getBucketKey = (seg: TrackData, surf: TrackSample['surface']): keyof typeof roadMaterials => {
      if (surf === 'dry_pavement' || surf === 'wet_pavement' || surf === 'bridge') return surf;
      return seg.theme === 'mustang_valley' ? 'mustang_gravel' : 'gravel';
    };

    const getTransMat = (key: keyof typeof roadMaterials): THREE.MeshStandardMaterial => {
      let m = transMaterials.get(key);
      if (!m) {
        const base = roadMaterials[key];
        m = base.clone();
        m.transparent = true;
        m.depthWrite = false;
        m.polygonOffset = true;
        m.polygonOffsetFactor = -4;
        m.polygonOffsetUnits = -4;
        m.onBeforeCompile = (shader) => {
          shader.vertexShader = shader.vertexShader
            .replace(
              '#include <common>',
              '#include <common>\nattribute float transAlpha;\nvarying float vTransAlpha;'
            )
            .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTransAlpha = transAlpha;');
          shader.fragmentShader = shader.fragmentShader
            .replace('#include <common>', '#include <common>\nvarying float vTransAlpha;')
            .replace(
              '#include <map_fragment>',
              '#include <map_fragment>\ndiffuseColor.a *= vTransAlpha;'
            );
        };
        m.customProgramCacheKey = () => `surface_seam_${key}`;
        transMaterials.set(key, m);
        disposables.push(m);
      }
      return m;
    };

    const transBuckets: Record<
      keyof typeof roadMaterials,
      { pos: number[]; uv: number[]; alpha: number[]; idx: number[]; cursor: number }
    > = {
      dry_pavement: { pos: [], uv: [], alpha: [], idx: [], cursor: 0 },
      wet_pavement: { pos: [], uv: [], alpha: [], idx: [], cursor: 0 },
      gravel: { pos: [], uv: [], alpha: [], idx: [], cursor: 0 },
      mustang_gravel: { pos: [], uv: [], alpha: [], idx: [], cursor: 0 },
      bridge: { pos: [], uv: [], alpha: [], idx: [], cursor: 0 },
    };

    const pushBlendQuad = (
      bucket: (typeof transBuckets)[keyof typeof roadMaterials],
      sa: TrackSample,
      sb: TrackSample,
      a0: number,
      a1: number
    ) => {
      const ha = sa.width * 0.5;
      const hb = sb.width * 0.5;
      const yLa = getRoadSurfaceY(sa, -ha) + 0.029;
      const yRa = getRoadSurfaceY(sa, ha) + 0.029;
      const yLb = getRoadSurfaceY(sb, -hb) + 0.029;
      const yRb = getRoadSurfaceY(sb, hb) + 0.029;

      bucket.pos.push(
        sa.point.x - sa.right.x * ha,
        yLa,
        sa.point.z - sa.right.z * ha,
        sa.point.x + sa.right.x * ha,
        yRa,
        sa.point.z + sa.right.z * ha,
        sb.point.x - sb.right.x * hb,
        yLb,
        sb.point.z - sb.right.z * hb,
        sb.point.x + sb.right.x * hb,
        yRb,
        sb.point.z + sb.right.z * hb
      );
      const va = sa.s / 14;
      const vb = sb.s / 14;
      bucket.uv.push(0, va, 1, va, 0, vb, 1, vb);
      bucket.alpha.push(a0, a0, a1, a1);
      const v = bucket.cursor;
      bucket.idx.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
      bucket.cursor += 4;
    };

    const pushOutgoingGradientStrip = (
      seg: TrackData,
      bucketKey: keyof typeof roadMaterials,
      seamS: number,
      endS: number
    ) => {
      if (endS <= seamS + 0.5) return;
      const bucket = transBuckets[bucketKey];

      // Tiny full-opacity collar across seamS guarantees zero sub-pixel gap right where base buckets swap
      const leadStart = Math.max(0, seamS - SURFACE_BLEND_LEAD_IN_M);
      if (seamS - leadStart > 0.02) {
        pushBlendQuad(
          bucket,
          getSampleAtS(seg, leadStart),
          getSampleAtS(seg, seamS),
          1.0,
          1.0
        );
      }

      const steps = SURFACE_BLEND_STEPS;
      for (let st = 0; st < steps; st++) {
        const t0 = st / steps;
        const t1 = (st + 1) / steps;
        const sa = getSampleAtS(seg, seamS + (endS - seamS) * t0);
        const sb = getSampleAtS(seg, seamS + (endS - seamS) * t1);
        const a0 = 1.0 - smoothstep01(t0);
        const a1 = 1.0 - smoothstep01(t1);
        pushBlendQuad(bucket, sa, sb, a0, a1);
      }
    };

    for (const seg of allSegments) {
      const transitions = collectSurfaceTransitions(
        seg.samples,
        seg.totalLength,
        SURFACE_BLEND_SPAN_M
      );
      for (const tr of transitions) {
        pushOutgoingGradientStrip(
          seg,
          getBucketKey(seg, tr.fromSurface),
          tr.seamS,
          tr.endS
        );
      }
    }

    (Object.keys(transBuckets) as (keyof typeof transBuckets)[]).forEach((key) => {
      const b = transBuckets[key];
      if (b.pos.length === 0) return;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
      geo.setAttribute('transAlpha', new THREE.Float32BufferAttribute(b.alpha, 1));
      geo.setIndex(b.idx);
      geo.computeVertexNormals();
      disposables.push(geo);
      const m = new THREE.Mesh(geo, getTransMat(key));
      m.name = `Road_Transition_${key}`;
      m.userData.exportCategory = 'roads';
      m.userData.bakeTransAlpha = true;
      m.receiveShadow = true;
      m.renderOrder = 1;
      root.add(m);
    });
  }

  if (shoulderPos.length > 0) {
    const shMat = new THREE.MeshLambertMaterial({
      map: textures.gravelRoad,
      color: 0xc5ae89,
    });
    shoulderMaterialRef = shMat;
    const shGeo = new THREE.BufferGeometry();
    shGeo.setAttribute('position', new THREE.Float32BufferAttribute(shoulderPos, 3));
    shGeo.setAttribute('uv', new THREE.Float32BufferAttribute(shoulderUv, 2));
    shGeo.setIndex(shoulderIdx);
    shGeo.computeVertexNormals();
    disposables.push(shMat, shGeo);

    const shMesh = new THREE.Mesh(shGeo, shMat);
    shMesh.name = 'Road_Shoulders_And_Footpaths';
    shMesh.userData.exportCategory = 'roads';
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
      else if (reg.rain > 0.5) c.setHex(n > 0.5 ? 0x3f763c : 0x528840);
      else c.setHex(n > 0.58 ? 0x7da84d : n > 0.34 ? 0x5e8f42 : 0x3f763c);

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
      roughness: 0.96,
      metalness: 0.0,
      envMapIntensity: 0.14,
      emissive: new THREE.Color(0xcde0f2),
      emissiveMap: textures.snowTerrainMask,
      emissiveIntensity: 0.0,
      flatShading: false,
    });
    macroMaterialRef = macroMat;
    disposables.push(macroGeo, macroMat);

    const macroMesh = new THREE.Mesh(macroGeo, macroMat);
    macroMesh.name = 'Macro_Landscape_Terrain';
    macroMesh.userData.exportCategory = 'terrain';
    root.add(macroMesh);
  }

  // 3. Continuous Stylized Himalayan River Gorge + Braided Mustang Channels (animated ripples, Fresnel & foam)
  const riverUniforms = {
    uTime: { value: 0 },
    uWaterMap: { value: textures.riverWater },
    uSunDir: { value: new THREE.Vector3(0.65, 0.5, 0.3).normalize() },
    uSunColor: { value: new THREE.Color(0xfff4d6) },
    uSkyTop: { value: new THREE.Color(0x2d74c4) },
    uSkyHorizon: { value: new THREE.Color(0xd4ebfa) },
    uDeepColor: { value: new THREE.Color(0x1f5f73) },
    uShallowColor: { value: new THREE.Color(0x3a929e) },
  };
  {
    const riverMat = new THREE.ShaderMaterial({
      uniforms: riverUniforms,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vWorldPos;
        varying vec3 vNormalW;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vNormalW = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform sampler2D uWaterMap;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform vec3 uSkyTop;
        uniform vec3 uSkyHorizon;
        uniform vec3 uDeepColor;
        uniform vec3 uShallowColor;
        varying vec2 vUv;
        varying vec3 vWorldPos;
        varying vec3 vNormalW;

        void main() {
          vec2 flowA = vec2(vUv.x * 1.4 + sin(vUv.y * 0.7 - uTime * 0.65) * 0.04, vUv.y * 0.32 - uTime * 0.22);
          vec2 flowB = vec2(vUv.x * 2.1 - sin(vUv.y * 0.9 - uTime * 0.45) * 0.03, vUv.y * 0.54 - uTime * 0.31);
          vec3 texA = texture2D(uWaterMap, flowA).rgb;
          vec3 texB = texture2D(uWaterMap, flowB).rgb;
          float ripple = (dot(texA, vec3(0.333)) + dot(texB, vec3(0.333))) * 0.5;

          float edgeDist = min(vUv.x, 1.0 - vUv.x);
          float shallowMask = 1.0 - smoothstep(0.0, 0.28, edgeDist);
          vec3 baseWater = mix(uDeepColor, uShallowColor, shallowMask * 0.78 + ripple * 0.22);

          // Fresnel sky reflection
          vec3 viewDir = normalize(cameraPosition - vWorldPos);
          vec3 rippleN = normalize(vNormalW + vec3((texA.r - 0.5) * 0.16, 0.0, (texB.g - 0.5) * 0.16));
          float fresnel = pow(1.0 - max(dot(viewDir, rippleN), 0.0), 3.4);
          vec3 skyRefl = mix(uSkyHorizon, uSkyTop, clamp(viewDir.y * 1.6 + 0.15, 0.0, 1.0));
          vec3 col = mix(baseWater, skyRefl, clamp(fresnel * 0.62 + 0.08, 0.0, 0.72));

          // Crisp anime sun sparkle along flow ripples
          vec3 halfV = normalize(normalize(uSunDir) + viewDir);
          float spec = pow(max(dot(rippleN, halfV), 0.0), 56.0) * smoothstep(0.36, 0.72, ripple);
          col += uSunColor * spec * 0.48;

          // Subtle animated shoreline foam & riffle crests
          float foamBand = (1.0 - smoothstep(0.01, 0.13, edgeDist));
          float foamNoise = smoothstep(0.46, 0.72, sin(vUv.y * 4.2 - uTime * 2.1 + vUv.x * 11.0) * 0.25 + ripple * 0.85);
          col = mix(col, vec3(0.86, 0.94, 0.97), foamBand * foamNoise * 0.62);

          // Gentle distance aerial haze blend toward horizon sky
          float dist = length(cameraPosition - vWorldPos);
          float fogF = 1.0 - exp(-pow(dist * 0.00038, 2.0));
          col = mix(col, uSkyHorizon, clamp(fogF, 0.0, 0.88));

          gl_FragColor = vec4(col, 1.0);
        }
      `,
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
    riverMesh.name = 'River_Gorge_And_Streams';
    riverMesh.userData.exportCategory = 'terrain';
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
      bridge.name = 'Bridge_Gorge_SteelTruss';
      bridge.userData.exportCategory = 'bridges';
      placeOnSample(bridge, midSample, 0, -0.02);
      root.add(bridge);
    }

    // Prayer flags across village gates, passes, bridge approach, and settlements
    let prayerIndex = 0;
    const addPrayerSpan = (seg: TrackData, s: number, extraSpan = 2.8) => {
      const samp = getSampleAtS(seg, s);
      const span = Math.max(12, samp.width + extraSpan);
      const flags = createPrayerFlags(span);
      flags.name = `PrayerFlags_${seg.id}_${++prayerIndex}`;
      flags.userData.exportCategory = 'props';
      placeOnSample(flags, samp);
      root.add(flags);
    };

    addPrayerSpan(ridge, 46, 2.8);
    addPrayerSpan(ridge, 330, 2.8);
    addPrayerSpan(ridge, 610, 2.8);
    addPrayerSpan(ridge, ridge.totalLength * 0.39, 3.2);
    addPrayerSpan(ridge, 1795, 2.8);
    addPrayerSpan(ridge, 2690, 2.8);

    const rain = getSegmentData('after_the_rain');
    addPrayerSpan(rain, 95, 2.8);
    addPrayerSpan(rain, rain.totalLength * 0.45, 2.8);
    addPrayerSpan(rain, rain.totalLength - 180, 2.8);

    const wind = getSegmentData('wind_valley');
    addPrayerSpan(wind, 85, 3.0);
    addPrayerSpan(wind, 1180, 3.0);
    addPrayerSpan(wind, wind.totalLength - 110, 2.8);

    const connNorth = getSegmentData('connector_north');
    addPrayerSpan(connNorth, connNorth.totalLength * 0.48, 2.8);

    // Lighter tubular Rally Start Gantries (visually distinct from Dandagaun masonry village gate)
    const ridgeGantry = createRallyStartGantry(textures, ridge.samples[0].width);
    ridgeGantry.name = 'StartGantry_Bhaktapur';
    ridgeGantry.userData.exportCategory = 'props';
    placeOnSample(ridgeGantry, getSampleAtS(ridge, 22), 0, -0.05);
    root.add(ridgeGantry);

    const rainGantry = createRallyStartGantry(textures, rain.samples[0].width);
    rainGantry.name = 'StartGantry_Pokhara';
    rainGantry.userData.exportCategory = 'props';
    placeOnSample(rainGantry, getSampleAtS(rain, 14), 0, -0.05);
    root.add(rainGantry);

    const windGantry = createRallyStartGantry(textures, wind.samples[0].width);
    windGantry.name = 'StartGantry_Mustang';
    windGantry.userData.exportCategory = 'props';
    placeOnSample(windGantry, getSampleAtS(wind, 14), 0, -0.05);
    root.add(windGantry);

    // Readable Village Location Boards angled slightly toward oncoming drivers (scaled to widened shoulder)
    const placeBoard = (seg: TrackData, s: number, edgeOffset: number, side: 1 | -1, tex: THREE.CanvasTexture, name: string) => {
      const samp = getSampleAtS(seg, s);
      const lat = (samp.width * 0.5 + edgeOffset) * side;
      const board = createLocationBoard(tex);
      board.name = name;
      board.userData.exportCategory = 'signboards';
      placeOnSample(board, samp, lat, 0);
      board.rotation.y += side > 0 ? -0.32 : 0.32;
      root.add(board);
    };
    placeBoard(ridge, 38, 1.9, 1, textures.dandagaunBoard, 'Signboard_Katunje');
    placeBoard(rain, 26, 1.85, 1, textures.pakhobariBoard, 'Signboard_Pokhara_Start');
    placeBoard(rain, 535, 1.95, 1, textures.pakhobariBoard, 'Signboard_Pokhara_Town');
    placeBoard(wind, 28, 2.0, 1, textures.hawakholaBoard, 'Signboard_Mustang_Start');

    // Authentic Animated Nepal National Flags at Workshop, Temples, Pulbazaar & Pakhobari
    let flagIdx = 0;
    const addNepalFlagAt = (seg: TrackData, s: number, baseLat: number, h: number, scale: number, rotOff: number) => {
      const samp = getSampleAtS(seg, s);
      const extraHalfW = samp.width * 0.5 * (1 - 1 / 1.3);
      const lat = baseLat + Math.sign(baseLat || 1) * extraHalfW;
      const rig = createNepalFlagRig(textures, h, scale);
      rig.group.name = `NepalFlag_${seg.id}_${++flagIdx}`;
      rig.group.userData.exportCategory = 'props';
      placeOnSample(rig.group, samp, lat, -0.05);
      rig.group.rotation.y += rotOff;
      root.add(rig.group);
      animatedFlags.push(rig);
    };
    addNepalFlagAt(ridge, 4, -9.2, 5.9, 1.0, -0.24);
    addNepalFlagAt(ridge, 28, -7.8, 6.2, 1.05, -0.32);
    addNepalFlagAt(ridge, 646, 8.2, 6.4, 0.95, 0.35);
    addNepalFlagAt(ridge, 1185, -8.0, 6.5, 1.0, -0.35);
    addNepalFlagAt(ridge, 2720, 7.5, 6.4, 1.0, 0.35);
    addNepalFlagAt(rain, rain.totalLength * 0.44, -7.4, 6.2, 0.95, -0.3);
    addNepalFlagAt(wind, wind.totalLength - 48, 7.8, 6.2, 0.95, 0.3);

    // Tall Galvanized Lattice Transmission Towers on opposite gorge & ridge crests with high-voltage span wires
    const towerPositions = [
      { x: -460, z: 390, h: 42 },
      { x: 390, z: 620, h: 40 },
      { x: -1580, z: 920, h: 38 },
      { x: -1020, z: 540, h: 40 },
    ];
    const towers: { pos: THREE.Vector3; h: number; yaw: number }[] = [];
    const wireYaw = Math.atan2(390 - -460, 620 - 390) + Math.PI * 0.5;
    for (let ti = 0; ti < towerPositions.length; ti++) {
      const tp = towerPositions[ti];
      const ty = terrainHeightAt(tp.x, tp.z) - 0.6;
      const tower = createTransmissionTower(tp.h);
      tower.name = `TransmissionTower_${ti + 1}`;
      tower.userData.exportCategory = 'utilities';
      tower.position.set(tp.x, ty, tp.z);
      tower.rotation.y = ti < 2 ? wireYaw : Math.atan2(-1020 - -1580, 540 - 920) + Math.PI * 0.5;
      root.add(tower);
      towers.push({ pos: new THREE.Vector3(tp.x, ty, tp.z), h: tp.h, yaw: tower.rotation.y });
    }

    // Catenary high-voltage span conductors between transmission tower pairs
    const hvPoints: number[] = [];
    const armDefs = [
      { yFrac: 0.74, span: 6.2 },
      { yFrac: 0.89, span: 4.6 },
    ];
    for (const [idxA, idxB] of [[0, 1], [2, 3]]) {
      const tA = towers[idxA];
      const tB = towers[idxB];
      const rightVec = new THREE.Vector3(Math.cos(tA.yaw), 0, -Math.sin(tA.yaw));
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
            const sag0 = Math.sin(u0 * Math.PI) * 24;
            const sag1 = Math.sin(u1 * Math.PI) * 24;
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
    }
    const hvGeo = new THREE.BufferGeometry();
    hvGeo.setAttribute('position', new THREE.Float32BufferAttribute(hvPoints, 3));
    const hvMat = new THREE.LineBasicMaterial({ color: 0x1e293b });
    disposables.push(hvGeo, hvMat);
    const hvLines = new THREE.LineSegments(hvGeo, hvMat);
    hvLines.name = 'HV_Powerlines';
    hvLines.userData.exportCategory = 'utilities';
    hvLines.userData.wireRadius = 0.09;
    root.add(hvLines);
  }

  // 5. Background Himalayan Mountain Ranges — exclusively from `/models/mountain.glb` (zero procedural fallbacks)
  let importedMountains: {
    group: THREE.Group;
    asset: LoadedMountainAsset;
    dispose: () => void;
  } | null = null;

  const setImportedMountainAsset = (asset: LoadedMountainAsset) => {
    if (importedMountains) {
      root.remove(importedMountains.group);
      importedMountains.dispose();
    }
    const built = buildInstancedMountainRanges(
      asset,
      isSoftwareGl || isMobilePerf,
      evaluateMacroMeshVertexY
    );
    importedMountains = {
      group: built.group,
      asset,
      dispose: built.dispose,
    };
    root.add(built.group);
  };

  // 5b. Cinematic 3-Stop Atmospheric GLSL Sky Dome (radius 7800 cleanly wraps distant Himalayan GLB peaks)
  const skyDomeGeo = new THREE.SphereGeometry(7800, 36, 24);
  const skyDomeMat = createAtmosphericSkyMaterial(textures.skyCloudLayer);
  const skyUniforms = skyDomeMat.uniforms as SkyShaderUniforms;
  disposables.push(skyDomeGeo, skyDomeMat);
  const skyDome = new THREE.Mesh(skyDomeGeo, skyDomeMat);
  skyDome.name = 'Dynamic_SkyDome';
  skyDome.userData.exportExclude = true;
  skyDome.renderOrder = -10;
  root.add(skyDome);

  // Visible cinematic sun disc & soft outer atmospheric glow anchored to sky dome (matched angular size at r=6800)
  const sunGroup = new THREE.Group();
  sunGroup.name = 'Dynamic_SunGroup';
  sunGroup.userData.exportExclude = true;
  const sunCoreGeo = new THREE.CircleGeometry(228, 24);
  const sunCoreMat = new THREE.MeshBasicMaterial({
    color: 0xfff3d1,
    transparent: true,
    opacity: 1,
    fog: false,
    depthWrite: false,
  });
  const sunCoreMesh = new THREE.Mesh(sunCoreGeo, sunCoreMat);
  sunGroup.add(sunCoreMesh);

  const sunHaloMat = new THREE.SpriteMaterial({
    map: textures.streetLightPool,
    color: 0xffd194,
    transparent: true,
    opacity: 0.34,
    blending: THREE.AdditiveBlending,
    fog: false,
    depthWrite: false,
  });
  const sunHaloSprite = new THREE.Sprite(sunHaloMat);
  sunHaloSprite.scale.set(1750, 1750, 1);
  sunHaloSprite.renderOrder = -9;
  sunGroup.add(sunHaloSprite);

  // Soft anime radial morning sun-rays sprite (additive, only active when sunRays > 0)
  const rayCanvas = document.createElement('canvas');
  rayCanvas.width = 512;
  rayCanvas.height = 512;
  const rCtx = rayCanvas.getContext('2d');
  if (rCtx) {
    const cx = 256;
    const cy = 256;
    const maxR = 252;
    rCtx.clearRect(0, 0, 512, 512);
    // Soft radial rays with natural uneven lengths & widths
    const rayDefs = [
      { ang: 0.08, width: 0.11, len: 1.0, alpha: 0.42 },
      { ang: 0.52, width: 0.07, len: 0.86, alpha: 0.34 },
      { ang: 0.96, width: 0.13, len: 0.98, alpha: 0.40 },
      { ang: 1.48, width: 0.06, len: 0.80, alpha: 0.28 },
      { ang: 1.92, width: 0.10, len: 0.94, alpha: 0.36 },
      { ang: 2.38, width: 0.08, len: 0.84, alpha: 0.30 },
      { ang: 2.86, width: 0.12, len: 0.96, alpha: 0.38 },
      { ang: 3.36, width: 0.06, len: 0.78, alpha: 0.26 },
      { ang: 3.82, width: 0.11, len: 0.95, alpha: 0.36 },
      { ang: 4.30, width: 0.07, len: 0.82, alpha: 0.28 },
      { ang: 4.82, width: 0.12, len: 0.98, alpha: 0.40 },
      { ang: 5.36, width: 0.06, len: 0.84, alpha: 0.30 },
      { ang: 5.82, width: 0.09, len: 0.92, alpha: 0.34 },
    ];
    for (const r of rayDefs) {
      rCtx.save();
      rCtx.translate(cx, cy);
      rCtx.rotate(r.ang);
      const grad = rCtx.createLinearGradient(0, 0, maxR * r.len, 0);
      grad.addColorStop(0.0, `rgba(255, 248, 220, ${r.alpha})`);
      grad.addColorStop(0.18, `rgba(255, 232, 178, ${r.alpha * 0.85})`);
      grad.addColorStop(0.55, `rgba(255, 220, 150, ${r.alpha * 0.32})`);
      grad.addColorStop(1.0, 'rgba(255, 210, 130, 0)');
      rCtx.fillStyle = grad;
      const spread = Math.tan(r.width) * maxR * r.len;
      rCtx.beginPath();
      rCtx.moveTo(0, 0);
      rCtx.lineTo(maxR * r.len, -spread);
      rCtx.lineTo(maxR * r.len, spread);
      rCtx.closePath();
      rCtx.fill();
      rCtx.restore();
    }
    // Smooth central glow veil so shafts feather naturally out of the sun core
    const centerGlow = rCtx.createRadialGradient(cx, cy, 8, cx, cy, 92);
    centerGlow.addColorStop(0, 'rgba(255, 250, 230, 0.55)');
    centerGlow.addColorStop(0.5, 'rgba(255, 234, 185, 0.18)');
    centerGlow.addColorStop(1, 'rgba(255, 220, 155, 0)');
    rCtx.fillStyle = centerGlow;
    rCtx.beginPath();
    rCtx.arc(cx, cy, 92, 0, Math.PI * 2);
    rCtx.fill();
  }
  const sunRaysTex = new THREE.CanvasTexture(rayCanvas);
  sunRaysTex.colorSpace = THREE.SRGBColorSpace;
  const sunRaysMat = new THREE.SpriteMaterial({
    map: sunRaysTex,
    color: 0xffe9be,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    fog: false,
    depthWrite: false,
  });
  const sunRaysSprite = new THREE.Sprite(sunRaysMat);
  sunRaysSprite.scale.set(5200, 5200, 1);
  sunRaysSprite.renderOrder = -9;
  sunRaysSprite.visible = false;
  sunGroup.add(sunRaysSprite);

  sunCoreMesh.renderOrder = -8;
  sunGroup.renderOrder = -9;
  disposables.push(sunCoreGeo, sunCoreMat, sunHaloMat, sunRaysTex, sunRaysMat);
  root.add(sunGroup);

  // Real photographic circular Full Moon Sprite (always camera-facing -> zero oval stretching) + soft glow halos
  const moonGroup = new THREE.Group();
  moonGroup.name = 'Dynamic_MoonGroup';
  moonGroup.userData.exportExclude = true;
  const moonTextureLoader = new THREE.TextureLoader();
  const moonPhotoTex = moonTextureLoader.load('/assets/moon.png');
  moonPhotoTex.colorSpace = THREE.SRGBColorSpace;
  moonPhotoTex.generateMipmaps = true;
  moonPhotoTex.minFilter = THREE.LinearMipmapLinearFilter;
  moonPhotoTex.magFilter = THREE.LinearFilter;

  const moonDiscMat = new THREE.SpriteMaterial({
    map: moonPhotoTex,
    color: 0xf4f7ff,
    transparent: true,
    opacity: 0,
    fog: false,
    depthWrite: false,
  });
  const moonDiscSprite = new THREE.Sprite(moonDiscMat);
  moonDiscSprite.scale.set(675, 675, 1);
  moonDiscSprite.renderOrder = -7;
  moonGroup.add(moonDiscSprite);

  const moonInnerGlowMat = new THREE.SpriteMaterial({
    map: textures.streetLightPool,
    color: 0xcbe2ff,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    fog: false,
    depthWrite: false,
  });
  const moonInnerGlow = new THREE.Sprite(moonInnerGlowMat);
  moonInnerGlow.scale.set(1220, 1220, 1);
  moonInnerGlow.renderOrder = -8;
  moonGroup.add(moonInnerGlow);

  const moonOuterGlowMat = new THREE.SpriteMaterial({
    map: textures.streetLightPool,
    color: 0x60a5fa,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    fog: false,
    depthWrite: false,
  });
  const moonOuterGlow = new THREE.Sprite(moonOuterGlowMat);
  moonOuterGlow.scale.set(2120, 2120, 1);
  moonOuterGlow.renderOrder = -9;
  moonGroup.add(moonOuterGlow);
  moonGroup.visible = false;
  disposables.push(moonPhotoTex, moonDiscMat, moonInnerGlowMat, moonOuterGlowMat);
  root.add(moonGroup);

  // Night Starfield Dome — crisp circular pinpoint stars with varied sizes, natural tints & gentle twinkle
  const starCount = 780;
  const starPos = new Float32Array(starCount * 3);
  const starCol = new Float32Array(starCount * 3);
  const starSizes = new Float32Array(starCount);
  const starPhases = new Float32Array(starCount);
  const sColor = new THREE.Color();
  for (let i = 0; i < starCount; i++) {
    const theta = ((i * 2.399963) % (Math.PI * 2));
    const u = 0.06 + ((i * 0.6180339) % 0.90);
    const r = 7100;
    const horiz = Math.sqrt(Math.max(0, 1 - u * u)) * r;
    starPos[i * 3] = Math.cos(theta) * horiz;
    starPos[i * 3 + 1] = u * r;
    starPos[i * 3 + 2] = Math.sin(theta) * horiz;
    const tint = i % 11 === 0 ? 0xffe8b6 : i % 4 === 0 ? 0xc2ddff : 0xf8fbff;
    sColor.setHex(tint);
    const brightness = 0.55 + ((i * 37) % 100) / 100 * 0.45;
    starCol[i * 3] = sColor.r * brightness;
    starCol[i * 3 + 1] = sColor.g * brightness;
    starCol[i * 3 + 2] = sColor.b * brightness;
    // Mostly delicate tiny pinpoints with occasional brighter guide stars
    const tier = i % 29 === 0 ? 3.8 : i % 7 === 0 ? 2.4 : 1.5;
    starSizes[i] = tier + ((i * 13) % 10) * 0.08;
    starPhases[i] = (i * 1.73) % (Math.PI * 2);
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  starGeo.setAttribute('color', new THREE.BufferAttribute(starCol, 3));
  starGeo.setAttribute('aSize', new THREE.BufferAttribute(starSizes, 1));
  starGeo.setAttribute('aPhase', new THREE.BufferAttribute(starPhases, 1));
  const starMat = new THREE.ShaderMaterial({
    uniforms: {
      uOpacity: { value: 0 },
      uTime: { value: 0 },
    },
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    fog: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute float aSize;
      attribute float aPhase;
      uniform float uTime;
      varying vec3 vColor;
      varying float vTwinkle;
      void main() {
        vColor = color;
        vTwinkle = 0.72 + 0.28 * sin(uTime * (1.2 + fract(aPhase) * 1.6) + aPhase * 6.28);
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = clamp(aSize * (1.15), 1.2, 5.2);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uOpacity;
      varying vec3 vColor;
      varying float vTwinkle;
      void main() {
        vec2 c = gl_PointCoord - vec2(0.5);
        float d = length(c);
        if (d > 0.5) discard;
        float core = 1.0 - smoothstep(0.0, 0.22, d);
        float halo = pow(1.0 - smoothstep(0.0, 0.5, d), 2.4) * 0.65;
        float alpha = clamp((core + halo) * vTwinkle * uOpacity, 0.0, 1.0);
        gl_FragColor = vec4(vColor, alpha);
      }
    `,
  });
  const starPoints = new THREE.Points(starGeo, starMat);
  starPoints.name = 'Dynamic_Starfield';
  starPoints.userData.exportExclude = true;
  starPoints.renderOrder = -9;
  starPoints.visible = false;
  disposables.push(starGeo, starMat);
  root.add(starPoints);

  interface DriftingCloud {
    group: THREE.Group;
    offsetX: number;
    baseY: number;
    offsetZ: number;
    speedX: number;
    speedZ: number;
    bobPhase: number;
  }
  // Hide legacy geometric cloud puffs — painterly anime cumulus banks & cirrus render directly in skyShader.ts
  const driftingClouds: DriftingCloud[] = [];
  const cloudMat = new THREE.MeshStandardMaterial({
    color: 0xf8fbff,
    emissive: 0xdbeafe,
    emissiveIntensity: 0.5,
    roughness: 0.94,
    flatShading: false,
    fog: false,
    transparent: true,
    opacity: 0.0,
  });
  disposables.push(cloudMat);

  // 5c. Birds Flying Across the Sky (periodic valley-corridor flocks visible near driver & garage skyline)
  interface BirdMember {
    pivot: THREE.Group;
    leftWing: THREE.Mesh;
    rightWing: THREE.Mesh;
    localX: number;
    localY: number;
    localZ: number;
    flapPhase: number;
  }
  interface SkyFlockPass {
    flockGroup: THREE.Group;
    birds: BirdMember[];
    anchorX: number;
    anchorZ: number;
    lastCycleIdx: number;
    relStartX: number;
    startY: number;
    relStartZ: number;
    relEndX: number;
    endY: number;
    relEndZ: number;
    arcLateral: number;
    cycleSec: number;
    activeSec: number;
    phaseOffset: number;
  }
  const skyFlocks: SkyFlockPass[] = [];
  {
    const birdMat = new THREE.MeshStandardMaterial({
      color: 0x171a21,
      roughness: 0.75,
      flatShading: true,
    });
    const wingGeo = new THREE.BoxGeometry(1.45, 0.08, 0.42);
    const bodyGeo = new THREE.ConeGeometry(0.18, 0.96, 5);
    bodyGeo.rotateX(Math.PI / 2);
    disposables.push(birdMat, wingGeo, bodyGeo);

    const flockDefs = [
      {
        relStartX: -260,
        startY: 126,
        relStartZ: 110,
        relEndX: 280,
        endY: 152,
        relEndZ: -260,
        arcLateral: 65,
        cycleSec: 22,
        activeSec: 16,
        phaseOffset: 2,
        count: 5,
      },
      {
        relStartX: 290,
        startY: 142,
        relStartZ: 60,
        relEndX: -250,
        endY: 168,
        relEndZ: -290,
        arcLateral: -75,
        cycleSec: 25,
        activeSec: 17,
        phaseOffset: 10,
        count: 4,
      },
      {
        relStartX: -190,
        startY: 134,
        relStartZ: -310,
        relEndX: 310,
        endY: 160,
        relEndZ: -80,
        arcLateral: 55,
        cycleSec: 28,
        activeSec: 18,
        phaseOffset: 16,
        count: 6,
      },
      {
        relStartX: -320,
        startY: 154,
        relStartZ: -120,
        relEndX: 190,
        endY: 180,
        relEndZ: -360,
        arcLateral: -85,
        cycleSec: 30,
        activeSec: 19,
        phaseOffset: 21,
        count: 4,
      },
      {
        relStartX: 160,
        startY: 128,
        relStartZ: -220,
        relEndX: -290,
        endY: 158,
        relEndZ: -95,
        arcLateral: 70,
        cycleSec: 26,
        activeSec: 17,
        phaseOffset: 6,
        count: 5,
      },
    ];

    flockDefs.forEach((def, fi) => {
      const flockGroup = new THREE.Group();
      flockGroup.name = `Dynamic_BirdFlock_${fi + 1}`;
      flockGroup.userData.exportExclude = true;
      const birds: BirdMember[] = [];
      for (let i = 0; i < def.count; i++) {
        const pivot = new THREE.Group();
        const body = new THREE.Mesh(bodyGeo, birdMat);
        pivot.add(body);
        const leftWing = new THREE.Mesh(wingGeo, birdMat);
        leftWing.position.x = -0.72;
        pivot.add(leftWing);
        const rightWing = new THREE.Mesh(wingGeo, birdMat);
        rightWing.position.x = 0.72;
        pivot.add(rightWing);
        pivot.scale.setScalar(1.45 + (i === 0 ? 0.16 : 0));

        // Natural V-formation offsets
        const side = i === 0 ? 0 : i % 2 === 1 ? -1 : 1;
        const rank = Math.ceil(i / 2);
        const localX = side * rank * 5.8;
        const localY = (i % 2) * 1.4 - rank * 0.4;
        const localZ = -rank * 4.8;
        pivot.position.set(localX, localY, localZ);
        flockGroup.add(pivot);
        birds.push({
          pivot,
          leftWing,
          rightWing,
          localX,
          localY,
          localZ,
          flapPhase: fi * 1.9 + i * 0.85,
        });
      }
      root.add(flockGroup);
      skyFlocks.push({
        flockGroup,
        birds,
        anchorX: -2220,
        anchorZ: 1120,
        lastCycleIdx: -1,
        relStartX: def.relStartX,
        startY: def.startY,
        relStartZ: def.relStartZ,
        relEndX: def.relEndX,
        endY: def.endY,
        relEndZ: def.relEndZ,
        arcLateral: def.arcLateral,
        cycleSec: def.cycleSec,
        activeSec: def.activeSec,
        phaseOffset: def.phaseOffset,
      });
    });
  }

  // 6. Permanent Stage Start Markers (visible in Free Roam so driver can spot stage entrances)
  const startBeaconGroup = new THREE.Group();
  startBeaconGroup.name = 'StageStartBeacons';
  startBeaconGroup.userData.exportExclude = true;
  root.add(startBeaconGroup);
  for (const evId of STAGE_EVENT_IDS) {
    const seg = getSegmentData(evId);
    const samp = seg.samples[0];
    const halfW = samp.width * 0.5 + 0.85;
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

  // 7. Dynamic Checkpoint Gates & Championship Finish Line Arch for Active Timed Stage
  const activeGatesGroup = new THREE.Group();
  activeGatesGroup.name = 'Dynamic_ActiveStageGates';
  activeGatesGroup.userData.exportExclude = true;
  root.add(activeGatesGroup);
  const gatePostMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.45 });
  const gatePostCapMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.7,
    roughness: 0.3,
  });
  disposables.push(gatePostMat, gatePostCapMat);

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
      if (isFinish) {
        const finishArch = createFinishLineArch(textures, samp.width);
        placeOnSample(finishArch, samp, 0, -0.02);
        activeGatesGroup.add(finishArch);
        return;
      }

      const halfW = samp.width * 0.5 + 0.55;
      const gate = new THREE.Group();
      placeOnSample(gate, samp, 0, 0);

      [-halfW, halfW].forEach((gx) => {
        const pole = new THREE.Mesh(
          new THREE.CylinderGeometry(0.11, 0.14, 2.7, 8),
          gatePostMat
        );
        pole.position.set(gx, 1.35, 0);
        gate.add(pole);

        const cap = new THREE.Mesh(new THREE.SphereGeometry(0.17, 8, 6), gatePostCapMat);
        cap.position.set(gx, 2.78, 0);
        gate.add(cap);
      });

      activeGatesGroup.add(gate);
    });
  };

  setActiveStageGates(career.selectedEvent);

  const _cloudSpan = 4800;
  const _cloudHalf = 2400;
  const _sunDirNorm = new THREE.Vector3(0.7, 0.35, -0.3).normalize();
  const _moonDirNorm = new THREE.Vector3(-0.35, 0.32, -0.88).normalize();
  const _cWhite = new THREE.Color(0xffffff);

  const updateAnimatedProps = (
    elapsedSec: number,
    focusX = 0,
    focusZ = 0,
    options?: SkyAnimationOptions
  ) => {
    // Move atmospheric sky dome & animate monotonic wind-driven clouds (zero wrap pop!)
    skyDome.position.set(focusX, 0, focusZ);
    skyUniforms.uCloudTime.value = elapsedSec;
    if (options?.skyTopColor) {
      skyUniforms.uTopColor.value.copy(options.skyTopColor);
    }
    if (options?.skyMidColor) {
      skyUniforms.uMidColor.value.copy(options.skyMidColor);
    }
    if (options?.skyHorizonColor) {
      skyUniforms.uHorizonColor.value.copy(options.skyHorizonColor);
    } else if (options?.skyTintColor) {
      skyUniforms.uHorizonColor.value.copy(options.skyTintColor);
    }
    if (options?.sunCoreColor) {
      skyUniforms.uSunColor.value.copy(options.sunCoreColor);
    }
    if (options?.cloudDiffuseColor) {
      skyUniforms.uCloudColor.value.copy(options.cloudDiffuseColor);
    }
    if (typeof options?.sunGlow === 'number') {
      skyUniforms.uSunGlow.value = options.sunGlow;
    }
    if (typeof options?.sunRays === 'number') {
      skyUniforms.uSunRays.value = options.sunRays;
    }
    if (typeof options?.cloudOpacity === 'number') {
      skyUniforms.uCloudOpacity.value = options.cloudOpacity;
    }
    if (typeof options?.cloudCoverage === 'number') {
      skyUniforms.uCloudCoverage.value = options.cloudCoverage;
    }
    if (typeof options?.cloudQuality === 'number') {
      skyUniforms.uCloudQuality.value = options.cloudQuality;
    }
    // Sync imported Himalayan GLB mountain atmospheric haze to active TOD horizon & sun direction
    if (importedMountains) {
      const mU = importedMountains.asset.uniforms;
      if (options?.skyHorizonColor) {
        mU.uHazeColor.value.copy(options.skyHorizonColor);
      } else if (options?.skyTintColor) {
        mU.uHazeColor.value.copy(options.skyTintColor);
      }
      if (options?.sunCoreColor) {
        mU.uAmbientTint.value.copy(options.sunCoreColor);
      }
      const nightBlend = Math.max(0, Math.min(1, options?.starOpacity ?? 0));
      mU.uHazeStrength.value = 0.36 + nightBlend * 0.12;
      mU.uFogCover.value = Math.max(0, Math.min(1, options?.fogCover ?? 0));
    }
    chunkManager.setWindTime(elapsedSec);

    // Animate river flow & sync atmospheric Fresnel sky reflections
    riverUniforms.uTime.value = elapsedSec;
    if (options?.skyTopColor) riverUniforms.uSkyTop.value.copy(options.skyTopColor);
    if (options?.skyHorizonColor) riverUniforms.uSkyHorizon.value.copy(options.skyHorizonColor);
    if (options?.sunCoreColor) riverUniforms.uSunColor.value.copy(options.sunCoreColor);

    // Update visible sun disc & sunset/morning atmospheric halo
    if (options?.sunDirection) {
      _sunDirNorm.copy(options.sunDirection).normalize();
      skyUniforms.uSunDir.value.copy(_sunDirNorm);
      riverUniforms.uSunDir.value.copy(_sunDirNorm);
      chunkManager.setSunDirection(_sunDirNorm);
      if (importedMountains) {
        importedMountains.asset.uniforms.uSunDir.value.copy(_sunDirNorm);
      }
    }
    const sunOpacity = options?.sunOpacity ?? 1;
    sunGroup.visible = sunOpacity > 0.02;
    if (sunGroup.visible) {
      sunGroup.position.set(
        focusX + _sunDirNorm.x * 6800,
        _sunDirNorm.y * 6800,
        focusZ + _sunDirNorm.z * 6800
      );
      sunGroup.lookAt(focusX, 80, focusZ);
      if (options?.sunCoreColor) sunCoreMat.color.copy(options.sunCoreColor);
      if (options?.sunHaloColor) sunHaloMat.color.copy(options.sunHaloColor);
      sunCoreMat.opacity = sunOpacity;
      if (typeof options?.sunHaloOpacity === 'number') {
        sunHaloMat.opacity = options.sunHaloOpacity * sunOpacity;
      }
      const rayLevel = (options?.sunRays ?? 0) * sunOpacity;
      sunRaysSprite.visible = rayLevel > 0.02;
      if (sunRaysSprite.visible) {
        sunRaysMat.opacity = rayLevel * 0.44;
        sunRaysMat.rotation = elapsedSec * 0.018;
        if (options?.sunHaloColor) sunRaysMat.color.copy(options.sunHaloColor).lerp(_cWhite, 0.35);
      }
    }

    // Update textured Moon & glow halo
    if (options?.moonDirection) {
      _moonDirNorm.copy(options.moonDirection).normalize();
    }
    const moonOpacity = options?.moonOpacity ?? 0;
    moonGroup.visible = moonOpacity > 0.02;
    if (moonGroup.visible) {
      moonGroup.position.set(
        focusX + _moonDirNorm.x * 6600,
        _moonDirNorm.y * 6600,
        focusZ + _moonDirNorm.z * 6600
      );
      moonDiscMat.opacity = moonOpacity;
      moonInnerGlowMat.opacity = moonOpacity * 0.2;
      moonOuterGlowMat.opacity = moonOpacity * 0.1;
    }

    // Update Night Starfield (pinpoint GLSL circular stars with subtle twinkle)
    const starOpacity = options?.starOpacity ?? 0;
    starPoints.visible = starOpacity > 0.02;
    if (starPoints.visible) {
      starPoints.position.set(focusX, 0, focusZ);
      starPoints.rotation.y = elapsedSec * 0.0018;
      starMat.uniforms.uOpacity.value = starOpacity * 0.94;
      starMat.uniforms.uTime.value = elapsedSec;
    }

    if (typeof options?.streetLightLevel === 'number') {
      chunkManager.setStreetLightLevel(options.streetLightLevel);
    }

    if (options?.cloudDiffuseColor) cloudMat.color.copy(options.cloudDiffuseColor);
    if (options?.cloudEmissiveColor) cloudMat.emissive.copy(options.cloudEmissiveColor);
    if (typeof options?.cloudEmissiveIntensity === 'number') {
      cloudMat.emissiveIntensity = options.cloudEmissiveIntensity;
    }

    // Drift 3D clouds cleanly within visible valley ring around driver
    for (let c = 0; c < driftingClouds.length; c++) {
      const cl = driftingClouds[c];
      const lx =
        ((((cl.offsetX + elapsedSec * cl.speedX + _cloudHalf) % _cloudSpan) + _cloudSpan) %
          _cloudSpan) -
        _cloudHalf;
      const lz =
        ((((cl.offsetZ + elapsedSec * cl.speedZ + _cloudHalf) % _cloudSpan) + _cloudSpan) %
          _cloudSpan) -
        _cloudHalf;
      const wy = cl.baseY + Math.sin(elapsedSec * 0.35 + cl.bobPhase) * 4.2;
      cl.group.position.set(focusX + lx, wy, focusZ + lz);
    }

    // Animate waving Nepal flags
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

    // Birds flying across valley sky — each flock latches onto local valley origin when its pass begins
    for (let fi = 0; fi < skyFlocks.length; fi++) {
      const fl = skyFlocks[fi];
      const totalElapsed = elapsedSec + fl.phaseOffset;
      const cycleIdx = Math.floor(totalElapsed / fl.cycleSec);
      const cyclePos = totalElapsed - cycleIdx * fl.cycleSec;
      if (cycleIdx !== fl.lastCycleIdx) {
        fl.lastCycleIdx = cycleIdx;
        fl.anchorX = focusX;
        fl.anchorZ = focusZ;
      }
      if (cyclePos > fl.activeSec) {
        fl.flockGroup.visible = false;
        continue;
      }
      fl.flockGroup.visible = true;
      const u = cyclePos / fl.activeSec;
      const du = 0.01;
      const sx = fl.anchorX + fl.relStartX;
      const sz = fl.anchorZ + fl.relStartZ;
      const ex = fl.anchorX + fl.relEndX;
      const ez = fl.anchorZ + fl.relEndZ;
      const evalPos = (t: number) => {
        const dx = ex - sx;
        const dz = ez - sz;
        const len = Math.hypot(dx, dz) || 1;
        const nx = -dz / len;
        const nz = dx / len;
        const arc = Math.sin(t * Math.PI) * fl.arcLateral;
        return {
          x: sx + dx * t + nx * arc,
          y: fl.startY + (fl.endY - fl.startY) * t + Math.sin(t * Math.PI) * 16,
          z: sz + dz * t + nz * arc,
        };
      };
      const p0 = evalPos(u);
      const p1 = evalPos(Math.min(1, u + du));
      fl.flockGroup.position.set(p0.x, p0.y, p0.z);
      fl.flockGroup.rotation.y = Math.atan2(p1.x - p0.x, p1.z - p0.z);

      for (let bi = 0; bi < fl.birds.length; bi++) {
        const bird = fl.birds[bi];
        const glideEnvelope = Math.max(
          0.18,
          Math.sin(elapsedSec * 0.75 + bird.flapPhase) * 0.55 + 0.55
        );
        const flap =
          Math.sin(elapsedSec * 5.6 + bird.flapPhase) * 0.48 * glideEnvelope;
        bird.leftWing.rotation.z = flap;
        bird.rightWing.rotation.z = -flap;
        bird.pivot.position.y =
          bird.localY + Math.sin(elapsedSec * 1.5 + bird.flapPhase) * 0.45;
      }
    }
  };

  return {
    root,
    chunkManager,
    terrainColliderHeightAt: terrainHeightAt,
    setActiveStageGates,
    setRoadWeatherVisuals,
    setImportedMountainAsset,
    updateAnimatedProps,
    dispose: () => {
      importedMountains?.dispose();
      chunkManager.dispose();
      disposables.forEach((d) => d.dispose());
    },
  };
}
