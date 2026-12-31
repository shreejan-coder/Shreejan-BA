import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createDetailedCar } from './carModels';
import {
  createMountedLicensePlates,
  findCarPlateAnchors,
  type CarPlateAnchors,
  type LicensePlateTextureInput,
} from './licensePlate';
import type { ProceduralTextureSet } from './textures';
import type { CarColorId, CareerState, CarModelId, UpgradeId } from './types';
import { attachSnowDustingShader, shouldDustLandmarkMaterial } from './weatherShaders';

const _landmarkMatCache = new Map<string, THREE.MeshStandardMaterial>();
const _texLandmarkMatCache = new WeakMap<
  ProceduralTextureSet,
  Map<string, THREE.MeshStandardMaterial>
>();

export function getLandmarkMat(
  key: string,
  params: THREE.MeshStandardMaterialParameters
): THREE.MeshStandardMaterial {
  let mat = _landmarkMatCache.get(key);
  if (!mat) {
    mat = new THREE.MeshStandardMaterial(params);
    if (shouldDustLandmarkMaterial(key, params)) {
      attachSnowDustingShader(mat, { kind: 'roof', cacheKey: `lm_${key}` });
    }
    _landmarkMatCache.set(key, mat);
  }
  return mat;
}

export function getTexLandmarkMat(
  textures: ProceduralTextureSet,
  key: string,
  params: THREE.MeshStandardMaterialParameters
): THREE.MeshStandardMaterial {
  let map = _texLandmarkMatCache.get(textures);
  if (!map) {
    map = new Map<string, THREE.MeshStandardMaterial>();
    _texLandmarkMatCache.set(textures, map);
  }
  let mat = map.get(key);
  if (!mat) {
    mat = new THREE.MeshStandardMaterial(params);
    if (shouldDustLandmarkMaterial(key, params)) {
      attachSnowDustingShader(mat, { kind: 'roof', cacheKey: `tlm_${key}` });
    }
    map.set(key, mat);
  }
  return mat;
}

export function mergeGroupByMaterial(group: THREE.Group): THREE.Group {
  group.updateMatrixWorld(true);
  const buckets = new Map<
    THREE.Material,
    { geos: THREE.BufferGeometry[]; castShadow: boolean; receiveShadow: boolean }
  >();
  const toRemove: THREE.Mesh[] = [];

  group.traverse((child) => {
    if (child instanceof THREE.Mesh && child.geometry && !Array.isArray(child.material)) {
      const mat = child.material;
      let geo = child.geometry.clone();
      geo.applyMatrix4(child.matrixWorld);
      if (geo.index) {
        const nonIdx = geo.toNonIndexed();
        geo.dispose();
        geo = nonIdx;
      }
      if (!geo.attributes.normal) {
        geo.computeVertexNormals();
      }
      if (!geo.attributes.uv) {
        const count = geo.attributes.position.count;
        geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
      }
      let bucket = buckets.get(mat);
      if (!bucket) {
        bucket = {
          geos: [],
          castShadow: child.castShadow,
          receiveShadow: child.receiveShadow,
        };
        buckets.set(mat, bucket);
      } else {
        bucket.castShadow = bucket.castShadow || child.castShadow;
        bucket.receiveShadow = bucket.receiveShadow || child.receiveShadow;
      }
      bucket.geos.push(geo);
      toRemove.push(child);
    }
  });

  if (toRemove.length <= 1) {
    buckets.forEach((b) => b.geos.forEach((g) => g.dispose()));
    return group;
  }

  for (const m of toRemove) {
    m.parent?.remove(m);
    m.geometry.dispose();
  }

  const out = new THREE.Group();
  for (const [mat, bucket] of buckets) {
    const merged = mergeGeometries(bucket.geos, false);
    bucket.geos.forEach((g) => g.dispose());
    if (merged) {
      const mesh = new THREE.Mesh(merged, mat);
      mesh.castShadow = bucket.castShadow;
      mesh.receiveShadow = bucket.receiveShadow;
      out.add(mesh);
    }
  }
  return out;
}

export interface RallyCarRig {
  group: THREE.Group;
  bodyGroup: THREE.Group;
  frontLeftSteer: THREE.Group;
  frontRightSteer: THREE.Group;
  wheelSpinGroups: THREE.Group[];
  brakeLightsMat: THREE.MeshStandardMaterial;
  brakeLightMats?: THREE.MeshStandardMaterial[];
  brakeGlowGroup?: THREE.Group;
  headlightMats?: THREE.MeshStandardMaterial[];
  shadowDisc: THREE.Mesh;
  customPivot?: THREE.Group;
  ownedMaterials?: THREE.Material[];
  ownedGeometries?: THREE.BufferGeometry[];
}

/**
 * Safely disposes materials & geometries created exclusively for a single car rig instance
 * (cloned body materials, brake lights, license plate face materials, shadow disc).
 * Shared GLB template geometries and shared textures are NEVER disposed here.
 */
export function disposeRallyCarRig(rig: RallyCarRig | null | undefined): void {
  if (!rig) return;
  const disposedMats = new Set<THREE.Material>();
  const safeDisposeMat = (m: THREE.Material | null | undefined) => {
    if (!m || disposedMats.has(m)) return;
    disposedMats.add(m);
    m.dispose();
  };
  if (rig.ownedMaterials) {
    for (const m of rig.ownedMaterials) {
      safeDisposeMat(m);
    }
  }
  safeDisposeMat(rig.brakeLightsMat);
  if (rig.brakeLightMats) {
    for (const m of rig.brakeLightMats) safeDisposeMat(m);
  }
  if (rig.brakeGlowGroup) {
    rig.brakeGlowGroup.traverse((obj) => {
      if (obj instanceof THREE.Sprite && obj.material instanceof THREE.Material) {
        safeDisposeMat(obj.material);
      }
    });
  }
  if (rig.shadowDisc) {
    const sm = rig.shadowDisc.material;
    if (Array.isArray(sm)) sm.forEach(safeDisposeMat);
    else safeDisposeMat(sm);
  }
  const disposedGeos = new Set<THREE.BufferGeometry>();
  const safeDisposeGeo = (g: THREE.BufferGeometry | null | undefined) => {
    if (!g || disposedGeos.has(g)) return;
    disposedGeos.add(g);
    g.dispose();
  };
  if (rig.ownedGeometries) {
    for (const g of rig.ownedGeometries) {
      safeDisposeGeo(g);
    }
  }
  if (rig.shadowDisc?.geometry) {
    safeDisposeGeo(rig.shadowDisc.geometry);
  }
}

export function createRallyCar(
  textures: ProceduralTextureSet,
  upgrade: UpgradeId | null,
  colorId: CarColorId = 'crimson',
  modelId: CarModelId = 'hatchback',
  plateTextures: LicensePlateTextureInput = textures.licensePlate
): RallyCarRig {
  return createDetailedCar(modelId, textures, upgrade, colorId, plateTextures);
}

export function createCustomRallyCar(
  textures: ProceduralTextureSet,
  modelTemplate: THREE.Group,
  adjustments: { rotationQuarterTurns: number; scale: number; yOffset: number },
  plateTextures: LicensePlateTextureInput = textures.licensePlate
): RallyCarRig {
  const group = new THREE.Group();
  const bodyGroup = new THREE.Group();
  group.add(bodyGroup);

  const customPivot = new THREE.Group();
  const cloned = modelTemplate.clone(true);
  customPivot.add(cloned);
  customPivot.rotation.y = adjustments.rotationQuarterTurns * (Math.PI / 2);
  customPivot.scale.setScalar(adjustments.scale);
  customPivot.position.y = adjustments.yOffset;
  bodyGroup.add(customPivot);
  bodyGroup.add(
    createMountedLicensePlates(
      plateTextures,
      findCarPlateAnchors(customPivot)
    )
  );

  const shadowDisc = new THREE.Mesh(
    new THREE.PlaneGeometry(2.6, 4.55),
    new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    })
  );
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowDisc.position.y = 0.044;
  shadowDisc.renderOrder = 3;
  group.add(shadowDisc);

  const brakeLightsMat = new THREE.MeshStandardMaterial({
    color: 0x450000,
    emissive: 0xff0000,
    emissiveIntensity: 0.14,
    roughness: 0.34,
    metalness: 0.05,
    envMapIntensity: 0.18,
    toneMapped: false,
  });

  return {
    group,
    bodyGroup,
    frontLeftSteer: new THREE.Group(),
    frontRightSteer: new THREE.Group(),
    wheelSpinGroups: [],
    brakeLightsMat,
    brakeLightMats: [brakeLightsMat],
    shadowDisc,
    customPivot,
  };
}

interface GlbWheelHub {
  kind: 'axle' | 'single';
  x: number;
  y: number;
  z: number;
  diameter: number;
  meshes: THREE.Mesh[];
}

export interface GlbWheelRigResult {
  frontLeftSteer: THREE.Group;
  frontRightSteer: THREE.Group;
  wheelSpinGroups: THREE.Group[];
}

/**
 * Inspects a normalized GLB car hierarchy (centered around X/Z=0, minY≈0, nose facing -Z)
 * and reparents tire and rim meshes onto centered spin pivots (plus front-wheel steer pivots
 * when left/right wheels are separate meshes) without altering static transforms.
 */
export function rigGlbCarWheels(bodyGroup: THREE.Group): GlbWheelRigResult {
  const frontLeftSteer = new THREE.Group();
  const frontRightSteer = new THREE.Group();
  const wheelSpinGroups: THREE.Group[] = [];

  bodyGroup.updateMatrixWorld(true);
  const invBody = new THREE.Matrix4().copy(bodyGroup.matrixWorld).invert();
  const relMat = new THREE.Matrix4();
  const meshBox = new THREE.Box3();
  const meshSize = new THREE.Vector3();
  const meshCenter = new THREE.Vector3();

  interface MeshEntry {
    mesh: THREE.Mesh;
    minY: number;
    sizeX: number;
    sizeY: number;
    sizeZ: number;
    cx: number;
    cy: number;
    cz: number;
  }

  const entries: MeshEntry[] = [];
  bodyGroup.traverse((child) => {
    if (!(child instanceof THREE.Mesh) || !child.geometry) return;
    if (!child.geometry.boundingBox) {
      child.geometry.computeBoundingBox();
    }
    const localBox = child.geometry.boundingBox;
    if (!localBox || localBox.isEmpty()) return;

    relMat.multiplyMatrices(invBody, child.matrixWorld);
    meshBox.copy(localBox).applyMatrix4(relMat);
    meshBox.getSize(meshSize);
    meshBox.getCenter(meshCenter);

    entries.push({
      mesh: child,
      minY: meshBox.min.y,
      sizeX: meshSize.x,
      sizeY: meshSize.y,
      sizeZ: meshSize.z,
      cx: meshCenter.x,
      cy: meshCenter.y,
      cz: meshCenter.z,
    });
  });

  const hubs: GlbWheelHub[] = [];
  const claimed = new Set<THREE.Mesh>();

  // Pass 1: Locate primary tire meshes (either full-axle dual tires or single-corner tires).
  for (const e of entries) {
    if (e.minY > 0.12) continue;
    if (e.sizeY < 0.42 || e.sizeY > 1.02 || e.sizeZ < 0.42 || e.sizeZ > 1.02) continue;
    if (Math.abs(e.sizeY - e.sizeZ) > 0.14) continue;
    if (Math.abs(e.cz) < 0.5) continue;

    const isAxle = e.sizeX >= 1.25 && Math.abs(e.cx) <= 0.28;
    const isSingle = e.sizeX >= 0.14 && e.sizeX < 1.15 && Math.abs(e.cx) >= 0.45;
    if (!isAxle && !isSingle) continue;

    const kind: 'axle' | 'single' = isAxle ? 'axle' : 'single';
    const hubX = kind === 'axle' ? 0 : e.cx;
    const diameter = Math.max(e.sizeY, e.sizeZ);

    // Group matching concentric tire parts at the same hub if split across meshes
    const existing = hubs.find(
      (h) =>
        h.kind === kind &&
        (kind === 'axle' || Math.abs(h.x - hubX) <= 0.2) &&
        Math.abs(h.y - e.cy) <= 0.08 &&
        Math.abs(h.z - e.cz) <= 0.08
    );
    if (existing) {
      existing.meshes.push(e.mesh);
      existing.diameter = Math.max(existing.diameter, diameter);
    } else {
      hubs.push({
        kind,
        x: hubX,
        y: e.cy,
        z: e.cz,
        diameter,
        meshes: [e.mesh],
      });
    }
    claimed.add(e.mesh);
  }

  // Pass 2: Attach concentric wheel rims, hubcaps, and center discs to their matching hub,
  // while skipping off-center brake calipers and narrow suspension axle rods.
  for (const e of entries) {
    if (claimed.has(e.mesh)) continue;
    if (e.sizeX > e.sizeY * 1.5 && e.sizeY < 0.25) continue;
    if (Math.abs(e.sizeY - e.sizeZ) > 0.09) continue;

    const match = hubs.find((h) => {
      if (e.sizeY < 0.12 || e.sizeY > h.diameter * 1.05) return false;
      if (e.sizeZ < 0.12 || e.sizeZ > h.diameter * 1.05) return false;
      if (Math.abs(e.cy - h.y) > 0.07 || Math.abs(e.cz - h.z) > 0.08) return false;
      if (h.kind === 'axle') {
        return e.sizeX >= 1.1 || Math.abs(e.cx) >= 0.45;
      }
      return Math.sign(e.cx) === Math.sign(h.x) && Math.abs(e.cx - h.x) <= 0.28;
    });
    if (match) {
      match.meshes.push(e.mesh);
      claimed.add(e.mesh);
    }
  }

  for (const hub of hubs) {
    const spinPivot = new THREE.Group();
    if (hub.kind === 'single' && hub.z < 0) {
      const steerGroup = hub.x < 0 ? frontLeftSteer : frontRightSteer;
      // Only populate each front steer pivot once
      if (!steerGroup.parent) {
        steerGroup.position.set(hub.x, hub.y, hub.z);
        bodyGroup.add(steerGroup);
        spinPivot.position.set(0, 0, 0);
        steerGroup.add(spinPivot);
      } else {
        spinPivot.position.set(hub.x, hub.y, hub.z);
        bodyGroup.add(spinPivot);
      }
    } else {
      spinPivot.position.set(hub.x, hub.y, hub.z);
      bodyGroup.add(spinPivot);
    }
    bodyGroup.updateMatrixWorld(true);
    for (const mesh of hub.meshes) {
      spinPivot.attach(mesh);
    }
    wheelSpinGroups.push(spinPivot);
  }

  return {
    frontLeftSteer,
    frontRightSteer,
    wheelSpinGroups,
  };
}

let cachedBrakeGlowTex: THREE.DataTexture | null = null;

function getBrakeGlowTexture(): THREE.DataTexture {
  if (cachedBrakeGlowTex) return cachedBrakeGlowTex;
  const size = 32;
  const data = new Uint8Array(size * size * 4);
  const half = (size - 1) * 0.5;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const r = Math.hypot((x - half) / half, (y - half) / half);
      const t = Math.max(0, 1 - r);
      const falloff = t * t;
      const idx = (y * size + x) * 4;
      data[idx] = 255;
      data[idx + 1] = 16;
      data[idx + 2] = 16;
      data[idx + 3] = Math.round(255 * falloff);
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  cachedBrakeGlowTex = tex;
  return tex;
}

function isRearBrakeMaterial(
  mat: THREE.Material,
  meshName: string
): mat is THREE.MeshStandardMaterial {
  if (!(mat instanceof THREE.MeshStandardMaterial)) return false;
  const mn = (mat.name || '').toLowerCase();
  const objName = meshName.toLowerCase();
  if (
    mn.includes('bright') ||
    mn.includes('tail') ||
    mn.includes('brake') ||
    objName.includes('tail') ||
    objName.includes('brake') ||
    objName.includes('bright')
  ) {
    return true;
  }
  if (
    mat.emissive &&
    mat.emissive.r > 0.35 &&
    mat.emissive.g < 0.28 &&
    mat.emissive.b < 0.28
  ) {
    return true;
  }
  return false;
}

function extractBrakeGlowPositions(
  mesh: THREE.Mesh,
  relMat: THREE.Matrix4,
  fallbackCenter: THREE.Vector3,
  box: THREE.Box3
): THREE.Vector3[] {
  const posAttr = mesh.geometry.getAttribute('position');
  if (!posAttr || posAttr.count === 0) {
    return [new THREE.Vector3(fallbackCenter.x, fallbackCenter.y, box.max.z)];
  }
  const v = new THREE.Vector3();
  let lCount = 0;
  let lSumX = 0;
  let lSumY = 0;
  let lMaxZ = -Infinity;
  let rCount = 0;
  let rSumX = 0;
  let rSumY = 0;
  let rMaxZ = -Infinity;

  for (let i = 0; i < posAttr.count; i++) {
    v.fromBufferAttribute(posAttr, i).applyMatrix4(relMat);
    if (v.x < -0.15) {
      lCount++;
      lSumX += v.x;
      lSumY += v.y;
      if (v.z > lMaxZ) lMaxZ = v.z;
    } else if (v.x > 0.15) {
      rCount++;
      rSumX += v.x;
      rSumY += v.y;
      if (v.z > rMaxZ) rMaxZ = v.z;
    }
  }

  const out: THREE.Vector3[] = [];
  if (lCount > 0) {
    out.push(new THREE.Vector3(lSumX / lCount, lSumY / lCount, lMaxZ));
  }
  if (rCount > 0) {
    out.push(new THREE.Vector3(rSumX / rCount, rSumY / rCount, rMaxZ));
  }
  if (out.length === 0) {
    out.push(new THREE.Vector3(fallbackCenter.x, fallbackCenter.y, box.max.z));
  }
  return out;
}

function setupGlbBrakeLights(
  bodyGroup: THREE.Group,
  brakeLightsMat: THREE.MeshStandardMaterial,
  scaledLengthZ: number
): {
  brakeLightMats: THREE.MeshStandardMaterial[];
  brakeGlowGroup: THREE.Group;
} {
  bodyGroup.updateMatrixWorld(true);
  const invBody = new THREE.Matrix4().copy(bodyGroup.matrixWorld).invert();
  const relMat = new THREE.Matrix4();
  const box = new THREE.Box3();
  const center = new THREE.Vector3();

  const clonedBySource = new Map<THREE.Material, THREE.MeshStandardMaterial>();
  const brakeLightMats: THREE.MeshStandardMaterial[] = [];
  const glowTargets: THREE.Vector3[] = [];

  bodyGroup.traverse((child) => {
    if (!(child instanceof THREE.Mesh) || !child.geometry) return;
    if (!child.geometry.boundingBox) {
      child.geometry.computeBoundingBox();
    }
    const localBox = child.geometry.boundingBox;
    if (!localBox || localBox.isEmpty()) return;

    relMat.multiplyMatrices(invBody, child.matrixWorld);
    box.copy(localBox).applyMatrix4(relMat);
    box.getCenter(center);

    // Strictly target rear-half meshes only (never touch front headlights at z < 0)
    if (center.z <= 0.9) return;

    const handleMaterial = (mat: THREE.Material): THREE.MeshStandardMaterial | null => {
      if (!isRearBrakeMaterial(mat, child.name)) return null;
      let cloned = clonedBySource.get(mat);
      if (!cloned) {
        cloned = mat.clone();
        cloned.color.setHex(0x450000);
        cloned.emissive.setHex(0xff0000);
        cloned.emissiveIntensity = 0.14;
        cloned.roughness = 0.34;
        cloned.metalness = 0.05;
        cloned.envMapIntensity = 0.18;
        cloned.toneMapped = false;
        cloned.needsUpdate = true;
        clonedBySource.set(mat, cloned);
        brakeLightMats.push(cloned);
      }
      return cloned;
    };

    let matchedMesh = false;
    if (Array.isArray(child.material)) {
      const updated = child.material.map((m) => {
        const replacement = handleMaterial(m);
        if (replacement) {
          matchedMesh = true;
          return replacement;
        }
        return m;
      });
      if (matchedMesh) {
        child.material = updated;
      }
    } else if (child.material) {
      const replacement = handleMaterial(child.material);
      if (replacement) {
        child.material = replacement;
        matchedMesh = true;
      }
    }

    if (matchedMesh) {
      glowTargets.push(...extractBrakeGlowPositions(child, relMat, center, box));
    }
  });

  // Fallback sleek LED rear brake light bars for GLB cars without separate rear lamp meshes
  if (brakeLightMats.length === 0) {
    const raycaster = new THREE.Raycaster();
    const origin = new THREE.Vector3();
    const dir = new THREE.Vector3(0, 0, -1);
    const housingMat = new THREE.MeshStandardMaterial({
      color: 0x18181b,
      roughness: 0.45,
      metalness: 0.35,
    });
    const lensGeo = new THREE.BoxGeometry(0.24, 0.044, 0.022);
    const housingGeo = new THREE.BoxGeometry(0.27, 0.064, 0.02);

    const mountGroup = new THREE.Group();
    mountGroup.name = 'fallback-rear-brake-lights';

    for (const side of [-1, 1] as const) {
      const sx = side * 0.56;
      let hitY = 0.65;
      let hitZ = scaledLengthZ * 0.465;

      for (const candidateY of [0.66, 0.62, 0.7, 0.56]) {
        origin.set(sx, candidateY, 3.2);
        raycaster.set(origin, dir);
        const hits = raycaster.intersectObject(bodyGroup, true);
        const rearHit = hits.find((h) => h.point.z > 1.2 && h.point.z < 2.6);
        if (rearHit) {
          hitY = candidateY;
          hitZ = rearHit.point.z;
          break;
        }
      }

      const unit = new THREE.Group();
      unit.position.set(sx, hitY, hitZ + 0.012);
      unit.rotation.y = side * 0.12;

      const housing = new THREE.Mesh(housingGeo, housingMat);
      const lens = new THREE.Mesh(lensGeo, brakeLightsMat);
      lens.position.z = 0.008;
      unit.add(housing, lens);
      mountGroup.add(unit);

      glowTargets.push(new THREE.Vector3(sx, hitY, hitZ + 0.035));
    }

    bodyGroup.add(mountGroup);
    brakeLightMats.push(brakeLightsMat);
  }

  const brakeGlowGroup = new THREE.Group();
  brakeGlowGroup.name = 'rear-brake-glow';
  brakeGlowGroup.visible = false;

  const spriteMat = new THREE.SpriteMaterial({
    map: getBrakeGlowTexture(),
    color: 0xff1010,
    transparent: true,
    opacity: 0.78,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });

  for (const pt of glowTargets) {
    const halo = new THREE.Sprite(spriteMat);
    halo.position.set(pt.x, pt.y, pt.z + 0.04);
    halo.scale.set(0.68, 0.36, 1);
    brakeGlowGroup.add(halo);
  }
  bodyGroup.add(brakeGlowGroup);

  return { brakeLightMats, brakeGlowGroup };
}

