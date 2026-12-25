import type { BoxBounds } from './customCarTransform';
import { PROGRESSION_CONFIG } from './progressionConfig';
import type { GlbCarId } from './types';

export interface CarPerformanceProfile {
  topSpeedMult: number;
  accelMult: number;
  gripMult: number;
  classLabel: string;
  topSpeedKmh: number;
  speedRating: number;
  accelRating: number;
  handlingRating: number;
  offRoadRating: number;
}

export interface GlbCarSpec {
  id: GlbCarId;
  label: string;
  fileName: string;
  url: string;
  thumbnailUrl: string;
  price: number;
  /**
   * Additional rotation around Y (radians) applied after centering so the
   * car's front nose faces -Z (RallyEngine's forward driving direction).
   */
  yawOffsetRad: number;
  /**
   * Target length along the car's longest horizontal axis in world meters
   * so all 7 models match the road width and physics collider proportions.
   */
  targetLengthMeters: number;
  /**
   * Fine vertical offset (meters) after grounding minY to 0 so tires rest
   * cleanly on the road surface without floating or sinking.
   */
  groundYOffset: number;
  /** Preferred bumper center Y heights (meters) for rear & front license plates. */
  plateTargetY: {
    rear: number;
    front: number;
  };
  /** Unique Nepal STATE-1 registration code (e.g. "B AA 0101"). */
  plateCode: string;
  performance: CarPerformanceProfile;
}

