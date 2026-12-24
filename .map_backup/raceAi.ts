import { yawFromTangent } from './physics';
import { getRoadSurfaceY } from './terrainHeight';
import { getSampleAtS, sampleTrackAtWorld } from './tracks';
import { RALLY_TUNING } from './tuning';
import type {
  BotDifficulty,
  BotStandingsEntry,
  CarState,
  InputState,
  TrackData,
} from './types';

export interface BotDriverProfile {
  id: string;
  name: string;
  number: number;
  skillBias: number;
  preferredLane: number;
}

export interface DifficultyProfile {
  id: BotDifficulty;
  label: string;
  subtitle: string;
  maxSpeedScale: number;
  cornerSpeedScale: number;
  accelScale: number;
  lookAheadBase: number;
  lookAheadSpeedGain: number;
  overtakeStrength: number;
}

export const BOT_ROSTER: BotDriverProfile[] = [
  { id: 'bot-1', name: 'Suman', number: 12, skillBias: 1.02, preferredLane: -1.35 },
  { id: 'bot-2', name: 'Kiran', number: 4, skillBias: 0.99, preferredLane: 1.35 },
  { id: 'bot-3', name: 'Bikash', number: 23, skillBias: 0.97, preferredLane: -0.6 },
  { id: 'bot-4', name: 'Aarati', number: 8, skillBias: 0.95, preferredLane: 0.65 },
  { id: 'bot-5', name: 'Niraj', number: 19, skillBias: 0.92, preferredLane: -1.45 },
  { id: 'bot-6', name: 'Pemba', number: 31, skillBias: 0.9, preferredLane: 1.4 },
];

export const DIFFICULTY_PROFILES: Record<BotDifficulty, DifficultyProfile> = {
  easy: {
    id: 'easy',
    label: 'Easy',
    subtitle: 'Competitive local pace',
    maxSpeedScale: 0.855,
    cornerSpeedScale: 0.893,
    accelScale: 0.912,
    lookAheadBase: 11.2,
    lookAheadSpeedGain: 0.46,
    overtakeStrength: 0.88,
  },
  medium: {
    id: 'medium',
    label: 'Medium',
    subtitle: 'Aggressive rally pace',
    maxSpeedScale: 1.178,
    cornerSpeedScale: 1.197,
    accelScale: 1.235,
    lookAheadBase: 10.4,
    lookAheadSpeedGain: 0.52,
    overtakeStrength: 1.28,
  },
  hard: {
    id: 'hard',
    label: 'Hard',
    subtitle: 'Relentless pro attack',
    maxSpeedScale: 1.615,
    cornerSpeedScale: 1.691,
    accelScale: 1.758,
    lookAheadBase: 10.6,
    lookAheadSpeedGain: 0.6,
    overtakeStrength: 1.95,
  },
};

export interface GridSlot {
  s: number;
  lateralOffset: number;
}

/**
 * Staggered 2-wide starting grid along the starting straight (s = 10..28m).
 * Player starts in the back row center/left so all 6 rival cars are clearly
 * visible ahead on the road without blocking the Dandagaun gate at s = 54m.
 */
export const GRID_SLOTS: { player: GridSlot; bots: GridSlot[] } = {
  player: { s: 10.0, lateralOffset: 0 },
  bots: [
    { s: 28.0, lateralOffset: -1.85 },
    { s: 28.0, lateralOffset: 1.85 },
    { s: 22.0, lateralOffset: -1.85 },
    { s: 22.0, lateralOffset: 1.85 },
    { s: 16.0, lateralOffset: -1.85 },
    { s: 16.0, lateralOffset: 1.85 },
  ],
};

