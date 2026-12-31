import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { worldSnowDustUniform } from './weatherShaders';

export type VegetationAssetKey =
  | 'tree_v3'
  | 'tree_v4'
  | 'tree_v5'
  | 'sakura_pack'
  | 'bush_pack';

export interface VegetationMeshPart {
  geometry: THREE.BufferGeometry;
  material: THREE.MeshStandardMaterial;
  depthMaterial?: THREE.MeshDepthMaterial;
  isFoliage: boolean;
}

export interface VegetationVariant {
  id: string;
  parts: VegetationMeshPart[];
  height: number;
  radius: number;
}

export interface VegetationCatalogData {
  greenTrees: VegetationVariant[];
  sakuraTrees: VegetationVariant[];
  bushes: VegetationVariant[];
}

export interface VegetationLoadStats {
  asset: VegetationAssetKey;
  url: string;
  status: 'loading' | 'loaded' | 'error';
  variantCount: number;
  triangleCount: number;
  error?: string;
}

const ASSET_SPECS: {
  key: VegetationAssetKey;
  url: string;
  mode: 'single' | 'split';
  targetHeights: number[];
  kind: 'green' | 'sakura' | 'bush';
}[] = [
  {
    key: 'tree_v3',
    url: '/models/jabami_anime_tree_v3.glb',
    mode: 'single',
    targetHeights: [7.0],
    kind: 'green',
  },
  {
    key: 'tree_v4',
    url: '/models/jabami_anime_tree_v4.glb',
    mode: 'single',
    targetHeights: [7.8],
    kind: 'green',
  },
  {
    key: 'tree_v5',
    url: '/models/jabami_anime_tree_v5.glb',
    mode: 'single',
    targetHeights: [9.4],
    kind: 'green',
  },
  {
    key: 'sakura_pack',
    url: '/models/jabami_anime_sakura_blossom.glb',
    mode: 'split',
    targetHeights: [6.4, 7.2, 6.8],
    kind: 'sakura',
  },
  {
    key: 'bush_pack',
    url: '/models/jabami_anime_bush_v1.glb',
    mode: 'split',
    targetHeights: [1.12, 1.28, 1.05, 1.38],
    kind: 'bush',
  },
];

function isFoliageMaterialName(name: string): boolean {
  return /leave|leaf|blossom|petal|bush|foliage|canopy/i.test(name);
}