export const GLB_CAR_SPECS: GlbCarSpec[] = [
  {
    id: 'car_1',
    label: 'Gold Mustang',
    fileName: 'Car 1.glb',
    url: '/models/cars/Car%201.glb',
    thumbnailUrl: '/images/cars/car_1.png',
    price: PROGRESSION_CONFIG.carPrices.car_1,
    yawOffsetRad: Math.PI,
    targetLengthMeters: 4.15,
    groundYOffset: 0,
    plateTargetY: { rear: 0.49, front: 0.4 },
    plateCode: 'B AA 0101',
    performance: {
      topSpeedMult: 0.7032,
      accelMult: 0.88,
      gripMult: 0.99,
      classLabel: 'Classic Muscle',
      topSpeedKmh: 100,
      speedRating: 50,
      accelRating: 58,
      handlingRating: 66,
      offRoadRating: 68,
    },
  },
  {
    id: 'car_2',
    label: 'Crimson Wing',
    fileName: 'Car 2.glb',
    url: '/models/cars/Car%202.glb',
    thumbnailUrl: '/images/cars/car_2.png',
    price: PROGRESSION_CONFIG.carPrices.car_2,
    yawOffsetRad: Math.PI,
    targetLengthMeters: 4.15,
    groundYOffset: 0,
    plateTargetY: { rear: 0.48, front: 0.46 },
    plateCode: 'B AB 0214',
    performance: {
      topSpeedMult: 0.8439,
      accelMult: 0.95,
      gripMult: 1.03,
      classLabel: 'Track GT',
      topSpeedKmh: 120,
      speedRating: 60,
      accelRating: 65,
      handlingRating: 78,
      offRoadRating: 62,
    },
  },
  {
    id: 'car_4',
    label: 'Scarlet Spyder',
    fileName: 'Car 4.glb',
    url: '/models/cars/Car%204.glb',
    thumbnailUrl: '/images/cars/car_4.png',
    price: PROGRESSION_CONFIG.carPrices.car_4,
    yawOffsetRad: Math.PI,
    targetLengthMeters: 4.15,
    groundYOffset: 0,
    plateTargetY: { rear: 0.48, front: 0.43 },
    plateCode: 'B AC 0308',
    performance: {
      topSpeedMult: 0.9142,
      accelMult: 1.0,
      gripMult: 1.04,
      classLabel: 'Exotic Spyder',
      topSpeedKmh: 130,
      speedRating: 65,
      accelRating: 70,
      handlingRating: 80,
      offRoadRating: 60,
    },
  },
  {
    id: 'car_5',
    label: 'Panda Drift 86',
    fileName: 'Car 5.glb',
    url: '/models/cars/Car%205.glb',
    thumbnailUrl: '/images/cars/car_5.png',
    price: PROGRESSION_CONFIG.carPrices.car_5,
    yawOffsetRad: Math.PI,
    targetLengthMeters: 4.1,
    groundYOffset: 0,
    plateTargetY: { rear: 0.48, front: 0.58 },
    plateCode: 'B AD 0486',
    performance: {
      topSpeedMult: 1.0549,
      accelMult: 1.08,
      gripMult: 1.06,
      classLabel: 'Drift Classic',
      topSpeedKmh: 150,
      speedRating: 75,
      accelRating: 78,
      handlingRating: 92,
      offRoadRating: 72,
    },
  },
  {
    id: 'car_7',
    label: 'Cobalt Hyperion',
    fileName: 'Car 7.glb',
    url: '/models/cars/Car%207.glb',
    thumbnailUrl: '/images/cars/car_7.png',
    price: PROGRESSION_CONFIG.carPrices.car_7,
    yawOffsetRad: Math.PI,
    targetLengthMeters: 4.2,
    groundYOffset: 0,
    plateTargetY: { rear: 0.675, front: 0.43 },
    plateCode: 'B AE 0525',
    performance: {
      topSpeedMult: 1.1252,
      accelMult: 1.14,
      gripMult: 1.06,
      classLabel: 'Hypercar',
      topSpeedKmh: 160,
      speedRating: 80,
      accelRating: 82,
      handlingRating: 84,
      offRoadRating: 58,
    },
  },
  {
    id: 'car_3',
    label: 'Obsidian Stealth',
    fileName: 'Car 3.glb',
    url: '/models/cars/Car%203.glb',
    thumbnailUrl: '/images/cars/car_3.png',
    price: PROGRESSION_CONFIG.carPrices.car_3,
    yawOffsetRad: Math.PI,
    targetLengthMeters: 4.2,
    groundYOffset: 0,
    plateTargetY: { rear: 0.48, front: 0.35 },
    plateCode: 'B AF 0660',
    performance: {
      topSpeedMult: 1.2658,
      accelMult: 1.22,
      gripMult: 1.07,
      classLabel: 'Stealth Coupe',
      topSpeedKmh: 180,
      speedRating: 90,
      accelRating: 90,
      handlingRating: 86,
      offRoadRating: 64,
    },
  },
  {
    id: 'car_6',
    label: 'Inferno Apex',
    fileName: 'Car 6.glb',
    url: '/models/cars/Car%206.glb',
    thumbnailUrl: '/images/cars/car_6.png',
    price: PROGRESSION_CONFIG.carPrices.car_6,
    yawOffsetRad: Math.PI,
    targetLengthMeters: 4.15,
    groundYOffset: 0,
    plateTargetY: { rear: 0.48, front: 0.4 },
    plateCode: 'B AG 0777',
    performance: {
      topSpeedMult: 1.4065,
      accelMult: 1.32,
      gripMult: 1.08,
      classLabel: 'V8 Supercar',
      topSpeedKmh: 200,
      speedRating: 100,
      accelRating: 97,
      handlingRating: 88,
      offRoadRating: 58,
    },
  },
];

export const GLB_CAR_SPEC_BY_ID: Record<GlbCarId, GlbCarSpec> = GLB_CAR_SPECS.reduce(
  (acc, spec) => {
    acc[spec.id] = spec;
    return acc;
  },
  {} as Record<GlbCarId, GlbCarSpec>
);

export function isValidGlbCarId(value: unknown): value is GlbCarId {
  return typeof value === 'string' && value in GLB_CAR_SPEC_BY_ID;
}

export interface GlbModelPlacement {
  scale: number;
  offsetX: number;
  offsetY: number;
  offsetZ: number;
  yawOffsetRad: number;
  scaledLengthZ: number;
  scaledWidthX: number;
  scaledHeightY: number;
}

/**
 * Computes centering, uniform scale, orientation, and ground alignment for a
 * loaded GLB model so its bottom rests at y = groundYOffset and its nose faces -Z.
 */
