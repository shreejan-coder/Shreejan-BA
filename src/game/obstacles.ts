import { getAllSegments, getSampleAtS, getSegmentData } from './tracks';
import type { CarState, EventId, SegmentId, TrackData } from './types';

export const BOLLARD_EDGE_OFFSET = 0.82;
export const STREET_LAMP_EDGE_OFFSET = 1.25;
export const UTILITY_POLE_EDGE_OFFSET = 1.32;
export const RETAINING_WALL_EDGE_OFFSET = 1.05;
export const VILLAGE_GATE_EDGE_OFFSET = 1.55;
export const START_GANTRY_EDGE_OFFSET = 1.15;
export const FINISH_ARCH_EDGE_OFFSET = 1.25;

export const INHABITED_UTILITY_RUNS: {
  segmentId: SegmentId;
  startS: number;
  endS: number;
  spacing: number;
}[] = [
  { segmentId: 'ridge_road', startS: 10, endS: 250, spacing: 36 },
  { segmentId: 'ridge_road', startS: 545, endS: 725, spacing: 38 },
  { segmentId: 'ridge_road', startS: 1715, endS: 1900, spacing: 38 },
  { segmentId: 'ridge_road', startS: 2595, endS: 2860, spacing: 38 },
  { segmentId: 'ridge_road', startS: 3165, endS: 3440, spacing: 40 },
  { segmentId: 'after_the_rain', startS: 18, endS: 165, spacing: 38 },
  { segmentId: 'after_the_rain', startS: 500, endS: 940, spacing: 38 },
  { segmentId: 'after_the_rain', startS: 1740, endS: 2040, spacing: 40 },
  { segmentId: 'wind_valley', startS: 10, endS: 215, spacing: 40 },
  { segmentId: 'wind_valley', startS: 2100, endS: 2400, spacing: 42 },
];

export type StaticObstacleKind =
  | 'bollard'
  | 'street_lamp'
  | 'utility_pole'
  | 'gate_pillar'
  | 'gantry_leg'
  | 'finish_tower';

export interface StaticObstacle {
  x: number;
  y: number;
  z: number;
  radius: number;
  kind: StaticObstacleKind;
  segmentId: SegmentId;
  stageOnlyEventId?: EventId;
}

const CELL_SIZE = 24;
const CAR_HALF_WIDTH = 0.94;
const CAR_HALF_LENGTH = 2.02;

let cachedObstacles: StaticObstacle[] | null = null;
let cachedHash: Map<number, StaticObstacle[]> | null = null;

function cellKey(cx: number, cz: number): number {
  return (cx + 512) * 1024 + (cz + 512);
}

function addToHash(map: Map<number, StaticObstacle[]>, obs: StaticObstacle): void {
  const cx = Math.floor(obs.x / CELL_SIZE);
  const cz = Math.floor(obs.z / CELL_SIZE);
  for (let dx = -1; dx <= 1; dx++) {
    for (let dz = -1; dz <= 1; dz++) {
      const k = cellKey(cx + dx, cz + dz);
      let bucket = map.get(k);
      if (!bucket) {
        bucket = [];
        map.set(k, bucket);
      }
      bucket.push(obs);
    }
  }
}

export function getBollardPlacementForSlice(
  seg: TrackData,
  index: number
): { x: number; y: number; z: number; yaw: number } | null {
  const a = seg.samples[index];
  const b = seg.samples[index + 1];
  if (!a || !b || a.surface === 'bridge' || b.surface === 'bridge') return null;
  const outerSide = a.wallSide !== 0 ? -a.wallSide : 1;
  const bollardMod = a.curvature > 0.015 ? 7 : 11;
  if (index % bollardMod !== 0 || a.s <= 36 || a.s >= seg.totalLength - 36) {
    return null;
  }
  const lat = (a.width * 0.5 + BOLLARD_EDGE_OFFSET) * outerSide;
  return {
    x: a.point.x + a.right.x * lat,
    y: a.point.y,
    z: a.point.z + a.right.z * lat,
    yaw: Math.atan2(-a.tangent.x, -a.tangent.z),
  };
}

export function getStreetLampParamsForSeg(seg: TrackData): {
  spacing: number;
  startS: number;
  endS: number;
} {
  return {
    spacing: seg.isConnector ? 80 : 54,
    startS: 16,
    endS: seg.totalLength - 18,
  };
}

export function getStreetLampSide(segId: SegmentId, s: number, wallSide: -1 | 0 | 1): -1 | 1 {
  if (segId === 'ridge_road' && s < 260) return 1;
  return wallSide !== 0 ? (-wallSide as -1 | 1) : 1;
}