export function createGlbRallyCar(
  textures: ProceduralTextureSet,
  template: THREE.Group,
  scaledWidthX = 1.9,
  scaledLengthZ = 4.15,
  plateAnchors?: CarPlateAnchors,
  plateTextures: LicensePlateTextureInput = textures.licensePlate
): RallyCarRig {
  const group = new THREE.Group();
  const bodyGroup = new THREE.Group();
  group.add(bodyGroup);

  const cloned = template.clone(true);
  // Ensure every car instance owns independent material instances (textures stay shared)
  // so lighting/roughness adjustments or tinting on one car never mutate another car or template.
  const clonedMaterials = new Map<THREE.Material, THREE.Material>();
  const cloneUniqueMaterial = (mat: THREE.Material): THREE.Material => {
    const existing = clonedMaterials.get(mat);
    if (existing) return existing;
    const copy = mat.clone();
    clonedMaterials.set(mat, copy);
    return copy;
  };
  cloned.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh) || !obj.material) return;
    if (Array.isArray(obj.material)) {
      obj.material = obj.material.map(cloneUniqueMaterial);
    } else {
      obj.material = cloneUniqueMaterial(obj.material);
    }
  });
  bodyGroup.add(cloned);

  const resolvedAnchors =
    plateAnchors ??
    findCarPlateAnchors(cloned, {
      defaultRearZ: scaledLengthZ * 0.49,
      defaultFrontZ: -scaledLengthZ * 0.49,
    });
  const platesGroup = createMountedLicensePlates(plateTextures, resolvedAnchors);
  const ownedMaterials: THREE.Material[] = [...clonedMaterials.values()];
  platesGroup.traverse((obj) => {
    if (obj instanceof THREE.Mesh && obj.material) {
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (!ownedMaterials.includes(m)) ownedMaterials.push(m);
      }
    }
  });
  bodyGroup.add(platesGroup);

  const brakeLightsMat = new THREE.MeshStandardMaterial({
    color: 0x450000,
    emissive: 0xff0000,
    emissiveIntensity: 0.14,
    roughness: 0.34,
    metalness: 0.05,
    envMapIntensity: 0.18,
    toneMapped: false,
  });
  ownedMaterials.push(brakeLightsMat);
  const { brakeLightMats, brakeGlowGroup } = setupGlbBrakeLights(
    bodyGroup,
    brakeLightsMat,
    scaledLengthZ
  );

  const wheelRig = rigGlbCarWheels(bodyGroup);

  const shadowGeo = new THREE.PlaneGeometry(
    Math.max(2.15, scaledWidthX * 1.18),
    Math.max(4.25, scaledLengthZ * 1.07)
  );
  const shadowMat = new THREE.MeshBasicMaterial({
    map: textures.contactShadow,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  });
  const shadowDisc = new THREE.Mesh(shadowGeo, shadowMat);
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowDisc.position.y = 0.044;
  shadowDisc.renderOrder = 3;
  group.add(shadowDisc);
  ownedMaterials.push(shadowMat);

  return {
    group,
    bodyGroup,
    frontLeftSteer: wheelRig.frontLeftSteer,
    frontRightSteer: wheelRig.frontRightSteer,
    wheelSpinGroups: wheelRig.wheelSpinGroups,
    brakeLightsMat,
    brakeLightMats,
    brakeGlowGroup,
    shadowDisc,
    ownedMaterials,
    ownedGeometries: [shadowGeo],
  };
}

export function createWorkshopBuilding(
  textures: ProceduralTextureSet,
  career: CareerState
): THREE.Group {
  const g = new THREE.Group();

  const plasterMat = getLandmarkMat('ws_plaster', {
    color: 0xede6d6,
    roughness: 0.88,
  });
  const skirtMat = getLandmarkMat('ws_skirt', {
    color: 0xb85233,
    roughness: 0.84,
  });
  const stoneMat = getTexLandmarkMat(textures, 'ws_stone', {
    map: textures.stoneWall,
    roughness: 0.92,
  });
  const roofMat = getTexLandmarkMat(textures, 'ws_roof', {
    map: textures.slateRoof,
    roughness: 0.48,
    metalness: 0.42,
  });
  const canopyMetalMat = getTexLandmarkMat(textures, 'ws_canopy', {
    map: textures.rustyRoof,
    color: 0xcbd5e1,
    roughness: 0.46,
    metalness: 0.52,
  });
  const steelDarkMat = getLandmarkMat('ws_steelDark', {
    color: 0x1e293b,
    roughness: 0.42,
    metalness: 0.65,
  });
  const steelTrimMat = getLandmarkMat('ws_steelTrim', {
    color: 0x334155,
    roughness: 0.48,
    metalness: 0.55,
  });
  const shutterMat = getLandmarkMat('ws_shutter', {
    color: 0x1d4ed8,
    roughness: 0.38,
    metalness: 0.52,
  });
  const shutterRibMat = getLandmarkMat('ws_shutterRib', {
    color: 0x1e3a8a,
    roughness: 0.45,
    metalness: 0.5,
  });
  const concreteMat = getLandmarkMat('ws_concrete', {
    color: 0x6b6761,
    roughness: 0.9,
  });
  const padTopMat = getLandmarkMat('ws_padTop', {
    color: 0x87837c,
    roughness: 0.86,
  });
  const hazardYellowMat = getLandmarkMat('ws_yellow', {
    color: 0xf59e0b,
    roughness: 0.38,
    metalness: 0.25,
  });
  const blueAccentMat = getLandmarkMat('ws_blue', {
    color: 0x0284c7,
    roughness: 0.4,
    metalness: 0.35,
  });
  const windowGlowMat = getLandmarkMat('ws_winGlow', {
    color: 0xfef3c7,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.55,
    roughness: 0.22,
    metalness: 0.15,
  });
  const ledStripMat = getLandmarkMat('ws_led', {
    color: 0xf8fafc,
    emissive: 0xfef08a,
    emissiveIntensity: 1.45,
    roughness: 0.2,
  });
  const woodMat = getLandmarkMat('ws_wood', {
    color: 0x784a26,
    roughness: 0.8,
  });

  // 1. Deep stone retaining plinth + concrete forecourt apron + safety curb & bay stripes
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(10.6, 6.8, 13.2), stoneMat);
  plinth.position.set(0, -3.42, 0);
  plinth.receiveShadow = true;
  g.add(plinth);

  const apronCap = new THREE.Mesh(new THREE.BoxGeometry(10.85, 0.16, 13.45), padTopMat);
  apronCap.position.set(0, 0.02, 0);
  apronCap.receiveShadow = true;
  g.add(apronCap);

  // Roadside curb accent + painted service bay apron guide stripes
  for (let i = 0; i < 6; i++) {
    const curbBlock = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.12, 1.9),
      i % 2 === 0 ? hazardYellowMat : steelDarkMat
    );
    curbBlock.position.set(5.32, 0.07, -5.2 + i * 2.08);
    g.add(curbBlock);
  }
  for (const bz of [-2.8, 1.6]) {
    const guideLine = new THREE.Mesh(
      new THREE.BoxGeometry(2.35, 0.02, 0.12),
      hazardYellowMat
    );
    guideLine.position.set(3.95, 0.105, bz);
    g.add(guideLine);
  }

  // 2. Main masonry workshop block with corner pilasters, dado sill & Himalayan fascia stripe
  const body = new THREE.Mesh(new THREE.BoxGeometry(7.3, 4.05, 10.6), plasterMat);
  body.position.set(-1.35, 2.08, 0);
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);

  const baseSkirt = new THREE.Mesh(new THREE.BoxGeometry(7.38, 1.05, 10.68), skirtMat);
  baseSkirt.position.set(-1.35, 0.6, 0);
  g.add(baseSkirt);

  const dadoCap = new THREE.Mesh(new THREE.BoxGeometry(7.46, 0.12, 10.76), concreteMat);
  dadoCap.position.set(-1.35, 1.16, 0);
  g.add(dadoCap);

  // Corner masonry pilasters
  for (const px of [-5.0, 2.3]) {
    for (const pz of [-5.28, 5.28]) {
      const pilaster = new THREE.Mesh(new THREE.BoxGeometry(0.42, 4.12, 0.42), stoneMat);
      pilaster.position.set(px, 2.1, pz);
      pilaster.castShadow = true;
      g.add(pilaster);
    }
  }

  // Upper racing-stripe livery band wrapped around the masonry cornice
  const stripeBlue = new THREE.Mesh(new THREE.BoxGeometry(7.44, 0.22, 10.72), blueAccentMat);
  stripeBlue.position.set(-1.35, 3.88, 0);
  g.add(stripeBlue);
  const stripeAmber = new THREE.Mesh(new THREE.BoxGeometry(7.46, 0.09, 10.74), hazardYellowMat);
  stripeAmber.position.set(-1.35, 3.72, 0);
  g.add(stripeAmber);

  // 3. Framed recessed service bay & ribbed blue rolling shutter facing the road (+X)
  const bayTopFrame = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.24, 4.75), steelDarkMat);
  bayTopFrame.position.set(2.34, 2.95, -0.6);
  g.add(bayTopFrame);

  for (const jz of [-2.86, 1.66]) {
    const jamb = new THREE.Mesh(new THREE.BoxGeometry(0.32, 2.86, 0.24), steelDarkMat);
    jamb.position.set(2.34, 1.5, jz);
    g.add(jamb);
  }

  const shutter = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.75, 4.28), shutterMat);
  shutter.position.set(2.3, 1.46, -0.6);
  g.add(shutter);

  for (let i = 0; i < 8; i++) {
    const rib = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.06, 4.24), shutterRibMat);
    rib.position.set(2.32, 0.34 + i * 0.33, -0.6);
    g.add(rib);
  }

  // Safety yellow/black protective bollards flanking the garage bay entrance
  for (const bz of [-3.12, 1.92]) {
    const bollardBase = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.14, 10), steelDarkMat);
    bollardBase.position.set(2.75, 0.16, bz);
    g.add(bollardBase);
    const bollardPost = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.85, 10), hazardYellowMat);
    bollardPost.position.set(2.75, 0.62, bz);
    bollardPost.castShadow = true;
    g.add(bollardPost);
    const bollardCap = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.12, 10), steelDarkMat);
    bollardCap.position.set(2.75, 1.04, bz);
    g.add(bollardCap);
  }

  // Framed "ग्यारेज" main sign board + twin gooseneck overhead bay lamps
  const signBack = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.18, 4.1), steelDarkMat);
  signBack.position.set(2.38, 3.55, -0.6);
  g.add(signBack);
  const signBoard = new THREE.Mesh(
    new THREE.BoxGeometry(0.12, 1.04, 3.92),
    getTexLandmarkMat(textures, 'ws_sign', { map: textures.garageSign, roughness: 0.45 })
  );
  signBoard.position.set(2.44, 3.55, -0.6);
  g.add(signBoard);

  for (const lz of [-1.95, 0.75]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.07, 0.07), steelDarkMat);
    arm.position.set(2.68, 4.18, lz);
    g.add(arm);
    const shade = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.16, 10), steelDarkMat);
    shade.position.set(2.94, 4.1, lz);
    g.add(shade);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 8), ledStripMat);
    bulb.position.set(2.94, 4.02, lz);
    g.add(bulb);
  }

  // 4. Front Office Door + Window on +X & Multi-Pane Glowing Windows on Side Walls (-Z / +Z)
  const addFramedWindow = (
    cx: number,
    cy: number,
    cz: number,
    width: number,
    height: number,
    axis: 'x' | 'z',
    facingSign: 1 | -1
  ) => {
    const frameDepth = 0.2;
    const fW = axis === 'z' ? width + 0.18 : frameDepth;
    const fD = axis === 'z' ? frameDepth : width + 0.18;
    const outer = new THREE.Mesh(new THREE.BoxGeometry(fW, height + 0.18, fD), steelDarkMat);
    outer.position.set(cx, cy, cz);
    g.add(outer);

    const gW = axis === 'z' ? width : 0.14;
    const gD = axis === 'z' ? 0.14 : width;
    const glass = new THREE.Mesh(new THREE.BoxGeometry(gW, height, gD), windowGlowMat);
    glass.position.set(
      cx + (axis === 'x' ? facingSign * 0.04 : 0),
      cy,
      cz + (axis === 'z' ? facingSign * 0.04 : 0)
    );
    g.add(glass);

    // Horizontal & vertical window mullions
    const mW = axis === 'z' ? width + 0.04 : 0.18;
    const mD = axis === 'z' ? 0.18 : width + 0.04;
    const hBar = new THREE.Mesh(new THREE.BoxGeometry(mW, 0.06, mD), steelDarkMat);
    hBar.position.set(cx, cy, cz);
    g.add(hBar);
    const vBar = new THREE.Mesh(
      new THREE.BoxGeometry(axis === 'z' ? 0.06 : 0.18, height + 0.02, axis === 'z' ? 0.18 : 0.06),
      steelDarkMat
    );
    vBar.position.set(cx, cy, cz);
    g.add(vBar);

    // Concrete sill ledge below window
    const sW = axis === 'z' ? width + 0.28 : 0.34;
    const sD = axis === 'z' ? 0.34 : width + 0.28;
    const sill = new THREE.Mesh(new THREE.BoxGeometry(sW, 0.1, sD), concreteMat);
    sill.position.set(
      cx + (axis === 'x' ? facingSign * 0.08 : 0),
      cy - height * 0.5 - 0.09,
      cz + (axis === 'z' ? facingSign * 0.08 : 0)
    );
    g.add(sill);
  };

  // Front office door (x = 2.3, z = 3.25)
  const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(0.22, 2.25, 1.18), steelDarkMat);
  doorFrame.position.set(2.3, 1.22, 3.25);
  g.add(doorFrame);
  const doorLeaf = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.1, 0.98), woodMat);
  doorLeaf.position.set(2.34, 1.18, 3.25);
  g.add(doorLeaf);
  const doorWindow = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.65, 0.56), windowGlowMat);
  doorWindow.position.set(2.35, 1.66, 3.25);
  g.add(doorWindow);
  const doorStep = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.14, 1.35), concreteMat);
  doorStep.position.set(2.58, 0.12, 3.25);
  g.add(doorStep);

  // Front office window (x = 2.3, z = -3.9)
  addFramedWindow(2.3, 2.05, -3.95, 1.35, 1.05, 'x', 1);

  // Twin side windows + louver vents along -Z wall (prominent in showroom & start view!)
  addFramedWindow(-2.85, 2.2, -5.3, 1.75, 1.12, 'z', -1);
  addFramedWindow(0.15, 2.2, -5.3, 1.75, 1.12, 'z', -1);
  const sideVent = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.52, 0.16), steelTrimMat);
  sideVent.position.set(-4.15, 3.15, -5.32);
  g.add(sideVent);
  const downspout = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 3.9, 8), steelTrimMat);
  downspout.position.set(-4.75, 2.05, -5.36);
  g.add(downspout);

  // Opposite +Z side window & electrical panel
  addFramedWindow(-1.35, 2.2, 5.3, 1.9, 1.12, 'z', 1);
  const elecBox = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.8, 0.2), steelTrimMat);
  elecBox.position.set(1.2, 1.65, 5.34);
  g.add(elecBox);

  // 5. Sloped Corrugated Roof, Under-Eave Rafters, Front Steel Service Canopy & Rooftop Tank
  const roof = new THREE.Mesh(new THREE.BoxGeometry(8.5, 0.22, 11.6), roofMat);
  roof.position.set(-1.15, 4.35, 0);
  roof.rotation.z = -0.11;
  roof.castShadow = true;
  g.add(roof);

  // Visible steel fascia + gutter edge
  const gutter = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.16, 11.68), steelDarkMat);
  gutter.position.set(3.05, 3.88, 0);
  g.add(gutter);

  // Under-eave timber rafters along -Z and +Z
  for (let i = -3; i <= 3; i++) {
    const rafter = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.18, 11.45), woodMat);
    rafter.position.set(-1.15 + i * 1.12, 4.18 - i * 0.123, 0);
    g.add(rafter);
  }

  // Rooftop black water tank on steel frame + workshop vent chimney
  const tankStand = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.65, 1.35), steelDarkMat);
  tankStand.position.set(-3.1, 4.78, 3.1);
  g.add(tankStand);
  const tankMat = getLandmarkMat('ws_tank', { color: 0x0f172a, roughness: 0.45 });
  const waterTank = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 1.28, 14), tankMat);
  waterTank.position.set(-3.1, 5.65, 3.1);
  waterTank.castShadow = true;
  g.add(waterTank);
  const tankLid = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.34, 0.12, 12), hazardYellowMat);
  tankLid.position.set(-3.1, 6.33, 3.1);
  g.add(tankLid);
  const chimney = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 1.05, 10), steelTrimMat);
  chimney.position.set(-2.9, 5.05, -2.6);
  g.add(chimney);
  const chimneyCap = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.14, 10), steelDarkMat);
  chimneyCap.position.set(-2.9, 5.62, -2.6);
  g.add(chimneyCap);

  // Road-facing steel service canopy overhang supported by 3 I-beam columns
  const canopyRoof = new THREE.Mesh(new THREE.BoxGeometry(2.55, 0.14, 9.8), canopyMetalMat);
  canopyRoof.position.set(3.52, 3.22, -0.35);
  canopyRoof.rotation.z = -0.09;
  canopyRoof.castShadow = true;
  g.add(canopyRoof);

  const canopyFascia = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.24, 9.86), blueAccentMat);
  canopyFascia.position.set(4.78, 3.08, -0.35);
  g.add(canopyFascia);
  const canopyTrim = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.08, 9.88), hazardYellowMat);
  canopyTrim.position.set(4.79, 2.96, -0.35);
  g.add(canopyTrim);

  // Under-canopy warm LED strip lights
  for (const lz of [-2.3, 1.4]) {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.06, 2.2), ledStripMat);
    strip.position.set(3.6, 3.12, lz);
    g.add(strip);
  }

  for (const cz of [-4.75, 2.15, 4.25]) {
    const plinthPad = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.16, 0.42), concreteMat);
    plinthPad.position.set(4.58, 0.16, cz);
    g.add(plinthPad);
    const col = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.95, 0.18), steelDarkMat);
    col.position.set(4.58, 1.65, cz);
    col.castShadow = true;
    g.add(col);
    const brace = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.1, 0.1), steelTrimMat);
    brace.position.set(4.25, 2.86, cz);
    brace.rotation.z = 0.55;
    g.add(brace);
  }

  // 6. Forecourt Service Props: Mechanic Tool Chest, Tire Rack, Fuel/Air Station & Oil Drums
  const cabinetMat = getLandmarkMat('ws_cabinet', { color: 0xb91c1c, roughness: 0.42, metalness: 0.35 });
  const cabinet = new THREE.Mesh(new THREE.BoxGeometry(0.68, 1.08, 1.05), cabinetMat);
  cabinet.position.set(2.9, 0.62, 4.35);
  cabinet.castShadow = true;
  g.add(cabinet);
  const cabinetTop = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.06, 1.09), steelDarkMat);
  cabinetTop.position.set(2.9, 1.19, 4.35);
  g.add(cabinetTop);

  // Upright Rally Tire Display Rack outside bay
  const rackFrame = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.14, 1.45), steelDarkMat);
  rackFrame.position.set(3.0, 0.18, 2.35);
  g.add(rackFrame);
  for (const rz of [1.72, 2.98]) {
    const upright = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.92, 0.08), steelDarkMat);
    upright.position.set(3.0, 0.64, rz);
    g.add(upright);
  }
  const spareTireMat = getLandmarkMat('ws_sparetire', { color: 0x1c1917, roughness: 0.9 });
  const wheelGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.22, 12);
  wheelGeo.rotateZ(Math.PI / 2);
  for (let i = 0; i < 4; i++) {
    const t = new THREE.Mesh(wheelGeo, spareTireMat);
    t.position.set(3.02, 0.52, 1.9 + i * 0.28);
    t.rotation.y = Math.PI / 2;
    t.castShadow = true;
    g.add(t);
  }

  // Vintage Fuel / Air Service Pump at front -Z corner (x = 4.15, z = -3.95)
  const pumpBase = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.16, 0.72), concreteMat);
  pumpBase.position.set(4.15, 0.16, -3.95);
  g.add(pumpBase);
  const pumpBody = new THREE.Mesh(new THREE.BoxGeometry(0.46, 1.48, 0.54), cabinetMat);
  pumpBody.position.set(4.15, 0.98, -3.95);
  pumpBody.castShadow = true;
  g.add(pumpBody);
  const pumpDial = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.38, 0.38), windowGlowMat);
  pumpDial.position.set(4.15, 1.38, -3.95);
  g.add(pumpDial);
  const pumpCrown = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, 0.18, 12), hazardYellowMat);
  pumpCrown.position.set(4.15, 1.8, -3.95);
  g.add(pumpCrown);

  // Pair of workshop oil drums + orange safety cones
  for (let d = 0; d < 2; d++) {
    const drum = new THREE.Mesh(
      new THREE.CylinderGeometry(0.27, 0.27, 0.86, 12),
      d === 0 ? blueAccentMat : hazardYellowMat
    );
    drum.position.set(2.92, 0.52, -4.95 + d * 0.62);
    drum.castShadow = true;
    g.add(drum);
  }
  const coneMat = getLandmarkMat('ws_cone', { color: 0xf97316, roughness: 0.45 });
  for (const cz of [-5.5, 5.1]) {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.56, 10), coneMat);
    cone.position.set(4.85, 0.36, cz);
    cone.castShadow = true;
    g.add(cone);
  }

  // 7. Terracotta planters & alpine shrubs
  const potMat = getLandmarkMat('ws_pot', { color: 0xb45309, roughness: 0.85 });
  const bushMat = getLandmarkMat('ws_bush', { color: 0x15803d, roughness: 0.85 });
  const bloomMat = getLandmarkMat('ws_bloom', { color: 0xdc2626, roughness: 0.7 });
  for (const pz of [-5.8, 5.5]) {
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.22, 0.38, 8), potMat);
    pot.position.set(3.2, 0.26, pz);
    pot.castShadow = true;
    g.add(pot);
    const shrub = new THREE.Mesh(new THREE.DodecahedronGeometry(0.32, 0), bushMat);
    shrub.position.set(3.2, 0.58, pz);
    shrub.castShadow = true;
    g.add(shrub);
    const bloom = new THREE.Mesh(new THREE.DodecahedronGeometry(0.11, 0), bloomMat);
    bloom.position.set(3.34, 0.68, pz + 0.08);
    g.add(bloom);
  }

  // 8. Nepali prayer flags strung cleanly along the front canopy eave
  const prayerColors = [0x2563eb, 0xf8fafc, 0xdc2626, 0x16a34a, 0xfacc15];
  for (let i = 0; i < 12; i++) {
    const pColor = prayerColors[i % prayerColors.length];
    const flag = new THREE.Mesh(
      new THREE.PlaneGeometry(0.34, 0.28),
      getLandmarkMat(`prayer_ds_${pColor}`, {
        color: pColor,
        roughness: 0.75,
        side: THREE.DoubleSide,
      })
    );
    const zPos = -4.9 + i * 0.82;
    const sag = Math.sin((i / 11) * Math.PI) * 0.16;
    flag.position.set(4.82, 2.86 - sag, zPos);
    flag.rotation.y = Math.PI / 2;
    flag.rotation.z = (i % 2 === 0 ? 1 : -1) * 0.06;
    g.add(flag);
  }

  // 9. Career upgrade props when unlocked
  if (career.unlockedUpgrades.length > 0 || career.selectedUpgrade) {
    const stackGeo = new THREE.CylinderGeometry(0.38, 0.38, 0.24, 12);
    for (let i = 0; i < 2; i++) {
      const rt = new THREE.Mesh(stackGeo, spareTireMat);
      rt.position.set(3.6, 0.2 + i * 0.26, -5.2);
      rt.castShadow = true;
      g.add(rt);
    }
    const jerryCan = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.46, 0.24), cabinetMat);
    jerryCan.position.set(3.45, 0.32, -5.75);
    g.add(jerryCan);
  }

  return mergeGroupByMaterial(g);
}