function attachVegetationFoliageShader(
  mat: THREE.MeshStandardMaterial,
  windUniform: { value: number },
  sunDirUniform: { value: THREE.Vector3 },
  swayAmp: number,
  cacheKey: string,
  minSwayY: number,
  isSakura: boolean
): void {
  const sssColor = isSakura ? 'vec3(1.0, 0.78, 0.86)' : 'vec3(0.56, 0.78, 0.34)';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = windUniform;
    shader.uniforms.uSunDir = sunDirUniform;
    shader.uniforms.uSnowDust = worldSnowDustUniform;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uWindTime;
        varying float vCanopyMask;
        varying vec3 vVegWorldPos;
        varying vec3 vVegWorldNormal;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float swayMask = clamp((position.y - ${minSwayY.toFixed(2)}) * 0.38, 0.0, 1.35);
        vCanopyMask = clamp((position.y - ${(minSwayY * 0.92).toFixed(2)}) * 0.52, 0.0, 1.0);
        float phase = position.x * 0.72 + position.z * 0.68;
        #ifdef USE_INSTANCING
          phase += instanceMatrix[3].x * 0.19 + instanceMatrix[3].z * 0.21;
        #endif
        transformed.x += sin(uWindTime * 1.55 + phase) * ${swayAmp.toFixed(3)} * swayMask;
        transformed.z += cos(uWindTime * 1.22 + phase * 1.1) * ${(swayAmp * 0.55).toFixed(3)} * swayMask;
        vec3 vegNorm = objectNormal;
        #ifdef USE_INSTANCING
          vegNorm = mat3(instanceMatrix) * vegNorm;
        #endif
        vec3 vegWorldN = mat3(modelMatrix) * vegNorm;
        float vegNLen = length(vegWorldN);
        vVegWorldNormal = vegNLen > 1e-4 ? vegWorldN / vegNLen : vec3(0.0, 1.0, 0.0);
        vec4 vegWp = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          vegWp = instanceMatrix * vegWp;
        #endif
        vegWp = modelMatrix * vegWp;
        vVegWorldPos = vegWp.xyz;`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uSunDir;
        uniform float uSnowDust;
        varying float vCanopyMask;
        varying vec3 vVegWorldPos;
        varying vec3 vVegWorldNormal;`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        if (uSnowDust > 0.005) {
          float _vTop = smoothstep(0.28, 0.72, vVegWorldNormal.y) * smoothstep(0.10, 0.55, vCanopyMask);
          if (_vTop > 0.005) {
            float _vp1 = sin(vVegWorldPos.x * 0.85 + sin(vVegWorldPos.z * 0.65) * 1.5) * 0.5 + 0.5;
            float _vp2 = sin(vVegWorldPos.z * 1.85 - vVegWorldPos.x * 1.32) * 0.5 + 0.5;
            float _vpField = _vp1 * 0.58 + _vp2 * 0.42;
            float _vPatch = smoothstep(0.55, 0.73, _vpField);
            float _vRim = smoothstep(0.76, 0.98, vVegWorldNormal.y) * 0.06;
            float _vMix = clamp((_vTop * 0.68 * _vPatch + _vRim) * uSnowDust, 0.0, 0.76);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.96, 0.98, 1.0), _vMix);
          }
        }`
      )
      .replace(
        '#include <dithering_fragment>',
        `// Subtle painterly backlighting on upper foliage crown only (safe on mobile GLSL ES: no pow(0.0, x) or zero-length normalize)
        vec3 _vegToCam = cameraPosition - vVegWorldPos;
        float _vegCamLen = length(_vegToCam);
        vec3 vegViewDir = _vegCamLen > 1e-4 ? _vegToCam / _vegCamLen : vec3(0.0, 0.0, 1.0);
        float _vegSunLen = length(uSunDir);
        vec3 _vegSunN = _vegSunLen > 1e-4 ? uSunDir / _vegSunLen : vec3(0.0, 1.0, 0.0);
        float sunHeight = clamp(_vegSunN.y * 2.2 + 0.18, 0.0, 1.0);
        float _bl = clamp(dot(-vegViewDir, _vegSunN), 0.0, 1.0);
        float backLit = _bl * _bl * _bl;
        gl_FragColor.rgb = max(gl_FragColor.rgb + ${sssColor} * (backLit * 0.14 * vCanopyMask * sunHeight), vec3(0.0));
        #include <dithering_fragment>`
      );
  };
  mat.customProgramCacheKey = () => `${cacheKey}_${isSakura ? 'sak' : 'fol'}_snow_v3`;
}

/**
 * Strips inconsistent optional vertex attributes before mergeGeometries so sub-meshes merge cleanly.
 */
function normalizeGeometryForMerge(src: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = src.index ? src.toNonIndexed() : src.clone();
  for (const attrName of Object.keys(g.attributes)) {
    if (attrName !== 'position' && attrName !== 'normal' && attrName !== 'uv') {
      g.deleteAttribute(attrName);
    }
  }
  if (!g.attributes.normal) {
    g.computeVertexNormals();
  }
  if (!g.attributes.uv) {
    const count = g.attributes.position.count;
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  return g;
}

function collectMeshEntries(root: THREE.Object3D): THREE.Mesh[] {
  const out: THREE.Mesh[] = [];
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh && obj.geometry) {
      out.push(obj);
    }
  });
  return out;
}