function buildStaticObstacles(): StaticObstacle[] {
  const list: StaticObstacle[] = [];
  const allSegs = getAllSegments();

  // 1. Roadside Bollards
  for (const seg of allSegs) {
    for (let i = 0; i < seg.samples.length - 1; i++) {
      const b = getBollardPlacementForSlice(seg, i);
      if (!b) continue;
      list.push({
        x: b.x,
        y: b.y,
        z: b.z,
        radius: 0.28,
        kind: 'bollard',
        segmentId: seg.id,
      });
    }
  }

  // 2. Roadside Street Lamp Posts
  for (const seg of allSegs) {
    const { spacing, startS, endS } = getStreetLampParamsForSeg(seg);
    for (let s = startS; s < endS; s += spacing) {
      if (seg.id === 'ridge_road' && s >= 42 && s <= 66) continue;
      const samp = seg.samples.find((p) => p.s >= s) ?? seg.samples[0];
      if (samp.surface === 'bridge') continue;
      const lampSide = getStreetLampSide(seg.id, s, samp.wallSide);
      const postLat = (samp.width * 0.5 + STREET_LAMP_EDGE_OFFSET) * lampSide;
      list.push({
        x: samp.point.x + samp.right.x * postLat,
        y: samp.point.y,
        z: samp.point.z + samp.right.z * postLat,
        radius: 0.22,
        kind: 'street_lamp',
        segmentId: seg.id,
      });
    }
  }

  // 3. Roadside Utility Poles
  for (const run of INHABITED_UTILITY_RUNS) {
    const seg = getSegmentData(run.segmentId);
    for (let s = run.startS; s <= run.endS; s += run.spacing) {
      if (run.segmentId === 'ridge_road' && s >= 42 && s <= 66) continue;
      const samp = seg.samples.find((p) => p.s >= s) ?? seg.samples[0];
      if (samp.surface === 'bridge') continue;
      const poleSide = run.segmentId === 'ridge_road' && s < 260 ? 1 : -1;
      const lat = (samp.width * 0.5 + UTILITY_POLE_EDGE_OFFSET) * poleSide;
      list.push({
        x: samp.point.x + samp.right.x * lat,
        y: samp.point.y,
        z: samp.point.z + samp.right.z * lat,
        radius: 0.26,
        kind: 'utility_pole',
        segmentId: seg.id,
      });
    }
  }

  // 4. Dandagaun Village Entry Gate Masonry Pillars
  {
    const ridge = getSegmentData('ridge_road');
    const gateSamp = getSampleAtS(ridge, 54);
    const pillarLat = gateSamp.width * 0.5 + VILLAGE_GATE_EDGE_OFFSET;
    for (const side of [-1, 1]) {
      list.push({
        x: gateSamp.point.x + gateSamp.right.x * pillarLat * side,
        y: gateSamp.point.y,
        z: gateSamp.point.z + gateSamp.right.z * pillarLat * side,
        radius: 0.64,
        kind: 'gate_pillar',
        segmentId: 'ridge_road',
      });
    }
  }

  // 5. Permanent Rally Start Gantries (Ridge, After the Rain, Wind Valley)
  const gantryPlacements: { segId: EventId; s: number }[] = [
    { segId: 'ridge_road', s: 22 },
    { segId: 'after_the_rain', s: 14 },
    { segId: 'wind_valley', s: 14 },
  ];
  for (const gp of gantryPlacements) {
    const seg = getSegmentData(gp.segId);
    const samp = getSampleAtS(seg, gp.s);
    const legLat = seg.samples[0].width * 0.5 + START_GANTRY_EDGE_OFFSET;
    for (const side of [-1, 1]) {
      list.push({
        x: samp.point.x + samp.right.x * legLat * side,
        y: samp.point.y,
        z: samp.point.z + samp.right.z * legLat * side,
        radius: 0.38,
        kind: 'gantry_leg',
        segmentId: gp.segId,
      });
    }
  }

  // 6. Championship Finish Arch Towers (only active when matching stage gates are active)
  const stageIds: EventId[] = ['ridge_road', 'after_the_rain', 'wind_valley'];
  for (const evId of stageIds) {
    const seg = getSegmentData(evId);
    const finishCp = seg.checkpoints[seg.checkpoints.length - 1];
    if (!finishCp) continue;
    const samp = getSampleAtS(seg, finishCp.s);
    const legLat = samp.width * 0.5 + FINISH_ARCH_EDGE_OFFSET;
    for (const side of [-1, 1]) {
      list.push({
        x: samp.point.x + samp.right.x * legLat * side,
        y: samp.point.y,
        z: samp.point.z + samp.right.z * legLat * side,
        radius: 0.54,
        kind: 'finish_tower',
        segmentId: evId,
        stageOnlyEventId: evId,
      });
    }
  }

  return list;
}

export function ensureStaticObstacles(): StaticObstacle[] {
  if (cachedObstacles) return cachedObstacles;
  const list = buildStaticObstacles();
  const hash = new Map<number, StaticObstacle[]>();
  for (const obs of list) {
    addToHash(hash, obs);
  }
  cachedObstacles = list;
  cachedHash = hash;
  return list;
}

