import type { CustomCarAdjustments } from './types';

export const DEFAULT_CUSTOM_CAR_ADJUSTMENTS: CustomCarAdjustments = {
  rotationQuarterTurns: 0,
  scale: 1.0,
  yOffset: 0.0,
};

export const TARGET_CAR_LENGTH_METERS = 3.92;

export interface BoxBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

export interface NormalizedPlacement {
  baseScale: number;
  centerOffsetX: number;
  centerOffsetZ: number;
  groundOffsetY: number;
}

/**
 * Validates that an ArrayBuffer starts with the binary glTF ("glTF") magic header
 * and meets minimum header length before handing it to GLTFLoader.
 */
export function validateGlbBuffer(
  buffer: ArrayBuffer,
  fileName = 'model.glb'
): { valid: true } | { valid: false; error: string } {
  if (!buffer || buffer.byteLength < 20) {
    return {
      valid: false,
      error: `"${fileName}" is empty or too small to be a valid .glb file.`,
    };
  }
  const view = new DataView(buffer);
  const magic = view.getUint32(0, true);
  // ASCII 'glTF' in little-endian = 0x46546C67
  if (magic !== 0x46546c67) {
    return {
      valid: false,
      error: `"${fileName}" is not a valid binary .glb model (missing glTF header).`,
    };
  }
  const version = view.getUint32(4, true);
  if (version !== 2) {
    return {
      valid: false,
      error: `"${fileName}" uses unsupported glTF version ${version}; glTF 2.0 .glb is required.`,
    };
  }
  const declaredLen = view.getUint32(8, true);
  if (declaredLen > buffer.byteLength || declaredLen < 20) {
    return {
      valid: false,
      error: `"${fileName}" appears truncated or corrupted (header length mismatch).`,
    };
  }
  return { valid: true };
}

export function clampCustomScale(scale: number): number {
  if (!Number.isFinite(scale)) return 1.0;
  return Math.round(Math.max(0.25, Math.min(2.5, scale)) * 100) / 100;
}

export function clampCustomYOffset(yOffset: number): number {
  if (!Number.isFinite(yOffset)) return 0.0;
  return Math.round(Math.max(-1.2, Math.min(1.2, yOffset)) * 100) / 100;
}

export function rotateQuarterTurns(current: number, deltaSteps: number): number {
  const sum = Math.round(current) + Math.round(deltaSteps);
  return ((sum % 4) + 4) % 4;
}

export function sanitizeCustomAdjustments(
  adj: Partial<CustomCarAdjustments> | null | undefined
): CustomCarAdjustments {
  return {
    rotationQuarterTurns: rotateQuarterTurns(adj?.rotationQuarterTurns ?? 0, 0),
    scale: clampCustomScale(adj?.scale ?? 1.0),
    yOffset: clampCustomYOffset(adj?.yOffset ?? 0.0),
  };
}

/**
 * Computes a clean baseline normalization transform so any imported GLB car
 * (whether modeled in mm, cm, or meters, and with any local pivot) starts centered
 * on X/Z, scaled to match the rally hatchback footprint, with its lowest point at Y = 0.
 */
export function computeNormalizedPlacement(bounds: BoxBounds): NormalizedPlacement {
  const sizeX = Math.max(0.0001, bounds.maxX - bounds.minX);
  const sizeY = Math.max(0.0001, bounds.maxY - bounds.minY);
  const sizeZ = Math.max(0.0001, bounds.maxZ - bounds.minZ);

  const longestHorizontal = Math.max(sizeX, sizeZ, sizeY * 0.5);
  const baseScale = TARGET_CAR_LENGTH_METERS / longestHorizontal;

  const centerX = (bounds.minX + bounds.maxX) * 0.5;
  const centerZ = (bounds.minZ + bounds.maxZ) * 0.5;

  return {
    baseScale,
    centerOffsetX: -centerX * baseScale,
    centerOffsetZ: -centerZ * baseScale,
    groundOffsetY: -bounds.minY * baseScale,
  };
}

export interface ComputedTransform {
  rotationY: number;
  uniformScale: number;
  positionY: number;
}

export function computeAdjustedTransform(
  placement: NormalizedPlacement,
  adjustments: CustomCarAdjustments
): ComputedTransform {
  const safe = sanitizeCustomAdjustments(adjustments);
  return {
    rotationY: safe.rotationQuarterTurns * (Math.PI / 2),
    uniformScale: placement.baseScale * safe.scale,
    positionY: safe.yOffset,
  };
}
