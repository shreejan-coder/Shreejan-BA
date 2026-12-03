import type { SurfaceType, UpgradeId } from './types';

export interface SurfaceGripConfig {
  lateralGrip: number;
  longitudinalGrip: number;
  brakeDecel: number;
  rollingDrag: number;
  driftThreshold: number;
}

/**
 * Single centralized tuning configuration for vehicle handling,
 * surface grip profiles, handbrake behavior, upgrades, world streaming, and chase camera.
 */
export const RALLY_TUNING = {
  fixedDt: 1 / 60,
  maxFrameDt: 0.05,

  // World & streaming
  worldWidth: 6000,
  worldDepth: 4000,
  chunkSize: 250,
  streamRadiusDesktop: 860,
  streamRadiusSoftwareGl: 620,
  preloadLookAheadDist: 260,

  // Powertrain & braking (calibrated for 2.2 - 3.2 km mountain stages)
  maxForwardSpeed: 39.5, // ~142 km/h
  maxReverseSpeed: 11.0, // ~40 km/h
  engineAccel: 16.5,
  highSpeedPowerDrop: 0.42,
  coastDrag: 1.75,
  brakeDecelBase: 21.5, // noticeably faster than coasting
  reverseAccel: 9.8,
  reverseEngageSpeedThreshold: 1.2,

  // Steering response (eased keyboard steering, speed-sensitive lock)
  steerMaxLowSpeed: 0.80,
  steerMaxHighSpeed: 0.23,
  steerSpeedRef: 29.0,
  steerEaseInRate: 7.4,
  steerEaseOutRate: 10.8,
  yawResponseRate: 6.6,
  countersteerAssist: 0.35,

  // Handbrake & progressive rear grip recovery
  handbrakeRearGripMin: 0.24,
  handbrakeYawBoost: 1.50,
  handbrakeSpeedScrub: 4.5,
  handbrakeDropRate: 14.0,
  handbrakeRecoveryRate: 3.1,

  // Lateral slip & drift stabilization
  baseLateralDamping: 6.3,
  highSlipSlideCarry: 0.56,
  shoulderWidthExtra: 2.3,
  wallBounceRestitution: 0.22,
  wallSpeedScrub: 0.74,

  // Chassis roll, pitch & suspension
  rollSensitivity: 0.042,
  maxRollRad: 0.095,
  pitchAccelSensitivity: 0.024,
  pitchBrakeSensitivity: 0.036,
  suspensionStiffness: 68.0,
  suspensionDamping: 11.5,
  gravity: 23.0,

  // Surface profiles
  surfaces: {
    dry_pavement: {
      lateralGrip: 1.18,
      longitudinalGrip: 1.12,
      brakeDecel: 1.18,
      rollingDrag: 0.85,
      driftThreshold: 0.42,
    },
    wet_pavement: {
      lateralGrip: 0.87,
      longitudinalGrip: 0.84,
      brakeDecel: 0.67, // noticeably longer braking distance on wet asphalt
      rollingDrag: 0.92,
      driftThreshold: 0.27,
    },
    gravel: {
      lateralGrip: 0.79,
      longitudinalGrip: 0.93,
      brakeDecel: 0.79,
      rollingDrag: 1.12,
      driftThreshold: 0.19,
    },
    mud: {
      lateralGrip: 0.52,
      longitudinalGrip: 0.64,
      brakeDecel: 0.58,
      rollingDrag: 2.85,
      driftThreshold: 0.12,
    },
    bridge: {
      lateralGrip: 1.06,
      longitudinalGrip: 1.02,
      brakeDecel: 1.02,
      rollingDrag: 0.95,
      driftThreshold: 0.35,
    },
  } satisfies Record<SurfaceType, SurfaceGripConfig>,

  // Workshop Upgrades
  upgrades: {
    gravel_tires: {
      id: 'gravel_tires' as UpgradeId,
      name: 'Knobby Gravel Tires',
      shortNote: 'Carves deeper into loose gravel and wet corners for sharper turn-in and cleaner exits.',
      lateralGripMultiplier: 1.18,
      gravelBrakingMultiplier: 1.14,
      accelMultiplier: 1.0,
      topSpeedMultiplier: 1.0,
    },
    shorter_gearing: {
      id: 'shorter_gearing' as UpgradeId,
      name: 'Close-Ratio Final Drive',
      shortNote: 'Pulls harder out of steep uphill bends and hairpins with punchier low- and mid-range acceleration.',
      lateralGripMultiplier: 1.0,
      gravelBrakingMultiplier: 1.0,
      accelMultiplier: 1.2,
      topSpeedMultiplier: 0.97,
    },
  },

  // Chase camera tuning
  camera: {
    distance: 6.5,
    height: 2.55,
    lookAheadDist: 10.8,
    lookHeightOffset: 0.98, // places car in lower third of screen
    headingVelocityBlend: 0.52,
    positionLag: 7.5,
    lookLag: 9.2,
    crestForwardPitchFactor: 0.48,
    minTerrainClearance: 1.15,
    fovBase: 58,
    fovSpeedBoost: 9,
  },
} as const;
