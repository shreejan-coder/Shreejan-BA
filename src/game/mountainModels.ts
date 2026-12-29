import * as THREE from 'three';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export const MOUNTAIN_GLB_URL = '/models/mountain.glb';
export const DRACO_DECODER_PATH = '/draco/gltf/';

/**
 * Verified raw scaled dimensions of `/public/models/mountain.glb`.
 * All placements use STRICT UNIFORM scaling (scaleX === scaleY === scaleZ)
 * so the uploaded mountain model is placed completely as-is with zero distortion.
 */
export const MOUNTAIN_BASE_WIDTH = 6832.6;
export const MOUNTAIN_BASE_HEIGHT = 302.0;
export const MOUNTAIN_BASE_DEPTH = 2594.6;

export type MountainRingKind = 'foothill_range' | 'himalayan_range';

export interface MountainPlacement {
  ring: MountainRingKind;
  sector: number; // 0..3 compass quadrant used for frustum-culled InstancedMesh batching
  x: number;
  y: number;
  z: number;
  rotY: number; // inward-facing ellipse normal yaw so local +Z (low apron) faces valley center
  scale: number; // strictly uniform scale applied equally to X, Y, and Z
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  targetWidth: number;
  targetDepth: number;
  targetHeight: number;
  ellipseRx: number;
  ellipseRz: number;
}

export interface MountainAssetInfo {
  width: number;
  height: number;
  depth: number;
  vertexCount: number;
  triangleCount: number;
  materialCount: number;
  hasBaseColorMap: boolean;
  hasNormalMap: boolean;
  hasRoughnessMap: boolean;
}

export interface LoadedMountainAsset {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  info: MountainAssetInfo;
  uniforms: {
    uHazeColor: { value: THREE.Color };
    uHazeStrength: { value: number };
    uFogCover: { value: number };
    uSunDir: { value: THREE.Vector3 };
    uAmbientTint: { value: THREE.Color };
  };
  dispose: () => void;
}

function buildEllipseRingPlacements(opts: {
  ring: MountainRingKind;
  count: number;
  rx: number;
  rz: number;
  angleOffset: number;
  baseY: number;
  widthOverlapFactor: number;
  sampleTerrainY?: (x: number, z: number) => number;
}): MountainPlacement[] {
  const { ring, count, rx, rz, angleOffset, baseY, widthOverlapFactor, sampleTerrainY } = opts;

  const centers: { x: number; z: number; rx: number; rz: number; a: number }[] = [];
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + angleOffset;
    // Gentle deterministic radial offset so silhouettes don't form a rigid geometric ring
    const jitter = Math.sin(i * 2.31 + (ring === 'himalayan_range' ? 1.7 : 0.4));
    const rScale = 1 + jitter * (ring === 'himalayan_range' ? 0.035 : 0.025);
    const prx = rx * rScale;
    const prz = rz * rScale;
    centers.push({
      x: Math.cos(a) * prx,
      z: Math.sin(a) * prz,
      rx: prx,
      rz: prz,
      a,
    });
  }

  const out: MountainPlacement[] = [];
  for (let i = 0; i < count; i++) {
    const prev = centers[(i - 1 + count) % count];
    const curr = centers[i];
    const next = centers[(i + 1) % count];

    const distPrev = Math.hypot(curr.x - prev.x, curr.z - prev.z);
    const distNext = Math.hypot(next.x - curr.x, next.z - curr.z);
    const centerChord = (distPrev + distNext) * 0.5;
    // Mild natural uniform scale variation per ridge (never stretches axes)
    const sizeVar = 1 + Math.cos(i * 1.93 + (ring === 'himalayan_range' ? 0.8 : 2.1)) * 0.06;
    const targetWidth = centerChord * widthOverlapFactor * sizeVar;

    // Strictly uniform scale — preserves exact original mountain.glb proportions (zero vertical stretching)
    const s = targetWidth / MOUNTAIN_BASE_WIDTH;
    const targetDepth = MOUNTAIN_BASE_DEPTH * s;
    const targetHeight = MOUNTAIN_BASE_HEIGHT * s;

    // Exact inward ellipse normal so local +Z (low valley apron) faces the playable road basin
    const inX = -curr.x / (curr.rx * curr.rx);
    const inZ = -curr.z / (curr.rz * curr.rz);
    const yawJitter = Math.sin(i * 3.17 + (ring === 'himalayan_range' ? 2.4 : 0.9)) * 0.08;
    const rotY = Math.atan2(inX, inZ) + yawJitter;

    // Sample actual terrain elevation across the footprint so the mountain base is solidly embedded
    // with zero floating gaps or exposed undersides from any viewing angle.
    let groundedY = baseY;
    if (sampleTerrainY) {
      const fwdX = Math.sin(rotY);
      const fwdZ = Math.cos(rotY);
      const rightX = Math.cos(rotY);
      const rightZ = -Math.sin(rotY);
      const halfW = targetWidth * 0.42;
      const halfD = targetDepth * 0.42;
      const samplePts: [number, number][] = [
        [curr.x, curr.z],
        [curr.x + fwdX * halfD, curr.z + fwdZ * halfD],
        [curr.x - fwdX * halfD, curr.z - fwdZ * halfD],
        [curr.x + rightX * halfW, curr.z + rightZ * halfW],
        [curr.x - rightX * halfW, curr.z - rightZ * halfW],
        [curr.x + fwdX * halfD * 0.7 + rightX * halfW * 0.65, curr.z + fwdZ * halfD * 0.7 + rightZ * halfW * 0.65],
        [curr.x + fwdX * halfD * 0.7 - rightX * halfW * 0.65, curr.z + fwdZ * halfD * 0.7 - rightZ * halfW * 0.65],
      ];
      let minY = Infinity;
      for (const [sx, sz] of samplePts) {
        const ty = sampleTerrainY(sx, sz);
        if (Number.isFinite(ty) && ty < minY) minY = ty;
      }
      if (Number.isFinite(minY)) {
        // Embed base below lowest sampled terrain edge so valleys/slopes never show air underneath
        const embedDepth = ring === 'himalayan_range' ? 38 : 26;
        groundedY = Math.min(baseY, minY - embedDepth);
      }
    }

    const sector = (curr.x >= 0 ? 0 : 1) + (curr.z >= 0 ? 2 : 0);

    out.push({
      ring,
      sector,
      x: curr.x,
      y: groundedY,
      z: curr.z,
      rotY,
      scale: s,
      scaleX: s,
      scaleY: s,
      scaleZ: s,
      targetWidth,
      targetDepth,
      targetHeight,
      ellipseRx: curr.rx,
      ellipseRz: curr.rz,
    });
  }

  return out;
}