export function createTeaShop(textures: ProceduralTextureSet): THREE.Group {
  const g = new THREE.Group();

  const wallMat = getLandmarkMat('tea_wall', {
    color: 0xe6dfd3,
    roughness: 0.9,
  });
  const baseMat = getLandmarkMat('tea_base', {
    color: 0xb05436,
    roughness: 0.86,
  });
  const roofMat = getTexLandmarkMat(textures, 'tea_roof', {
    map: textures.rustyRoof,
    roughness: 0.58,
    metalness: 0.42,
  });
  const blueMat = getLandmarkMat('blue_trim', {
    color: 0x1d68a8,
    roughness: 0.56,
  });
  const darkWoodMat = getLandmarkMat('tea_darkwood', {
    color: 0x4d321d,
    roughness: 0.85,
  });
  const woodMat = getLandmarkMat('tea_wood', {
    color: 0x7c502b,
    roughness: 0.8,
  });
  const stoneMat = getTexLandmarkMat(textures, 'stone_wall', {
    map: textures.stoneWall,
    roughness: 0.92,
  });
  const darkInteriorMat = getLandmarkMat('recess_dark', {
    color: 0x261d17,
    roughness: 0.95,
  });

  // Stepped dry-stone terrace plinth + front step connecting toward roadside (-X faces road)
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(7.6, 7.0, 7.8), stoneMat);
  plinth.position.set(0.1, -3.46, 0);
  plinth.receiveShadow = true;
  g.add(plinth);

  for (let s = 0; s < 3; s++) {
    const step = new THREE.Mesh(
      new THREE.BoxGeometry(0.48, 0.24, 1.8),
      stoneMat
    );
    step.position.set(-3.9 - s * 0.44, -0.14 - s * 0.22, 1.9);
    g.add(step);
  }

  // Main plaster body + terracotta lower band (front faces -X toward road)
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(4.4, 2.85, 5.8), wallMat);
  cabin.position.set(0.9, 1.46, 0);
  cabin.castShadow = true;
  cabin.receiveShadow = true;
  g.add(cabin);

  const skirt = new THREE.Mesh(new THREE.BoxGeometry(4.46, 0.95, 5.86), baseMat);
  skirt.position.set(0.9, 0.52, 0);
  g.add(skirt);

  // Sloped weathered corrugated metal roof with overhang
  const roof = new THREE.Mesh(new THREE.BoxGeometry(6.1, 0.14, 6.7), roofMat);
  roof.position.set(0.55, 3.08, 0);
  roof.rotation.z = 0.2;
  roof.castShadow = true;
  g.add(roof);

  // Recessed dark interior serving bay on front (-X)
  const bay = new THREE.Mesh(
    new THREE.BoxGeometry(0.32, 1.15, 2.15),
    darkInteriorMat
  );
  bay.position.set(-1.18, 1.58, -0.45);
  g.add(bay);

  // Wooden interior shelves + aluminum tea kettle + biscuit jars
  const shelf = new THREE.Mesh(
    new THREE.BoxGeometry(0.24, 0.06, 1.95),
    woodMat
  );
  shelf.position.set(-1.16, 1.56, -0.45);
  g.add(shelf);

  const kettle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.13, 0.16, 0.26, 8),
    getLandmarkMat('tea_kettle', { color: 0xd1d5db, roughness: 0.28, metalness: 0.84 })
  );
  kettle.position.set(-1.18, 1.24, -0.85);
  g.add(kettle);

  const jarMat = getLandmarkMat('tea_jar', { color: 0xf59e0b, roughness: 0.35 });
  [-0.35, -0.05, 0.25].forEach((jz) => {
    const jar = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.22, 7), jarMat);
    jar.position.set(-1.16, 1.72, jz);
    g.add(jar);
  });

  // Blue serving window frame & open louvered blue shutters
  const sill = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.1, 2.3), blueMat);
  sill.position.set(-1.32, 1.0, -0.45);
  g.add(sill);

  const lintel = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.12, 2.35), blueMat);
  lintel.position.set(-1.32, 2.2, -0.45);
  g.add(lintel);

  [-1.78, 0.88].forEach((sz) => {
    const shutter = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 1.12, 0.56),
      blueMat
    );
    shutter.position.set(-1.35, 1.6, sz);
    g.add(shutter);
  });

  // Blue plank side door on front-right
  const door = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.88, 0.92), blueMat);
  door.position.set(-1.32, 0.98, 1.9);
  g.add(door);

  // "चिया पसल" sign mounted neatly above window
  const sign = new THREE.Mesh(
    new THREE.BoxGeometry(0.12, 0.72, 2.55),
    getTexLandmarkMat(textures, 'tea_sign', { map: textures.teaShopSign, roughness: 0.5 })
  );
  sign.position.set(-1.42, 2.66, -0.35);
  g.add(sign);

  // Outdoor wooden table & bench on the stone veranda
  const tableTop = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.08, 2.05), woodMat);
  tableTop.position.set(-2.35, 0.72, -0.45);
  tableTop.castShadow = true;
  g.add(tableTop);
  [-1.25, 0.35].forEach((lz) => {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.68, 0.1), darkWoodMat);
    leg.position.set(-2.35, 0.36, lz);
    g.add(leg);
  });

  const benchTop = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.08, 1.95), woodMat);
  benchTop.position.set(-3.05, 0.44, -0.45);
  benchTop.castShadow = true;
  g.add(benchTop);
  [-1.2, 0.3].forEach((lz) => {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.4, 0.1), darkWoodMat);
    leg.position.set(-3.05, 0.22, lz);
    g.add(leg);
  });

  // Terracotta plant pot at corner
  const pot = new THREE.Mesh(
    new THREE.CylinderGeometry(0.24, 0.17, 0.34, 8),
    baseMat
  );
  pot.position.set(-2.6, 0.2, 2.65);
  g.add(pot);
  const bush = new THREE.Mesh(
    new THREE.DodecahedronGeometry(0.34, 0),
    getLandmarkMat('tea_bush', { color: 0x4d7c2b, roughness: 0.85, flatShading: true })
  );
  bush.position.set(-2.6, 0.54, 2.65);
  g.add(bush);

  // Parked hillside scooter beside the veranda steps
  addScooterProp(g, -3.3, 0.04, 3.15, 0.35);

  return mergeGroupByMaterial(g);
}

function addScooterProp(
  g: THREE.Group,
  x: number,
  y: number,
  z: number,
  rotY = 0
): void {
  const scGroup = new THREE.Group();
  const bodyMat = getLandmarkMat('sc_body', { color: 0xb91c1c, roughness: 0.42 });
  const tireMat = getLandmarkMat('sc_tire', { color: 0x1c1917, roughness: 0.9 });
  const seatMat = getLandmarkMat('sc_seat', { color: 0x292524, roughness: 0.82 });
  const chromeMat = getLandmarkMat('sc_chrome', {
    color: 0xd4d4d8,
    roughness: 0.3,
    metalness: 0.75,
  });

  const wGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.12, 10);
  wGeo.rotateZ(Math.PI / 2);
  [-0.58, 0.56].forEach((wz) => {
    const wheel = new THREE.Mesh(wGeo, tireMat);
    wheel.position.set(0, 0.22, wz);
    scGroup.add(wheel);
  });

  const deck = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.14, 1.05), bodyMat);
  deck.position.set(0, 0.32, 0);
  scGroup.add(deck);

  const rearBody = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.38, 0.65), bodyMat);
  rearBody.position.set(0, 0.56, 0.28);
  scGroup.add(rearBody);

  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.14, 0.64), seatMat);
  seat.position.set(0, 0.78, 0.24);
  scGroup.add(seat);

  const apron = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.62, 0.16), bodyMat);
  apron.position.set(0, 0.62, -0.45);
  apron.rotation.x = -0.22;
  scGroup.add(apron);

  const handlebar = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.08, 0.1), chromeMat);
  handlebar.position.set(0, 1.02, -0.48);
  scGroup.add(handlebar);

  scGroup.position.set(x, y, z);
  scGroup.rotation.y = rotY;
  g.add(scGroup);
}

/**
 * Ochre two-story Nepalese farmhouse matching houses.png left building:
 * warm ochre plaster + terracotta skirt, exposed carved timber balcony with
 * hanging golden maize, blue mullioned windows/door, slate gable roof, stacked
 * firewood + bamboo basket, and stepped stone terrace + front stairs.
 */
function createGableInfillGeometry(widthX: number, depthZ: number, peakHeight: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-depthZ * 0.5, 0);
  shape.lineTo(depthZ * 0.5, 0);
  shape.lineTo(0, peakHeight);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: widthX,
    bevelEnabled: false,
  });
  geo.rotateY(Math.PI / 2);
  geo.translate(-widthX * 0.5, 0, 0);
  return geo;
}

export function createOchreFarmhouse(textures: ProceduralTextureSet): THREE.Group {
  const g = new THREE.Group();

  const plasterMat = getLandmarkMat('ochre_plaster', {
    color: 0xe2bc7e,
    roughness: 0.9,
  });
  const skirtMat = getLandmarkMat('ochre_skirt', {
    color: 0xb65235,
    roughness: 0.86,
  });
  const blueMat = getLandmarkMat('blue_trim', {
    color: 0x1d68a8,
    roughness: 0.55,
  });
  const woodMat = getLandmarkMat('ochre_wood', {
    color: 0x5d3920,
    roughness: 0.84,
  });
  const roofMat = getTexLandmarkMat(textures, 'slate_roof', {
    map: textures.slateRoof,
    roughness: 0.72,
  });
  const stoneMat = getTexLandmarkMat(textures, 'stone_wall', {
    map: textures.stoneWall,
    roughness: 0.92,
  });

  const w = 6.6;
  const d = 5.0;
  const h = 4.9;

  // Deep stepped dry-stone foundation plinth & connecting front steps (+Z)
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(w + 1.4, 7.2, d + 2.0), stoneMat);
  plinth.position.set(0, -3.55, 0.45);
  plinth.receiveShadow = true;
  g.add(plinth);

  for (let s = 0; s < 4; s++) {
    const step = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.25, 0.46), stoneMat);
    step.position.set(-0.2, -0.14 - s * 0.22, d * 0.5 + 1.05 + s * 0.42);
    g.add(step);
  }

  // Main masonry walls + terracotta lower band
  const wall = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), plasterMat);
  wall.position.y = h * 0.5 + 0.05;
  wall.castShadow = true;
  wall.receiveShadow = true;
  g.add(wall);

  const skirt = new THREE.Mesh(new THREE.BoxGeometry(w + 0.08, 1.25, d + 0.08), skirtMat);
  skirt.position.y = 0.67;
  g.add(skirt);

  const recessMat = getLandmarkMat('recess_1c', {
    color: 0x1c1613,
    roughness: 0.92,
  });

  // Ground-floor blue plank door & recessed mullioned windows
  const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(1.04, 2.02, 0.12), blueMat);
  doorFrame.position.set(-0.1, 1.04, d * 0.5 + 0.02);
  g.add(doorFrame);
  const doorRecess = new THREE.Mesh(new THREE.BoxGeometry(0.74, 1.82, 0.15), recessMat);
  doorRecess.position.set(-0.1, 1.01, d * 0.5 + 0.03);
  g.add(doorRecess);

  [-1.95, 1.95].forEach((wx) => {
    const winFrame = new THREE.Mesh(new THREE.BoxGeometry(1.02, 1.04, 0.12), blueMat);
    winFrame.position.set(wx, 1.42, d * 0.5 + 0.02);
    g.add(winFrame);
    const winPane = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.74, 0.15), recessMat);
    winPane.position.set(wx, 1.42, d * 0.5 + 0.03);
    g.add(winPane);
  });

  // Closed triangular gable infill walls + rear & both-side windows
  const gableInfill = new THREE.Mesh(createGableInfillGeometry(w - 0.04, d - 0.04, 1.05), plasterMat);
  gableInfill.position.y = h + 0.02;
  gableInfill.castShadow = true;
  gableInfill.receiveShadow = true;
  g.add(gableInfill);

  // Side upper gable windows (both -X and +X walls) + lower side windows
  [-w * 0.5 - 0.02, w * 0.5 + 0.02].forEach((sx) => {
    const sideWin = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.94, 0.94), blueMat);
    sideWin.position.set(sx, 3.45, 0);
    g.add(sideWin);
    const sidePane = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.68, 0.66), recessMat);
    sidePane.position.set(sx, 3.45, 0);
    g.add(sidePane);
  });

  // Rear (-Z) mullioned windows across ground and upper floor
  [-1.75, 1.75].forEach((wx) => {
    [1.65, 3.6].forEach((wy) => {
      const rwFrame = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.96, 0.12), blueMat);
      rwFrame.position.set(wx, wy, -d * 0.5 - 0.02);
      g.add(rwFrame);
      const rwPane = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.68, 0.15), recessMat);
      rwPane.position.set(wx, wy, -d * 0.5 - 0.03);
      g.add(rwPane);
    });
  });

  // Upper timber balcony deck, joists, ground-supporting carved veranda posts & slatted railing
  const balcDeck = new THREE.Mesh(new THREE.BoxGeometry(w * 0.84, 0.18, 1.28), woodMat);
  balcDeck.position.set(0.1, 2.48, d * 0.5 + 0.6);
  balcDeck.castShadow = true;
  g.add(balcDeck);

  [-2.5, 2.65].forEach((gx) => {
    const groundPost = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.52, 0.16), woodMat);
    groundPost.position.set(gx, 1.26, d * 0.5 + 1.14);
    groundPost.castShadow = true;
    g.add(groundPost);
  });

  const balcRailTop = new THREE.Mesh(new THREE.BoxGeometry(w * 0.84, 0.12, 0.12), woodMat);
  balcRailTop.position.set(0.1, 3.22, d * 0.5 + 1.16);
  g.add(balcRailTop);

  const balcRailFill = new THREE.Mesh(new THREE.BoxGeometry(w * 0.82, 0.56, 0.08), woodMat);
  balcRailFill.position.set(0.1, 2.86, d * 0.5 + 1.14);
  g.add(balcRailFill);

  [-2.5, -0.8, 0.9, 2.65].forEach((px) => {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.35, 0.14), woodMat);
    post.position.set(px, 3.66, d * 0.5 + 1.14);
    post.castShadow = true;
    g.add(post);
  });

  // Bundles of golden maize (makai) hanging under the eaves!
  const cornMat = getLandmarkMat('ochre_corn', { color: 0xf59e0b, roughness: 0.62 });
  [-1.6, -0.3, 0.9, 1.85].forEach((cx) => {
    const bundle = new THREE.Group();
    for (let k = 0; k < 3; k++) {
      const cob = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.44, 5), cornMat);
      cob.rotation.x = Math.PI;
      cob.rotation.z = (k - 1) * 0.18;
      cob.position.set((k - 1) * 0.12, 0, 0);
      bundle.add(cob);
    }
    bundle.position.set(cx, 4.35, d * 0.5 + 1.02);
    g.add(bundle);
  });

  // Slate-tiled pitched gable roof with visible thickness & timber fascia rafters
  const roofLeft = new THREE.Mesh(new THREE.BoxGeometry(w + 1.15, 0.22, d * 0.72), roofMat);
  roofLeft.position.set(0, h + 0.54, -d * 0.22);
  roofLeft.rotation.x = -0.36;
  roofLeft.castShadow = true;
  g.add(roofLeft);

  const roofRight = new THREE.Mesh(new THREE.BoxGeometry(w + 1.15, 0.22, d * 0.84), roofMat);
  roofRight.position.set(0, h + 0.46, d * 0.31);
  roofRight.rotation.x = 0.36;
  roofRight.castShadow = true;
  g.add(roofRight);

  const ridgeCap = new THREE.Mesh(new THREE.BoxGeometry(w + 1.2, 0.18, 0.36), roofMat);
  ridgeCap.position.set(0, h + 1.08, 0);
  g.add(ridgeCap);

  // Stacked firewood + flower pot beside entrance
  const logGeo = new THREE.CylinderGeometry(0.12, 0.12, 0.75, 6);
  logGeo.rotateX(Math.PI / 2);
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 4 - row; col++) {
      const log = new THREE.Mesh(logGeo, woodMat);
      log.position.set(-w * 0.5 - 0.32, 0.16 + row * 0.21, -0.5 + col * 0.24 + row * 0.12);
      g.add(log);
    }
  }
  const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.18, 0.32, 8), skirtMat);
  pot.position.set(-1.6, 0.2, d * 0.5 + 0.7);
  g.add(pot);
  const flowerBush = new THREE.Mesh(
    new THREE.DodecahedronGeometry(0.32, 0),
    getLandmarkMat('ochre_flowerbush', { color: 0xdc2626, roughness: 0.7, flatShading: true })
  );
  flowerBush.position.set(-1.6, 0.52, d * 0.5 + 0.7);
  g.add(flowerBush);

  return mergeGroupByMaterial(g);
}

/**
 * Exposed-stone cottage with slate roof & chimney matching houses.png upper-right building.
 */
export function createStoneCottage(textures: ProceduralTextureSet): THREE.Group {
  const g = new THREE.Group();

  const stoneMat = getTexLandmarkMat(textures, 'cottage_stone', {
    map: textures.stoneWall,
    color: 0xd6cfc2,
    roughness: 0.94,
  });
  const roofMat = getTexLandmarkMat(textures, 'cottage_roof', {
    map: textures.slateRoof,
    roughness: 0.74,
  });
  const blueMat = getLandmarkMat('blue_trim', {
    color: 0x1d68a8,
    roughness: 0.56,
  });
  const woodMat = getLandmarkMat('cottage_wood', {
    color: 0x5c3a21,
    roughness: 0.85,
  });

  const w = 5.4;
  const d = 4.4;
  const h = 3.5;

  const plinth = new THREE.Mesh(new THREE.BoxGeometry(w + 1.0, 7.2, d + 1.4), stoneMat);
  plinth.position.set(0, -3.56, 0.25);
  plinth.receiveShadow = true;
  g.add(plinth);

  for (let s = 0; s < 4; s++) {
    const step = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.25, 0.45), stoneMat);
    step.position.set(0.6, -0.15 - s * 0.22, d * 0.5 + 0.75 + s * 0.42);
    g.add(step);
  }

  const wall = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), stoneMat);
  wall.position.y = h * 0.5 + 0.04;
  wall.castShadow = true;
  wall.receiveShadow = true;
  g.add(wall);

  const recessMat = getLandmarkMat('recess_1c', {
    color: 0x1c1613,
    roughness: 0.92,
  });

  const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(0.98, 1.92, 0.12), woodMat);
  doorFrame.position.set(0.6, 0.98, d * 0.5 + 0.02);
  g.add(doorFrame);
  const doorPane = new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.72, 0.15), recessMat);
  doorPane.position.set(0.6, 0.95, d * 0.5 + 0.03);
  g.add(doorPane);

  [-1.2, 2.0].forEach((wx) => {
    const win = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.94, 0.12), blueMat);
    win.position.set(wx, 1.85, d * 0.5 + 0.02);
    g.add(win);
    const pane = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.66, 0.15), recessMat);
    pane.position.set(wx, 1.85, d * 0.5 + 0.03);
    g.add(pane);
  });

  [-w * 0.5 - 0.02, w * 0.5 + 0.02].forEach((sx) => {
    const sideWin = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.9, 0.9), blueMat);
    sideWin.position.set(sx, 2.0, 0);
    g.add(sideWin);
    const sidePane = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.64, 0.64), recessMat);
    sidePane.position.set(sx, 2.0, 0);
    g.add(sidePane);
  });

  [-1.3, 1.3].forEach((wx) => {
    const rw = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.9, 0.12), blueMat);
    rw.position.set(wx, 1.85, -d * 0.5 - 0.02);
    g.add(rw);
    const rp = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.64, 0.15), recessMat);
    rp.position.set(wx, 1.85, -d * 0.5 - 0.03);
    g.add(rp);
  });

  const gableWall = new THREE.Mesh(createGableInfillGeometry(w - 0.04, d - 0.04, 0.82), stoneMat);
  gableWall.position.y = h + 0.02;
  gableWall.castShadow = true;
  gableWall.receiveShadow = true;
  g.add(gableWall);

  // Wooden front porch beam & posts flanking door
  [-0.25, 1.45].forEach((px) => {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.4, 0.14), woodMat);
    post.position.set(px, 1.22, d * 0.5 + 0.45);
    g.add(post);
  });
  const awning = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.14, 0.95), roofMat);
  awning.position.set(0.6, 2.45, d * 0.5 + 0.42);
  awning.rotation.x = 0.25;
  g.add(awning);

  const roofL = new THREE.Mesh(new THREE.BoxGeometry(w + 0.95, 0.2, d * 0.68), roofMat);
  roofL.position.set(0, h + 0.42, -d * 0.22);
  roofL.rotation.x = -0.35;
  roofL.castShadow = true;
  g.add(roofL);

  const roofR = new THREE.Mesh(new THREE.BoxGeometry(w + 0.95, 0.2, d * 0.68), roofMat);
  roofR.position.set(0, h + 0.42, d * 0.22);
  roofR.rotation.x = 0.35;
  roofR.castShadow = true;
  g.add(roofR);

  const ridge = new THREE.Mesh(new THREE.BoxGeometry(w + 1.0, 0.16, 0.32), roofMat);
  ridge.position.set(0, h + 0.86, 0);
  g.add(ridge);

  // Stone chimney
  const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.75, 1.35, 0.75), stoneMat);
  chimney.position.set(1.5, h + 0.85, -0.3);
  chimney.castShadow = true;
  g.add(chimney);

  return mergeGroupByMaterial(g);
}

