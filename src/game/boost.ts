import { yawFromTangent } from './physics';
import { getRoadSurfaceY } from './terrainHeight';
import { getSampleAtS } from './tracks';
import type { CarState, SegmentId, TrackData } from './types';

export const MAX_BOOST_CHARGES = 3;
export const BOOST_DURATION_SEC = 2.4;
export const BOOST_ACCEL_MULTIPLIER = 1.48;
export const BOOST_TOP_SPEED_MULTIPLIER = 1.24;
export const BOOST_RESPAWN_SEC = 18.0;
export const BOOST_CLAIM_RADIUS = 2.55;

export interface BoostPickupDef {
  id: string;
  segmentId: SegmentId;
  s: number;
  lateralOffset: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  cooldown: number;
}

export interface BoostRuntimeState {
  charges: number;
  activeTimer: number;
}

export function createInitialBoostState(): BoostRuntimeState {
  return {
    charges: 0,
    activeTimer: 0,
  };
}

/**
 * Generates claimable nitro boost pickup positions along any rally stage.
 * Places an early first boost pickup at s = 72m right after the start gate
 * and spaces subsequent pickups along straightaways and corner exits.
 */
export function generateBoostPickupsForTrack(track: TrackData): BoostPickupDef[] {
  const pickups: BoostPickupDef[] = [];
  const lanePattern = [0, -1.35, 1.35, 0, 1.2, -1.2];
  const candidateSList: number[] = [72];

  let cursor = 340;
  while (cursor < track.totalLength - 180) {
    // Prefer lower-curvature spots within ±45m so pickups sit cleanly on driveable exits/straights
    let bestS = cursor;
    let bestCurv = Infinity;
    for (let probe = cursor - 45; probe <= cursor + 45; probe += 15) {
      if (probe <= 100 || probe >= track.totalLength - 140) continue;
      const samp = getSampleAtS(track, probe);
      const c = Math.abs(samp.curvature);
      if (c < bestCurv) {
        bestCurv = c;
        bestS = probe;
      }
    }
    candidateSList.push(bestS);
    cursor += 320;
  }

  candidateSList.forEach((s, idx) => {
    const sample = getSampleAtS(track, s);
    const maxLat = Math.max(0.4, sample.width * 0.5 - 1.3);
    const rawLat = lanePattern[idx % lanePattern.length];
    const lat = Math.max(-maxLat, Math.min(maxLat, rawLat));
    const y = getRoadSurfaceY(sample, lat);

    pickups.push({
      id: `${track.id}-boost-${idx}`,
      segmentId: track.id,
      s,
      lateralOffset: lat,
      x: sample.point.x + sample.right.x * lat,
      y,
      z: sample.point.z + sample.right.z * lat,
      yaw: yawFromTangent(sample.tangent.x, sample.tangent.z),
      cooldown: 0,
    });
  });

  return pickups;
}

export function checkBoostPickupClaims(
  car: CarState,
  pickups: BoostPickupDef[],
  state: BoostRuntimeState,
  dt: number
): { claimedPickup: BoostPickupDef | null; state: BoostRuntimeState } {
  let claimedPickup: BoostPickupDef | null = null;
  let nextCharges = state.charges;
  const rSq = BOOST_CLAIM_RADIUS * BOOST_CLAIM_RADIUS;

  for (const p of pickups) {
    if (p.cooldown > 0) {
      p.cooldown = Math.max(0, p.cooldown - dt);
      continue;
    }
    if (Math.abs(car.y - p.y) > 2.4) continue;
    const dx = car.x - p.x;
    const dz = car.z - p.z;
    if (dx * dx + dz * dz <= rSq) {
      p.cooldown = BOOST_RESPAWN_SEC;
      nextCharges = Math.min(MAX_BOOST_CHARGES, nextCharges + 1);
      claimedPickup = p;
    }
  }

  return {
    claimedPickup,
    state: {
      charges: nextCharges,
      activeTimer: state.activeTimer,
    },
  };
}

export function tryActivateBoost(state: BoostRuntimeState): {
  activated: boolean;
  state: BoostRuntimeState;
} {
  if (state.charges <= 0 || state.activeTimer > 0.1) {
    return { activated: false, state };
  }
  return {
    activated: true,
    state: {
      charges: state.charges - 1,
      activeTimer: BOOST_DURATION_SEC,
    },
  };
}

export function stepBoostTimer(
  state: BoostRuntimeState,
  dt: number
): {
  state: BoostRuntimeState;
  isBoosting: boolean;
  accelMult: number;
  topSpeedMult: number;
  progress: number;
} {
  const nextTimer = Math.max(0, state.activeTimer - dt);
  const isBoosting = nextTimer > 0;
  return {
    state: {
      charges: state.charges,
      activeTimer: nextTimer,
    },
    isBoosting,
    accelMult: isBoosting ? BOOST_ACCEL_MULTIPLIER : 1.0,
    topSpeedMult: isBoosting ? BOOST_TOP_SPEED_MULTIPLIER : 1.0,
    progress: isBoosting ? nextTimer / BOOST_DURATION_SEC : 0,
  };
}