/**
 * Deterministic non-overlapping 2-layer perimeter placement using `/models/mountain.glb` AS-IS:
 * - Strictly uniform scaling (`scaleX === scaleY === scaleZ`) preserves exact original silhouettes.
 * - Ring 1 (`foothill_range`) and Ring 2 (`himalayan_range`) stay cleanly separated radially
 *   with zero inter-ring collision and staggered angular placement.
 * - Grounded against actual terrain elevation with embedded skirts so bases never float.
 */
export function generateMountainPlacements(
  isCompactTier = false,
  sampleTerrainY?: (x: number, z: number) => number
): MountainPlacement[] {
  const count = isCompactTier ? 6 : 6;

  const foothills = buildEllipseRingPlacements({
    ring: 'foothill_range',
    count,
    rx: 3850,
    rz: 3050,
    angleOffset: 0,
    baseY: -36,
    widthOverlapFactor: 1.08,
    sampleTerrainY,
  });

  const himalayas = buildEllipseRingPlacements({
    ring: 'himalayan_range',
    count,
    rx: 6250,
    rz: 5450,
    angleOffset: Math.PI / count,
    baseY: -44,
    widthOverlapFactor: 1.08,
    sampleTerrainY,
  });

  return [...foothills, ...himalayas];
}

/**
 * Ensures the entire inner valley apron stays strictly outside the playable terrain basin.
 */
export function isPlacementOutsidePlayableBasin(p: MountainPlacement): boolean {
  const inX = -p.x / (p.ellipseRx * p.ellipseRx);
  const inZ = -p.z / (p.ellipseRz * p.ellipseRz);
  const inLen = Math.hypot(inX, inZ) || 1;
  const innerX = p.x + (inX / inLen) * (p.targetDepth * 0.5);
  const innerZ = p.z + (inZ / inLen) * (p.targetDepth * 0.5);
  const nx = innerX / 3020;
  const nz = innerZ / 2020;
  return nx * nx + nz * nz >= 1.0;
}

