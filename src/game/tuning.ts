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

  // Powertrain & braking (calibrated for smooth weight transfer)
  maxForwardSpeed: 39.5, // ~142 km/h baseline
  maxReverseSpeed: 11.0, // ~40 km/h
  engineAccel: 16.8,
  highSpeedPowerDrop: 0.38,
  coastDrag: 1.65,
  brakeDecelBase: 22.0, // noticeably faster than coasting
  reverseAccel: 10.4,
  reverseEngageSpeedThreshold: 1.2,
  throttleRiseRate: 7.5,
  throttleFallRate: 11.0,
  brakeRiseRate: 14.5,
  brakeFallRate: 12.5,

  // Steering response (progressive speed-sensitive lock + caster countersteer)
  steerMaxLowSpeed: 0.78,
  steerMaxHighSpeed: 0.24,
  steerSpeedRef: 31.0,
  steerEaseInRate: 6.4,
  steerEaseOutRate: 11.6,
  yawResponseRate: 7.4,
  countersteerAssist: 0.42,

  // Handbrake & progressive rear grip recovery
  handbrakeRearGripMin: 0.24,
  handbrakeYawBoost: 1.48,
  handbrakeSpeedScrub: 4.2,
  handbrakeDropRate: 14.0,
  handbrakeRecoveryRate: 3.1,

  // Lateral slip & drift stabilization
  baseLateralDamping: 6.6,
  highSlipSlideCarry: 0.52,
  shoulderWidthExtra: 2.3,
  wallBounceRestitution: 0.18,
  wallSpeedScrub: 0.78,

  // Chassis roll, pitch & suspension
  rollSensitivity: 0.044,
  maxRollRad: 0.105,
  pitchAccelSensitivity: 0.026,
  pitchBrakeSensitivity: 0.042,
  suspensionStiffness: 62.0,
  suspensionDamping: 12.5,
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

  // Chase camera tuning (further back & gently elevated so road curves, open sky, clouds, and birds are all visible)
  camera: {
    distance: 8.6,
    height: 4.35,
    lookAheadDist: 8.8,
    lookHeightOffset: 0.85,
    headingVelocityBlend: 0.56,
    positionLag: 12.5,
    lookLag: 14.0,
    crestForwardPitchFactor: 0.28,
    minTerrainClearance: 1.25,
    fovBase: 55,
    fovSpeedBoost: 3.5,
  },
} as const;