function findPackSubGroups(scene: THREE.Object3D): THREE.Object3D[] {
  // Walk down single-child wrapper nodes (Sketchfab_model -> *.fbx -> RootNode) until we hit multi-child pack root.
  let cur: THREE.Object3D = scene;
  for (let depth = 0; depth < 6; depth++) {
    const childrenWithMeshes = cur.children.filter(
      (ch) => collectMeshEntries(ch).length > 0
    );
    if (childrenWithMeshes.length > 1) {
      return childrenWithMeshes;
    }
    if (childrenWithMeshes.length === 1) {
      cur = childrenWithMeshes[0];
    } else {
      break;
    }
  }
  return [scene];
}

function countVariantTriangles(v: VegetationVariant): number {
  let tris = 0;
  for (const part of v.parts) {
    const idx = part.geometry.index;
    tris += idx
      ? idx.count / 3
      : part.geometry.attributes.position.count / 3;
  }
  return Math.round(tris);
}

function tuneGlbMaterial(
  srcMat: THREE.Material,
  kind: 'green' | 'sakura' | 'bush',
  windUniform: { value: number },
  sunDirUniform: { value: THREE.Vector3 },
  maxAnisotropy: number,
  cachePrefix: string
): {
  material: THREE.MeshStandardMaterial;
  depthMaterial?: THREE.MeshDepthMaterial;
  isFoliage: boolean;
} {
  const std = srcMat instanceof THREE.MeshStandardMaterial ? srcMat : null;
  const matName = srcMat.name || '';
  const hasAlphaCutout =
    isFoliageMaterialName(matName) || (std ? std.transparent || std.alphaTest > 0 : false);
  // All 5 approved anime GLBs use stylized foliage canopies with baked RGB textures (or alpha cards)
  const isFoliage = true;

  const map = std?.map ?? null;
  if (map) {
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = Math.max(1, Math.min(4, maxAnisotropy));
    map.generateMipmaps = true;
    map.minFilter = THREE.LinearMipmapLinearFilter;
    map.magFilter = THREE.LinearFilter;
    map.needsUpdate = true;
  }

  const fallbackHex = kind === 'sakura' ? 0xf2b5c9 : kind === 'bush' ? 0x4f7a38 : 0x467032;
  const baseColor = map
    ? (std?.color ? std.color.clone() : new THREE.Color(0xffffff))
    : new THREE.Color(fallbackHex);
  if (map && baseColor.r + baseColor.g + baseColor.b < 0.08) {
    baseColor.setHex(0xffffff);
  }
  const mat = new THREE.MeshStandardMaterial({
    name: matName || `${cachePrefix}_mat`,
    map,
    color: baseColor,
    roughness: kind === 'sakura' ? 0.8 : 0.86,
    metalness: 0.0,
    envMapIntensity: kind === 'sakura' ? 0.14 : 0.12,
    side: THREE.DoubleSide,
    transparent: false,
    alphaTest: hasAlphaCutout ? (kind === 'sakura' ? 0.30 : 0.34) : 0.0,
    depthWrite: true,
  });

  let depthMaterial: THREE.MeshDepthMaterial | undefined;
  if (hasAlphaCutout && map) {
    depthMaterial = new THREE.MeshDepthMaterial({
      depthPacking: THREE.RGBADepthPacking,
      map,
      alphaTest: mat.alphaTest,
    });
  }

  attachVegetationFoliageShader(
    mat,
    windUniform,
    sunDirUniform,
    kind === 'bush' ? 0.04 : 0.085,
    `veg_anime_${cachePrefix}_${matName}`,
    kind === 'bush' ? 0.12 : 2.1,
    kind === 'sakura'
  );

  return { material: mat, depthMaterial, isFoliage };
}