/**
 * Computes the signed inward-facing alignment (`dot(localPlusZ_world, toCenter)`).
 */
export function getInwardFacingDot(p: MountainPlacement): number {
  const fx = Math.sin(p.rotY);
  const fz = Math.cos(p.rotY);
  const len = Math.hypot(p.x, p.z) || 1;
  return fx * (-p.x / len) + fz * (-p.z / len);
}

/**
 * Cached GLB loader for `/models/mountain.glb` using local Draco decoder (`/draco/gltf/`).
 * Preserves the exact original geometry, UVs, proportions, normals, textures, and material as-is.
 */
export class MountainLibrary {
  private promise: Promise<LoadedMountainAsset> | null = null;
  private cached: LoadedMountainAsset | null = null;
  private lastError: string | null = null;

  public getCached(): LoadedMountainAsset | null {
    return this.cached;
  }

  public getLastError(): string | null {
    return this.lastError;
  }

  public load(maxAnisotropy: number): Promise<LoadedMountainAsset> {
    if (this.promise) return this.promise;

    this.promise = new Promise<LoadedMountainAsset>((resolve, reject) => {
      const dracoLoader = new DRACOLoader();
      dracoLoader.setDecoderPath(DRACO_DECODER_PATH);
      dracoLoader.preload();

      const gltfLoader = new GLTFLoader();
      gltfLoader.setDRACOLoader(dracoLoader);

      gltfLoader.load(
        MOUNTAIN_GLB_URL,
        (gltf) => {
          try {
            gltf.scene.updateMatrixWorld(true);
            let sourceMesh: THREE.Mesh | null = null;
            gltf.scene.traverse((obj) => {
              if (!sourceMesh && obj instanceof THREE.Mesh && obj.geometry) {
                sourceMesh = obj;
              }
            });

            if (!sourceMesh) {
              throw new Error(`${MOUNTAIN_GLB_URL} contains no valid mesh geometry.`);
            }
            const mesh = sourceMesh as THREE.Mesh;

            // Keep exact original geometry & node transform — center X/Z and rest lowest point at y = 0
            const geometry = mesh.geometry.clone();
            geometry.applyMatrix4(mesh.matrixWorld);
            geometry.computeBoundingBox();

            const bbox = geometry.boundingBox;
            if (!bbox) {
              throw new Error(`${MOUNTAIN_GLB_URL} bounding box could not be computed.`);
            }
            const size = new THREE.Vector3();
            const center = new THREE.Vector3();
            bbox.getSize(size);
            bbox.getCenter(center);

            if (!Number.isFinite(size.x) || size.x <= 0 || size.y <= 0 || size.z <= 0) {
              throw new Error(
                `Invalid ${MOUNTAIN_GLB_URL} bounds: ${size.x} x ${size.y} x ${size.z}`
              );
            }

            geometry.translate(-center.x, -bbox.min.y, -center.z);
            geometry.computeBoundingBox();
            geometry.computeBoundingSphere();

            // Preserve exact original GLB textures & geometry while integrating natural matte
            // rock/snow lighting and capped atmospheric perspective haze so distant peaks respond
            // smoothly to morning, afternoon, golden hour, night, rain, and snow.
            const rawMat = Array.isArray(mesh.material)
              ? mesh.material[0]
              : mesh.material;
            const material = rawMat.clone();
            const stdMat =
              material instanceof THREE.MeshStandardMaterial ? material : null;
            const aniso = Math.max(1, Math.min(8, maxAnisotropy));

            const uniforms: LoadedMountainAsset['uniforms'] = {
              uHazeColor: { value: new THREE.Color(0xc2d7e2) },
              uHazeStrength: { value: 0.34 },
              uFogCover: { value: 0.0 },
              uSunDir: { value: new THREE.Vector3(0.55, 0.72, 0.41).normalize() },
              uAmbientTint: { value: new THREE.Color(0xffffff) },
            };

            if (stdMat) {
              // Keep scene exp-fog off so heavy rain/snow never whites out the 4-6 km peaks;
              // apply calibrated capped atmospheric haze fade in the fragment shader instead.
              stdMat.fog = false;
              stdMat.metalness = 0.0;
              stdMat.roughness = Math.max(0.88, Math.min(1.0, stdMat.roughness || 0.92));
              stdMat.envMapIntensity = 0.14;
              if (stdMat.map) stdMat.map.anisotropy = aniso;

              stdMat.onBeforeCompile = (shader) => {
                shader.uniforms.uHazeColor = uniforms.uHazeColor;
                shader.uniforms.uHazeStrength = uniforms.uHazeStrength;
                shader.uniforms.uFogCover = uniforms.uFogCover;
                shader.uniforms.uSunDir = uniforms.uSunDir;
                shader.uniforms.uAmbientTint = uniforms.uAmbientTint;

                shader.vertexShader = shader.vertexShader
                  .replace(
                    '#include <common>',
                    `#include <common>
                    varying vec3 vMtnWorldPos;
                    varying vec3 vMtnWorldNormal;`
                  )
                  .replace(
                    '#include <worldpos_vertex>',
                    `#include <worldpos_vertex>
                    vec4 mtnWp = vec4( transformed, 1.0 );
                    #ifdef USE_INSTANCING
                      mtnWp = instanceMatrix * mtnWp;
                    #endif
                    mtnWp = modelMatrix * mtnWp;
                    vMtnWorldPos = mtnWp.xyz;
                    vec3 mtnWn = objectNormal;
                    #ifdef USE_INSTANCING
                      mtnWn = mat3( instanceMatrix ) * mtnWn;
                    #endif
                    vMtnWorldNormal = normalize( mat3( modelMatrix ) * mtnWn );`
                  );

                shader.fragmentShader = shader.fragmentShader
                  .replace(
                    '#include <common>',
                    `#include <common>
                    uniform vec3 uHazeColor;
                    uniform float uHazeStrength;
                    uniform float uFogCover;
                    uniform vec3 uSunDir;
                    uniform vec3 uAmbientTint;
                    varying vec3 vMtnWorldPos;
                    varying vec3 vMtnWorldNormal;`
                  )
                  .replace(
                    '#include <dithering_fragment>',
                    `
                    // Soft sunlit directional rim & capped aerial perspective haze
                    float mtnDist = length( vMtnWorldPos.xz );
                    float mtnDistFade = smoothstep( 2200.0, 6600.0, mtnDist );
                    float mtnBaseBlend = 1.0 - smoothstep( -45.0, 95.0, vMtnWorldPos.y );
                    float mtnHazeAmt = clamp( mtnDistFade * uHazeStrength + mtnBaseBlend * 0.28 * uHazeStrength, 0.0, 0.72 );
                    float mtnFog = smoothstep( 0.04, 0.86, uFogCover );
                    mtnHazeAmt = mix( mtnHazeAmt, 1.0, mtnFog );
                    float mtnRim = pow( clamp( dot( normalize( vMtnWorldNormal ), normalize( uSunDir ) ), 0.0, 1.0 ), 1.4 );
                    vec3 mtnHazeTint = mix( uHazeColor, uAmbientTint * 0.92, mtnRim * 0.16 * (1.0 - mtnFog) );
                    gl_FragColor.rgb = mix( gl_FragColor.rgb, mtnHazeTint, mtnHazeAmt );
                    #include <dithering_fragment>`
                  );
              };
              stdMat.customProgramCacheKey = () => 'himalayan_glb_atmosphere_v2';
              stdMat.needsUpdate = true;
            }

            const vertexCount = geometry.attributes.position?.count ?? 0;
            const triangleCount = geometry.index
              ? Math.round(geometry.index.count / 3)
              : Math.round(vertexCount / 3);

            const asset: LoadedMountainAsset = {
              geometry,
              material,
              info: {
                width: size.x,
                height: size.y,
                depth: size.z,
                vertexCount,
                triangleCount,
                materialCount: 1,
                hasBaseColorMap: Boolean(stdMat?.map),
                hasNormalMap: Boolean(stdMat?.normalMap),
                hasRoughnessMap: Boolean(stdMat?.roughnessMap),
              },
              uniforms,
              dispose: () => {
                geometry.dispose();
                if (stdMat) {
                  stdMat.map?.dispose();
                  stdMat.normalMap?.dispose();
                  stdMat.roughnessMap?.dispose();
                  stdMat.metalnessMap?.dispose();
                  stdMat.aoMap?.dispose();
                }
                material.dispose();
              },
            };

            this.cached = asset;
            this.lastError = null;
            dracoLoader.dispose();
            resolve(asset);
          } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            this.lastError = msg;
            dracoLoader.dispose();
            reject(err);
          }
        },
        undefined,
        (err) => {
          const msg = err instanceof Error ? err.message : String(err);
          this.lastError = msg;
          dracoLoader.dispose();
          reject(new Error(`Failed to load ${MOUNTAIN_GLB_URL}: ${msg}`));
        }
      );
    });

