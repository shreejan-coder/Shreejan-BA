import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { sanitizeGlbCarMetalness } from './gpuCapabilities';
import { disposeObject3DResources } from './customCarStore';
import {
  computeGlbModelPlacement,
  GLB_CAR_SPECS,
  type GlbCarSpec,
} from './glbCarCatalog';
import { findCarPlateAnchors, type CarPlateAnchors } from './licensePlate';
import type { GlbCarId, GlbCarLoadInfo } from './types';

export interface GlbCarTemplateEntry {
  spec: GlbCarSpec;
  template: THREE.Group;
  scaledLengthZ: number;
  scaledWidthX: number;
  plateAnchors: CarPlateAnchors;
}

const MAX_CONCURRENT_GLB_LOADS = 2;
const MAX_GLB_FETCH_RETRIES = 3;
const RETRY_BASE_DELAY_MS = 400;

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) return Promise.resolve();
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    if (signal) {
      signal.addEventListener(
        'abort',
        () => {
          clearTimeout(timer);
          resolve();
        },
        { once: true }
      );
    }
  });
}

function isRetryableFetchError(err: unknown): boolean {
  if (err instanceof DOMException && err.name === 'AbortError') return false;
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return (
    /failed to fetch|network|timeout|load failed|err_|http 429|http 5\d\d/i.test(msg)
  );
}

export class GlbCarLibrary {
  private loader = new GLTFLoader();
  private templates = new Map<GlbCarId, GlbCarTemplateEntry>();
  private statuses = new Map<GlbCarId, GlbCarLoadInfo>();
  private abortController = new AbortController();
  private disposed = false;

  constructor() {
    for (const spec of GLB_CAR_SPECS) {
      this.statuses.set(spec.id, {
        id: spec.id,
        label: spec.label,
        fileName: spec.fileName,
        status: 'loading',
        error: null,
      });
    }
  }

  public getStatusList(): GlbCarLoadInfo[] {
    return GLB_CAR_SPECS.map((spec) => {
      const st = this.statuses.get(spec.id);
      return st
        ? { ...st }
        : {
            id: spec.id,
            label: spec.label,
            fileName: spec.fileName,
            status: 'loading',
            error: null,
          };
    });
  }

  public getLoadedIds(): GlbCarId[] {
    const ids: GlbCarId[] = [];
    for (const spec of GLB_CAR_SPECS) {
      if (this.templates.has(spec.id)) {
        ids.push(spec.id);
      }
    }
    return ids;
  }

  public getTemplate(id: GlbCarId): GlbCarTemplateEntry | null {
    return this.templates.get(id) ?? null;
  }

  public getError(id: GlbCarId): string | null {
    return this.statuses.get(id)?.error ?? null;
  }

  private async runQueue(
    specs: readonly GlbCarSpec[],
    onUpdate?: (statuses: GlbCarLoadInfo[], updatedId: GlbCarId) => void,
    markLoadingFirst = false
  ): Promise<void> {
    if (specs.length === 0) return;
    if (markLoadingFirst) {
      for (const spec of specs) {
        this.statuses.set(spec.id, {
          id: spec.id,
          label: spec.label,
          fileName: spec.fileName,
          status: 'loading',
          error: null,
        });
        onUpdate?.(this.getStatusList(), spec.id);
      }
    }

    let nextIndex = 0;
    const workerCount = Math.min(MAX_CONCURRENT_GLB_LOADS, specs.length);

    const runWorker = async () => {
      while (!this.disposed && nextIndex < specs.length) {
        const spec = specs[nextIndex++];
        if (this.templates.has(spec.id)) continue;

        try {
          const entry = await this.loadSingleModelWithRetry(spec);
          if (this.disposed) {
            disposeObject3DResources(entry.template);
            return;
          }
          this.templates.set(spec.id, entry);
          this.statuses.set(spec.id, {
            id: spec.id,
            label: spec.label,
            fileName: spec.fileName,
            status: 'loaded',
            error: null,
          });
        } catch (err) {
          if (this.disposed) return;
          if (err instanceof DOMException && err.name === 'AbortError') return;
          const rawMsg =
            err instanceof Error ? err.message : String(err || 'Unknown load error');
          const msg = `Failed to load ${spec.fileName}: ${rawMsg}`;
          console.warn(`[GlbCarLibrary] ${msg}`, err);
          this.statuses.set(spec.id, {
            id: spec.id,
            label: spec.label,
            fileName: spec.fileName,
            status: 'error',
            error: msg,
          });
        }
        if (!this.disposed) {
          onUpdate?.(this.getStatusList(), spec.id);
        }
      }
    };

    await Promise.all(Array.from({ length: workerCount }, () => runWorker()));
  }

  public preloadAll(
    onUpdate?: (statuses: GlbCarLoadInfo[], updatedId: GlbCarId) => void
  ): Promise<void> {
    // Keep starter vehicle first so the garage displays immediately without bursting
    // all 7 concurrent binary fetches through the preview iframe proxy.
    return this.runQueue(GLB_CAR_SPECS, onUpdate, false);
  }

  public retryFailed(
    onUpdate?: (statuses: GlbCarLoadInfo[], updatedId: GlbCarId) => void
  ): Promise<void> {
    const failedSpecs = GLB_CAR_SPECS.filter(
      (spec) => this.statuses.get(spec.id)?.status === 'error'
    );
    return this.runQueue(failedSpecs, onUpdate, true);
  }

