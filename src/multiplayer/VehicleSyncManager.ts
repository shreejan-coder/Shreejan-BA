import type { PlayerRaceStatus } from '../game/multiplayerTypes';
import type { CarState } from '../game/types';
import { MP_TICK_HZ, type VehicleStatePacket } from './types';

export interface LocalTelemetryInput {
  car: CarState;
  headlightsOn: boolean;
  driftScore: number;
  drifting: boolean;
  raceStatus: PlayerRaceStatus;
  finishTimeSec: number | null;
  wasRecovery?: boolean;
}

export class VehicleSyncManager {
  private seq = 0;
  private accumulatorSec = 0;
  private readonly emitIntervalSec = 1 / MP_TICK_HZ;
  private pendingRecovery = false;

  public reset(): void {
    this.seq = 0;
    this.accumulatorSec = 0;
    this.pendingRecovery = false;
  }

  public markRecovery(): void {
    this.pendingRecovery = true;
  }

  public stepAndBuildPacket(
    dtSec: number,
    input: LocalTelemetryInput,
    forceImmediate = false
  ): Omit<VehicleStatePacket, 'playerId' | 'serverTimeMs'> | null {
    if (input.wasRecovery) {
      this.pendingRecovery = true;
    }

    this.accumulatorSec += dtSec;
    if (!forceImmediate && !this.pendingRecovery && this.accumulatorSec < this.emitIntervalSec) {
      return null;
    }
    this.accumulatorSec = 0;
    this.seq += 1;

    const { car } = input;
    const wasRecovery = this.pendingRecovery;
    this.pendingRecovery = false;

    return {
      seq: this.seq,
      clientTimeMs: Date.now(),
      x: Number(car.x.toFixed(3)),
      y: Number(car.y.toFixed(3)),
      z: Number(car.z.toFixed(3)),
      vx: Number(car.vx.toFixed(3)),
      vy: Number(car.vy.toFixed(3)),
      vz: Number(car.vz.toFixed(3)),
      yaw: Number(car.yaw.toFixed(4)),
      pitch: Number(car.pitch.toFixed(4)),
      roll: Number(car.roll.toFixed(4)),
      steerAngle: Number(car.steerAngle.toFixed(4)),
      speed: Number(car.speed.toFixed(3)),
      wheelSpin: Number(car.wheelSpinAngle.toFixed(3)),
      gear: car.gear,
      rpm: Math.round(car.rpm),
      drifting: input.drifting,
      driftScore: Math.round(input.driftScore),
      braking: car.brake > 0.1 || car.handbrake > 0.1,
      reversing: car.forwardSpeed < -0.5,
      headlightsOn: input.headlightsOn,
      nitroActive: car.nitroActive,
      nitroStage: car.nitroStage,
      segmentId: car.activeSegmentId,
      currentS: Number(car.currentS.toFixed(2)),
      checkpointIndex: car.nextCheckpointIndex,
      finished: car.finished,
      finishTimeSec: input.finishTimeSec,
      raceStatus: input.raceStatus,
      wasRecovery,
    };
  }
}