function buildNormalizedVariant(
  id: string,
  rootNode: THREE.Object3D,
  targetHeight: number,
  kind: 'green' | 'sakura' | 'bush',
  windUniform: { value: number },
  sunDirUniform: { value: THREE.Vector3 },
  maxAnisotropy: number,
  materialCache: Map<
    string,
    {
      material: THREE.MeshStandardMaterial;
      depthMaterial?: THREE.MeshDepthMaterial;
      isFoliage: boolean;
    }
  >
): VegetationVariant | null {
  rootNode.updateWorldMatrix(true, true);
  const meshes = collectMeshEntries(rootNode);
  if (meshes.length === 0) return null;

  // Measure world-space bounding box of this individual tree/bush
  const box = new THREE.Box3();
  const tmpVec = new THREE.Vector3();
  for (const m of meshes) {
    const pos = m.geometry.attributes.position;
    if (!pos) continue;
    for (let i = 0; i < pos.count; i++) {
      tmpVec.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
      box.expandByPoint(tmpVec);
    }
  }
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);
  if (size.y < 1e-4) return null;

  const scale = targetHeight / size.y;
  const bakeMatrix = new THREE.Matrix4();
  const shiftMatrix = new THREE.Matrix4().makeTranslation(
    -center.x,
    -box.min.y,
    -center.z
  );
  const scaleMatrix = new THREE.Matrix4().makeScale(scale, scale, scale);

  // Group normalized geometry slices by shared material key so each variant uses minimal draw calls
  const grouped = new Map<
    string,
    {
      geos: THREE.BufferGeometry[];
      matInfo: {
        material: THREE.MeshStandardMaterial;
        depthMaterial?: THREE.MeshDepthMaterial;
        isFoliage: boolean;
      };
    }
  >();

  for (const m of meshes) {
    const srcMat = Array.isArray(m.material) ? m.material[0] : m.material;
    if (!srcMat) continue;
    const matKey = `${kind}_${srcMat.name || srcMat.uuid}`;
    let matInfo = materialCache.get(matKey);
    if (!matInfo) {
      matInfo = tuneGlbMaterial(
        srcMat,
        kind,
        windUniform,
        sunDirUniform,
        maxAnisotropy,
        matKey
      );
      materialCache.set(matKey, matInfo);
    }
    const geo = normalizeGeometryForMerge(m.geometry);
    bakeMatrix.multiplyMatrices(scaleMatrix, shiftMatrix).multiply(m.matrixWorld);
    geo.applyMatrix4(bakeMatrix);
    // Preserve exported GLB smooth normals (normalizeGeometryForMerge computes fallback normals only if missing)

    let bucket = grouped.get(matKey);
    if (!bucket) {
      bucket = { geos: [], matInfo };
      grouped.set(matKey, bucket);
    }
    bucket.geos.push(geo);
  }

  const parts: VegetationMeshPart[] = [];
  for (const bucket of grouped.values()) {
    if (bucket.geos.length === 0) continue;
    const merged =
      bucket.geos.length === 1
        ? bucket.geos[0]
        : mergeGeometries(bucket.geos, false);
    if (bucket.geos.length > 1) {
      bucket.geos.forEach((g) => g.dispose());
    }
    if (!merged) continue;
    merged.computeBoundingSphere();
    parts.push({
      geometry: merged,
      material: bucket.matInfo.material,
      depthMaterial: bucket.matInfo.depthMaterial,
      isFoliage: bucket.matInfo.isFoliage,
    });
  }

  if (parts.length === 0) return null;
  const radius = Math.max(size.x, size.z) * 0.5 * scale;
  return { id, parts, height: targetHeight, radius };
}

/**
 * Loads each of the 5 custom anime GLB vegetation assets ONCE, splits packed sakura & bush GLBs
 * into individual centered variants, caches GPU geometries/materials for instancing, and notifies
 * callers on completion. Never throws or causes a white screen if an asset fails to load.
 */
export class VegetationLibrary {
  private loader = new GLTFLoader();
  private windUniform: { value: number };
  private sunDirUniform: { value: THREE.Vector3 };
  private maxAnisotropy: number;
  private disposed = false;
  private loadPromise: Promise<VegetationCatalogData> | null = null;
  private materialCache = new Map<
    string,
    {
      material: THREE.MeshStandardMaterial;
      depthMaterial?: THREE.MeshDepthMaterial;
      isFoliage: boolean;
    }
  >();
  public data: VegetationCatalogData = {
    greenTrees: [],
    sakuraTrees: [],
    bushes: [],
  };
  public stats: VegetationLoadStats[] = ASSET_SPECS.map((s) => ({
    asset: s.key,
    url: s.url,
    status: 'loading',
    variantCount: 0,
    triangleCount: 0,
  }));