    return this.promise;
  }

  public dispose(): void {
    this.cached?.dispose();
    this.cached = null;
    this.promise = null;
  }
}

/**
 * Places `/models/mountain.glb` as-is (uniform scaling, original material) into
 * 4 compass-quadrant `InstancedMesh` sectors for real hardware frustum culling.
 */
export function buildInstancedMountainRanges(
  asset: LoadedMountainAsset,
  isCompactTier: boolean,
  sampleTerrainY?: (x: number, z: number) => number
): {
  group: THREE.Group;
  instancedMeshes: THREE.InstancedMesh[];
  placements: MountainPlacement[];
  dispose: () => void;
} {
  const placements = generateMountainPlacements(isCompactTier, sampleTerrainY);
  const group = new THREE.Group();
  group.name = 'Imported_Himalayan_Mountains_GLB';

  const fixScale = MOUNTAIN_BASE_WIDTH / Math.max(1, asset.info.width);

  const sectorBuckets: MountainPlacement[][] = [[], [], [], []];
  for (const p of placements) {
    sectorBuckets[p.sector].push(p);
  }

  const sectorNames = ['NE', 'NW', 'SE', 'SW'];
  const instancedMeshes: THREE.InstancedMesh[] = [];
  const dummy = new THREE.Object3D();

  for (let s = 0; s < 4; s++) {
    const bucket = sectorBuckets[s];
    if (bucket.length === 0) continue;

    const mesh = new THREE.InstancedMesh(
      asset.geometry,
      asset.material,
      bucket.length
    );
    mesh.name = `Himalayan_Mountain_Sector_${sectorNames[s]}`;
    mesh.userData.exportCategory = 'terrain';
    mesh.castShadow = false;
    mesh.receiveShadow = false;

    for (let i = 0; i < bucket.length; i++) {
      const p = bucket[i];
      const uniformS = p.scale * fixScale;
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(0, p.rotY, 0);
      dummy.scale.set(uniformS, uniformS, uniformS);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingBox();
    mesh.computeBoundingSphere();
    mesh.frustumCulled = true;

    instancedMeshes.push(mesh);
    group.add(mesh);
  }

  return {
    group,
    instancedMeshes,
    placements,
    dispose: () => {
      for (const m of instancedMeshes) {
        m.dispose();
      }
    },
  };
}

/**
 * Places `/models/mountain.glb` as-is (strict uniform scale, original material)
 * outside the garage showroom bay window.
 */
export function buildShowroomMountainGroup(asset: LoadedMountainAsset): {
  group: THREE.Group;
  dispose: () => void;
} {
  const group = new THREE.Group();
  group.name = 'Showroom_Himalayan_Mountains_GLB';

  const baseW = Math.max(1, asset.info.width);
  const sFront = 96 / baseW;
  const sBack = 148 / baseW;
  const specs = [
    // Low +Z apron faces -Z (toward the garage bay window at z=14) via rotY = Math.PI
    { x: -2, y: -0.6, z: 48, s: sFront, rotY: Math.PI },
    { x: 10, y: -0.4, z: 98, s: sBack, rotY: Math.PI },
  ];

  const inst = new THREE.InstancedMesh(
    asset.geometry,
    asset.material,
    specs.length
  );
  inst.name = 'Showroom_Mountain_Instances';
  inst.castShadow = false;
  inst.receiveShadow = false;

  const dummy = new THREE.Object3D();
  for (let i = 0; i < specs.length; i++) {
    const sp = specs[i];
    dummy.position.set(sp.x, sp.y, sp.z);
    dummy.rotation.set(0, sp.rotY, 0);
    dummy.scale.set(sp.s, sp.s, sp.s);
    dummy.updateMatrix();
    inst.setMatrixAt(i, dummy.matrix);
  }
  inst.instanceMatrix.needsUpdate = true;
  inst.computeBoundingBox();
  inst.computeBoundingSphere();
  inst.frustumCulled = true;
  group.add(inst);

  return {
    group,
    dispose: () => {
      inst.dispose();
    },
  };
}