/**
 * Nepali two-storey plastered masonry house with corrugated metal roof,
 * rooftop black HDPE water tank, front ground-meeting stairs, and optional parked scooter.
 */
export function createTwoStoreyMasonryHome(
  textures: ProceduralTextureSet,
  withScooter = false
): THREE.Group {
  const g = new THREE.Group();
  const plasterMat = getLandmarkMat('two_plaster', { color: 0xf1eadb, roughness: 0.88 });
  const skirtMat = getLandmarkMat('two_skirt', { color: 0xb45334, roughness: 0.86 });
  const blueMat = getLandmarkMat('two_blue', { color: 0x0284c7, roughness: 0.55 });
  const roofMat = getTexLandmarkMat(textures, 'two_roof', {
    map: textures.rustyRoof,
    roughness: 0.56,
    metalness: 0.38,
  });
  const stoneMat = getTexLandmarkMat(textures, 'stone_wall', { map: textures.stoneWall, roughness: 0.92 });
  const recessMat = getLandmarkMat('recess_1c', { color: 0x1c1613, roughness: 0.94 });
  const tankMat = getLandmarkMat('two_tank', { color: 0x18181b, roughness: 0.55 });

  const w = 6.8;
  const d = 5.2;
  const h = 5.4;

  const plinth = new THREE.Mesh(new THREE.BoxGeometry(w + 1.2, 7.2, d + 1.8), stoneMat);
  plinth.position.set(0, -3.55, 0.35);
  plinth.receiveShadow = true;
  g.add(plinth);

  for (let s = 0; s < 4; s++) {
    const step = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.24, 0.45), stoneMat);
    step.position.set(-0.6, -0.14 - s * 0.22, d * 0.5 + 0.9 + s * 0.42);
    g.add(step);
  }

  const wall = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), plasterMat);
  wall.position.y = h * 0.5 + 0.05;
  wall.castShadow = true;
  wall.receiveShadow = true;
  g.add(wall);

  const skirt = new THREE.Mesh(new THREE.BoxGeometry(w + 0.08, 1.35, d + 0.08), skirtMat);
  skirt.position.y = 0.7;
  g.add(skirt);

  // Mid concrete floor slab band + recessed windows on 2 levels
  const band = new THREE.Mesh(new THREE.BoxGeometry(w + 0.34, 0.22, d + 0.34), stoneMat);
  band.position.y = 2.85;
  g.add(band);

  const doorF = new THREE.Mesh(new THREE.BoxGeometry(1.0, 1.95, 0.14), blueMat);
  doorF.position.set(-0.6, 1.02, d * 0.5 + 0.02);
  g.add(doorF);
  const doorP = new THREE.Mesh(new THREE.BoxGeometry(0.72, 1.76, 0.17), recessMat);
  doorP.position.set(-0.6, 0.98, d * 0.5 + 0.03);
  g.add(doorP);

  [1.45, -2.1].forEach((wx) => {
    const wf = new THREE.Mesh(new THREE.BoxGeometry(1.0, 1.0, 0.14), blueMat);
    wf.position.set(wx, 1.5, d * 0.5 + 0.02);
    g.add(wf);
    const wp = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.72, 0.17), recessMat);
    wp.position.set(wx, 1.5, d * 0.5 + 0.03);
    g.add(wp);
  });

  [-1.9, 0.0, 1.9].forEach((wx) => {
    const wf = new THREE.Mesh(new THREE.BoxGeometry(1.05, 1.05, 0.14), blueMat);
    wf.position.set(wx, 4.15, d * 0.5 + 0.02);
    g.add(wf);
    const wp = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.76, 0.17), recessMat);
    wp.position.set(wx, 4.15, d * 0.5 + 0.03);
    g.add(wp);
  });

  [-w * 0.5 - 0.02, w * 0.5 + 0.02].forEach((sx) => {
    [1.6, 4.1].forEach((wy) => {
      const wf = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.0, 1.0), blueMat);
      wf.position.set(sx, wy, 0);
      g.add(wf);
      const wp = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.72, 0.72), recessMat);
      wp.position.set(sx, wy, 0);
      g.add(wp);
    });
  });

  // Rear (-Z) windows
  [-1.85, 1.85].forEach((wx) => {
    [1.65, 4.15].forEach((wy) => {
      const wf = new THREE.Mesh(new THREE.BoxGeometry(1.0, 1.0, 0.14), blueMat);
      wf.position.set(wx, wy, -d * 0.5 - 0.02);
      g.add(wf);
      const wp = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.72, 0.17), recessMat);
      wp.position.set(wx, wy, -d * 0.5 - 0.03);
      g.add(wp);
    });
  });

  // Sloped corrugated zinc roof + parapet wall trim underneath
  const roofBand = new THREE.Mesh(new THREE.BoxGeometry(w + 0.18, 0.24, d + 0.18), stoneMat);
  roofBand.position.set(0, h + 0.08, 0);
  g.add(roofBand);

  const roof = new THREE.Mesh(new THREE.BoxGeometry(w + 1.1, 0.18, d + 1.3), roofMat);
  roof.position.set(0, h + 0.34, 0.1);
  roof.rotation.x = 0.14;
  roof.castShadow = true;
  g.add(roof);

  // Rooftop black HDPE water tank (Hilltop / Sintex style)
  const tankStand = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.45, 1.1), stoneMat);
  tankStand.position.set(-1.9, h + 0.35, -1.2);
  g.add(tankStand);
  const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.56, 1.15, 10), tankMat);
  tank.position.set(-1.9, h + 1.08, -1.2);
  tank.castShadow = true;
  g.add(tank);

  if (withScooter) {
    addScooterProp(g, 2.25, 0.06, d * 0.5 + 0.92, -0.45);
  }

  return mergeGroupByMaterial(g);
}

/**
 * Lightweight 3-mesh distant village home for opposite valley ridges & terrace clusters.
 */
export function createDistantHouse(variant = 0): THREE.Group {
  const g = new THREE.Group();
  const wallColors = [0xe4c790, 0xd8cfc2, 0xf0e9da, 0xdcb478];
  const roofColors = [0x475569, 0x8a5b44, 0x3b444f, 0x738291];
  const wallColor = wallColors[variant % wallColors.length];
  const roofColor = roofColors[variant % roofColors.length];
  const wallMat = getLandmarkMat(`dist_wall_${wallColor}`, {
    color: wallColor,
    roughness: 0.92,
    flatShading: true,
  });
  const roofMat = getLandmarkMat(`dist_roof_${roofColor}`, {
    color: roofColor,
    roughness: 0.72,
    flatShading: true,
  });
  const baseMat = getLandmarkMat('dist_base', {
    color: 0x766957,
    roughness: 0.94,
    flatShading: true,
  });

  const w = 5.4 + (variant % 2) * 1.4;
  const d = 4.4;
  const h = 3.2 + (variant % 3) * 0.8;

  const plinth = new THREE.Mesh(new THREE.BoxGeometry(w + 0.8, 7.2, d + 0.8), baseMat);
  plinth.position.y = -3.6;
  g.add(plinth);

  const wall = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat);
  wall.position.y = h * 0.5;
  g.add(wall);

  const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.max(w, d) * 0.78, 1.5, 4), roofMat);
  roof.position.y = h + 0.72;
  roof.rotation.y = Math.PI * 0.25;
  g.add(roof);

  return mergeGroupByMaterial(g);
}

export function createVillageHouse(
  textures: ProceduralTextureSet,
  variant = 0
): THREE.Group {
  if (variant % 4 === 0) return createOchreFarmhouse(textures);
  if (variant % 4 === 1) return createStoneCottage(textures);
  if (variant % 4 === 3) return createTwoStoreyMasonryHome(textures, false);

  // Compact cream-and-terracotta slate-roofed village dwelling
  const g = new THREE.Group();
  const plasterMat = getLandmarkMat('vil_plaster', { color: 0xefe7d8, roughness: 0.88 });
  const skirtMat = getLandmarkMat('vil_skirt', { color: 0xb45334, roughness: 0.86 });
  const blueTrimMat = getLandmarkMat('blue_trim', { color: 0x1d68a8, roughness: 0.55 });
  const roofMat = getTexLandmarkMat(textures, 'slate_roof', { map: textures.slateRoof, roughness: 0.72 });
  const stoneMat = getTexLandmarkMat(textures, 'stone_wall', { map: textures.stoneWall, roughness: 0.92 });
  const recessMat = getLandmarkMat('recess_1c', { color: 0x1c1613, roughness: 0.94 });

  const w = 5.6;
  const d = 4.6;
  const h = 3.7;

  const plinth = new THREE.Mesh(new THREE.BoxGeometry(w + 0.9, 7.2, d + 1.0), stoneMat);
  plinth.position.y = -3.55;
  plinth.receiveShadow = true;
  g.add(plinth);

  for (let s = 0; s < 3; s++) {
    const step = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.24, 0.44), stoneMat);
    step.position.set(0, -0.15 - s * 0.22, d * 0.5 + 0.52 + s * 0.4);
    g.add(step);
  }

  const wall = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), plasterMat);
  wall.position.y = h * 0.5 + 0.05;
  wall.castShadow = true;
  wall.receiveShadow = true;
  g.add(wall);

  const skirt = new THREE.Mesh(new THREE.BoxGeometry(w + 0.06, 1.15, d + 0.06), skirtMat);
  skirt.position.y = 0.62;
  g.add(skirt);

  const door = new THREE.Mesh(new THREE.BoxGeometry(0.96, 1.88, 0.12), blueTrimMat);
  door.position.set(-w * 0.18, 0.96, d * 0.5 + 0.02);
  g.add(door);
  const doorP = new THREE.Mesh(new THREE.BoxGeometry(0.68, 1.7, 0.15), recessMat);
  doorP.position.set(-w * 0.18, 0.94, d * 0.5 + 0.03);
  g.add(doorP);

  const win = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.92, 0.12), blueTrimMat);
  win.position.set(w * 0.22, 1.82, d * 0.5 + 0.02);
  g.add(win);
  const winP = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.64, 0.15), recessMat);
  winP.position.set(w * 0.22, 1.82, d * 0.5 + 0.03);
  g.add(winP);

  [-w * 0.5 - 0.02, w * 0.5 + 0.02].forEach((sx) => {
    const swin = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.9, 0.9), blueTrimMat);
    swin.position.set(sx, 1.9, 0);
    g.add(swin);
    const spane = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.64, 0.64), recessMat);
    spane.position.set(sx, 1.9, 0);
    g.add(spane);
  });

  [-1.35, 1.35].forEach((wx) => {
    const rwin = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.9, 0.12), blueTrimMat);
    rwin.position.set(wx, 1.88, -d * 0.5 - 0.02);
    g.add(rwin);
    const rpane = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.64, 0.15), recessMat);
    rpane.position.set(wx, 1.88, -d * 0.5 - 0.03);
    g.add(rpane);
  });

  const vilGable = new THREE.Mesh(createGableInfillGeometry(w - 0.04, d - 0.04, 0.84), plasterMat);
  vilGable.position.y = h + 0.03;
  vilGable.castShadow = true;
  vilGable.receiveShadow = true;
  g.add(vilGable);

  const roofLeft = new THREE.Mesh(new THREE.BoxGeometry(w + 0.95, 0.2, d * 0.68), roofMat);
  roofLeft.position.set(0, h + 0.42, -d * 0.22);
  roofLeft.rotation.x = -0.34;
  roofLeft.castShadow = true;
  g.add(roofLeft);

  const roofRight = new THREE.Mesh(new THREE.BoxGeometry(w + 0.95, 0.2, d * 0.68), roofMat);
  roofRight.position.set(0, h + 0.42, d * 0.22);
  roofRight.rotation.x = 0.34;
  roofRight.castShadow = true;
  g.add(roofRight);

  const vilRidge = new THREE.Mesh(new THREE.BoxGeometry(w + 1.0, 0.16, 0.32), roofMat);
  vilRidge.position.set(0, h + 0.88, 0);
  g.add(vilRidge);

  return mergeGroupByMaterial(g);
}

export function createMustangHouse(variant = 0): THREE.Group {
  const g = new THREE.Group();
  const stoneColor = variant % 2 === 0 ? 0xd9c2a3 : 0xc7a982;
  const wallMat = getLandmarkMat(`mustang_wall_${stoneColor}`, {
    color: stoneColor,
    roughness: 0.92,
  });
  const trimMat = getLandmarkMat('mustang_trim', {
    color: 0x7c2d12,
    roughness: 0.85,
  });
  const woodMat = getLandmarkMat('mustang_wood', {
    color: 0x5c4033,
    roughness: 0.9,
  });
  const recessMat = getLandmarkMat('recess_1c', {
    color: 0x1c1613,
    roughness: 0.94,
  });

  const w = 5.0 + (variant % 2) * 1.4;
  const d = 4.5 + (variant % 3) * 0.8;
  const h = 3.2 + (variant % 2) * 0.9;

  const plinth = new THREE.Mesh(
    new THREE.BoxGeometry(w + 0.6, 7.2, d + 0.6),
    wallMat
  );
  plinth.position.y = -3.6;
  g.add(plinth);

  const box = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat);
  box.position.y = h * 0.5;
  box.castShadow = true;
  box.receiveShadow = true;
  g.add(box);

  const ochreBand = new THREE.Mesh(
    new THREE.BoxGeometry(w + 0.1, 0.44, d + 0.1),
    trimMat
  );
  ochreBand.position.y = 0.24;
  g.add(ochreBand);

  const parapet = new THREE.Mesh(
    new THREE.BoxGeometry(w + 0.18, 0.36, d + 0.18),
    trimMat
  );
  parapet.position.y = h + 0.14;
  g.add(parapet);

  const firewood = new THREE.Mesh(
    new THREE.BoxGeometry(w * 0.82, 0.24, 0.45),
    woodMat
  );
  firewood.position.set(0, h + 0.4, d * 0.42);
  g.add(firewood);

  const doorF = new THREE.Mesh(new THREE.BoxGeometry(0.96, 1.82, 0.14), woodMat);
  doorF.position.set(0, 0.94, d * 0.5 + 0.02);
  g.add(doorF);
  const doorP = new THREE.Mesh(new THREE.BoxGeometry(0.68, 1.62, 0.17), recessMat);
  doorP.position.set(0, 0.92, d * 0.5 + 0.03);
  g.add(doorP);

  [-w * 0.26, w * 0.26].forEach((wx) => {
    [d * 0.5 + 0.02, -d * 0.5 - 0.02].forEach((wz) => {
      const win = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.76, 0.12), woodMat);
      win.position.set(wx, h * 0.62, wz);
      g.add(win);
      const wp = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.5, 0.15), recessMat);
      wp.position.set(wx, h * 0.62, wz + Math.sign(wz) * 0.01);
      g.add(wp);
    });
  });

  [-w * 0.5 - 0.02, w * 0.5 + 0.02].forEach((sx) => {
    const swin = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.72, 0.72), woodMat);
    swin.position.set(sx, h * 0.62, 0);
    g.add(swin);
    const spane = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.48, 0.48), recessMat);
    spane.position.set(sx, h * 0.62, 0);
    g.add(spane);
  });

  return mergeGroupByMaterial(g);
}

export function createTree(
  variant:
    | 'hairpin_flowering'
    | 'hairpin_spreading'
    | 'hill_broadleaf'
    | 'hill_pine'
    | 'mustang_scrub',
  foliageTextures?: {
    rhodoLeafCard?: THREE.Texture;
    broadleafLeafCard?: THREE.Texture;
    barkTexture?: THREE.Texture;
  }
): THREE.Group {
  const g = new THREE.Group();

  const trunkMat = getLandmarkMat('tree_trunk_bark', {
    color: foliageTextures?.barkTexture ? 0xffffff : 0x5b4230,
    map: foliageTextures?.barkTexture ?? null,
    roughness: 0.92,
  });

  if (variant === 'hairpin_flowering' || variant === 'hairpin_spreading') {
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.56, 1.15, 4.4, 7),
      trunkMat
    );
    trunk.position.y = 2.05;
    trunk.rotation.z = 0.06;
    trunk.castShadow = true;
    g.add(trunk);

    // Flared buttress roots gripping the sloped hairpin island
    for (let r = 0; r < 5; r++) {
      const ang = (r / 5) * Math.PI * 2 + 0.3;
      const root = new THREE.Mesh(
        new THREE.CylinderGeometry(0.2, 0.38, 2.3, 5),
        trunkMat
      );
      root.position.set(Math.cos(ang) * 1.18, 0.22, Math.sin(ang) * 1.18);
      root.rotation.z = -Math.cos(ang) * 1.05;
      root.rotation.x = Math.sin(ang) * 1.05;
      g.add(root);
    }

    const branchAngles = [0, 1.18, 2.42, 3.66, 4.92];
    const cardTex =
      variant === 'hairpin_flowering'
        ? foliageTextures?.rhodoLeafCard
        : foliageTextures?.broadleafLeafCard;
    const cardMat = cardTex
      ? new THREE.MeshStandardMaterial({
          map: cardTex,
          alphaTest: 0.42,
          side: THREE.DoubleSide,
          roughness: 0.84,
          metalness: 0.0,
        })
      : getLandmarkMat('tree_blossom', {
          color: variant === 'hairpin_flowering' ? 0xd93829 : 0x5b822d,
          roughness: 0.78,
        });

    const addLeafCluster = (px: number, py: number, pz: number, size: number, seed: number) => {
      for (let k = 0; k < 3; k++) {
        const card = new THREE.Mesh(new THREE.PlaneGeometry(size, size * 0.88), cardMat);
        card.position.set(
          px + Math.cos(seed + k * 2.1) * size * 0.14,
          py + (k - 1) * size * 0.11,
          pz + Math.sin(seed + k * 2.1) * size * 0.14
        );
        card.rotation.order = 'YXZ';
        card.rotation.y = seed + k * 1.05;
        card.rotation.x = (k - 1) * 0.42 + Math.sin(seed) * 0.18;
        card.rotation.z = Math.cos(seed + k) * 0.2;
        card.castShadow = true;
        card.receiveShadow = true;
        if (cardTex) {
          card.customDepthMaterial = new THREE.MeshDepthMaterial({
            depthPacking: THREE.RGBADepthPacking,
            map: cardTex,
            alphaTest: 0.42,
          });
        }
        g.add(card);
      }
    };

    branchAngles.forEach((ang, idx) => {
      const len = 3.8 + (idx % 2) * 0.7;
      const br = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18, 0.36, len, 6),
        trunkMat
      );
      br.position.set(Math.cos(ang) * 1.5, 4.15, Math.sin(ang) * 1.5);
      br.rotation.z = -Math.cos(ang) * 0.72;
      br.rotation.x = Math.sin(ang) * 0.72;
      br.castShadow = true;
      g.add(br);

      const subBr = new THREE.Mesh(
        new THREE.CylinderGeometry(0.1, 0.18, 2.2, 5),
        trunkMat
      );
      const subAng = ang + 0.45;
      subBr.position.set(Math.cos(ang) * 2.7 + Math.cos(subAng) * 0.45, 5.4, Math.sin(ang) * 2.7 + Math.sin(subAng) * 0.45);
      subBr.rotation.z = -Math.cos(subAng) * 0.52;
      subBr.rotation.x = Math.sin(subAng) * 0.52;
      g.add(subBr);

      addLeafCluster(
        Math.cos(ang) * 3.3,
        5.8 + (idx % 2) * 0.65,
        Math.sin(ang) * 3.3,
        4.4 + (idx % 2) * 0.55,
        ang * 2.1
      );
      addLeafCluster(
        Math.cos(ang + 0.4) * 2.4,
        6.8 + (idx % 2) * 0.5,
        Math.sin(ang + 0.4) * 2.4,
        3.6,
        ang + 1.4
      );
    });

    // Airy layered sunlit crown above the forked branches
    addLeafCluster(0, 7.6, 0, 5.2, 0.5);
    addLeafCluster(1.2, 8.3, -0.6, 4.1, 2.3);
    addLeafCluster(-1.0, 8.1, 0.9, 4.0, 4.1);
    return g;
  }

  if (variant === 'hill_pine') {
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.28, 2.2, 6),
      trunkMat
    );
    trunk.position.y = 1.1;
    trunk.castShadow = true;
    g.add(trunk);

    const pineMat = getLandmarkMat('tree_pine', {
      color: 0x3b602a,
      roughness: 0.88,
      flatShading: true,
    });
    [0, 1, 2].forEach((tier) => {
      const cone = new THREE.Mesh(
        new THREE.ConeGeometry(1.7 - tier * 0.38, 2.4 - tier * 0.3, 6),
        pineMat
      );
      cone.position.y = 2.4 + tier * 1.35;
      cone.rotation.y = tier * 0.5;
      cone.castShadow = true;
      g.add(cone);
    });
    return g;
  }

  if (variant === 'mustang_scrub') {
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.12, 0.2, 1.1, 5),
      trunkMat
    );
    trunk.position.y = 0.55;
    g.add(trunk);

    const scrubMat = getLandmarkMat('tree_scrub', {
      color: 0x7f7948,
      roughness: 0.92,
      flatShading: true,
    });
    const bush = new THREE.Mesh(new THREE.DodecahedronGeometry(0.95, 0), scrubMat);
    bush.position.y = 1.35;
    bush.scale.set(1.2, 0.78, 1.2);
    g.add(bush);
    return g;
  }

  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.22, 0.36, 2.6, 6),
    trunkMat
  );
  trunk.position.y = 1.3;
  trunk.castShadow = true;
  g.add(trunk);

  const leafMat = getLandmarkMat('tree_broad', {
    color: 0x5f8532,
    roughness: 0.86,
    flatShading: true,
  });
  const top1 = new THREE.Mesh(new THREE.DodecahedronGeometry(1.75, 0), leafMat);
  top1.position.set(0, 3.2, 0);
  top1.scale.set(1.1, 0.82, 1.1);
  top1.castShadow = true;
  g.add(top1);

  const top2 = new THREE.Mesh(new THREE.DodecahedronGeometry(1.2, 0), leafMat);
  top2.position.set(0.85, 2.8, 0.45);
  top2.castShadow = true;
  g.add(top2);

  return g;
}

