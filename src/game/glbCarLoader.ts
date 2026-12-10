import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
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

export class GlbCarLibrary {
  private loader = new GLTFLoader();
  private templates = new Map<GlbCarId, GlbCarTemplateEntry>();
  private statuses = new Map<GlbCarId, GlbCarLoadInfo>();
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

  public preloadAll(
    onUpdate?: (statuses: GlbCarLoadInfo[], updatedId: GlbCarId) => void
  ): Promise<void> {
    const tasks = GLB_CAR_SPECS.map(async (spec) => {
      try {
        const entry = await this.loadSingleModel(spec);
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
        const rawMsg =
          err instanceof Error ? err.message : String(err || 'Unknown load error');
        const msg = `Failed to load ${spec.fileName}: ${rawMsg}`;
        console.error(`[GlbCarLibrary] ${msg}`, err);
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
    });

    return Promise.all(tasks).then(() => undefined);
  }

  public retryFailed(
    onUpdate?: (statuses: GlbCarLoadInfo[], updatedId: GlbCarId) => void
  ): Promise<void> {
    const failedSpecs = GLB_CAR_SPECS.filter(
      (spec) => this.statuses.get(spec.id)?.status === 'error'
    );
    if (failedSpecs.length === 0) {
      return Promise.resolve();
    }
    const tasks = failedSpecs.map(async (spec) => {
      this.statuses.set(spec.id, {
        id: spec.id,
        label: spec.label,
        fileName: spec.fileName,
        status: 'loading',
        error: null,
      });
      onUpdate?.(this.getStatusList(), spec.id);
      try {
        const entry = await this.loadSingleModel(spec);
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
        const rawMsg =
          err instanceof Error ? err.message : String(err || 'Unknown load error');
        const msg = `Failed to load ${spec.fileName}: ${rawMsg}`;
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
    });
    return Promise.all(tasks).then(() => undefined);
  }

  private async loadSingleModel(spec: GlbCarSpec): Promise<GlbCarTemplateEntry> {
    const gltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) => {
      this.loader.load(
        spec.url,
        (parsed) => resolve(parsed),
        undefined,
        (errorEvent) => {
          if (errorEvent instanceof Error) {
            reject(errorEvent);
          } else {
            reject(new Error(`Unable to fetch or decode "${spec.fileName}".`));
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
            if (mat.map) {
              mat.map.colorSpace = THREE.SRGBColorSpace;
              mat.map.needsUpdate = true;
            }
            mat.envMapIntensity = Math.max(0.5, mat.envMapIntensity || 0.75);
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
    for (const entry of this.templates.values()) {
      disposeObject3DResources(entry.template);
    }
    this.templates.clear();
  }
}