export interface ObstacleCollisionResult {
  impactStrength: number;
  hitKind: StaticObstacleKind | null;
}

/**
 * Resolves solid 2D oriented-box (car chassis) vs vertical pillar/pole cylinder (XZ circle)
 * collisions with elevation gating for overlapping hairpin/gorge sections.
 */
export function resolveStaticObstacleCollisions(
  car: CarState,
  activeStageEventId: EventId | null = null
): ObstacleCollisionResult {
  ensureStaticObstacles();
  if (!cachedHash) return { impactStrength: 0, hitKind: null };

  const cx = Math.floor(car.x / CELL_SIZE);
  const cz = Math.floor(car.z / CELL_SIZE);
  const bucket = cachedHash.get(cellKey(cx, cz));
  if (!bucket || bucket.length === 0) return { impactStrength: 0, hitKind: null };

  // Car basis vectors matching physics.ts (forward = (-sin(yaw), -cos(yaw)), right = (cos(yaw), -sin(yaw)))
  const fwdX = -Math.sin(car.yaw);
  const fwdZ = -Math.cos(car.yaw);
  const rightX = Math.cos(car.yaw);
  const rightZ = -Math.sin(car.yaw);

  let maxImpact = 0;
  let hitKind: StaticObstacleKind | null = null;

  for (let i = 0; i < bucket.length; i++) {
    const obs = bucket[i];
    if (obs.stageOnlyEventId && obs.stageOnlyEventId !== activeStageEventId) {
      continue;
    }
    if (Math.abs(car.y - obs.y) > 2.5) {
      continue;
    }

    const dx = obs.x - car.x;
    const dz = obs.z - car.z;

    // Quick bounding circle reject
    const maxReach = 2.3 + obs.radius;
    if (dx * dx + dz * dz > maxReach * maxReach) continue;

    // Project obstacle center into car's local (right, forward) frame
    const localRight = dx * rightX + dz * rightZ;
    const localFwd = dx * fwdX + dz * fwdZ;

    const clampedRight = Math.max(-CAR_HALF_WIDTH, Math.min(CAR_HALF_WIDTH, localRight));
    const clampedFwd = Math.max(-CAR_HALF_LENGTH, Math.min(CAR_HALF_LENGTH, localFwd));

    const diffRight = localRight - clampedRight;
    const diffFwd = localFwd - clampedFwd;
    const distSq = diffRight * diffRight + diffFwd * diffFwd;
    if (distSq >= obs.radius * obs.radius) continue;

    let pushLocalRight: number;
    let pushLocalFwd: number;
    if (distSq > 1e-6) {
      const dist = Math.sqrt(distSq);
      const pen = obs.radius - dist;
      // Normal pointing from obstacle toward car
      pushLocalRight = -(diffRight / dist) * pen;
      pushLocalFwd = -(diffFwd / dist) * pen;
    } else {
      // Center of obstacle lies inside box; push out along shortest axis
      const penR = CAR_HALF_WIDTH - Math.abs(localRight) + obs.radius;
      const penF = CAR_HALF_LENGTH - Math.abs(localFwd) + obs.radius;
      if (penR < penF) {
        pushLocalRight = -(Math.sign(localRight) || 1) * penR;
        pushLocalFwd = 0;
      } else {
        pushLocalRight = 0;
        pushLocalFwd = -(Math.sign(localFwd) || 1) * penF;
      }
    }

    const pushWorldX = rightX * pushLocalRight + fwdX * pushLocalFwd;
    const pushWorldZ = rightZ * pushLocalRight + fwdZ * pushLocalFwd;
    const pushLen = Math.hypot(pushWorldX, pushWorldZ);
    if (pushLen < 1e-6) continue;

    car.x += pushWorldX;
    car.z += pushWorldZ;

    const nx = pushWorldX / pushLen;
    const nz = pushWorldZ / pushLen;
    const vDotN = car.vx * nx + car.vz * nz;
    if (vDotN < 0) {
      const restitution = obs.kind === 'bollard' ? 0.25 : 0.34;
      const scrub = obs.kind === 'bollard' ? 0.8 : 0.68;
      const strength = Math.min(1, Math.abs(vDotN) / 11.0);
      if (strength > maxImpact) {
        maxImpact = strength;
        hitKind = obs.kind;
      }
      car.vx -= nx * vDotN * (1 + restitution);
      car.vz -= nz * vDotN * (1 + restitution);
      car.vx *= scrub;
      car.vz *= scrub;
    } else if (maxImpact < 0.12) {
      maxImpact = 0.12;
      hitKind = obs.kind;
    }
  }

  return { impactStrength: maxImpact, hitKind };
}