export function computeGlbModelPlacement(
  bounds: BoxBounds,
  spec: Pick<GlbCarSpec, 'yawOffsetRad' | 'targetLengthMeters' | 'groundYOffset'>
): GlbModelPlacement {
  const sizeX = Math.max(0.0001, bounds.maxX - bounds.minX);
  const sizeY = Math.max(0.0001, bounds.maxY - bounds.minY);
  const sizeZ = Math.max(0.0001, bounds.maxZ - bounds.minZ);

  const longestHorizontal = Math.max(sizeX, sizeZ, sizeY * 0.5);
  const scale = spec.targetLengthMeters / longestHorizontal;

  const centerX = (bounds.minX + bounds.maxX) * 0.5;
  const centerZ = (bounds.minZ + bounds.maxZ) * 0.5;

  // Pivot around center (X=0, Z=0) happens in the parent orientation group, so
  // the inner model pivot translates raw center to (0, -minY, 0) scaled.
  const cos = Math.abs(Math.cos(spec.yawOffsetRad));
  const sin = Math.abs(Math.sin(spec.yawOffsetRad));
  const scaledWidthX = (sizeX * cos + sizeZ * sin) * scale;
  const scaledLengthZ = (sizeX * sin + sizeZ * cos) * scale;

  return {
    scale,
    offsetX: -centerX * scale,
    offsetY: -bounds.minY * scale + spec.groundYOffset,
    offsetZ: -centerZ * scale,
    yawOffsetRad: spec.yawOffsetRad,
    scaledLengthZ,
    scaledWidthX,
    scaledHeightY: sizeY * scale,
  };
}

function shuffleWithRng<T>(items: readonly T[], rng: () => number): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const r = Math.max(0, Math.min(0.999999, rng()));
    const j = Math.floor(r * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

/**
 * Randomly assigns GLB models to `botCount` bots, using every available model
 * once before reusing any.
 *
 * When `excludePlayerModelId` is present in `availableModelIds` and multiple models
 * exist, non-player models are placed ahead of the player's model in the first pass
 * so when 7 models are loaded for 1 player + 6 bots, every racer on the grid gets
 * a unique car; if fewer than `botCount + 1` models are available, every available
 * model is still used once before any model is reused.
 */
export function assignBotCarModels(
  availableModelIds: readonly GlbCarId[],
  botCount: number,
  options?: {
    excludePlayerModelId?: GlbCarId | null;
    rng?: () => number;
  }
): (GlbCarId | null)[] {
  if (botCount <= 0) return [];

  const uniquePool: GlbCarId[] = [];
  for (const id of availableModelIds) {
    if (!uniquePool.includes(id)) {
      uniquePool.push(id);
    }
  }

  if (uniquePool.length === 0) {
    return Array.from({ length: botCount }, () => null);
  }

  const rng = options?.rng ?? Math.random;
  const playerModel = options?.excludePlayerModelId ?? null;
  const result: GlbCarId[] = [];

  // First pass: prefer non-player models first while still exhausting every available model
  // before starting a second pass.
  const firstPassPool =
    playerModel && uniquePool.includes(playerModel) && uniquePool.length > 1
      ? [
          ...shuffleWithRng(
            uniquePool.filter((id) => id !== playerModel),
            rng
          ),
          playerModel,
        ]
      : shuffleWithRng(uniquePool, rng);

  for (const id of firstPassPool) {
    if (result.length >= botCount) break;
    result.push(id);
  }

  // Subsequent passes (only needed if botCount > availableModelIds.length):
  // shuffle all available models again so each full cycle uses every available model once.
  while (result.length < botCount) {
    const nextPass = shuffleWithRng(uniquePool, rng);
    // Avoid immediate boundary repeat if pool size > 1
    if (nextPass.length > 1 && nextPass[0] === result[result.length - 1]) {
      const swapIdx = 1;
      const tmp = nextPass[0];
      nextPass[0] = nextPass[swapIdx];
      nextPass[swapIdx] = tmp;
    }
    for (const id of nextPass) {
      if (result.length >= botCount) break;
      result.push(id);
    }
  }

  return result;
}