  private async loadSingleModelWithRetry(
    spec: GlbCarSpec
  ): Promise<GlbCarTemplateEntry> {
    let lastError: unknown;
    for (let attempt = 0; attempt <= MAX_GLB_FETCH_RETRIES; attempt++) {
      if (this.disposed || this.abortController.signal.aborted) {
        throw new DOMException('GLB load aborted', 'AbortError');
      }
      try {
        return await this.loadSingleModel(spec);
      } catch (err) {
        lastError = err;
        if (this.disposed || this.abortController.signal.aborted) {
          throw new DOMException('GLB load aborted', 'AbortError');
        }
        if (attempt < MAX_GLB_FETCH_RETRIES && isRetryableFetchError(err)) {
          const delayMs = RETRY_BASE_DELAY_MS * Math.pow(2, attempt);
          await sleep(delayMs, this.abortController.signal);
          continue;
        }
        throw err;
      }
    }
    throw lastError ?? new Error(`Unable to fetch "${spec.fileName}".`);
  }

  private async loadSingleModel(spec: GlbCarSpec): Promise<GlbCarTemplateEntry> {
    const response = await fetch(spec.url, {
      method: 'GET',
      cache: 'default',
      signal: this.abortController.signal,
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status} ${response.statusText}`.trim());
    }
    const arrayBuffer = await response.arrayBuffer();
    if (this.disposed || this.abortController.signal.aborted) {
      throw new DOMException('GLB load aborted', 'AbortError');
    }

    const lastSlash = spec.url.lastIndexOf('/');
    const resourcePath = lastSlash >= 0 ? spec.url.slice(0, lastSlash + 1) : '/';
    const gltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) => {
      this.loader.parse(
        arrayBuffer,
        resourcePath,
        (parsed) => resolve(parsed),
        (errorEvent) => {
          if (errorEvent instanceof Error) {
            reject(errorEvent);
          } else {
            reject(new Error(`Unable to decode "${spec.fileName}".`));
          }
        }
      );
    });

    const rawScene = gltf.scene;
    let meshCount = 0;

    rawScene.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        meshCount++;
        child.castShadow = true;
        child.receiveShadow = true;

        const mats = Array.isArray(child.material)
          ? child.material
          : [child.material];
        for (const mat of mats) {
          if (mat instanceof THREE.MeshStandardMaterial) {
            const matName = (mat.name || '').toLowerCase();
            const isGlassOrChrome =
              matName.includes('glass') ||
              matName.includes('window') ||
              matName.includes('chrome') ||
              matName.includes('mirror');
            const isEmissiveLamp =
              matName.includes('bright') ||
              matName.includes('tail') ||
              matName.includes('brake') ||
              matName.includes('lamp');

            if (mat.map) {
              mat.map.colorSpace = THREE.SRGBColorSpace;
              mat.map.needsUpdate = true;
            }
            if (mat.emissiveMap) {
              mat.emissiveMap.colorSpace = THREE.SRGBColorSpace;
              mat.emissiveMap.needsUpdate = true;
            }
            if (mat.normalMap) {
              mat.normalMap.colorSpace = THREE.NoColorSpace;
            }
            if (mat.roughnessMap) {
              mat.roughnessMap.colorSpace = THREE.NoColorSpace;
            }
            if (mat.metalnessMap) {
              mat.metalnessMap.colorSpace = THREE.NoColorSpace;
            }

            if (!isEmissiveLamp) {
              // Store sanitized raw factors so quality switching never restores glTF default metalness=1.0
              const safeM = sanitizeGlbCarMetalness({
                rawMetalness: mat.metalness,
                hasMetalnessMap: Boolean(mat.metalnessMap),
                isGlassOrChrome,
                hasEnvMap: true,
              });
              mat.metalness = safeM;
              mat.userData.baseMetalness = safeM;
              mat.userData.baseRoughness = isGlassOrChrome
                ? Math.max(0.08, Math.min(0.28, mat.roughness))
                : Math.max(0.22, Math.min(0.75, mat.roughness));
              mat.roughness = Number(mat.userData.baseRoughness);
            }
            mat.envMapIntensity = Math.max(0.35, mat.envMapIntensity || 0.72);
          }
        }
      }
    });

    if (meshCount === 0) {
      throw new Error(`"${spec.fileName}" contains no 3D meshes.`);
    }

    rawScene.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(rawScene);
    if (box.isEmpty()) {
      throw new Error(`"${spec.fileName}" has empty geometry bounds.`);
    }

    const placement = computeGlbModelPlacement(
      {
        minX: box.min.x,
        maxX: box.max.x,
        minY: box.min.y,
        maxY: box.max.y,
        minZ: box.min.z,
        maxZ: box.max.z,
      },
      spec
    );

    const scalePivot = new THREE.Group();
    scalePivot.scale.setScalar(placement.scale);
    scalePivot.position.set(
      placement.offsetX,
      placement.offsetY,
      placement.offsetZ
    );
    scalePivot.add(rawScene);

    const orientRoot = new THREE.Group();
    orientRoot.rotation.y = placement.yawOffsetRad;
    orientRoot.add(scalePivot);

    const templateRoot = new THREE.Group();
    templateRoot.add(orientRoot);
    templateRoot.updateMatrixWorld(true);

    const plateAnchors = findCarPlateAnchors(templateRoot, {
      preferredRearY: spec.plateTargetY.rear,
      preferredFrontY: spec.plateTargetY.front,
      defaultRearZ: placement.scaledLengthZ * 0.49,
      defaultFrontZ: -placement.scaledLengthZ * 0.49,
    });

    return {
      spec,
      template: templateRoot,
      scaledLengthZ: placement.scaledLengthZ,
      scaledWidthX: placement.scaledWidthX,
      plateAnchors,
    };
  }

  public dispose(): void {
    this.disposed = true;
    this.abortController.abort();
    for (const entry of this.templates.values()) {
      disposeObject3DResources(entry.template);
    }
    this.templates.clear();
  }
}
