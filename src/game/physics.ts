import { NITRO_TIERS } from './nitro';
import { resolveStaticObstacleCollisions } from './obstacles';
import { getRoadSurfaceY } from './terrainHeight';
import {
  getSampleAtS,
  getSegmentData,
  sampleFreeRoamSegment,
  sampleTrackAtWorld,
} from './tracks';
import {
  evaluateSurfaceBlendAlpha,
  SURFACE_BLEND_SPAN_M,
} from './surfaceBlend';
import { RALLY_TUNING, type SurfaceGripConfig } from './tuning';
import type { CarState, EventId, InputState, SurfaceType, TrackData, UpgradeId } from './types';

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function yawFromTangent(tx: number, tz: number): number {
  return Math.atan2(-tx, -tz);
}

function getBlendedSurfaceConfig(
  track: TrackData,
  s: number,
  onRoad: boolean,
  fallbackSurface: SurfaceType
): SurfaceGripConfig {
  const baseCfg = RALLY_TUNING.surfaces[fallbackSurface];
  if (!onRoad || fallbackSurface === 'bridge') {
    return baseCfg;
  }

  const samples = track.samples;
  if (samples.length < 2) return baseCfg;

  let lo = 0;
  let hi = samples.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (samples[mid].s < s) lo = mid + 1;
    else hi = mid;
  }

  const startIdx = Math.max(0, lo - 6);
  const endIdx = Math.min(samples.length - 2, lo + 2);
  for (let i = startIdx; i <= endIdx; i++) {
    const a = samples[i];
    const b = samples[i + 1];
    if (a.surface === b.surface) continue;
    if (a.surface === 'bridge' || b.surface === 'bridge') continue;
    const seamS = b.s;
    const endS = Math.min(track.totalLength, seamS + SURFACE_BLEND_SPAN_M);
    if (s >= seamS && s <= endS) {
      const alpha = evaluateSurfaceBlendAlpha(s, seamS, endS);
      const cfgA = RALLY_TUNING.surfaces[a.surface];
      const cfgB = RALLY_TUNING.surfaces[b.surface];
      return {
        lateralGrip: lerp(cfgA.lateralGrip, cfgB.lateralGrip, alpha),
        longitudinalGrip: lerp(cfgA.longitudinalGrip, cfgB.longitudinalGrip, alpha),
        brakeDecel: lerp(cfgA.brakeDecel, cfgB.brakeDecel, alpha),
        rollingDrag: lerp(cfgA.rollingDrag, cfgB.rollingDrag, alpha),
        driftThreshold: lerp(cfgA.driftThreshold, cfgB.driftThreshold, alpha),
      };
    }
  }

  return baseCfg;
}

export function createInitialCarState(track: TrackData, startS = 14.0): CarState {
  const clampedS = clamp(startS, 0, track.totalLength);
  const sample = getSampleAtS(track, clampedS);
  const yaw = yawFromTangent(sample.tangent.x, sample.tangent.z);

  return {
    x: sample.point.x,
    y: sample.point.y,
    z: sample.point.z,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw,
    angularVelocity: 0,
    steerAngle: 0,
    speed: 0,
    forwardSpeed: 0,
    lateralSpeed: 0,
    slipAngle: 0,
    rpm: 1150,
    gear: 1,
    throttle: 0,
    brake: 0,
    handbrake: 0,
    rearGripFactor: 1.0,
    grounded: true,
    suspensionOffset: 0,
    suspensionVel: 0,
    pitch: 0,
    roll: 0,
    wheelSpinAngle: 0,
    activeSegmentId: track.id,
    currentS: clampedS,
    surface: sample.surface,
    offRoadFactor: 0,
    nextCheckpointIndex: 0,
    safeSegmentId: track.id,
    safeS: clampedS,
    safeX: sample.point.x,
    safeY: sample.point.y,
    safeZ: sample.point.z,
    safeYaw: yaw,
    elapsedTime: 0,
    finished: false,
    recoverFlashTimer: 0,
    nitro: 0.5,
    nitroActive: false,
    nitroStage: 0,
  };
}

