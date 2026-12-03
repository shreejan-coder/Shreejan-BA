import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import {
  computeNormalizedPlacement,
  DEFAULT_CUSTOM_CAR_ADJUSTMENTS,
  sanitizeCustomAdjustments,
  validateGlbBuffer,
} from './customCarTransform';
import type { CustomCarAdjustments, CustomCarMetadata } from './types';

const DB_NAME = 'danda_rally_custom_car_db';
const DB_VERSION = 1;
const STORE_NAME = 'cars';
const RECORD_KEY = 'player_car';

export interface StoredCustomCarRecord {
  id: string;
  fileName: string;
  buffer: ArrayBuffer;
  adjustments: CustomCarAdjustments;
  active: boolean;
  updatedAt: number;
}

export interface LoadedCustomCarModel {
  metadata: CustomCarMetadata;
  buffer: ArrayBuffer;
  scene: THREE.Group;
}

function openCustomCarDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is not available in this browser.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () =>
      reject(req.error ?? new Error('Failed to open IndexedDB storage.'));
  });
}

export async function saveCustomCarRecord(params: {
  fileName: string;
  buffer: ArrayBuffer;
  adjustments: CustomCarAdjustments;
  active: boolean;
}): Promise<CustomCarMetadata> {
  const db = await openCustomCarDb();
  const safeAdj = sanitizeCustomAdjustments(params.adjustments);
  const record: StoredCustomCarRecord = {
    id: RECORD_KEY,
    fileName: params.fileName,
    buffer: params.buffer,
    adjustments: safeAdj,
    active: params.active,
    updatedAt: Date.now(),
  };

  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () =>
      reject(tx.error ?? new Error('Failed to save custom car to IndexedDB.'));
  });

  db.close();
  return {
    fileName: record.fileName,
    adjustments: record.adjustments,
    active: record.active,
    updatedAt: record.updatedAt,
  };
}

export async function loadStoredCustomCarRecord(): Promise<StoredCustomCarRecord | null> {
  try {
    const db = await openCustomCarDb();
    const record = await new Promise<StoredCustomCarRecord | undefined>(
      (resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).get(RECORD_KEY);
        req.onsuccess = () => resolve(req.result as StoredCustomCarRecord | undefined);
        req.onerror = () => reject(req.error);
      }
    );
    db.close();
    if (!record || !(record.buffer instanceof ArrayBuffer)) {
      return null;
    }
    return {
      ...record,
      adjustments: sanitizeCustomAdjustments(
        record.adjustments ?? DEFAULT_CUSTOM_CAR_ADJUSTMENTS
      ),
    };
  } catch {
    return null;
  }
}

export async function clearStoredCustomCarRecord(): Promise<void> {
  try {
    const db = await openCustomCarDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(RECORD_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore storage cleanup errors
  }
}

/**
 * Parses a .glb ArrayBuffer via Three.js GLTFLoader directly in the browser,
 * preserving original colors, textures, and PBR materials. Wraps the scene in a
 * normalized pivot so rotation (90-degree steps), scale, and ground height can be adjusted.
 */
export async function parseGlbCarBuffer(
  buffer: ArrayBuffer,
  fileName: string
): Promise<THREE.Group> {
  const check = validateGlbBuffer(buffer, fileName);
  if (!check.valid) {
    throw new Error(check.error);
  }

  const loader = new GLTFLoader();
  const gltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) => {
    try {
      loader.parse(
        buffer,
        '',
        (parsed) => resolve(parsed),
        (err) => {
          const msg =
            err instanceof Error ? err.message : String(err || 'Unknown parse error');
          reject(new Error(`Could not parse "${fileName}": ${msg}`));
        }
      );
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : String(err || 'Unknown parse error');
      reject(new Error(`Could not parse "${fileName}": ${msg}`));
    }
  });

  const rawScene = gltf.scene;
  let meshCount = 0;
  rawScene.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      meshCount++;
      child.castShadow = true;
      child.receiveShadow = true;
    }
  });

  if (meshCount === 0) {
    throw new Error(`"${fileName}" does not contain any 3D meshes.`);
  }

  rawScene.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(rawScene);
  if (box.isEmpty()) {
    throw new Error(`"${fileName}" has empty geometry bounds.`);
  }

  const placement = computeNormalizedPlacement({
    minX: box.min.x,
    maxX: box.max.x,
    minY: box.min.y,
    maxY: box.max.y,
    minZ: box.min.z,
    maxZ: box.max.z,
  });

  // Wrap rawScene inside a normalized pivot with bottom-center at (0, 0, 0)
  const scalePivot = new THREE.Group();
  scalePivot.scale.setScalar(placement.baseScale);
  scalePivot.position.set(
    placement.centerOffsetX,
    placement.groundOffsetY,
    placement.centerOffsetZ
  );
  scalePivot.add(rawScene);

  const normalizedRoot = new THREE.Group();
  normalizedRoot.add(scalePivot);
  normalizedRoot.updateMatrixWorld(true);

  return normalizedRoot;
}

export function disposeObject3DResources(root: THREE.Object3D): void {
  const disposedMaterials = new Set<THREE.Material>();
  const disposedTextures = new Set<THREE.Texture>();
  const disposedGeometries = new Set<THREE.BufferGeometry>();

  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      if (obj.geometry && !disposedGeometries.has(obj.geometry)) {
        disposedGeometries.add(obj.geometry);
        obj.geometry.dispose();
      }
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (!m || disposedMaterials.has(m)) continue;
        disposedMaterials.add(m);
        for (const val of Object.values(m)) {
          if (val && typeof val === 'object' && 'isTexture' in val) {
            const tex = val as THREE.Texture;
            if (!disposedTextures.has(tex)) {
              disposedTextures.add(tex);
              tex.dispose();
            }
          }
        }
        m.dispose();
      }
    }
  });
}