export function createSteelBridge(
  length: number,
  width: number,
  textures: ProceduralTextureSet
): THREE.Group {
  const g = new THREE.Group();

  const steelMat = getLandmarkMat('bridge_steel', {
    color: 0x4b6376,
    roughness: 0.42,
    metalness: 0.65,
  });
  const concreteMat = getLandmarkMat('bridge_concrete', {
    color: 0x9ca3af,
    roughness: 0.88,
  });
  const deckMat = getTexLandmarkMat(textures, 'bridge_deck', {
    map: textures.bridgeDeck,
    roughness: 0.65,
    metalness: 0.25,
  });

  // Bridge deck slightly below road surface height handled by placement
  const deck = new THREE.Mesh(
    new THREE.BoxGeometry(width + 0.6, 0.32, length),
    deckMat
  );
  deck.position.y = -0.18;
  deck.receiveShadow = true;
  g.add(deck);

  // Side curb girders & Warren truss frames (raised to 6.0m so chase/bird cameras stay below/clear)
  const sideX = width * 0.5 + 0.25;
  const trussHeight = 6.0;
  const bays = Math.max(4, Math.round(length / 7.5));
  const bayLen = length / bays;

  [-sideX, sideX].forEach((sx) => {
    const bottomChord = new THREE.Mesh(
      new THREE.BoxGeometry(0.28, 0.36, length),
      steelMat
    );
    bottomChord.position.set(sx, 0.1, 0);
    g.add(bottomChord);

    const topChord = new THREE.Mesh(
      new THREE.BoxGeometry(0.28, 0.28, length - bayLen * 0.6),
      steelMat
    );
    topChord.position.set(sx, trussHeight, 0);
    topChord.castShadow = true;
    g.add(topChord);

    for (let b = 0; b <= bays; b++) {
      const bz = -length * 0.5 + b * bayLen;
      const post = new THREE.Mesh(
        new THREE.BoxGeometry(0.22, trussHeight, 0.22),
        steelMat
      );
      post.position.set(sx, trussHeight * 0.5, bz);
      post.castShadow = true;
      g.add(post);

      if (b < bays) {
        const diag = new THREE.Mesh(
          new THREE.BoxGeometry(0.18, Math.hypot(bayLen, trussHeight), 0.18),
          steelMat
        );
        diag.position.set(sx, trussHeight * 0.5, bz + bayLen * 0.5);
        const angle = Math.atan2(bayLen, trussHeight);
        diag.rotation.x = b % 2 === 0 ? angle : -angle;
        diag.castShadow = true;
        g.add(diag);
      }
    }
  });

  // Overhead cross-bracing struts + concrete end abutments
  for (let b = 1; b < bays; b++) {
    const bz = -length * 0.5 + b * bayLen;
    const cross = new THREE.Mesh(
      new THREE.BoxGeometry(width + 0.7, 0.22, 0.22),
      steelMat
    );
    cross.position.set(0, trussHeight, bz);
    cross.castShadow = true;
    g.add(cross);
  }

  [-length * 0.5, length * 0.5].forEach((az) => {
    const abutment = new THREE.Mesh(
      new THREE.BoxGeometry(width + 2.2, 32.0, 4.0),
      concreteMat
    );
    abutment.position.set(0, -16.1, az);
    g.add(abutment);
  });

  return mergeGroupByMaterial(g);
}

export function createPrayerFlags(span = 11): THREE.Group {
  const g = new THREE.Group();
  const poleMat = new THREE.MeshStandardMaterial({
    color: 0x6b4f35,
    roughness: 0.9,
  });

  [-span * 0.5, span * 0.5].forEach((px) => {
    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.11, 5.4, 6),
      poleMat
    );
    pole.position.set(px, 2.7, 0);
    pole.castShadow = true;
    g.add(pole);
  });

  const flagColors = [0x2563eb, 0xfafaf9, 0xdc2626, 0x16a34a, 0xfacc15];
  const count = 14;
  for (let i = 0; i < count; i++) {
    const t = (i + 0.5) / count;
    const x = -span * 0.5 + t * span;
    const sag = Math.sin(t * Math.PI) * 0.65;
    const flag = new THREE.Mesh(
      new THREE.PlaneGeometry(0.45, 0.34),
      new THREE.MeshStandardMaterial({
        color: flagColors[i % flagColors.length],
        side: THREE.DoubleSide,
        roughness: 0.8,
      })
    );
    flag.position.set(x, 4.9 - sag, 0);
    flag.rotation.z = (t - 0.5) * 0.25;
    g.add(flag);
  }

  return mergeGroupByMaterial(g);
}

/**
 * Twin-post high-contrast Nepali village location board angled toward drivers.
 */
export function createLocationBoard(texture: THREE.CanvasTexture): THREE.Group {
  const g = new THREE.Group();
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.55,
    metalness: 0.45,
  });
  const boardMat = new THREE.MeshStandardMaterial({
    map: texture,
    roughness: 0.42,
  });
  const backMat = new THREE.MeshStandardMaterial({
    color: 0x475569,
    roughness: 0.65,
  });

  [-1.05, 1.05].forEach((px) => {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 4.4, 6), steelMat);
    post.position.set(px, 1.35, 0);
    post.castShadow = true;
    g.add(post);
  });

  const panelBack = new THREE.Mesh(new THREE.BoxGeometry(2.95, 1.5, 0.08), backMat);
  panelBack.position.set(0, 2.75, 0);
  panelBack.castShadow = true;
  g.add(panelBack);

  const face = new THREE.Mesh(new THREE.PlaneGeometry(2.9, 1.44), boardMat);
  face.position.set(0, 2.75, 0.045);
  g.add(face);

  const backFace = new THREE.Mesh(new THREE.PlaneGeometry(2.9, 1.44), boardMat);
  backFace.position.set(0, 2.75, -0.045);
  backFace.rotation.y = Math.PI;
  g.add(backFace);

  return mergeGroupByMaterial(g);
}

/**
 * Heavy stone-and-plaster Nepali village entry gate spanning Dandagaun road
 * with >= 5.3m vertical headroom and wide lateral clearance.
 */
export function createVillageGate(
  textures: ProceduralTextureSet,
  roadWidth = 8.4
): THREE.Group {
  const g = new THREE.Group();
  const stoneMat = new THREE.MeshStandardMaterial({
    map: textures.stoneWall,
    roughness: 0.92,
  });
  const plasterMat = new THREE.MeshStandardMaterial({
    color: 0xf4ecdc,
    roughness: 0.88,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0xb45334,
    roughness: 0.84,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    map: textures.slateRoof,
    roughness: 0.72,
  });
  const bannerMat = new THREE.MeshStandardMaterial({
    map: textures.dandagaunGateBanner,
    roughness: 0.5,
  });

  const pillarX = roadWidth * 0.5 + 1.55; // +/- 5.75m -> 10.6m clear inside!
  const beamBottomY = 5.45;

  [-pillarX, pillarX].forEach((px) => {
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.18, 3.4, 1.18), stoneMat);
    base.position.set(px, 0.25, 0);
    base.castShadow = true;
    base.receiveShadow = true;
    g.add(base);

    const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.92, 4.1, 0.92), plasterMat);
    shaft.position.set(px, 3.8, 0);
    shaft.castShadow = true;
    g.add(shaft);

    const collar = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.34, 1.06), trimMat);
    collar.position.set(px, 5.75, 0);
    g.add(collar);

    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.92, 0.85, 4), roofMat);
    cap.position.set(px, 6.32, 0);
    cap.rotation.y = Math.PI * 0.25;
    g.add(cap);
  });

  const beamSpan = pillarX * 2 + 1.1;
  const beam = new THREE.Mesh(new THREE.BoxGeometry(beamSpan, 1.18, 0.72), plasterMat);
  beam.position.set(0, beamBottomY + 0.59, 0);
  beam.castShadow = true;
  g.add(beam);

  const beamRoof = new THREE.Mesh(
    new THREE.BoxGeometry(beamSpan + 0.5, 0.28, 1.15),
    roofMat
  );
  beamRoof.position.set(0, beamBottomY + 1.28, 0);
  g.add(beamRoof);

  [0.37, -0.37].forEach((zOff, idx) => {
    const face = new THREE.Mesh(new THREE.PlaneGeometry(beamSpan - 1.5, 1.02), bannerMat);
    face.position.set(0, beamBottomY + 0.59, zOff);
    if (idx === 1) face.rotation.y = Math.PI;
    g.add(face);
  });

  return mergeGroupByMaterial(g);
}

/**
 * Lightweight tubular steel rally start gantry — visually distinct from the village masonry gate.
 */
export function createRallyStartGantry(
  textures: ProceduralTextureSet,
  roadWidth = 8.4
): THREE.Group {
  const g = new THREE.Group();
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.4,
    metalness: 0.65,
  });
  const amberMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    roughness: 0.42,
  });
  const bannerMat = new THREE.MeshStandardMaterial({
    map: textures.rallyStartBanner,
    roughness: 0.5,
  });

  const legX = roadWidth * 0.5 + 1.15; // +/- 5.35m clear span
  const archY = 5.05;

  [-legX, legX].forEach((lx) => {
    [-0.24, 0.24].forEach((lz) => {
      const post = new THREE.Mesh(
        new THREE.CylinderGeometry(0.08, 0.1, archY + 1.9, 6),
        steelMat
      );
      post.position.set(lx, (archY - 0.5) * 0.5, lz);
      post.castShadow = true;
      g.add(post);
    });
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.45, 1.3, 0.82), amberMat);
    base.position.set(lx, -0.25, 0);
    g.add(base);
  });

  const topSpan = legX * 2 + 0.4;
  const trussBar = new THREE.Mesh(new THREE.BoxGeometry(topSpan, 0.24, 0.62), steelMat);
  trussBar.position.set(0, archY + 1.05, 0);
  g.add(trussBar);

  const bannerBox = new THREE.Mesh(new THREE.BoxGeometry(topSpan - 0.6, 0.96, 0.26), amberMat);
  bannerBox.position.set(0, archY + 0.48, 0);
  g.add(bannerBox);

  [0.135, -0.135].forEach((zOff, idx) => {
    const face = new THREE.Mesh(new THREE.PlaneGeometry(topSpan - 0.72, 0.88), bannerMat);
    face.position.set(0, archY + 0.48, zOff);
    if (idx === 1) face.rotation.y = Math.PI;
    g.add(face);
  });

  return mergeGroupByMaterial(g);
}

/**
 * Festive championship-style rally Finish Line Arch with twin lattice truss towers,
 * checkered corner flags, glowing gold/emerald beacons, stadium floodlights,
 * a vibrant double-sided FINISH gantry banner, approach pennants, and painted road line.
 */
export function createFinishLineArch(
  textures: ProceduralTextureSet,
  roadWidth = 8.4
): THREE.Group {
  const g = new THREE.Group();
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.36,
    metalness: 0.68,
  });
  const redMat = new THREE.MeshStandardMaterial({
    color: 0xdc2626,
    roughness: 0.42,
  });
  const whiteMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.45,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xfbbf24,
    emissive: 0xd97706,
    emissiveIntensity: 0.4,
    roughness: 0.3,
    metalness: 0.5,
  });
  const darkHousingMat = new THREE.MeshStandardMaterial({
    color: 0x18181b,
    roughness: 0.55,
  });
  const lightBulbMat = new THREE.MeshStandardMaterial({
    color: 0xfef9c3,
    emissive: 0xfde047,
    emissiveIntensity: 1.45,
    roughness: 0.2,
  });
  const beaconMat = new THREE.MeshStandardMaterial({
    color: 0x34d399,
    emissive: 0x10b981,
    emissiveIntensity: 1.4,
    roughness: 0.25,
  });
  const bannerMat = new THREE.MeshStandardMaterial({
    map: textures.finishBanner,
    roughness: 0.42,
  });
  const checkerStripMat = new THREE.MeshStandardMaterial({
    map: textures.finishRoadStrip,
    roughness: 0.62,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const checkerFlagMat = new THREE.MeshStandardMaterial({
    map: textures.finishRoadStrip,
    side: THREE.DoubleSide,
    roughness: 0.55,
  });

  const legX = roadWidth * 0.5 + 1.25;
  const archY = 5.3;

  // 1. Twin checkered & crimson gantry truss towers
  [-legX, legX].forEach((lx) => {
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.85, 1.4, 1.15), darkHousingMat);
    plinth.position.set(lx, 0.2, 0);
    g.add(plinth);

    // Alternating red & white safety rings on lower pillar
    for (let r = 0; r < 3; r++) {
      const band = new THREE.Mesh(
        new THREE.BoxGeometry(0.76, 0.34, 1.04),
        r % 2 === 0 ? redMat : whiteMat
      );
      band.position.set(lx, 0.9 + r * 0.34, 0);
      g.add(band);
    }

    // Twin vertical steel truss masts
    [-0.3, 0.3].forEach((lz) => {
      const post = new THREE.Mesh(
        new THREE.CylinderGeometry(0.09, 0.11, archY + 1.8, 8),
        steelMat
      );
      post.position.set(lx, (archY + 1.8) * 0.5, lz);
      post.castShadow = true;
      g.add(post);
    });

    // Horizontal tower struts
    for (let y = 2.4; y <= archY; y += 1.2) {
      const rung = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 0.72), redMat);
      rung.position.set(lx, y, 0);
      g.add(rung);
    }

    // Top illuminated emerald/gold beacon pod
    const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 0.32, 8), darkHousingMat);
    pod.position.set(lx, archY + 1.8, 0);
    g.add(pod);
    const orb = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), beaconMat);
    orb.position.set(lx, archY + 2.08, 0);
    g.add(orb);

    // Angled checkered corner rally flag crowning each tower
    const flagPole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 2.1, 6), goldMat);
    flagPole.position.set(lx * 0.94, archY + 2.25, 0);
    flagPole.rotation.z = lx > 0 ? -0.35 : 0.35;
    g.add(flagPole);

    const flagCloth = new THREE.Mesh(new THREE.PlaneGeometry(1.45, 0.88), checkerFlagMat);
    flagCloth.position.set(
      lx * 0.94 + (lx > 0 ? 0.65 : -0.65),
      archY + 2.7,
      0
    );
    flagCloth.rotation.z = lx > 0 ? -0.22 : 0.22;
    g.add(flagCloth);
  });

  // 2. Overhead steel truss & vibrant double-sided FINISH signbox
  const topSpan = legX * 2 + 0.55;
  const topTruss = new THREE.Mesh(new THREE.BoxGeometry(topSpan, 0.28, 0.78), steelMat);
  topTruss.position.set(0, archY + 1.38, 0);
  topTruss.castShadow = true;
  g.add(topTruss);

  const goldHeader = new THREE.Mesh(new THREE.BoxGeometry(topSpan - 0.15, 0.14, 0.56), goldMat);
  goldHeader.position.set(0, archY + 1.2, 0);
  g.add(goldHeader);

  const signBox = new THREE.Mesh(new THREE.BoxGeometry(topSpan - 0.55, 1.38, 0.42), redMat);
  signBox.position.set(0, archY + 0.46, 0);
  signBox.castShadow = true;
  g.add(signBox);

  [0.218, -0.218].forEach((zOff, idx) => {
    const face = new THREE.Mesh(new THREE.PlaneGeometry(topSpan - 0.7, 1.24), bannerMat);
    face.position.set(0, archY + 0.46, zOff);
    if (idx === 1) face.rotation.y = Math.PI;
    g.add(face);
  });

  // 3. Four stadium floodlights projecting toward the checkered finish strip
  [-2.7, -0.9, 0.9, 2.7].forEach((fx) => {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.18, 0.42), darkHousingMat);
    arm.position.set(fx, archY + 1.56, 0.36);
    g.add(arm);
    const lens = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.16, 0.08), lightBulbMat);
    lens.position.set(fx, archY + 1.48, 0.58);
    lens.rotation.x = 0.45;
    g.add(lens);
  });

  // 4. Painted checkered road finish line strip across the carriageway
  const roadStrip = new THREE.Mesh(
    new THREE.PlaneGeometry(roadWidth + 0.2, 2.5),
    checkerStripMat
  );
  roadStrip.rotation.x = -Math.PI / 2;
  roadStrip.position.set(0, 0.072, 0);
  roadStrip.receiveShadow = true;
  g.add(roadStrip);

  // 5. Festive colored approach flag poles guiding the driver into the finish gate
  const pennantMats = [redMat, goldMat, beaconMat];
  [-7.5, -3.8].forEach((az, rowIdx) => {
    [-legX + 0.15, legX - 0.15].forEach((px, sideIdx) => {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.06, 3.2, 6), whiteMat);
      pole.position.set(px, 1.5, az);
      g.add(pole);

      const pennant = new THREE.Mesh(
        new THREE.ConeGeometry(0.28, 0.85, 4),
        pennantMats[(rowIdx + sideIdx) % pennantMats.length]
      );
      pennant.position.set(px + (px > 0 ? -0.35 : 0.35), 2.78, az);
      pennant.rotation.z = px > 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
      g.add(pennant);
    });
  });

  return mergeGroupByMaterial(g);
}

export interface AnimatedNepalFlagRig {
  group: THREE.Group;
  clothMesh: THREE.Mesh;
  basePositions: Float32Array;
}

/**
 * Authentic Nepal national flag (double-pennant silhouette, crimson & blue border,
 * white moon & sun) with a subdivided cloth grid anchored along its flagpole hoist.
 */
export function createNepalFlagRig(
  textures: ProceduralTextureSet,
  poleHeight = 6.2,
  flagScale = 1.0
): AnimatedNepalFlagRig {
  const group = new THREE.Group();
  const poleMat = new THREE.MeshStandardMaterial({
    color: 0xd4d4d8,
    roughness: 0.35,
    metalness: 0.68,
  });
  const baseMat = new THREE.MeshStandardMaterial({
    color: 0x57534e,
    roughness: 0.9,
  });
  const finialMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    roughness: 0.3,
    metalness: 0.75,
  });

  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.36, 0.55, 8), baseMat);
  plinth.position.y = 0.05;
  group.add(plinth);

  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.055, 0.08, poleHeight, 8),
    poleMat
  );
  pole.position.y = poleHeight * 0.5;
  pole.castShadow = true;
  group.add(pole);

  const finial = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), finialMat);
  finial.position.y = poleHeight + 0.06;
  group.add(finial);

  const fw = 1.48 * flagScale;
  const fh = 1.85 * flagScale;
  const clothGeo = new THREE.PlaneGeometry(fw, fh, 8, 10);
  // Shift right so x = 0 stays anchored at the flagpole hoist!
  clothGeo.translate(fw * 0.5 + 0.05, 0, 0);
  const basePositions = new Float32Array(
    (clothGeo.attributes.position.array as Float32Array).length
  );
  basePositions.set(clothGeo.attributes.position.array as Float32Array);

  const clothMat = new THREE.MeshStandardMaterial({
    map: textures.nepalFlag,
    transparent: true,
    alphaTest: 0.38,
    side: THREE.DoubleSide,
    roughness: 0.72,
  });

  const clothMesh = new THREE.Mesh(clothGeo, clothMat);
  clothMesh.position.y = poleHeight - fh * 0.52;
  clothMesh.castShadow = true;
  group.add(clothMesh);

  return { group, clothMesh, basePositions };
}

/**
 * Tall 4-legged galvanized steel high-voltage electricity transmission pylon
 * for Himalayan ridge skylines and valley-spanning power corridors.
 */
export function createTransmissionTower(height = 38): THREE.Group {
  const g = new THREE.Group();
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x6b7b8c,
    roughness: 0.48,
    metalness: 0.62,
  });
  const concreteMat = new THREE.MeshStandardMaterial({
    color: 0x78716c,
    roughness: 0.92,
  });
  const insulatorMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    roughness: 0.25,
    metalness: 0.3,
  });

  const baseHalf = height * 0.14;
  const waistHalf = height * 0.045;
  const waistY = height * 0.74;

  const corners: [number, number][] = [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ];

  // Concrete footing pads
  corners.forEach(([sx, sz]) => {
    const pad = new THREE.Mesh(new THREE.BoxGeometry(1.1, 2.2, 1.1), concreteMat);
    pad.position.set(sx * baseHalf, -0.5, sz * baseHalf);
    g.add(pad);
  });

  const addBeam = (p1: THREE.Vector3, p2: THREE.Vector3, radius: number, mat: THREE.Material) => {
    const dir = new THREE.Vector3().subVectors(p2, p1);
    const len = dir.length();
    if (len < 0.05) return;
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(radius, radius, len, 4),
      mat
    );
    beam.position.copy(p1).add(p2).multiplyScalar(0.5);
    beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    g.add(beam);
  };

  // 4 tapered lattice tiers + peak
  const tierHeights = [0, height * 0.25, height * 0.5, waistY, height * 0.92];
  const tierHalfs = [baseHalf, baseHalf * 0.72, baseHalf * 0.48, waistHalf, waistHalf * 0.78];

  for (let t = 0; t < tierHeights.length - 1; t++) {
    const y0 = tierHeights[t];
    const y1 = tierHeights[t + 1];
    const r0 = tierHalfs[t];
    const r1 = tierHalfs[t + 1];
    for (let c = 0; c < 4; c++) {
      const [sx0, sz0] = corners[c];
      const [sx1, sz1] = corners[(c + 1) % 4];
      const a0 = new THREE.Vector3(sx0 * r0, y0, sz0 * r0);
      const a1 = new THREE.Vector3(sx0 * r1, y1, sz0 * r1);
      const b0 = new THREE.Vector3(sx1 * r0, y0, sz1 * r0);
      const b1 = new THREE.Vector3(sx1 * r1, y1, sz1 * r1);

      addBeam(a0, a1, 0.22 - t * 0.025, steelMat);
      addBeam(a1, b1, 0.12, steelMat);
      addBeam(a0, b1, 0.1, steelMat);
      addBeam(b0, a1, 0.1, steelMat);
    }
  }

  // Top lightning peak
  const peakTop = new THREE.Vector3(0, height, 0);
  corners.forEach(([sx, sz]) => {
    const rTop = tierHalfs[tierHalfs.length - 1];
    addBeam(new THREE.Vector3(sx * rTop, tierHeights[tierHeights.length - 1], sz * rTop), peakTop, 0.11, steelMat);
  });

  // Two wide crossarms + hanging insulator strings (attachment points: y = waistY, x = +/- 6.2 & y = height*0.89, x = +/- 4.6)
  [
    { y: waistY, span: 6.2 },
    { y: height * 0.89, span: 4.6 },
  ].forEach((arm) => {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(arm.span * 2, 0.42, 0.48), steelMat);
    bar.position.set(0, arm.y, 0);
    g.add(bar);

    [-arm.span, arm.span].forEach((ix) => {
      addBeam(
        new THREE.Vector3(ix * 0.22, arm.y + 1.8, 0),
        new THREE.Vector3(ix, arm.y + 0.12, 0),
        0.1,
        steelMat
      );
      const ins = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 1.35, 6), insulatorMat);
      ins.position.set(ix, arm.y - 0.72, 0);
      g.add(ins);
    });
  });

  return mergeGroupByMaterial(g);
}