  constructor(
    windUniform: { value: number },
    maxAnisotropy = 4,
    sunDirUniform?: { value: THREE.Vector3 }
  ) {
    this.windUniform = windUniform;
    this.sunDirUniform =
      sunDirUniform ?? { value: new THREE.Vector3(0.65, 0.5, 0.3).normalize() };
    this.maxAnisotropy = maxAnisotropy;
  }

  public isReady(): boolean {
    return (
      this.data.greenTrees.length > 0 ||
      this.data.sakuraTrees.length > 0 ||
      this.data.bushes.length > 0
    );
  }

  public loadAll(onReady?: (data: VegetationCatalogData) => void): Promise<VegetationCatalogData> {
    if (this.loadPromise) return this.loadPromise;
    this.loadPromise = (async () => {
      await Promise.all(
        ASSET_SPECS.map(async (spec, idx) => {
          const stat = this.stats[idx];
          try {
            const gltf = await this.loadWithRetry(spec.url, 2);
            if (this.disposed) return;

            gltf.scene.updateWorldMatrix(true, true);
            const subRoots =
              spec.mode === 'split' ? findPackSubGroups(gltf.scene) : [gltf.scene];

            let tris = 0;
            let count = 0;
            subRoots.forEach((node, sIdx) => {
              const targetH =
                spec.targetHeights[sIdx % spec.targetHeights.length] ??
                spec.targetHeights[0];
              const variant = buildNormalizedVariant(
                `${spec.key}_${sIdx}`,
                node,
                targetH,
                spec.kind,
                this.windUniform,
                this.sunDirUniform,
                this.maxAnisotropy,
                this.materialCache
              );
              if (!variant) return;
              tris += countVariantTriangles(variant);
              count += 1;
              if (spec.kind === 'green') this.data.greenTrees.push(variant);
              else if (spec.kind === 'sakura') this.data.sakuraTrees.push(variant);
              else this.data.bushes.push(variant);
            });

            // Dispose unused source GLB buffers after baking into instanced template geometries
            gltf.scene.traverse((obj) => {
              if (obj instanceof THREE.Mesh && obj.geometry) {
                obj.geometry.dispose();
              }
            });

            stat.status = 'loaded';
            stat.variantCount = count;
            stat.triangleCount = tris;
          } catch (err) {
            stat.status = 'error';
            stat.error = err instanceof Error ? err.message : String(err);
            console.warn(`[VegetationLibrary] Failed to load ${spec.url}:`, err);
          }
        })
      );

      if (!this.disposed && this.isReady()) {
        onReady?.(this.data);
      }
      return this.data;
    })();
    return this.loadPromise;
  }

  private async loadWithRetry(url: string, retries: number) {
    let lastErr: unknown;
    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        return await this.loader.loadAsync(url);
      } catch (err) {
        lastErr = err;
        if (attempt < retries) {
          await new Promise((r) => setTimeout(r, 350 * (attempt + 1)));
        }
      }
    }
    throw lastErr;
  }

  public dispose(): void {
    this.disposed = true;
    const disposeVariant = (v: VegetationVariant) => {
      for (const p of v.parts) {
        p.geometry.dispose();
      }
    };
    this.data.greenTrees.forEach(disposeVariant);
    this.data.sakuraTrees.forEach(disposeVariant);
    this.data.bushes.forEach(disposeVariant);
    this.data = { greenTrees: [], sakuraTrees: [], bushes: [] };

    const disposedTextures = new Set<THREE.Texture>();
    this.materialCache.forEach((info) => {
      if (info.material.map && !disposedTextures.has(info.material.map)) {
        disposedTextures.add(info.material.map);
        info.material.map.dispose();
      }
      info.material.dispose();
      info.depthMaterial?.dispose();
    });
    this.materialCache.clear();
  }
}
