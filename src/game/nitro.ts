import type { NitroStage, SegmentId, TrackData } from './types';

export interface NitroPickup {
  id: string;
  segmentId: SegmentId;
  s: number;
  lateralOffset: number;
  x: number;
  y: number;
  z: number;
  collected: boolean;
}

export interface NitroTierSpec {
  stage: NitroStage;
  label: string;
  speedMult: number;
  accelMult: number;
  drainPerSec: number;
  minToActivate: number;
  colorHex: number;
  barColor: string;
  glowColor: string;
}

export const NITRO_TIERS: Record<NitroStage, NitroTierSpec> = {
  0: {
    stage: 0,
    label: 'OFF',
    speedMult: 1.0,
    accelMult: 1.0,
    drainPerSec: 0,
    minToActivate: 0,
    colorHex: 0x38bdf8,
    barColor: '#00d4ff',
    glowColor: '#38bdf8',
  },
  1: {
    stage: 1,
    label: 'NITRO',
    speedMult: 1.2,
    accelMult: 1.55,
    drainPerSec: 0.176,
    minToActivate: 0.12,
    colorHex: 0x00d4ff,
    barColor: '#00e5ff',
    glowColor: '#38bdf8',
  },
  2: {
    stage: 2,
    label: 'PERFECT NITRO',
    speedMult: 1.29,
    accelMult: 1.82,
    drainPerSec: 0.224,
    minToActivate: 0.3,
    colorHex: 0xc026d3,
    barColor: '#e83bff',
    glowColor: '#a855f7',
  },
  3: {
    stage: 3,
    label: 'SHOCKWAVE',
    speedMult: 1.38,
    accelMult: 2.1,
    drainPerSec: 0.288,
    minToActivate: 0.88,
    colorHex: 0xf97316,
    barColor: '#ff7a00',
    glowColor: '#fbbf24',
  },
};

export interface NitroControllerState {
  prevPressed: boolean;
  lastTapTimeSec: number;
}

export function createNitroControllerState(): NitroControllerState {
  return {
    prevPressed: false,
    lastTapTimeSec: -10,
  };
}

/**
 * Asphalt-style multi-stage nitro trigger + charge/drain step.
 * - Tapping Nitro when off activates Stage 1 (or Stage 3 Shockwave if tank >= 88%).
 * - Tapping again while active upgrades Stage 1 -> Stage 2 (Purple Perfect) -> Stage 3 (Orange Shockwave) if sufficient charge.
 * - Pressing brake cancels active Nitro cleanly.
 */
export function stepAsphaltNitro(params: {
  nitro: number;
  nitroActive: boolean;
  nitroStage: NitroStage;
  controller: NitroControllerState;
  nitroPressed: boolean;
  braking: boolean;
  drifting: boolean;
  airborne: boolean;
  speed: number;
  dt: number;
  nowSec: number;
}): {
  nitro: number;
  nitroActive: boolean;
  nitroStage: NitroStage;
  activatedStage: NitroStage | null;
} {
  let { nitro, nitroActive, nitroStage } = params;
  const justPressed = params.nitroPressed && !params.controller.prevPressed;
  params.controller.prevPressed = params.nitroPressed;

  let activatedStage: NitroStage | null = null;

  if (params.braking && nitroActive) {
    nitroActive = false;
    nitroStage = 0;
  }

  if (justPressed) {
    const doubleTapped = params.nowSec - params.controller.lastTapTimeSec <= 0.48;
    params.controller.lastTapTimeSec = params.nowSec;

    if (!nitroActive) {
      if (nitro >= NITRO_TIERS[3].minToActivate) {
        nitroActive = true;
        nitroStage = 3;
        activatedStage = 3;
      } else if (nitro >= NITRO_TIERS[1].minToActivate) {
        nitroActive = true;
        nitroStage = doubleTapped && nitro >= NITRO_TIERS[2].minToActivate ? 2 : 1;
        activatedStage = nitroStage;
      }
    } else if (nitroStage === 1 && nitro >= NITRO_TIERS[2].minToActivate) {
      nitroStage = 2;
      activatedStage = 2;
    } else if (nitroStage === 2 && nitro >= 0.36) {
      nitroStage = 3;
      activatedStage = 3;
    } else {
      // Single tap while already at peak or low toggles nitro off cleanly
      nitroActive = false;
      nitroStage = 0;
    }
  }

  if (nitroActive) {
    const tier = NITRO_TIERS[nitroStage];
    nitro = Math.max(0, nitro - tier.drainPerSec * params.dt);
    if (nitro <= 0.002) {
      nitro = 0;
      nitroActive = false;
      nitroStage = 0;
    }
  } else {
    // Recharge from drifting, airborne stunts, and high-speed driving
    let chargeRate = 0;
    if (params.drifting && params.speed > 5.5) {
      chargeRate += 0.24;
    }
    if (params.airborne && params.speed > 7.0) {
      chargeRate += 0.3;
    }
    if (params.speed > 12.0) {
      chargeRate += 0.032;
    }
    nitro = Math.min(1, nitro + chargeRate * params.dt);
  }

  return { nitro, nitroActive, nitroStage, activatedStage };
}

export function buildNitroPickupsForTrack(track: TrackData): NitroPickup[] {
  const count = track.id === 'ridge_road' ? 7 : 5;
  const pickups: NitroPickup[] = [];
  for (let i = 0; i < count; i++) {
    const frac = (i + 0.65) / (count + 0.55);
    const s = Math.min(track.totalLength - 75, Math.max(95, track.totalLength * frac));
    // Pick sample nearest s
    let sample = track.samples[0];
    for (const samp of track.samples) {
      if (samp.s >= s) {
        sample = samp;
        break;
      }
    }
    const lat = (i % 2 === 0 ? -1 : 1) * Math.min(1.6, sample.width * 0.24);
    pickups.push({
      id: `${track.id}_nitro_${i}`,
      segmentId: track.id,
      s: sample.s,
      lateralOffset: lat,
      x: sample.point.x + sample.right.x * lat,
      y: sample.point.y + 0.9,
      z: sample.point.z + sample.right.z * lat,
      collected: false,
    });
  }
  return pickups;
}