/**
 * Classic Himalayan whitewashed Buddhist Chorten / Stupa with stepped stone plinth,
 * rounded dome, gilded harmika & 13-ring spire, and prayer-flag cords.
 */
export function createNepaliStupaChorten(variant = 0): THREE.Group {
  const g = new THREE.Group();
  const stoneMat = getLandmarkMat('stupa_stone', { color: 0x7c7265, roughness: 0.92, flatShading: true });
  const limeMat = getLandmarkMat('stupa_lime', { color: 0xf6f2e9, roughness: 0.85, flatShading: true });
  const maroonColor = variant % 2 === 0 ? 0x8b2323 : 0xb45309;
  const maroonMat = getLandmarkMat(`stupa_maroon_${maroonColor}`, {
    color: maroonColor,
    roughness: 0.78,
  });
  const goldMat = getLandmarkMat('stupa_gold', {
    color: 0xeab308,
    roughness: 0.34,
    metalness: 0.65,
  });
  const eyeMat = getLandmarkMat('stupa_eye', { color: 0x1e293b, roughness: 0.6 });
  const woodMat = getLandmarkMat('stupa_wood', { color: 0x6b4f35, roughness: 0.9 });

  // Deep dry-stone terrace plinth
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(5.0, 7.0, 5.0), stoneMat);
  plinth.position.y = -3.4;
  plinth.receiveShadow = true;
  g.add(plinth);

  // Two whitewashed stepped square terraces
  const tier1 = new THREE.Mesh(new THREE.BoxGeometry(4.0, 0.95, 4.0), limeMat);
  tier1.position.y = 0.55;
  tier1.castShadow = true;
  tier1.receiveShadow = true;
  g.add(tier1);

  const trimBand = new THREE.Mesh(new THREE.BoxGeometry(4.08, 0.18, 4.08), maroonMat);
  trimBand.position.y = 0.95;
  g.add(trimBand);

  const tier2 = new THREE.Mesh(new THREE.BoxGeometry(3.15, 0.65, 3.15), limeMat);
  tier2.position.y = 1.35;
  tier2.castShadow = true;
  g.add(tier2);

  // Rounded dome (garbha)
  const dome = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.38, 1.55, 10), limeMat);
  dome.position.y = 2.42;
  dome.castShadow = true;
  g.add(dome);

  const domeCap = new THREE.Mesh(new THREE.SphereGeometry(1.06, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.5), limeMat);
  domeCap.position.y = 3.15;
  domeCap.scale.y = 0.65;
  g.add(domeCap);

  // Gilded square harmika + wisdom eyes dark trim
  const harmika = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.72, 1.02), goldMat);
  harmika.position.y = 3.85;
  harmika.castShadow = true;
  g.add(harmika);

  const eyeBand = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.22, 1.06), eyeMat);
  eyeBand.position.y = 3.92;
  g.add(eyeBand);

  // Tapered golden 13-tier spire & umbrella finial
  const spire = new THREE.Mesh(new THREE.ConeGeometry(0.48, 1.75, 8), goldMat);
  spire.position.y = 5.05;
  spire.castShadow = true;
  g.add(spire);

  const finial = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.14, 0.22, 8), goldMat);
  finial.position.y = 6.0;
  g.add(finial);

  // Corner poles & colorful prayer flag squares
  const flagColors = [0x2563eb, 0xfafaf9, 0xdc2626, 0x16a34a, 0xfacc15];
  const corners = [
    [-1.8, -1.8],
    [1.8, -1.8],
    [1.8, 1.8],
    [-1.8, 1.8],
  ];
  for (let c = 0; c < corners.length; c++) {
    const [cx, cz] = corners[c];
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 2.2, 5), woodMat);
    pole.position.set(cx, 1.9, cz);
    g.add(pole);

    for (let f = 1; f <= 4; f++) {
      const t = f / 5;
      const fx = THREE.MathUtils.lerp(cx, 0, t);
      const fz = THREE.MathUtils.lerp(cz, 0, t);
      const fy = THREE.MathUtils.lerp(2.8, 5.5, t) - Math.sin(t * Math.PI) * 0.22;
      const fCol = flagColors[(c + f) % flagColors.length];
      const flag = new THREE.Mesh(
        new THREE.BoxGeometry(0.22, 0.18, 0.04),
        getLandmarkMat(`prayer_${fCol}`, { color: fCol, roughness: 0.75 })
      );
      flag.position.set(fx, fy, fz);
      flag.rotation.y = Math.atan2(cx, cz);
      g.add(flag);
    }
  }

  return mergeGroupByMaterial(g);
}

/**
 * Traditional Nepali village Chautara: stacked dry-stone resting platform built around
 * a broad sacred Pipal / Banyan shade tree with stone steps.
 */
export function createChautara(textures: ProceduralTextureSet): THREE.Group {
  const g = new THREE.Group();
  const stoneMat = getTexLandmarkMat(textures, 'chautara_stone', {
    map: textures.stoneWall,
    color: 0xcfc4b0,
    roughness: 0.92,
  });
  const copingMat = getLandmarkMat('chautara_coping', { color: 0x9ca3af, roughness: 0.88 });

  // Deep square dry-stone plinth & flat slate resting rim
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(4.4, 6.8, 4.4), stoneMat);
  plinth.position.y = -2.75;
  plinth.receiveShadow = true;
  plinth.castShadow = true;
  g.add(plinth);

  const rim = new THREE.Mesh(new THREE.BoxGeometry(4.65, 0.18, 4.65), copingMat);
  rim.position.y = 0.68;
  rim.receiveShadow = true;
  g.add(rim);

  // Two stone access steps on +Z side
  for (let s = 0; s < 2; s++) {
    const step = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.24, 0.45), copingMat);
    step.position.set(0, 0.22 - s * 0.22, 2.45 + s * 0.42);
    g.add(step);
  }

  // Small vermilion shrine marker stone on resting rim
  const shrine = new THREE.Mesh(
    new THREE.BoxGeometry(0.32, 0.42, 0.26),
    getLandmarkMat('chautara_shrine', { color: 0xdc2626, roughness: 0.72 })
  );
  shrine.position.set(0.95, 0.96, 1.15);
  g.add(shrine);

  return mergeGroupByMaterial(g);
}

/**
 * Compact Nepali roadside Pasal / Kirana & Tea stall with corrugated zinc roof,
 * painted counter shutter, stone foundation, and outdoor wooden bench.
 */
export function createRoadsidePasal(
  textures: ProceduralTextureSet,
  variant = 0
): THREE.Group {
  const g = new THREE.Group();
  const wallPalette = [0xf2e8d5, 0xdcebf2, 0xf3dfad];
  const roofPalette = [0x2563eb, 0x991b1b, 0x64748b];
  const skirtPalette = [0xb45334, 0x1e40af, 0x7c2d12];

  const wallCol = wallPalette[variant % wallPalette.length];
  const roofCol = roofPalette[variant % roofPalette.length];
  const skirtCol = skirtPalette[variant % skirtPalette.length];

  const wallMat = getLandmarkMat(`pasal_wall_${wallCol}`, {
    color: wallCol,
    roughness: 0.88,
  });
  const skirtMat = getLandmarkMat(`pasal_skirt_${skirtCol}`, {
    color: skirtCol,
    roughness: 0.84,
  });
  const roofMat = getTexLandmarkMat(textures, `pasal_roof_${roofCol}`, {
    map: textures.rustyRoof,
    color: roofCol,
    roughness: 0.56,
    metalness: 0.35,
  });
  const stoneMat = getTexLandmarkMat(textures, 'stone_wall', {
    map: textures.stoneWall,
    roughness: 0.92,
  });
  const woodMat = getLandmarkMat('pasal_wood', { color: 0x6b4423, roughness: 0.82 });
  const darkMat = getLandmarkMat('recess_1c', { color: 0x1c1613, roughness: 0.94 });

  const plinth = new THREE.Mesh(new THREE.BoxGeometry(5.2, 7.0, 4.8), stoneMat);
  plinth.position.set(0, -3.45, 0.2);
  plinth.receiveShadow = true;
  g.add(plinth);

  for (let s = 0; s < 3; s++) {
    const step = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.24, 0.44), stoneMat);
    step.position.set(1.2, -0.14 - s * 0.22, 2.72 + s * 0.4);
    g.add(step);
  }

  const body = new THREE.Mesh(new THREE.BoxGeometry(4.2, 2.7, 3.6), wallMat);
  body.position.set(0, 1.38, -0.2);
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);

  const skirt = new THREE.Mesh(new THREE.BoxGeometry(4.26, 0.92, 3.66), skirtMat);
  skirt.position.set(0, 0.5, -0.2);
  g.add(skirt);

  // Sloped zinc roof extending over front veranda (+Z)
  const roof = new THREE.Mesh(new THREE.BoxGeometry(5.1, 0.14, 5.1), roofMat);
  roof.position.set(0, 2.95, 0.15);
  roof.rotation.x = 0.2;
  roof.castShadow = true;
  g.add(roof);

  // Open shop counter bay (+Z front)
  const bay = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.1, 0.24), darkMat);
  bay.position.set(-0.4, 1.5, 1.54);
  g.add(bay);

  const counter = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.12, 0.45), woodMat);
  counter.position.set(-0.4, 0.94, 1.72);
  g.add(counter);

  const door = new THREE.Mesh(new THREE.BoxGeometry(0.86, 1.85, 0.12), skirtMat);
  door.position.set(1.32, 0.96, 1.62);
  g.add(door);

  // Wooden veranda support posts holding the front corrugated overhang + side/rear windows
  [-1.95, 1.95].forEach((px) => {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.52, 0.14), woodMat);
    post.position.set(px, 1.28, 2.28);
    post.castShadow = true;
    g.add(post);
  });
  [-2.12, 2.12].forEach((sx) => {
    const sWin = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.8, 0.86), skirtMat);
    sWin.position.set(sx, 1.65, -0.2);
    g.add(sWin);
    const sPane = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.56, 0.62), darkMat);
    sPane.position.set(sx, 1.65, -0.2);
    g.add(sPane);
  });
  const backWin = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.82, 0.12), skirtMat);
  backWin.position.set(0, 1.65, -2.02);
  g.add(backWin);
  const backPane = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.58, 0.15), darkMat);
  backPane.position.set(0, 1.65, -2.03);
  g.add(backPane);

  // Outdoor bench & colorful crates
  const bench = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.12, 0.42), woodMat);
  bench.position.set(-0.5, 0.44, 2.25);
  g.add(bench);

  const crateCol = variant % 2 === 0 ? 0xf59e0b : 0xdc2626;
  const crate = new THREE.Mesh(
    new THREE.BoxGeometry(0.48, 0.42, 0.48),
    getLandmarkMat(`pasal_crate_${crateCol}`, { color: crateCol, roughness: 0.65 })
  );
  crate.position.set(1.85, 0.25, 1.9);
  g.add(crate);

  return mergeGroupByMaterial(g);
}

/**
 * Lightweight 3-mesh terraced hillside hamlet cluster for opposite gorge slopes & mountain ridges.
 */
export function createDistantVillageCluster(seed = 0): THREE.Group {
  const g = new THREE.Group();
  const offsets: [number, number, number, number][] = [
    [0, 0, 0, 0.1],
    [8.2, 2.2, -5.6, -0.4],
    [-7.8, -1.8, 4.8, 0.65],
  ];
  offsets.forEach(([ox, oy, oz, rot], idx) => {
    const h = createDistantHouse((seed + idx) % 4);
    h.position.set(ox, oy, oz);
    h.rotation.y = rot;
    g.add(h);
  });
  return mergeGroupByMaterial(g);
}

/**
 * Multi-tiered traditional Nepali Pagoda Mandir / Temple with stone plinth,
 * terracotta brick walls, carved timber struts, layered pitched roofs, and gilded Gajur pinnacle.
 */
export function createNepaliPagodaTemple(
  textures: ProceduralTextureSet,
  variant = 0
): THREE.Group {
  const g = new THREE.Group();
  const stoneMat = getTexLandmarkMat(textures, 'pagoda_stone', {
    map: textures.stoneWall,
    color: 0xc2b6a3,
    roughness: 0.92,
  });
  const brickCol = variant % 2 === 0 ? 0xa33b27 : 0xb5442b;
  const brickMat = getLandmarkMat(`pagoda_brick_${brickCol}`, {
    color: brickCol,
    roughness: 0.85,
  });
  const woodMat = getLandmarkMat('pagoda_wood', {
    color: 0x4b2e1b,
    roughness: 0.82,
  });
  const roofCol = variant % 2 === 0 ? 0x996528 : 0x6b7280;
  const roofMat = getTexLandmarkMat(textures, `pagoda_roof_${roofCol}`, {
    map: textures.slateRoof,
    color: roofCol,
    roughness: 0.52,
    metalness: 0.25,
  });
  const goldMat = getLandmarkMat('pagoda_gold', {
    color: 0xf59e0b,
    emissive: 0x78350f,
    emissiveIntensity: 0.25,
    roughness: 0.28,
    metalness: 0.72,
  });
  const glowMat = getLandmarkMat('pagoda_glow', {
    color: 0xfef08a,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.85,
    roughness: 0.4,
  });

  // Stepped brick-and-stone foundation plinth (anchors cleanly into slopes)
  const basePlinth = new THREE.Mesh(new THREE.BoxGeometry(7.2, 6.8, 7.2), stoneMat);
  basePlinth.position.y = -3.2;
  basePlinth.receiveShadow = true;
  g.add(basePlinth);

  const step1 = new THREE.Mesh(new THREE.BoxGeometry(6.4, 0.52, 6.4), brickMat);
  step1.position.y = 0.46;
  step1.castShadow = true;
  step1.receiveShadow = true;
  g.add(step1);

  const step2 = new THREE.Mesh(new THREE.BoxGeometry(5.5, 0.42, 5.5), stoneMat);
  step2.position.y = 0.92;
  step2.castShadow = true;
  g.add(step2);

  // Front stone access steps (+Z)
  for (let s = 0; s < 3; s++) {
    const st = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.28, 0.55), stoneMat);
    st.position.set(0, 0.65 - s * 0.25, 3.05 + s * 0.48);
    g.add(st);
  }

  // Ground sanctum + carved doorway facing road (+Z)
  const groundBody = new THREE.Mesh(new THREE.BoxGeometry(3.7, 2.5, 3.7), brickMat);
  groundBody.position.y = 2.38;
  groundBody.castShadow = true;
  groundBody.receiveShadow = true;
  g.add(groundBody);

  const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(1.55, 1.85, 0.24), woodMat);
  doorFrame.position.set(0, 2.05, 1.86);
  g.add(doorFrame);

  const doorGlow = new THREE.Mesh(new THREE.BoxGeometry(1.05, 1.48, 0.14), glowMat);
  doorGlow.position.set(0, 1.98, 1.92);
  g.add(doorGlow);

  // Carved timber corner colonnade posts
  [
    [-2.25, -2.25],
    [2.25, -2.25],
    [2.25, 2.25],
    [-2.25, 2.25],
  ].forEach(([px, pz]) => {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.24, 2.45, 0.24), woodMat);
    post.position.set(px, 2.35, pz);
    post.castShadow = true;
    g.add(post);
  });

  // Lower Pagoda tier roof
  const roof1 = new THREE.Mesh(new THREE.ConeGeometry(4.25, 1.45, 4), roofMat);
  roof1.position.y = 4.18;
  roof1.rotation.y = Math.PI * 0.25;
  roof1.castShadow = true;
  g.add(roof1);

  // Second sanctum tier
  const upperBody = new THREE.Mesh(new THREE.BoxGeometry(2.55, 1.65, 2.55), brickMat);
  upperBody.position.y = 5.15;
  upperBody.castShadow = true;
  g.add(upperBody);

  const roof2 = new THREE.Mesh(new THREE.ConeGeometry(3.15, 1.25, 4), roofMat);
  roof2.position.y = 6.32;
  roof2.rotation.y = Math.PI * 0.25;
  roof2.castShadow = true;
  g.add(roof2);

  // Optional 3rd top pagoda roof on tall variant
  let topY = 6.95;
  if (variant % 2 === 0) {
    const tier3 = new THREE.Mesh(new THREE.BoxGeometry(1.55, 1.05, 1.55), woodMat);
    tier3.position.y = 7.05;
    tier3.castShadow = true;
    g.add(tier3);

    const roof3 = new THREE.Mesh(new THREE.ConeGeometry(2.05, 1.1, 4), roofMat);
    roof3.position.y = 7.95;
    roof3.rotation.y = Math.PI * 0.25;
    roof3.castShadow = true;
    g.add(roof3);
    topY = 8.48;
  }

  // Golden Gajur pinnacle spire
  const gajurBase = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.48, 0.45, 8), goldMat);
  gajurBase.position.y = topY + 0.12;
  g.add(gajurBase);

  const gajurSpire = new THREE.Mesh(new THREE.ConeGeometry(0.24, 1.25, 8), goldMat);
  gajurSpire.position.y = topY + 0.92;
  gajurSpire.castShadow = true;
  g.add(gajurSpire);

  // Twin brass bell posts at front entrance
  [-1.35, 1.35].forEach((bx) => {
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.35, 0.22), stoneMat);
    pillar.position.set(bx, 1.72, 2.45);
    g.add(pillar);
    const bell = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.34, 8), goldMat);
    bell.position.set(bx, 2.48, 2.45);
    g.add(bell);
  });

  return mergeGroupByMaterial(g);
}

/**
 * Scenic Himalayan Viewtower / Forestry & Radio Lookout Tower with concrete base,
 * multi-tier tapered shaft or lattice frame, observation deck, and warning beacon.
 */
export function createHillsideWatchTower(variant = 0): THREE.Group {
  const g = new THREE.Group();
  const stoneMat = new THREE.MeshStandardMaterial({
    color: 0x78716c,
    roughness: 0.92,
  });
  const bodyMat = new THREE.MeshStandardMaterial({
    color: variant % 2 === 0 ? 0xf1f5f9 : 0x64748b,
    roughness: 0.62,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: variant % 2 === 0 ? 0xd97706 : 0xdc2626,
    roughness: 0.55,
  });
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.45,
    metalness: 0.55,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0ea5e9,
    emissiveIntensity: 0.35,
    roughness: 0.22,
  });
  const beaconMat = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    emissive: 0xef4444,
    emissiveIntensity: 1.4,
    roughness: 0.3,
  });

  const towerH = variant % 2 === 0 ? 13.5 : 17.0;

  // Deep anchor plinth so tower never floats on hillside contours
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(4.8, 7.0, 4.8), stoneMat);
  plinth.position.y = -3.35;
  plinth.receiveShadow = true;
  g.add(plinth);

  if (variant % 2 === 0) {
    // White-and-amber hillside Viewtower (Dharahara / Nagarkot style lookout)
    const lower = new THREE.Mesh(new THREE.CylinderGeometry(1.35, 1.75, towerH * 0.55, 8), bodyMat);
    lower.position.y = towerH * 0.275;
    lower.castShadow = true;
    g.add(lower);

    const midBand = new THREE.Mesh(new THREE.CylinderGeometry(1.48, 1.48, 0.45, 8), accentMat);
    midBand.position.y = towerH * 0.55;
    g.add(midBand);

    const upper = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.32, towerH * 0.35, 8), bodyMat);
    upper.position.y = towerH * 0.725;
    upper.castShadow = true;
    g.add(upper);

    // Observation balcony deck
    const balcony = new THREE.Mesh(new THREE.CylinderGeometry(2.25, 1.65, 0.55, 8), accentMat);
    balcony.position.y = towerH * 0.9;
    balcony.castShadow = true;
    g.add(balcony);

    const cab = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.25, 1.35, 8), glassMat);
    cab.position.y = towerH * 0.9 + 0.95;
    g.add(cab);

    const cap = new THREE.Mesh(new THREE.ConeGeometry(1.65, 1.45, 8), accentMat);
    cap.position.y = towerH * 0.9 + 2.3;
    cap.castShadow = true;
    g.add(cap);

    const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.1, 2.4, 6), steelMat);
    spire.position.y = towerH * 0.9 + 3.9;
    g.add(spire);

    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 8), beaconMat);
    beacon.position.y = towerH * 0.9 + 5.1;
    g.add(beacon);
  } else {
    // Tall 4-leg steel hill radio & fire lookout tower with red-and-white top mast
    [
      [-1.3, -1.3],
      [1.3, -1.3],
      [1.3, 1.3],
      [-1.3, 1.3],
    ].forEach(([lx, lz]) => {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.22, towerH * 0.85, 6), steelMat);
      leg.position.set(lx * 0.65, towerH * 0.425, lz * 0.65);
      leg.rotation.z = lx > 0 ? 0.055 : -0.055;
      leg.rotation.x = lz > 0 ? -0.055 : 0.055;
      leg.castShadow = true;
      g.add(leg);
    });

    // Cross braces every 3.5m
    for (let y = 3.2; y < towerH * 0.82; y += 3.6) {
      const w = 2.6 * (1 - y / (towerH * 1.4));
      const brace = new THREE.Mesh(new THREE.BoxGeometry(w, 0.2, w), bodyMat);
      brace.position.y = y;
      g.add(brace);
    }

    const deck = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.4, 3.2), steelMat);
    deck.position.y = towerH * 0.85;
    deck.castShadow = true;
    g.add(deck);

    const cabin = new THREE.Mesh(new THREE.BoxGeometry(2.3, 1.9, 2.3), bodyMat);
    cabin.position.y = towerH * 0.85 + 1.1;
    cabin.castShadow = true;
    g.add(cabin);

    const roof = new THREE.Mesh(new THREE.ConeGeometry(2.05, 1.15, 4), accentMat);
    roof.position.y = towerH * 0.85 + 2.55;
    roof.rotation.y = Math.PI * 0.25;
    g.add(roof);

    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.14, 4.2, 6), accentMat);
    mast.position.y = towerH * 0.85 + 4.8;
    g.add(mast);

    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 8), beaconMat);
    beacon.position.y = towerH * 0.85 + 6.95;
    g.add(beacon);
  }

  return mergeGroupByMaterial(g);
}

/**
 * Complete 3D Nepali three-storey shophouse ("श्रृजन खुद्रा किराना पसल") matching
 * realistic Bhaktapur street scale (~9.6m wide x 10.3m tall) and every architectural
 * detail of the real storefront & facade reference photographs.
 */