export const CAR_HALF_WIDTH = 0.94;
export const CAR_HALF_LENGTH = 1.96;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function normalizeAngle(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function placeCarOnGridSlot(
  car: CarState,
  track: TrackData,
  slot: GridSlot
): CarState {
  const s = clamp(slot.s, 0, track.totalLength);
  const sample = getSampleAtS(track, s);
  const maxLat = Math.max(0.5, sample.width * 0.5 - 1.15);
  const lat = clamp(slot.lateralOffset, -maxLat, maxLat);
  const y = getRoadSurfaceY(sample, lat);
  const yaw = yawFromTangent(sample.tangent.x, sample.tangent.z);

  car.x = sample.point.x + sample.right.x * lat;
  car.y = y;
  car.z = sample.point.z + sample.right.z * lat;
  car.vx = 0;
  car.vy = 0;
  car.vz = 0;
  car.yaw = yaw;
  car.currentS = s;
  car.safeS = s;
  car.safeX = sample.point.x;
  car.safeY = sample.point.y;
  car.safeZ = sample.point.z;
  car.safeYaw = yaw;
  car.surface = sample.surface;
  car.offRoadFactor = 0;
  return car;
}

export function computeBotDriverInput(
  botCar: CarState,
  track: TrackData,
  allCars: CarState[],
  difficulty: BotDifficulty,
  profile: BotDriverProfile
): InputState {
  if (botCar.finished && botCar.currentS >= track.totalLength - 8) {
    return {
      throttle: false,
      brake: true,
      left: false,
      right: false,
      handbrake: false,
    };
  }

  const diff = DIFFICULTY_PROFILES[difficulty];
  const currentSample = getSampleAtS(track, botCar.currentS);
  const maxSafeLat = Math.max(0.8, currentSample.width * 0.5 - 1.2);

  // Inspect upcoming road curvature to pick safe target corner speed
  let maxCurv = 0;
  for (const deltaS of [10, 22, 36, 52]) {
    const s = Math.min(track.totalLength, botCar.currentS + deltaS);
    const samp = getSampleAtS(track, s);
    maxCurv = Math.max(maxCurv, Math.abs(samp.curvature));
  }

  const maxTopSpeed = RALLY_TUNING.maxForwardSpeed * diff.maxSpeedScale * profile.skillBias;
  // Curvature ~ 0.005 gentle sweeper, ~ 0.04+ sharp hairpin
  const curvDivisor = difficulty === 'hard' ? 22 : difficulty === 'medium' ? 30 : 38;
  const cornerMaxSpeed = clamp(
    (31.0 / (1 + maxCurv * curvDivisor)) * diff.cornerSpeedScale * profile.skillBias,
    difficulty === 'hard' ? 14.5 : difficulty === 'medium' ? 12.0 : 10.5,
    maxTopSpeed
  );
  const targetSpeed = Math.min(maxTopSpeed, cornerMaxSpeed);

  // Lookahead point along spline
  const lookDist = diff.lookAheadBase + Math.max(0, botCar.forwardSpeed) * diff.lookAheadSpeedGain;
  const lookS = Math.min(track.totalLength, botCar.currentS + lookDist);
  const lookSample = getSampleAtS(track, lookS);
  const lookMaxLat = Math.max(0.8, lookSample.width * 0.5 - 1.2);

  // Base racing lane + apex tuck on tighter bends
  const apexTuck = difficulty === 'hard' ? 1.15 : 0.9;
  let desiredLat = clamp(profile.preferredLane, -lookMaxLat, lookMaxLat);
  if (Math.abs(lookSample.curvature) > 0.012) {
    desiredLat = clamp(
      desiredLat - Math.sign(lookSample.curvature) * apexTuck,
      -lookMaxLat,
      lookMaxLat
    );
  }

  // Car avoidance / overtaking: dodge slower or blocking cars directly ahead
  let blockedAhead = false;
  let nearestBlockedDist = Infinity;
  const botHit = sampleTrackAtWorld(track, botCar.x, botCar.z, botCar.currentS, 45);
  const botLat = botHit.lateralOffset;

  for (const other of allCars) {
    if (other === botCar) continue;
    if (Math.abs(other.y - botCar.y) > 2.2) continue;
    const ds = other.currentS - botCar.currentS;
    if (ds < 0.8 || ds > 22) continue;

    const otherHit = sampleTrackAtWorld(track, other.x, other.z, other.currentS, 35);
    const dLat = otherHit.lateralOffset - desiredLat;
    if (Math.abs(dLat) < 2.25) {
      // Shift away from blocking car toward wider available side of road
      const roomLeft = otherHit.lateralOffset + lookMaxLat;
      const roomRight = lookMaxLat - otherHit.lateralOffset;
      const avoidDir =
        Math.abs(otherHit.lateralOffset - botLat) > 0.25
          ? Math.sign(botLat - otherHit.lateralOffset)
          : roomRight >= roomLeft
            ? 1
            : -1;
      desiredLat = clamp(
        otherHit.lateralOffset + avoidDir * (2.45 * diff.overtakeStrength),
        -lookMaxLat,
        lookMaxLat
      );
      if (ds < 6.2 && Math.abs(otherHit.lateralOffset - botLat) < 1.85 && other.speed < botCar.speed + 1.5) {
        blockedAhead = true;
        nearestBlockedDist = Math.min(nearestBlockedDist, ds);
      }
    }
  }

  const targetX = lookSample.point.x + lookSample.right.x * desiredLat;
  const targetZ = lookSample.point.z + lookSample.right.z * desiredLat;
  const desiredYaw = yawFromTangent(targetX - botCar.x, targetZ - botCar.z);
  const angleErr = normalizeAngle(desiredYaw - botCar.yaw);

  // Pull back inside road if drifted near shoulder
  const offCenterPenalty = Math.abs(botLat) > maxSafeLat ? 0.86 : 1.0;
  const effectiveTargetSpeed = blockedAhead && nearestBlockedDist < 4.5
    ? Math.min(targetSpeed * 0.72, 18)
    : targetSpeed * offCenterPenalty;

  const left = angleErr > 0.035;
  const right = angleErr < -0.035;

  // Throttle / brake / handbrake control
  const brakeBuffer = difficulty === 'hard' ? 3.8 : 2.4;
  let throttle = botCar.forwardSpeed < effectiveTargetSpeed;
  let brake = botCar.forwardSpeed > effectiveTargetSpeed + brakeBuffer;
  let handbrake = false;

  const sharpTurnErr = difficulty === 'hard' ? 1.05 : 0.88;
  if (Math.abs(angleErr) > sharpTurnErr && botCar.forwardSpeed > 13.5) {
    brake = true;
    throttle = false;
    handbrake = Math.abs(angleErr) > (difficulty === 'hard' ? 1.32 : 1.15);
  }

  // If facing almost backward or stuck off-line, gently back up or pivot
  if (Math.abs(angleErr) > 2.15 && botCar.forwardSpeed < 4.0) {
    throttle = false;
    brake = true;
  }

  return {
    throttle,
    brake,
    left,
    right,
    handbrake,
  };
}

export interface CollisionResolutionResult {
  collisionCount: number;
  playerImpactStrength: number;
}

/**
 * 2D Oriented Bounding Box (OBB) SAT car-to-car collision solver in XZ.
 * Guarantees cars physically bounce and separate horizontally without ever
 * merging, flipping, collapsing, or sinking underground.
 */
export function resolveCarToCarCollisions(
  cars: CarState[],
  track: TrackData,
  playerCar?: CarState
): CollisionResolutionResult {
  let collisionCount = 0;
  let playerImpactStrength = 0;

  const maxCenterDistSq = (CAR_HALF_LENGTH * 2 + 0.6) ** 2;

  for (let i = 0; i < cars.length; i++) {
    const a = cars[i];
    for (let j = i + 1; j < cars.length; j++) {
      const b = cars[j];

      // Prevent ghost collisions across stacked switchback elevation layers
      if (Math.abs(a.y - b.y) > 2.2) continue;

      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const distSq = dx * dx + dz * dz;
      if (distSq > maxCenterDistSq) continue;

      // Basis axes for car A and car B in XZ
      const aFwdX = -Math.sin(a.yaw);
      const aFwdZ = -Math.cos(a.yaw);
      const aRightX = Math.cos(a.yaw);
      const aRightZ = -Math.sin(a.yaw);

      const bFwdX = -Math.sin(b.yaw);
      const bFwdZ = -Math.cos(b.yaw);
      const bRightX = Math.cos(b.yaw);
      const bRightZ = -Math.sin(b.yaw);

      const axes: [number, number][] = [
        [aRightX, aRightZ],
        [aFwdX, aFwdZ],
        [bRightX, bRightZ],
        [bFwdX, bFwdZ],
      ];

      let minOverlap = Infinity;
      let mtvX = 0;
      let mtvZ = 0;
      let separated = false;

      for (const [ux, uz] of axes) {
        const projA =
          CAR_HALF_WIDTH * Math.abs(aRightX * ux + aRightZ * uz) +
          CAR_HALF_LENGTH * Math.abs(aFwdX * ux + aFwdZ * uz);
        const projB =
          CAR_HALF_WIDTH * Math.abs(bRightX * ux + bRightZ * uz) +
          CAR_HALF_LENGTH * Math.abs(bFwdX * ux + bFwdZ * uz);
        const centerDist = Math.abs(dx * ux + dz * uz);
        const overlap = projA + projB - centerDist;
        if (overlap <= 0) {
          separated = true;
          break;
        }
        if (overlap < minOverlap) {
          minOverlap = overlap;
          const sign = dx * ux + dz * uz >= 0 ? 1 : -1;
          mtvX = ux * sign;
          mtvZ = uz * sign;
        }
      }

      if (separated) continue;

      // Degenerate identical center fallback
      if (mtvX === 0 && mtvZ === 0) {
        mtvX = 1;
        mtvZ = 0;
      }

      collisionCount++;

      // 1. Immediate horizontal positional separation (zero vertical collapse/launch)
      const pushDist = (minOverlap + 0.01) * 0.52;
      a.x -= mtvX * pushDist;
      a.z -= mtvZ * pushDist;
      b.x += mtvX * pushDist;
      b.z += mtvZ * pushDist;

      // 2. Clamp both cars inside road corridor & re-ground Y cleanly on road surface
      for (const car of [a, b]) {
        const hit = sampleTrackAtWorld(track, car.x, car.z, car.currentS, 45);
        const maxCorridor = hit.sample.width * 0.5 + RALLY_TUNING.roadEdgeMargin;
        let clampedLat = hit.lateralOffset;
        if (Math.abs(hit.lateralOffset) > maxCorridor) {
          const sgn = Math.sign(hit.lateralOffset);
          const excess = Math.abs(hit.lateralOffset) - maxCorridor;
          car.x -= hit.sample.right.x * sgn * excess;
          car.z -= hit.sample.right.z * sgn * excess;
          clampedLat = maxCorridor * sgn;
        }
        car.currentS = hit.sample.s;
        const groundY = getRoadSurfaceY(hit.sample, clampedLat);
        if (car.grounded || car.y < groundY) {
          car.y = groundY;
          car.vy = Math.max(0, car.vy);
          car.grounded = true;
        }
      }

      // 3. Elastic horizontal impulse along MTV normal + subtle yaw deflection
      const rvx = b.vx - a.vx;
      const rvz = b.vz - a.vz;
      const velAlongNormal = rvx * mtvX + rvz * mtvZ;

      if (velAlongNormal < 0) {
        const restitution = 0.3;
        const jImpulse = -(1 + restitution) * velAlongNormal * 0.5;
        a.vx -= mtvX * jImpulse;
        a.vz -= mtvZ * jImpulse;
        b.vx += mtvX * jImpulse;
        b.vz += mtvZ * jImpulse;

        // Slight tangential rub damping (keeps cars controllable in door-to-door rubs)
        a.vx *= 0.96;
        a.vz *= 0.96;
        b.vx *= 0.96;
        b.vz *= 0.96;

        // Gentle clamped yaw nudge so grazing taps deflect realistically without spinning out
        const tangentX = -mtvZ;
        const tangentZ = mtvX;
        const tangRel = rvx * tangentX + rvz * tangentZ;
        const yawNudge = clamp(tangRel * 0.04, -0.65, 0.65);
        a.angularVelocity = clamp(a.angularVelocity - yawNudge, -2.5, 2.5);
        b.angularVelocity = clamp(b.angularVelocity + yawNudge, -2.5, 2.5);

        const impactStrength = clamp(Math.abs(velAlongNormal) / 14.0, 0, 1);
        if (playerCar && (a === playerCar || b === playerCar)) {
          playerImpactStrength = Math.max(playerImpactStrength, impactStrength);
        }
      } else if (playerCar && (a === playerCar || b === playerCar) && minOverlap > 0.08) {
        playerImpactStrength = Math.max(playerImpactStrength, 0.14);
      }

      // Keep derived speed/heading fields synchronized
      for (const car of [a, b]) {
        const fX = -Math.sin(car.yaw);
        const fZ = -Math.cos(car.yaw);
        const rX = Math.cos(car.yaw);
        const rZ = -Math.sin(car.yaw);
        car.forwardSpeed = car.vx * fX + car.vz * fZ;
        car.lateralSpeed = car.vx * rX + car.vz * rZ;
        car.speed = Math.hypot(car.vx, car.vz);
      }
    }
  }

  return { collisionCount, playerImpactStrength };
}

export interface RacerProgressInput {
  id: string;
  name: string;
  carName?: string;
  number: number;
  isPlayer: boolean;
  car: CarState;
  finishTimeSec: number | null;
}

export function computeRaceStandings(racers: RacerProgressInput[]): {
  standings: BotStandingsEntry[];
  playerPosition: number;
} {
  const sorted = [...racers].sort((a, b) => {
    const aDone = a.car.finished && a.finishTimeSec !== null;
    const bDone = b.car.finished && b.finishTimeSec !== null;
    if (aDone && bDone) {
      return (a.finishTimeSec as number) - (b.finishTimeSec as number);
    }
    if (aDone) return -1;
    if (bDone) return 1;
    // Unfinished: higher distance covered along stage wins
    if (Math.abs(b.car.currentS - a.car.currentS) > 0.01) {
      return b.car.currentS - a.car.currentS;
    }
    // Tie-break: player slightly favored or lower id
    return a.isPlayer ? -1 : b.isPlayer ? 1 : a.number - b.number;
  });

  const standings: BotStandingsEntry[] = sorted.map((r) => ({
    id: r.id,
    name: r.name,
    carName: r.carName,
    number: r.number,
    progressS: r.car.currentS,
    finished: r.car.finished,
    finishTimeSec: r.finishTimeSec,
    isPlayer: r.isPlayer,
    x: r.car.x,
    z: r.car.z,
  }));

  const playerIdx = standings.findIndex((s) => s.isPlayer);
  return {
    standings,
    playerPosition: playerIdx >= 0 ? playerIdx + 1 : 1,
  };
}

/**
 * Builds the final classification table when the player crosses the finish line.
 * Bots that already finished keep their exact recorded finish times; bots still
 * on course receive an accurate projected finish time from remaining distance.
 */
export function buildFinalRaceStandings(
  racers: RacerProgressInput[],
  trackTotalLength: number,
  playerFinishTime: number,
  difficulty: BotDifficulty
): {
  standings: BotStandingsEntry[];
  playerPosition: number;
} {
  const diff = DIFFICULTY_PROFILES[difficulty];
  const baseEstSpeed = Math.max(18, 29 * diff.maxSpeedScale);

  const enriched: RacerProgressInput[] = racers.map((r) => {
    if (r.isPlayer) {
      return {
        ...r,
        car: { ...r.car, finished: true, currentS: trackTotalLength },
        finishTimeSec: playerFinishTime,
      };
    }
    if (r.car.finished && r.finishTimeSec !== null) {
      return r;
    }
    const remaining = Math.max(2, trackTotalLength - r.car.currentS);
    const pace = Math.max(baseEstSpeed * 0.78, r.car.speed * 0.45 + baseEstSpeed * 0.55);
    const estTime = Math.max(playerFinishTime + 0.25, playerFinishTime + remaining / pace);
    return {
      ...r,
      car: { ...r.car, finished: true },
      finishTimeSec: estTime,
    };
  });

  return computeRaceStandings(enriched);
}