export function recoverCarToSafeRoad(car: CarState, track?: TrackData): void {
  const safeTrack = track && track.id === car.safeSegmentId
    ? track
    : getSegmentData(car.safeSegmentId);
  const safeSample = getSampleAtS(safeTrack, car.safeS);
  const yaw = yawFromTangent(safeSample.tangent.x, safeSample.tangent.z);

  car.activeSegmentId = safeTrack.id;
  car.x = safeSample.point.x;
  car.y = safeSample.point.y;
  car.z = safeSample.point.z;
  car.vx = 0;
  car.vy = 0;
  car.vz = 0;
  car.yaw = yaw;
  car.angularVelocity = 0;
  car.steerAngle = 0;
  car.speed = 0;
  car.forwardSpeed = 0;
  car.lateralSpeed = 0;
  car.slipAngle = 0;
  car.rearGripFactor = 1.0;
  car.grounded = true;
  car.suspensionOffset = 0;
  car.suspensionVel = 0;
  car.pitch = 0;
  car.roll = 0;
  car.currentS = safeSample.s;
  car.surface = safeSample.surface;
  car.offRoadFactor = 0;
  car.recoverFlashTimer = 0.65;
  car.nitroActive = false;
  car.nitroStage = 0;
}

export function stepCarPhysics(
  car: CarState,
  input: InputState,
  track: TrackData,
  dt: number,
  upgrade: UpgradeId | null,
  raceActive: boolean,
  freeRoam = false,
  botPace?: { accelMult: number; topSpeedMult: number; gripMult?: number },
  carPerf?: { accelMult?: number; topSpeedMult?: number; gripMult?: number },
  activeStageEventId: EventId | null = null
): {
  checkpointCrossed: number | null;
  stageFinished: boolean;
  wallImpactStrength: number;
  activeTrack: TrackData;
} {
  let checkpointCrossed: number | null = null;
  let stageFinished = false;
  let wallImpactStrength = 0;

  if (car.recoverFlashTimer > 0) {
    car.recoverFlashTimer = Math.max(0, car.recoverFlashTimer - dt);
  }

  // Upgrade & per-car performance modifiers
  const tireMod =
    upgrade === 'gravel_tires' ? RALLY_TUNING.upgrades.gravel_tires : null;
  const gearMod =
    upgrade === 'shorter_gearing' ? RALLY_TUNING.upgrades.shorter_gearing : null;

  const carAccelMult = carPerf?.accelMult ?? 1.0;
  const carTopSpeedMult = carPerf?.topSpeedMult ?? 1.0;
  const carGripMult = carPerf?.gripMult ?? 1.0;
  const nitroTier = car.nitroActive ? NITRO_TIERS[car.nitroStage] : NITRO_TIERS[0];

  const accelMult =
    (gearMod ? gearMod.accelMultiplier : 1.0) *
    carAccelMult *
    nitroTier.accelMult *
    (botPace ? botPace.accelMult : 1.0);
  const topSpeedMult =
    (gearMod ? gearMod.topSpeedMultiplier : 1.0) *
    carTopSpeedMult *
    nitroTier.speedMult *
    (botPace ? botPace.topSpeedMult : 1.0);
  const lateralUpgradeMult =
    (tireMod ? tireMod.lateralGripMultiplier : 1.0) *
    carGripMult *
    (botPace?.gripMult ?? 1.0);
  const brakeUpgradeMult =
    (tireMod ? tireMod.gravelBrakingMultiplier : 1.0) * (0.9 + 0.1 * carGripMult);

  // Sample track surface at car position using currentS hint so stacked terraces never cross-snap
  let activeTrack = freeRoam ? getSegmentData(car.activeSegmentId) : track;
  let trackHit: {
    sample: ReturnType<typeof getSampleAtS>;
    lateralOffset: number;
    distSq: number;
  };
  if (freeRoam) {
    const roamHit = sampleFreeRoamSegment(car.activeSegmentId, car.x, car.z, car.currentS);
    activeTrack = roamHit.track;
    car.activeSegmentId = roamHit.segmentId;
    trackHit = roamHit;
  } else {
    trackHit = sampleTrackAtWorld(activeTrack, car.x, car.z, car.currentS, 75);
  }

  const sample = trackHit.sample;
  car.currentS = sample.s;

  const halfRoad = sample.width * 0.5;
  const absLat = Math.abs(trackHit.lateralOffset);
  const onRoad = absLat <= halfRoad;
  const onShoulder = !onRoad && absLat <= halfRoad + RALLY_TUNING.shoulderWidthExtra;

  car.surface = onRoad ? sample.surface : sample.shoulderSurface;
  car.offRoadFactor = onRoad
    ? 0
    : clamp((absLat - halfRoad) / RALLY_TUNING.shoulderWidthExtra, 0, 1);

  const surfaceCfg = getBlendedSurfaceConfig(activeTrack, sample.s, onRoad, car.surface);

  // If race hasn't started (countdown), allow engine revving on throttle without moving
  if (!raceActive || car.finished) {
    const revTarget = input.throttle && !car.finished ? 4900 : 1200;
    car.rpm = lerp(car.rpm, revTarget, 1 - Math.exp(-8 * dt));
    car.throttle = input.throttle ? 1 : 0;
    car.brake = input.brake ? 1 : 0;
    return {
      checkpointCrossed: null,
      stageFinished: false,
      wallImpactStrength: 0,
      activeTrack,
    };
  }

  car.elapsedTime += dt;

  // Heading basis vectors (car local forward = -Z at yaw=0)
  const fwdX = -Math.sin(car.yaw);
  const fwdZ = -Math.cos(car.yaw);
  const rightX = Math.cos(car.yaw);
  const rightZ = -Math.sin(car.yaw);

  let forwardSpeed = car.vx * fwdX + car.vz * fwdZ;
  let lateralSpeed = car.vx * rightX + car.vz * rightZ;

  // Smooth progressive pedal ramp (supports both digital keys and analog controller triggers)
  const rawThrottle =
    input.throttleAmount !== undefined
      ? clamp(input.throttleAmount, 0, 1)
      : input.throttle
        ? 1
        : 0;
  const rawBrake =
    input.brakeAmount !== undefined
      ? clamp(input.brakeAmount, 0, 1)
      : input.brake
        ? 1
        : 0;
  const throttleTarget = car.nitroActive ? Math.max(rawThrottle, 0.92) : rawThrottle;
  const brakeTarget = rawBrake;
  const throttleRate =
    throttleTarget > car.throttle
      ? RALLY_TUNING.throttleRiseRate
      : RALLY_TUNING.throttleFallRate;
  const brakeRate =
    brakeTarget > car.brake
      ? RALLY_TUNING.brakeRiseRate
      : RALLY_TUNING.brakeFallRate;
  car.throttle = lerp(car.throttle, throttleTarget, 1 - Math.exp(-throttleRate * dt));
  car.brake = lerp(car.brake, brakeTarget, 1 - Math.exp(-brakeRate * dt));

  // Smooth steering ease-in / ease-out + gentle caster self-alignment during slides
  const digitalSteer = (input.left ? 1 : 0) - (input.right ? 1 : 0);
  const steerInput =
    input.steerAmount !== undefined && Math.abs(input.steerAmount) > 0.01
      ? clamp(input.steerAmount, -1, 1)
      : digitalSteer;
  const absFwd = Math.abs(forwardSpeed);
  const speedRatio = clamp(absFwd / RALLY_TUNING.steerSpeedRef, 0, 1);
  const maxSteer = lerp(
    RALLY_TUNING.steerMaxLowSpeed,
    RALLY_TUNING.steerMaxHighSpeed,
    Math.pow(speedRatio, 0.72)
  );
  const casterCorrection =
    absFwd > 4.0 && steerInput === 0
      ? clamp(-lateralSpeed * 0.032 * RALLY_TUNING.countersteerAssist, -0.18, 0.18)
      : 0;
  const targetSteer = clamp(steerInput * maxSteer + casterCorrection, -maxSteer, maxSteer);
  const steerRate =
    Math.abs(targetSteer) > Math.abs(car.steerAngle)
      ? RALLY_TUNING.steerEaseInRate
      : RALLY_TUNING.steerEaseOutRate;
  car.steerAngle = lerp(car.steerAngle, targetSteer, 1 - Math.exp(-steerRate * dt));

  // Handbrake drops rear grip immediately & recovers progressively on release
  car.handbrake = input.handbrake ? 1 : 0;
  if (input.handbrake) {
    car.rearGripFactor = Math.max(
      RALLY_TUNING.handbrakeRearGripMin,
      car.rearGripFactor - RALLY_TUNING.handbrakeDropRate * dt
    );
  } else {
    car.rearGripFactor = Math.min(
      1.0,
      car.rearGripFactor + RALLY_TUNING.handbrakeRecoveryRate * dt
    );
  }

  const maxFwd = RALLY_TUNING.maxForwardSpeed * topSpeedMult;
  let longAccel = 0;

  if (car.throttle > 0.01) {
    if (forwardSpeed < -0.5) {
      longAccel += RALLY_TUNING.brakeDecelBase * 1.12 * car.throttle;
    } else {
      const speedNorm = clamp(forwardSpeed / maxFwd, 0, 1);
      const torqueCurve = 1 - RALLY_TUNING.highSpeedPowerDrop * speedNorm * speedNorm;
      longAccel +=
        RALLY_TUNING.engineAccel *
        car.throttle *
        accelMult *
        torqueCurve *
        surfaceCfg.longitudinalGrip;
    }
  }

  if (car.brake > 0.01) {
    if (forwardSpeed > RALLY_TUNING.reverseEngageSpeedThreshold) {
      const brakeMult =
        car.surface === 'gravel' || car.surface === 'wet_pavement'
          ? brakeUpgradeMult
          : 1.0;
      longAccel -=
        RALLY_TUNING.brakeDecelBase * car.brake * surfaceCfg.brakeDecel * brakeMult;
    } else if (forwardSpeed > -RALLY_TUNING.maxReverseSpeed) {
      longAccel -= RALLY_TUNING.reverseAccel * car.brake * surfaceCfg.longitudinalGrip;
    }
  }

  // Rolling drag + aerodynamic resistance + uphill/downhill gravity slope effect
  const slopeGravity = -sample.slope * RALLY_TUNING.gravity * 0.44;
  const aeroDrag =
    (0.0052 / Math.max(0.45, topSpeedMult * topSpeedMult)) *
    forwardSpeed *
    Math.abs(forwardSpeed);
  const rollingSign = forwardSpeed > 0.05 ? 1 : forwardSpeed < -0.05 ? -1 : 0;
  const rollingDrag =
    rollingSign * RALLY_TUNING.coastDrag * surfaceCfg.rollingDrag;
  const handbrakeDrag =
    input.handbrake && absFwd > 0.5
      ? Math.sign(forwardSpeed) * RALLY_TUNING.handbrakeSpeedScrub
      : 0;

  const absSlip = Math.abs(lateralSpeed) / Math.max(2.0, absFwd);
  const slipScrub =
    Math.sign(forwardSpeed) * clamp(absSlip, 0, 1.2) * 1.9 * (1 - car.rearGripFactor * 0.45);

  forwardSpeed +=
    (longAccel + slopeGravity - aeroDrag - rollingDrag - handbrakeDrag - slipScrub) *
    dt;

  if (!input.throttle && !input.brake && Math.abs(forwardSpeed) < 0.22) {
    forwardSpeed = 0;
  }
  forwardSpeed = clamp(forwardSpeed, -RALLY_TUNING.maxReverseSpeed, maxFwd);

  // Yaw rotation with realistic weight transfer (trail-braking bites front; throttle widens exits)
  const steerDir = forwardSpeed >= -0.2 ? 1 : -1;
  const speedSteerAuthority = clamp(absFwd / 3.2, 0, 1);
  const gripSlipBonus = lerp(RALLY_TUNING.handbrakeYawBoost, 1.0, car.rearGripFactor);
  const trailBrakeBite = 1 + car.brake * 0.14 - car.throttle * 0.05;
  const targetYawRate =
    car.steerAngle *
    steerDir *
    speedSteerAuthority *
    gripSlipBonus *
    trailBrakeBite *
    3.55 *
    (0.84 + 0.16 * surfaceCfg.lateralGrip);

  car.angularVelocity = lerp(
    car.angularVelocity,
    targetYawRate,
    1 - Math.exp(-RALLY_TUNING.yawResponseRate * dt)
  );
  car.yaw += car.angularVelocity * dt;

  // Recompute basis after yaw step so momentum carries outward naturally
  const newFwdX = -Math.sin(car.yaw);
  const newFwdZ = -Math.cos(car.yaw);
  const newRightX = Math.cos(car.yaw);
  const newRightZ = -Math.sin(car.yaw);

  // Project old world velocity onto new heading to preserve outward momentum
  const worldVxOld = fwdX * forwardSpeed + rightX * lateralSpeed;
  const worldVzOld = fwdZ * forwardSpeed + rightZ * lateralSpeed;

  forwardSpeed = worldVxOld * newFwdX + worldVzOld * newFwdZ;
  lateralSpeed = worldVxOld * newRightX + worldVzOld * newRightZ;

  // Lateral tire grip with progressive slip saturation curve
  const upgradeGrip =
    car.surface === 'gravel' || car.surface === 'wet_pavement' || car.surface === 'mud'
      ? lateralUpgradeMult
      : 0.94 + 0.06 * carGripMult * (botPace?.gripMult ?? 1.0);

  const speedOverLimit = clamp((absFwd - 16.0) / 17.0, 0, 1);
  const speedGripFalloff =
    1 - speedOverLimit * RALLY_TUNING.highSlipSlideCarry * (1.18 - surfaceCfg.lateralGrip * 0.5);
  const tractionSlipPenalty = 1 - clamp((absSlip - surfaceCfg.driftThreshold) * 0.35, 0, 0.35);
  const effectiveLateralGrip =
    RALLY_TUNING.baseLateralDamping *
    surfaceCfg.lateralGrip *
    upgradeGrip *
    car.rearGripFactor *
    tractionSlipPenalty *
    clamp(speedGripFalloff, 0.42, 1.32);

  lateralSpeed *= Math.exp(-effectiveLateralGrip * dt);

  car.vx = newFwdX * forwardSpeed + newRightX * lateralSpeed;
  car.vz = newFwdZ * forwardSpeed + newRightZ * lateralSpeed;

  // Integrate XZ position
  car.x += car.vx * dt;
  car.z += car.vz * dt;

  // Re-sample track after movement for road boundary / uphill bank / retaining wall collision
  let postHit: {
    sample: ReturnType<typeof getSampleAtS>;
    lateralOffset: number;
    distSq: number;
  };
  if (freeRoam) {
    const roamPost = sampleFreeRoamSegment(
      car.activeSegmentId,
      car.x,
      car.z,
      car.currentS
    );
    activeTrack = roamPost.track;
    car.activeSegmentId = roamPost.segmentId;
    postHit = roamPost;
  } else {
    postHit = sampleTrackAtWorld(activeTrack, car.x, car.z, car.currentS, 75);
  }

  const postSample = postHit.sample;
  car.currentS = postSample.s;

  const maxCorridorOffset = postSample.width * 0.5 + RALLY_TUNING.roadEdgeMargin;
  if (Math.abs(postHit.lateralOffset) > maxCorridorOffset) {
    const sign = Math.sign(postHit.lateralOffset);
    const excess = Math.abs(postHit.lateralOffset) - maxCorridorOffset;
    car.x -= postSample.right.x * sign * excess;
    car.z -= postSample.right.z * sign * excess;

    const vDotRight = car.vx * postSample.right.x + car.vz * postSample.right.z;
    if (vDotRight * sign > 0) {
      wallImpactStrength = clamp(Math.abs(vDotRight) / 14.0, 0, 1);
      car.vx -=
        postSample.right.x *
        vDotRight *
        (1 + RALLY_TUNING.wallBounceRestitution);
      car.vz -=
        postSample.right.z *
        vDotRight *
        (1 + RALLY_TUNING.wallBounceRestitution);
      car.vx *= RALLY_TUNING.wallSpeedScrub;
      car.vz *= RALLY_TUNING.wallSpeedScrub;
    }
  }

  // Solid roadside bollards, utility poles, street lamps, gate pillars, gantry legs & finish towers
  const obsHit = resolveStaticObstacleCollisions(car, activeStageEventId);
  if (obsHit.impactStrength > 0) {
    wallImpactStrength = Math.max(wallImpactStrength, obsHit.impactStrength);
    const obsPost = freeRoam
      ? sampleFreeRoamSegment(car.activeSegmentId, car.x, car.z, car.currentS)
      : sampleTrackAtWorld(activeTrack, car.x, car.z, car.currentS, 45);
    const obsSample = obsPost.sample;
    car.currentS = obsSample.s;
    const obsMaxOffset = obsSample.width * 0.5 + RALLY_TUNING.roadEdgeMargin;
    if (Math.abs(obsPost.lateralOffset) > obsMaxOffset) {
      const sgn = Math.sign(obsPost.lateralOffset);
      const exc = Math.abs(obsPost.lateralOffset) - obsMaxOffset;
      car.x -= obsSample.right.x * sgn * exc;
      car.z -= obsSample.right.z * sgn * exc;
    }
    postHit = obsPost;
  }

  const finalPostSample = postHit.sample;

  // Recompute forward/lateral speed & slip angle
  car.forwardSpeed = car.vx * newFwdX + car.vz * newFwdZ;
  car.lateralSpeed = car.vx * newRightX + car.vz * newRightZ;
  car.speed = Math.hypot(car.vx, car.vz);
  car.slipAngle =
    car.speed > 1.0 ? Math.atan2(car.lateralSpeed, Math.abs(car.forwardSpeed) + 0.5) : 0;

  // Vertical terrain contact & crest suspension compression (samples front/rear axle chord so tires stay above road)
  const frontSamp = getSampleAtS(
    activeTrack,
    clamp(finalPostSample.s + 1.35, 0, activeTrack.totalLength)
  );
  const rearSamp = getSampleAtS(
    activeTrack,
    clamp(finalPostSample.s - 1.35, 0, activeTrack.totalLength)
  );
  const centerGroundY = getRoadSurfaceY(finalPostSample, postHit.lateralOffset);
  const axleMidY =
    (getRoadSurfaceY(frontSamp, postHit.lateralOffset) +
      getRoadSurfaceY(rearSamp, postHit.lateralOffset)) *
    0.5;
  const roadGroundY = Math.max(centerGroundY, axleMidY);

  if (car.y > roadGroundY + 0.08 || (car.vy > 1.35 && car.speed > 13)) {
    car.vy -= RALLY_TUNING.gravity * dt;
    car.y += car.vy * dt;
    if (car.y <= roadGroundY) {
      const impactVy = Math.abs(car.vy);
      car.y = roadGroundY;
      car.vy = 0;
      car.grounded = true;
      car.suspensionVel += Math.min(1.8, impactVy * 0.22);
    } else {
      car.grounded = false;
    }
  } else {
    const prevY = car.y;
    const targetY = roadGroundY;
    const rawImpliedVy = (targetY - prevY) / dt;
    // Clamp grounded vertical velocity gently so tiny spline/elevation transitions never launch the car
    const smoothVy = clamp(rawImpliedVy, -2.5, 1.3);
    if (prevY - targetY > 0.5 && car.speed > 17) {
      car.grounded = false;
      car.vy = Math.max(-2.0, rawImpliedVy * 0.25);
    } else {
      const deltaY = targetY - prevY;
      // Gently follow sudden small steps instead of snapping vertically
      car.y = Math.abs(deltaY) > 0.35 ? prevY + Math.sign(deltaY) * 0.35 : targetY;
      car.vy = lerp(car.vy, smoothVy, 0.35);
      car.grounded = true;
    }
  }

  // Suspension spring-damper clamped >= -0.005 so compressed wheels never sink beneath the road surface
  const suspForce =
    -RALLY_TUNING.suspensionStiffness * car.suspensionOffset -
    RALLY_TUNING.suspensionDamping * car.suspensionVel;
  car.suspensionVel += suspForce * dt;
  car.suspensionOffset = clamp(car.suspensionOffset + car.suspensionVel * dt, -0.005, 0.16);

  // Body roll & pitch (aligns naturally with road slope + weight transfer)
  const targetRoll = clamp(
    -car.lateralSpeed * car.speed * 0.0021 - car.angularVelocity * 0.028,
    -RALLY_TUNING.maxRollRad,
    RALLY_TUNING.maxRollRad
  );
  const roadSlopePitch = Math.atan(finalPostSample.slope);
  const weightTransferPitch =
    car.brake * RALLY_TUNING.pitchBrakeSensitivity -
    car.throttle * RALLY_TUNING.pitchAccelSensitivity;
  const targetPitch = clamp(
    roadSlopePitch + weightTransferPitch,
    -0.32,
    0.32
  );
  car.roll = lerp(car.roll, targetRoll, 1 - Math.exp(-8.5 * dt));
  car.pitch = lerp(car.pitch, targetPitch, 1 - Math.exp(-9.0 * dt));

  // Wheel spin & simulated 5-speed gearbox RPM
  car.wheelSpinAngle += (car.forwardSpeed / 0.34) * dt;
  const absSpd = Math.abs(car.forwardSpeed);
  const gearScale = clamp(carTopSpeedMult, 0.7, 1.38);
  const gearThresholds = [0, 9.5, 16.5, 23.5, 30.5, 39.5];
  let gear = 1;
  for (let g = 1; g <= 5; g++) {
    if (absSpd >= gearThresholds[g - 1] * gearScale) gear = g;
  }
  car.gear = gear;
  const gLow = gearThresholds[gear - 1] * gearScale * 0.75;
  const gHigh = gearThresholds[gear] * gearScale;
  const gearFrac = clamp((absSpd - gLow) / Math.max(4, gHigh - gLow), 0.1, 1);
  const targetRpm = 1450 + gearFrac * 5450 + car.throttle * 450;
  car.rpm = lerp(car.rpm, clamp(targetRpm, 1100, 7200), 1 - Math.exp(-11 * dt));

  // Safe road recovery anchor
  if (
    car.grounded &&
    onRoad &&
    Math.abs(car.slipAngle) < 0.65 &&
    (car.safeSegmentId !== activeTrack.id || Math.abs(finalPostSample.s - car.safeS) < 55)
  ) {
    car.safeSegmentId = activeTrack.id;
    car.safeS = finalPostSample.s;
    car.safeX = finalPostSample.point.x;
    car.safeY = finalPostSample.point.y;
    car.safeZ = finalPostSample.point.z;
    car.safeYaw = yawFromTangent(finalPostSample.tangent.x, finalPostSample.tangent.z);
  }

  // Ordered checkpoint gate verification (timed runs only)
  if (!freeRoam && car.nextCheckpointIndex < activeTrack.checkpoints.length) {
    const nextCp = activeTrack.checkpoints[car.nextCheckpointIndex];
    if (
      finalPostSample.s >= nextCp.s &&
      Math.abs(finalPostSample.s - nextCp.s) < 60 &&
      (onRoad || onShoulder)
    ) {
      checkpointCrossed = nextCp.index;
      car.nextCheckpointIndex++;
      if (car.nextCheckpointIndex >= activeTrack.checkpoints.length) {
        car.finished = true;
        stageFinished = true;
      }
    }
  }

  return { checkpointCrossed, stageFinished, wallImpactStrength, activeTrack };
}