export function createShrijanKiranaHouse(textures: ProceduralTextureSet): THREE.Group {
  const g = new THREE.Group();

  const plasterMat = getLandmarkMat('shrijan_plaster', {
    color: 0xf1ece5,
    roughness: 0.86,
  });
  const trimMat = getLandmarkMat('shrijan_trim', {
    color: 0xf7f3ed,
    roughness: 0.8,
  });
  const shopAlcoveMat = getLandmarkMat('shrijan_alcove', {
    color: 0xd9e8ee,
    roughness: 0.82,
  });
  const creamFrameMat = getLandmarkMat('shrijan_cream_frame', {
    color: 0xf0e8d8,
    roughness: 0.62,
  });
  const darkWoodMat = getLandmarkMat('shrijan_dark_wood', {
    color: 0x5c3b24,
    roughness: 0.78,
  });
  const railBrownMat = getLandmarkMat('shrijan_rail_brown', {
    color: 0x623f28,
    roughness: 0.68,
    metalness: 0.15,
  });
  const tealMat = getLandmarkMat('shrijan_teal', {
    color: 0x2fb3ae,
    roughness: 0.56,
  });
  const curtainMat = getLandmarkMat('shrijan_curtain', {
    color: 0xc2ab7d,
    roughness: 0.88,
  });
  const darkGlassMat = getLandmarkMat('shrijan_dark_glass', {
    color: 0x221a14,
    roughness: 0.35,
  });
  const concreteMat = getLandmarkMat('shrijan_concrete', {
    color: 0xb0aba5,
    roughness: 0.9,
  });
  const curbMat = getLandmarkMat('shrijan_curb', {
    color: 0x9c968e,
    roughness: 0.92,
  });
  const darkMatMat = getLandmarkMat('shrijan_doormat', {
    color: 0x3f3c39,
    roughness: 0.95,
  });
  const drumMat = getLandmarkMat('shrijan_drum', {
    color: 0x363b42,
    roughness: 0.58,
  });
  const drumBandMat = getLandmarkMat('shrijan_drum_band', {
    color: 0x202327,
    roughness: 0.65,
  });
  const brickMat = getLandmarkMat('shrijan_brick', {
    color: 0xb65a3c,
    roughness: 0.88,
  });
  const potMat = getLandmarkMat('shrijan_pot', {
    color: 0xc2673d,
    roughness: 0.82,
  });
  const greenPotMat = getLandmarkMat('shrijan_pot_green', {
    color: 0x4ca64c,
    roughness: 0.72,
  });
  const plantMat = getLandmarkMat('shrijan_plant', {
    color: 0x5c9a30,
    roughness: 0.76,
    flatShading: true,
  });
  const bucketMat = getLandmarkMat('shrijan_bucket', {
    color: 0xe8e0d4,
    roughness: 0.52,
  });
  const bucketBlueMat = getLandmarkMat('shrijan_bucket_blue', {
    color: 0x2563eb,
    roughness: 0.45,
  });
  const waterPackMat = getLandmarkMat('shrijan_water_pack', {
    color: 0x67b7dc,
    roughness: 0.38,
  });
  const caneMat = getLandmarkMat('shrijan_cane', {
    color: 0xc89e5f,
    roughness: 0.85,
  });
  const mudaBlueMat = getLandmarkMat('shrijan_muda_blue', {
    color: 0x4ea8de,
    roughness: 0.72,
  });
  const mudaGoldMat = getLandmarkMat('shrijan_muda_gold', {
    color: 0xfacc15,
    roughness: 0.72,
  });
  const stoneMat = getTexLandmarkMat(textures, 'stone_wall', {
    map: textures.stoneWall,
    roughness: 0.92,
  });
  const signMat = getTexLandmarkMat(textures, 'shrijan_sign_mat', {
    map: textures.shrijanShopSign,
    color: 0xffffff,
    roughness: 0.65,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const goldGlassMat = getTexLandmarkMat(textures, 'shrijan_gold_glass_mat', {
    map: textures.shrijanGoldGlass,
    color: 0xffffff,
    roughness: 0.2,
    metalness: 0.22,
    emissive: 0x8a6d28,
    emissiveIntensity: 0.2,
  });
  const upperGlassMat = getTexLandmarkMat(textures, 'shrijan_upper_glass_mat', {
    map: textures.shrijanUpperGlass,
    color: 0xe6e4df,
    roughness: 0.24,
    metalness: 0.2,
    emissive: 0x26292e,
    emissiveIntensity: 0.08,
  });
  const shelfTexMat = getTexLandmarkMat(textures, 'shrijan_shelf_mat', {
    map: textures.shrijanShopShelf,
    color: 0xffffff,
    roughness: 0.72,
  });
  const counterTexMat = getTexLandmarkMat(textures, 'shrijan_counter_mat', {
    map: textures.shrijanShopCounter,
    color: 0xffffff,
    roughness: 0.56,
  });
  const latticeMat = getTexLandmarkMat(textures, 'shrijan_lattice_mat', {
    map: textures.shrijanBalconyLattice,
    color: 0xffffff,
    roughness: 0.82,
    alphaTest: 0.5,
    side: THREE.DoubleSide,
  });
  const mullionMat = getLandmarkMat('shrijan_mullion', {
    color: 0x26201a,
    roughness: 0.45,
    metalness: 0.22,
  });

  const scaleUVX = (geo: THREE.BufferGeometry, repeatX: number): THREE.BufferGeometry => {
    const uv = geo.attributes.uv;
    if (uv) {
      for (let i = 0; i < uv.count; i++) {
        uv.setX(i, uv.getX(i) * repeatX);
      }
      uv.needsUpdate = true;
    }
    return geo;
  };

  // True-to-life 3-storey shophouse proportions (~9.6m wide x 6.6m deep x 10.3m high)
  const w = 9.6;
  const d = 6.6;
  const halfW = w * 0.5; // 4.8
  const halfD = d * 0.5; // 3.3
  const splitX = -0.15; // left residential bay (-4.8..-0.15), right shop/curtain bay (-0.15..4.8)
  const leftSpan = splitX - -halfW; // 4.65
  const rightSpan = halfW - splitX; // 4.95
  const leftCx = (-halfW + splitX) * 0.5; // -2.475
  const rightCx = (splitX + halfW) * 0.5; // 2.325

  const groundY = 0.18;
  const floor1Y = 3.24;
  const floor2Y = 6.10;
  const roofY = 8.96;

  // 1. Deep stone foundation plinth + front concrete sidewalk apron & segmented curbs
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(w + 1.6, 7.6, d + 2.8), stoneMat);
  plinth.position.set(0, -3.82, 0.72);
  plinth.receiveShadow = true;
  g.add(plinth);

  const sidewalkW = w + 1.1; // 10.7m
  const sidewalk = new THREE.Mesh(new THREE.BoxGeometry(sidewalkW, groundY, 1.85), concreteMat);
  sidewalk.position.set(0, groundY * 0.5, halfD + 0.82);
  sidewalk.receiveShadow = true;
  g.add(sidewalk);

  const curbCount = 10;
  const curbSlot = sidewalkW / curbCount;
  const curbW = curbSlot - 0.03;
  for (let i = 0; i < curbCount; i++) {
    const cx = -sidewalkW * 0.5 + (i + 0.5) * curbSlot;
    const curb = new THREE.Mesh(new THREE.BoxGeometry(curbW, 0.2, 0.26), curbMat);
    curb.position.set(cx, 0.1, halfD + 1.74);
    curb.receiveShadow = true;
    g.add(curb);
  }

  // 2. Main structural shell (split around recessed ground Kirana shopfront alcove)
  const leftBody = new THREE.Mesh(
    new THREE.BoxGeometry(leftSpan, roofY - groundY, d),
    plasterMat
  );
  leftBody.position.set(leftCx, (groundY + roofY) * 0.5, 0);
  leftBody.castShadow = true;
  leftBody.receiveShadow = true;
  g.add(leftBody);

  const rightUpperBody = new THREE.Mesh(
    new THREE.BoxGeometry(rightSpan, roofY - floor1Y, d - 0.08),
    plasterMat
  );
  rightUpperBody.position.set(rightCx, (floor1Y + roofY) * 0.5, -0.04);
  rightUpperBody.castShadow = true;
  rightUpperBody.receiveShadow = true;
  g.add(rightUpperBody);

  const nicheDepth = 0.96;
  const shopRearBody = new THREE.Mesh(
    new THREE.BoxGeometry(rightSpan, floor1Y - groundY, d - nicheDepth),
    plasterMat
  );
  shopRearBody.position.set(rightCx, (groundY + floor1Y) * 0.5, -nicheDepth * 0.5);
  shopRearBody.castShadow = true;
  shopRearBody.receiveShadow = true;
  g.add(shopRearBody);

  // White structural right corner pier next to teal shop trim (matches real facade)
  const shopRightPier = new THREE.Mesh(
    new THREE.BoxGeometry(0.42, floor1Y - groundY, nicheDepth),
    plasterMat
  );
  shopRightPier.position.set(halfW - 0.21, (groundY + floor1Y) * 0.5, halfD - nicheDepth * 0.5);
  shopRightPier.castShadow = true;
  g.add(shopRightPier);

  // Left white pier flanking teal shop frame
  const shopLeftPier = new THREE.Mesh(
    new THREE.BoxGeometry(0.3, floor1Y - groundY, nicheDepth),
    plasterMat
  );
  shopLeftPier.position.set(splitX + 0.15, (groundY + floor1Y) * 0.5, halfD - nicheDepth * 0.5);
  g.add(shopLeftPier);

  // Pale ice-blue inner alcove side walls matching 106a76f3.jpeg
  const leftInnerAlcove = new THREE.Mesh(
    new THREE.BoxGeometry(0.06, 2.42, nicheDepth - 0.08),
    shopAlcoveMat
  );
  leftInnerAlcove.position.set(splitX + 0.31, groundY + 1.21, halfD - nicheDepth * 0.5);
  g.add(leftInnerAlcove);

  const rightInnerAlcove = new THREE.Mesh(
    new THREE.BoxGeometry(0.06, 2.42, nicheDepth - 0.08),
    shopAlcoveMat
  );
  rightInnerAlcove.position.set(halfW - 0.43, groundY + 1.21, halfD - nicheDepth * 0.5);
  g.add(rightInnerAlcove);

  const shopHeader = new THREE.Mesh(
    new THREE.BoxGeometry(rightSpan, 0.68, nicheDepth),
    plasterMat
  );
  shopHeader.position.set(rightCx, floor1Y - 0.34, halfD - nicheDepth * 0.5);
  g.add(shopHeader);

  const shopFloor = new THREE.Mesh(
    new THREE.BoxGeometry(rightSpan, groundY, nicheDepth),
    concreteMat
  );
  shopFloor.position.set(rightCx, groundY * 0.5, halfD - nicheDepth * 0.5);
  g.add(shopFloor);

  // Side & rear continuous floor trim bands so side/back views match front floor cadence
  [floor1Y, floor2Y].forEach((bandY) => {
    const leftTrim = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.16, d + 0.08), trimMat);
    leftTrim.position.set(-halfW - 0.02, bandY, 0);
    g.add(leftTrim);
    const rightTrim = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.16, d + 0.08), trimMat);
    rightTrim.position.set(halfW + 0.02, bandY, 0);
    g.add(rightTrim);
    const rearTrim = new THREE.Mesh(new THREE.BoxGeometry(w + 0.14, 0.16, 0.14), trimMat);
    rearTrim.position.set(0, bandY, -halfD - 0.02);
    g.add(rearTrim);
  });

  // Helper for off-white/cream windows (supports optional unequal upper transom & curtains)
  const addCreamWindow = (
    cx: number,
    cy: number,
    cz: number,
    ww: number,
    wh: number,
    cols: number,
    rows: number,
    rotY = 0,
    withCurtains = false,
    transomRatio = 0.5
  ) => {
    const wg = new THREE.Group();
    const frame = new THREE.Mesh(new THREE.BoxGeometry(ww, wh, 0.12), creamFrameMat);
    wg.add(frame);

    const glass = new THREE.Mesh(
      new THREE.BoxGeometry(ww - 0.16, wh - 0.16, 0.135),
      darkGlassMat
    );
    wg.add(glass);

    if (withCurtains) {
      for (let c = 0; c < cols; c++) {
        const cw = (ww - 0.22) / cols;
        const px = -(ww - 0.22) * 0.5 + (c + 0.5) * cw;
        const drape = new THREE.Mesh(
          new THREE.BoxGeometry(cw * 0.72, wh - 0.22, 0.02),
          curtainMat
        );
        drape.position.set(px, 0, 0.062);
        wg.add(drape);
      }
    }

    for (let c = 1; c < cols; c++) {
      const mx = -ww * 0.5 + (c / cols) * ww;
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.055, wh - 0.06, 0.15), creamFrameMat);
      bar.position.x = mx;
      wg.add(bar);
    }
    if (rows === 2) {
      const my = -wh * 0.5 + transomRatio * wh;
      const bar = new THREE.Mesh(new THREE.BoxGeometry(ww - 0.06, 0.055, 0.15), creamFrameMat);
      bar.position.y = my;
      wg.add(bar);
    } else {
      for (let r = 1; r < rows; r++) {
        const my = -wh * 0.5 + (r / rows) * wh;
        const bar = new THREE.Mesh(new THREE.BoxGeometry(ww - 0.06, 0.055, 0.15), creamFrameMat);
        bar.position.y = my;
        wg.add(bar);
      }
    }

    // Concrete lower sill ledge
    const sill = new THREE.Mesh(new THREE.BoxGeometry(ww + 0.12, 0.08, 0.18), trimMat);
    sill.position.set(0, -wh * 0.5 - 0.03, 0.03);
    wg.add(sill);

    wg.position.set(cx, cy, cz);
    wg.rotation.y = rotY;
    g.add(wg);
  };

  // 3. Ground Floor Left Residential Bay (2x2 unequal-transom window, X-brace door, doormat)
  addCreamWindow(-2.98, groundY + 1.54, halfD + 0.04, 1.92, 1.72, 2, 2, 0, false, 0.68);

  // Center-left brown X-brace door with bright off-white solid lower panel & mesh transom strip
  const doorX = -1.04;
  const doorH = 2.46;
  const doorOuter = new THREE.Mesh(new THREE.BoxGeometry(1.18, doorH, 0.12), darkWoodMat);
  doorOuter.position.set(doorX, groundY + doorH * 0.5, halfD + 0.04);
  g.add(doorOuter);

  const doorLower = new THREE.Mesh(new THREE.BoxGeometry(0.92, 1.04, 0.135), creamFrameMat);
  doorLower.position.set(doorX, groundY + 0.62, halfD + 0.045);
  g.add(doorLower);

  const doorGlass = new THREE.Mesh(new THREE.BoxGeometry(0.92, 1.12, 0.135), darkGlassMat);
  doorGlass.position.set(doorX, groundY + 1.76, halfD + 0.045);
  g.add(doorGlass);

  // Diagonal timber X cross inside upper door pane
  [-0.68, 0.68].forEach((ang) => {
    const brace = new THREE.Mesh(new THREE.BoxGeometry(0.055, 1.32, 0.035), darkWoodMat);
    brace.position.set(doorX, groundY + 1.76, halfD + 0.115);
    brace.rotation.z = ang;
    g.add(brace);
  });

  // Subtle horizontal vent grille strip right above X-door lintel
  const doorVent = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.2, 0.1), darkMatMat);
  doorVent.position.set(doorX, groundY + doorH + 0.12, halfD + 0.02);
  g.add(doorVent);

  const doormat = new THREE.Mesh(new THREE.BoxGeometry(1.04, 0.035, 0.56), darkMatMat);
  doormat.position.set(doorX, groundY + 0.018, halfD + 0.44);
  g.add(doormat);

  // 4. Ground Floor Right Kirana Shopfront (Teal Frame, Signboard, Door + Counter + Open Window + Mudas)
  const tealL = splitX + 0.24; // 0.09
  const tealR = halfW - 0.39; // 4.41
  const tealSpan = tealR - tealL; // 4.32
  const tealMid = (tealL + tealR) * 0.5; // 2.25
  const shopOpeningH = 2.42;

  [tealL, tealR].forEach((tx) => {
    const col = new THREE.Mesh(new THREE.BoxGeometry(0.18, shopOpeningH, 0.18), tealMat);
    col.position.set(tx, groundY + shopOpeningH * 0.5, halfD + 0.02);
    col.castShadow = true;
    g.add(col);
  });
  const tealLintel = new THREE.Mesh(new THREE.BoxGeometry(tealSpan + 0.18, 0.14, 0.18), tealMat);
  tealLintel.position.set(tealMid, groundY + shopOpeningH, halfD + 0.02);
  g.add(tealLintel);

  // Signboard backing & textured face ("श्रृजन खुद्रा किराना पसल") extending from X-door edge to right building edge
  const signW = 5.18;
  const signH = 0.88;
  const signCx = 2.24;
  const signCy = groundY + shopOpeningH + 0.42;
  const signBack = new THREE.Mesh(new THREE.BoxGeometry(signW, signH, 0.1), trimMat);
  signBack.position.set(signCx, signCy, halfD + 0.12);
  signBack.castShadow = true;
  g.add(signBack);

  const signFace = new THREE.Mesh(new THREE.PlaneGeometry(signW - 0.02, signH - 0.02), signMat);
  signFace.position.set(signCx, signCy, halfD + 0.175);
  g.add(signFace);

  // Deep dark shop interior back wall (matches deep shadow seen through open window in 106a76f3.jpeg)
  const darkShopInterior = new THREE.Mesh(
    new THREE.PlaneGeometry(4.06, 2.34),
    darkGlassMat
  );
  darkShopInterior.position.set(tealMid, groundY + 1.18, halfD - 0.9);
  g.add(darkShopInterior);

  // Subtle dark shelf backdrop on upper-right side
  const shelfBack = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.3), shelfTexMat);
  shelfBack.position.set(tealMid + 1.15, groundY + 1.65, halfD - 0.87);
  g.add(shelfBack);

  // Left ~36% of shopfront: Brown wooden shop door with crisp bright white lower panel + 2x2 upper glazed panes
  const shopDoorCx = tealL + 0.78; // 0.87
  const shopDoorW = 1.36;
  const shopDoorZ = halfD - 0.22;

  const shopDoorFrame = new THREE.Mesh(
    new THREE.BoxGeometry(shopDoorW, 2.32, 0.1),
    darkWoodMat
  );
  shopDoorFrame.position.set(shopDoorCx, groundY + 1.16, shopDoorZ);
  g.add(shopDoorFrame);

  const shopDoorWhite = new THREE.Mesh(
    new THREE.BoxGeometry(shopDoorW - 0.2, 1.04, 0.12),
    trimMat
  );
  shopDoorWhite.position.set(shopDoorCx, groundY + 0.58, shopDoorZ + 0.01);
  g.add(shopDoorWhite);

  const shopDoorShelfGlass = new THREE.Mesh(
    new THREE.PlaneGeometry(shopDoorW - 0.22, 1.06),
    shelfTexMat
  );
  shopDoorShelfGlass.position.set(shopDoorCx, groundY + 1.69, shopDoorZ + 0.06);
  g.add(shopDoorShelfGlass);

  // 2x2 mullions on upper half of shop door
  const sdMidV = new THREE.Mesh(new THREE.BoxGeometry(0.045, 1.08, 0.13), darkWoodMat);
  sdMidV.position.set(shopDoorCx, groundY + 1.69, shopDoorZ + 0.01);
  g.add(sdMidV);
  const sdMidH = new THREE.Mesh(new THREE.BoxGeometry(shopDoorW - 0.16, 0.045, 0.13), darkWoodMat);
  sdMidH.position.set(shopDoorCx, groundY + 1.69, shopDoorZ + 0.01);
  g.add(sdMidH);

  // Right ~64% of shopfront: Lower 2x3 stocked glass display counter + Upper open window & snack showcase
  const counterL = shopDoorCx + shopDoorW * 0.5; // 1.55
  const counterR = tealR - 0.16; // 4.25
  const counterW = counterR - counterL; // 2.70
  const counterCx = (counterL + counterR) * 0.5; // 2.90
  const counterH = 1.14;

  const counterBody = new THREE.Mesh(
    new THREE.BoxGeometry(counterW, counterH, 0.42),
    darkWoodMat
  );
  counterBody.position.set(counterCx, groundY + counterH * 0.5, shopDoorZ - 0.12);
  g.add(counterBody);

  const counterFront = new THREE.Mesh(
    new THREE.PlaneGeometry(counterW - 0.04, counterH - 0.04),
    counterTexMat
  );
  counterFront.position.set(counterCx, groundY + counterH * 0.5, shopDoorZ + 0.095);
  g.add(counterFront);

  // Upper shop section above counter: open pass-through window on left, hanging goods showcase on right
  const openWinL = counterL;
  const openWinW = counterW * 0.46; // 1.24
  const openWinCx = openWinL + openWinW * 0.5;
  const upperSillBar = new THREE.Mesh(
    new THREE.BoxGeometry(counterW, 0.06, 0.14),
    darkWoodMat
  );
  upperSillBar.position.set(counterCx, groundY + counterH + 0.03, shopDoorZ);
  g.add(upperSillBar);

  // Hinged open brown wooden window leaf swung inward/outward on left edge of open window
  const openSash = new THREE.Mesh(
    new THREE.BoxGeometry(0.055, 1.06, 0.48),
    darkWoodMat
  );
  openSash.position.set(openWinL + 0.06, groundY + counterH + 0.59, shopDoorZ + 0.18);
  g.add(openSash);

  const upperMidPost = new THREE.Mesh(
    new THREE.BoxGeometry(0.06, 1.14, 0.12),
    darkWoodMat
  );
  upperMidPost.position.set(openWinL + openWinW, groundY + counterH + 0.6, shopDoorZ);
  g.add(upperMidPost);

  // Right upper stocked glass display showcase
  const upperShowW = counterW - openWinW - 0.06;
  const upperShowCx = openWinL + openWinW + 0.03 + upperShowW * 0.5;
  const upperShowFrame = new THREE.Mesh(
    new THREE.BoxGeometry(upperShowW, 1.12, 0.2),
    darkWoodMat
  );
  upperShowFrame.position.set(upperShowCx, groundY + counterH + 0.59, shopDoorZ - 0.04);
  g.add(upperShowFrame);
  const upperShowGoods = new THREE.Mesh(
    new THREE.PlaneGeometry(upperShowW - 0.1, 1.02),
    shelfTexMat
  );
  upperShowGoods.position.set(upperShowCx, groundY + counterH + 0.59, shopDoorZ + 0.065);
  g.add(upperShowGoods);

  // Hanging glass wall display cabinet & stacked water packs on right inner alcove wall (-X facing)
  const wallBox = new THREE.Mesh(
    new THREE.BoxGeometry(0.14, 1.16, 0.56),
    darkWoodMat
  );
  wallBox.position.set(tealR - 0.12, groundY + 1.56, halfD - 0.36);
  g.add(wallBox);
  const wallBoxGoods = new THREE.Mesh(
    new THREE.PlaneGeometry(0.46, 1.02),
    shelfTexMat
  );
  wallBoxGoods.position.set(tealR - 0.195, groundY + 1.56, halfD - 0.36);
  wallBoxGoods.rotation.y = -Math.PI / 2;
  g.add(wallBoxGoods);

  const waterPack = new THREE.Mesh(
    new THREE.BoxGeometry(0.32, 0.34, 0.44),
    waterPackMat
  );
  waterPack.position.set(tealR - 0.24, groundY + 0.17, halfD - 0.34);
  g.add(waterPack);

  // 3 Bamboo/Cane Muda stools outside the shop matching 106a76f3.jpeg & 290ceb1c.jpeg
  const mudaProfile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.205, 0.0),
    new THREE.Vector2(0.18, 0.09),
    new THREE.Vector2(0.135, 0.21),
    new THREE.Vector2(0.19, 0.34),
    new THREE.Vector2(0.21, 0.39),
    new THREE.Vector2(0.0, 0.39),
  ];
  const mudaBodyGeo = new THREE.LatheGeometry(mudaProfile, 14);
  [
    { x: -0.04, z: halfD + 0.38 },
    { x: 2.52, z: halfD + 0.34 },
    { x: 3.74, z: halfD + 0.42 },
  ].forEach(({ x: mx, z: mz }) => {
    const caneBody = new THREE.Mesh(mudaBodyGeo, caneMat);
    caneBody.position.set(mx, groundY, mz);
    caneBody.castShadow = true;
    g.add(caneBody);

    const baseRim = new THREE.Mesh(
      new THREE.CylinderGeometry(0.21, 0.21, 0.038, 14),
      drumBandMat
    );
    baseRim.position.set(mx, groundY + 0.019, mz);
    g.add(baseRim);

    const cushionBlue = new THREE.Mesh(
      new THREE.CylinderGeometry(0.21, 0.21, 0.048, 14),
      mudaBlueMat
    );
    cushionBlue.position.set(mx, groundY + 0.405, mz);
    g.add(cushionBlue);

    const cushionTop = new THREE.Mesh(
      new THREE.CylinderGeometry(0.145, 0.145, 0.016, 12),
      mudaGoldMat
    );
    cushionTop.position.set(mx, groundY + 0.432, mz);
    g.add(cushionTop);
  });

  // 5. Ground Exterior Sidewalk Props (Left brick + ribbed drum + plant + buckets; Right step + 2 pots + bucket)
  const addPottedPlant = (
    px: number,
    py: number,
    pz: number,
    scale = 1,
    potMaterial: THREE.Material = potMat
  ) => {
    const pot = new THREE.Mesh(
      new THREE.CylinderGeometry(0.17 * scale, 0.12 * scale, 0.25 * scale, 10),
      potMaterial
    );
    pot.position.set(px, py + 0.125 * scale, pz);
    pot.castShadow = true;
    g.add(pot);

    const rim = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18 * scale, 0.17 * scale, 0.045 * scale, 10),
      potMaterial
    );
    rim.position.set(px, py + 0.24 * scale, pz);
    g.add(rim);

    const leavesMain = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.23 * scale, 0),
      plantMat
    );
    leavesMain.position.set(px, py + 0.39 * scale, pz);
    leavesMain.scale.set(1.08, 0.85, 1.08);
    leavesMain.castShadow = true;
    g.add(leavesMain);

    const leavesTop = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.15 * scale, 0),
      plantMat
    );
    leavesTop.position.set(px + 0.04 * scale, py + 0.51 * scale, pz - 0.02 * scale);
    g.add(leavesTop);
  };

  // Left brick plinth + dark ribbed plastic water tank + potted plant tucked beside it
  const brickBase = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.18, 0.78), brickMat);
  brickBase.position.set(-4.72, groundY + 0.09, halfD + 0.48);
  brickBase.castShadow = true;
  g.add(brickBase);

  const drumBody = new THREE.Mesh(
    new THREE.CylinderGeometry(0.3, 0.29, 0.74, 14),
    drumMat
  );
  drumBody.position.set(-4.68, groundY + 0.55, halfD + 0.56);
  drumBody.castShadow = true;
  g.add(drumBody);

  [0.34, 0.56, 0.78].forEach((ry) => {
    const band = new THREE.Mesh(
      new THREE.CylinderGeometry(0.314, 0.314, 0.04, 14),
      drumBandMat
    );
    band.position.set(-4.68, groundY + ry, halfD + 0.56);
    g.add(band);
  });

  // Small pot tucked on rear brick/wall shelf beside the tank
  addPottedPlant(-4.88, groundY + 0.58, halfD + 0.24, 0.88);

  // Two cream buckets beside the water drum (right one with blue stripe)
  const bucket1 = new THREE.Mesh(
    new THREE.CylinderGeometry(0.18, 0.145, 0.34, 12),
    bucketMat
  );
  bucket1.position.set(-4.04, groundY + 0.17, halfD + 0.54);
  bucket1.castShadow = true;
  g.add(bucket1);

  const bucket2 = new THREE.Mesh(
    new THREE.CylinderGeometry(0.16, 0.13, 0.29, 12),
    bucketMat
  );
  bucket2.position.set(-3.3, groundY + 0.145, halfD + 0.58);
  bucket2.castShadow = true;
  g.add(bucket2);
  const bucket2Stripe = new THREE.Mesh(
    new THREE.CylinderGeometry(0.161, 0.156, 0.045, 12),
    bucketBlueMat
  );
  bucket2Stripe.position.set(-3.3, groundY + 0.21, halfD + 0.58);
  g.add(bucket2Stripe);

  // Far-right concrete ledge + 2 potted plants + cream bucket on sidewalk
  const rightLedge = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.52, 0.88), curbMat);
  rightLedge.position.set(4.96, groundY + 0.26, halfD + 0.44);
  rightLedge.castShadow = true;
  rightLedge.receiveShadow = true;
  g.add(rightLedge);

  addPottedPlant(4.94, groundY + 0.52, halfD + 0.28, 0.84, greenPotMat);
  addPottedPlant(5.0, groundY + 0.52, halfD + 0.62, 0.88, potMat);

  const bucket3 = new THREE.Mesh(
    new THREE.CylinderGeometry(0.165, 0.135, 0.31, 12),
    bucketMat
  );
  bucket3.position.set(5.02, groundY + 0.155, halfD + 1.24);
  bucket3.castShadow = true;
  g.add(bucket3);

  // 6. First Floor (Left Balcony + Tall Slim 2-Bar Brown Rail + 3x2 Window; Right 4x4 Champagne-Gold Glass)
  const balc1Slab = new THREE.Mesh(new THREE.BoxGeometry(leftSpan + 0.16, 0.2, 0.96), trimMat);
  balc1Slab.position.set(leftCx - 0.04, floor1Y - 0.02, halfD + 0.48);
  balc1Slab.castShadow = true;
  balc1Slab.receiveShadow = true;
  g.add(balc1Slab);

  [-halfW + 0.14, splitX - 0.18].forEach((cx) => {
    const corbel = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.22, 0.78), trimMat);
    corbel.position.set(cx, floor1Y - 0.21, halfD + 0.38);
    g.add(corbel);
  });

  // Helper for slim brown metal railings
  const addBrownRail = (
    x0: number,
    x1: number,
    zFront: number,
    yBase: number,
    railH: number,
    barHeights: number[],
    postXs: number[],
    returnLeftZ?: number,
    returnRightZ?: number
  ) => {
    const span = x1 - x0;
    const midX = (x0 + x1) * 0.5;
    barHeights.forEach((bh) => {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(span + 0.05, 0.055, 0.055), railBrownMat);
      bar.position.set(midX, yBase + bh, zFront);
      bar.castShadow = true;
      g.add(bar);
    });
    postXs.forEach((px) => {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.06, railH, 0.06), railBrownMat);
      post.position.set(px, yBase + railH * 0.5, zFront);
      post.castShadow = true;
      g.add(post);
    });
    if (returnLeftZ !== undefined) {
      const rLen = Math.abs(zFront - returnLeftZ);
      const rMidZ = (zFront + returnLeftZ) * 0.5;
      barHeights.forEach((bh) => {
        const rBar = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.055, rLen), railBrownMat);
        rBar.position.set(x0, yBase + bh, rMidZ);
        g.add(rBar);
      });
    }
    if (returnRightZ !== undefined) {
      const rLen = Math.abs(zFront - returnRightZ);
      const rMidZ = (zFront + returnRightZ) * 0.5;
      barHeights.forEach((bh) => {
        const rBar = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.055, rLen), railBrownMat);
        rBar.position.set(x1, yBase + bh, rMidZ);
        g.add(rBar);
      });
    }
  };

  // First-floor tall slim rail (top rail + bottom rail + 5 vertical balusters, NO thick center bar)
  addBrownRail(
    -halfW - 0.06,
    splitX - 0.08,
    halfD + 0.9,
    floor1Y + 0.08,
    1.08,
    [0.1, 1.05],
    [-halfW - 0.06, -3.72, -2.54, -1.36, splitX - 0.08],
    halfD,
    undefined
  );

  // First-floor left 3x2 curtained window with upper transom bar
  addCreamWindow(leftCx, floor1Y + 1.56, halfD + 0.04, 2.58, 1.7, 3, 2, 0, true, 0.72);

  // Helper for 4x4 Curtain Wall Glass Bays (1st floor champagne-gold, 2nd floor smoky bronze-taupe)
  const addCurtainBay = (
    yBottom: number,
    yTop: number,
    zFront: number,
    glassMaterial: THREE.Material
  ) => {
    const bx = rightCx;
    const bw = rightSpan;
    const bh = yTop - yBottom;
    const by = (yBottom + yTop) * 0.5;

    const glass = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, 0.1), glassMaterial);
    glass.position.set(bx, by, zFront);
    g.add(glass);

    // Slim 4x4 dark mullions across front face
    for (let c = 0; c <= 4; c++) {
      const mx = bx - bw * 0.5 + (c / 4) * bw;
      const vBar = new THREE.Mesh(new THREE.BoxGeometry(0.042, bh + 0.02, 0.13), mullionMat);
      vBar.position.set(mx, by, zFront + 0.015);
      g.add(vBar);
    }
    for (let r = 0; r <= 4; r++) {
      const my = yBottom + (r / 4) * bh;
      const hBar = new THREE.Mesh(new THREE.BoxGeometry(bw + 0.03, 0.042, 0.13), mullionMat);
      hBar.position.set(bx, my, zFront + 0.015);
      g.add(hBar);
    }
  };

  // Proudly projecting right glass box (flush with signboard plane)
  addCurtainBay(floor1Y + 0.02, floor2Y - 0.04, halfD + 0.1, goldGlassMat);

  // 7. Second Floor Full-Width Balcony + Prominent Curved Bump-Out & Dense Sculpted Balustrade
  const balcShape = new THREE.Shape();
  const bxL = -halfW - 0.2; // -5.0
  const bxR = halfW + 0.08; // 4.88
  const bzBack = halfD - 0.04;
  const bzFront = halfD + 0.86;
  const arcCx = -0.35;
  const arcR = 0.88;
  balcShape.moveTo(bxL, bzBack);
  balcShape.lineTo(bxL, bzFront);
  balcShape.lineTo(arcCx - arcR, bzFront);
  balcShape.absarc(arcCx, bzFront, arcR, Math.PI, 0, true);
  balcShape.lineTo(bxR, bzFront);
  balcShape.lineTo(bxR, bzBack);
  balcShape.closePath();

  const balcSlabGeo = new THREE.ExtrudeGeometry(balcShape, {
    depth: 0.22,
    bevelEnabled: false,
    curveSegments: 18,
  });
  balcSlabGeo.rotateX(Math.PI / 2);
  const balc2Slab = new THREE.Mesh(balcSlabGeo, trimMat);
  balc2Slab.position.y = floor2Y + 0.08;
  balc2Slab.castShadow = true;
  balc2Slab.receiveShadow = true;
  g.add(balc2Slab);

  [-halfW + 0.05, -1.35, 0.65, halfW - 0.15].forEach((cx) => {
    const corb = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.24, 0.72), trimMat);
    corb.position.set(cx, floor2Y - 0.22, halfD + 0.38);
    g.add(corb);
  });

  // Carved Balustrade Parapet (y = floor2Y + 0.08 .. floor2Y + 0.82)
  const paraBaseY = floor2Y + 0.08;
  const paraTopY = floor2Y + 0.82;

  const addStraightBalustrade = (
    x0: number,
    z0: number,
    x1: number,
    z1: number,
    repeats: number
  ) => {
    const dx = x1 - x0;
    const dz = z1 - z0;
    const len = Math.hypot(dx, dz);
    const angle = Math.atan2(dx, dz) - Math.PI / 2;
    const mx = (x0 + x1) * 0.5;
    const mz = (z0 + z1) * 0.5;

    const botRail = new THREE.Mesh(new THREE.BoxGeometry(len, 0.1, 0.14), trimMat);
    botRail.position.set(mx, paraBaseY + 0.05, mz);
    botRail.rotation.y = angle;
    g.add(botRail);

    const topRail = new THREE.Mesh(new THREE.BoxGeometry(len + 0.04, 0.11, 0.18), trimMat);
    topRail.position.set(mx, paraTopY - 0.055, mz);
    topRail.rotation.y = angle;
    topRail.castShadow = true;
    g.add(topRail);

    const nx = Math.sin(angle);
    const nz = Math.cos(angle);
    [-0.045, 0.045].forEach((off) => {
      const latGeo = scaleUVX(new THREE.PlaneGeometry(len, 0.55), repeats);
      const lattice = new THREE.Mesh(latGeo, latticeMat);
      lattice.position.set(mx + nx * off, paraBaseY + 0.37, mz + nz * off);
      lattice.rotation.y = angle;
      g.add(lattice);
    });
  };

  addStraightBalustrade(bxL + 0.06, bzFront - 0.05, arcCx - arcR + 0.05, bzFront - 0.05, 1.5);
  addStraightBalustrade(arcCx + arcR - 0.05, bzFront - 0.05, bxR - 0.06, bzFront - 0.05, 2.0);

  // Solid concrete side return parapet ends (clean from road side-views without thin lattice slits)
  [bxL + 0.08, bxR - 0.08].forEach((rx) => {
    const sideWall = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.72, bzFront - halfD + 0.08),
      trimMat
    );
    sideWall.position.set(rx, paraBaseY + 0.36, (halfD + bzFront) * 0.5 - 0.04);
    sideWall.castShadow = true;
    g.add(sideWall);
  });

  // Curved semicircular balustrade around center bump-out
  const curveR = arcR - 0.05;
  [curveR + 0.04, curveR - 0.04].forEach((rArc) => {
    const curvedLatticeGeo = scaleUVX(
      new THREE.CylinderGeometry(rArc, rArc, 0.55, 22, 1, true, -Math.PI / 2, Math.PI),
      1.15
    );
    const curvedLattice = new THREE.Mesh(curvedLatticeGeo, latticeMat);
    curvedLattice.position.set(arcCx, paraBaseY + 0.37, bzFront - 0.02);
    g.add(curvedLattice);
  });

  const curvedTopShape = new THREE.Shape();
  curvedTopShape.absarc(0, 0, curveR + 0.09, 0, Math.PI, false);
  curvedTopShape.absarc(0, 0, curveR - 0.09, Math.PI, 0, true);
  curvedTopShape.closePath();

  const curvedCopingGeo = new THREE.ExtrudeGeometry(curvedTopShape, {
    depth: 0.11,
    bevelEnabled: false,
    curveSegments: 18,
  });
  curvedCopingGeo.rotateX(Math.PI / 2);
  const curvedTopCoping = new THREE.Mesh(curvedCopingGeo, trimMat);
  curvedTopCoping.position.set(arcCx, paraTopY, bzFront - 0.02);
  curvedTopCoping.castShadow = true;
  g.add(curvedTopCoping);

  const curvedBotGeo = new THREE.ExtrudeGeometry(curvedTopShape, {
    depth: 0.1,
    bevelEnabled: false,
    curveSegments: 18,
  });
  curvedBotGeo.rotateX(Math.PI / 2);
  const curvedBotRail = new THREE.Mesh(curvedBotGeo, trimMat);
  curvedBotRail.position.set(arcCx, paraBaseY + 0.1, bzFront - 0.02);
  g.add(curvedBotRail);

  // Corner & junction piers along carved balcony
  [bxL + 0.06, arcCx - curveR, arcCx + curveR, bxR - 0.06].forEach((px) => {
    const pier = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.76, 0.18), trimMat);
    pier.position.set(px, paraBaseY + 0.38, bzFront - 0.04);
    pier.castShadow = true;
    g.add(pier);
  });

  // Left straight 2nd-floor slim upper brown metal rail above white concrete balustrade
  addBrownRail(
    bxL + 0.1,
    arcCx - curveR - 0.04,
    bzFront - 0.14,
    paraTopY - 0.02,
    0.44,
    [0.2, 0.42],
    [bxL + 0.1, -3.72, -2.5, arcCx - curveR - 0.04],
    halfD,
    undefined
  );

  // Terracotta plant perched on the left shoulder of the curved coping (matches 290ceb1c.jpeg)
  addPottedPlant(arcCx - curveR * 0.42, paraTopY, bzFront + curveR * 0.76, 0.9, potMat);

  // Second-floor left 3-pane curtained window & right 4x4 cooler smoky-taupe glass curtain wall
  addCreamWindow(leftCx, floor2Y + 1.66, halfD + 0.04, 2.48, 1.56, 3, 2, 0, true, 0.76);
  addCurtainBay(floor2Y + 0.02, roofY - 0.06, halfD + 0.1, upperGlassMat);

  // 8. Roofline: Left Ornamental Arched Gable Pediment & Right Dark-Brown Overhanging Cornice + Rooftop Rail
  const leftCornice = new THREE.Mesh(new THREE.BoxGeometry(leftSpan + 0.24, 0.24, 0.66), trimMat);
  leftCornice.position.set(leftCx - 0.05, roofY + 0.08, halfD + 0.18);
  leftCornice.castShadow = true;
  g.add(leftCornice);

  [-halfW + 0.08, splitX - 0.16].forEach((bx) => {
    const endCorb = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.22, 0.56), trimMat);
    endCorb.position.set(bx, roofY - 0.14, halfD + 0.16);
    g.add(endCorb);
  });

  const pedShape = new THREE.Shape();
  pedShape.moveTo(-1.84, 0);
  pedShape.lineTo(-0.68, 0);
  pedShape.absarc(0, 0, 0.68, Math.PI, 0, true);
  pedShape.lineTo(1.84, 0);
  pedShape.lineTo(0, 1.22);
  pedShape.closePath();

  const pedGeo = new THREE.ExtrudeGeometry(pedShape, {
    depth: 0.34,
    bevelEnabled: true,
    bevelThickness: 0.05,
    bevelSize: 0.05,
    bevelSegments: 2,
    curveSegments: 16,
  });
  const pediment = new THREE.Mesh(pedGeo, trimMat);
  pediment.position.set(leftCx, roofY + 0.18, halfD + 0.04);
  pediment.castShadow = true;
  g.add(pediment);

  // Small peak diamond rosette ornament
  const rosette = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 0.1), trimMat);
  rosette.position.set(leftCx, roofY + 0.94, halfD + 0.42);
  rosette.rotation.z = Math.PI * 0.25;
  g.add(rosette);

  // Enclosed roof terrace slab & side/rear low white parapet walls
  const roofSlab = new THREE.Mesh(new THREE.BoxGeometry(w, 0.18, d), plasterMat);
  roofSlab.position.set(0, roofY - 0.05, 0);
  roofSlab.receiveShadow = true;
  g.add(roofSlab);

  const leftParapet = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.44, d), plasterMat);
  leftParapet.position.set(-halfW + 0.11, roofY + 0.22, 0);
  g.add(leftParapet);
  const rearParapet = new THREE.Mesh(new THREE.BoxGeometry(w, 0.44, 0.22), plasterMat);
  rearParapet.position.set(0, roofY + 0.22, -halfD + 0.11);
  g.add(rearParapet);

  // Right overhanging dark-brown cornice + underside rafter corbels + tall 3-bar rooftop railing
  const rightCornice = new THREE.Mesh(new THREE.BoxGeometry(rightSpan + 0.2, 0.22, 0.72), railBrownMat);
  rightCornice.position.set(rightCx + 0.04, roofY + 0.06, halfD + 0.2);
  rightCornice.castShadow = true;
  g.add(rightCornice);

  for (let i = 0; i < 7; i++) {
    const cx = splitX + 0.2 + i * 0.78;
    const rafter = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.16, 0.48), railBrownMat);
    rafter.position.set(cx, roofY - 0.14, halfD + 0.28);
    g.add(rafter);
  }

  addBrownRail(
    splitX - 0.04,
    halfW - 0.06,
    halfD + 0.42,
    roofY + 0.16,
    1.16,
    [0.38, 0.76, 1.14],
    [splitX - 0.04, 1.48, 3.12, halfW - 0.06],
    -halfD + 0.22,
    -halfD + 0.22
  );

  // 9. Complete Rear (-Z) and Side (-X, +X) Windows so 360-degree camera drive-bys look finished
  addCreamWindow(-2.45, groundY + 1.54, -halfD - 0.04, 1.48, 1.38, 2, 2, Math.PI, false, 0.65);
  addCreamWindow(2.45, groundY + 1.54, -halfD - 0.04, 1.48, 1.38, 2, 2, Math.PI, false, 0.65);
  [-2.45, 2.45].forEach((wx) => {
    addCreamWindow(wx, floor1Y + 1.48, -halfD - 0.04, 1.62, 1.44, 2, 2, Math.PI, true, 0.68);
    addCreamWindow(wx, floor2Y + 1.48, -halfD - 0.04, 1.62, 1.44, 2, 2, Math.PI, true, 0.68);
  });

  // Left (-X) and Right (+X) side residential windows
  addCreamWindow(-halfW - 0.04, floor1Y + 1.48, -0.5, 1.46, 1.42, 2, 2, -Math.PI / 2, true, 0.68);
  addCreamWindow(-halfW - 0.04, floor2Y + 1.48, -0.5, 1.46, 1.42, 2, 2, -Math.PI / 2, true, 0.68);
  addCreamWindow(halfW + 0.04, floor1Y + 1.48, -0.75, 1.36, 1.34, 2, 2, Math.PI / 2, true, 0.68);
  addCreamWindow(halfW + 0.04, floor2Y + 1.48, -0.75, 1.36, 1.34, 2, 2, Math.PI / 2, true, 0.68);

  return mergeGroupByMaterial(g);
}


