import type { NitroStage } from '../game/types';
import type { VehicleStatePacket } from './types';

export interface InterpolatedVehicleSample {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  pitch: number;
  roll: number;
  steerAngle: number;
  speed: number;
  braking: boolean;
  reversing: boolean;
  headlightsOn: boolean;
  nitroActive: boolean;
  nitroStage: NitroStage;
  drifting: boolean;
  currentS: number;
}

const INTERPOLATION_BACKOFF_MS = 85;
const MAX_EXTRAPOLATE_SEC = 0.15;
const TELEPORT_SNAP_DIST = 28;
const MAX_BUFFER_SIZE = 16;

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function lerpShortestAngleRad(a: number, b: number, t: number): number {
  let diff = b - a;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

function packetToSample(p: VehicleStatePacket): InterpolatedVehicleSample {
  return {
    x: p.x,
    y: p.y,
    z: p.z,
    vx: p.vx,
    vy: p.vy,
    vz: p.vz,
    yaw: p.yaw,
    pitch: p.pitch,
    roll: p.roll,
    steerAngle: p.steerAngle,
    speed: p.speed,
    braking: p.braking,
    reversing: p.reversing,
    headlightsOn: p.headlightsOn,
    nitroActive: p.nitroActive,
    nitroStage: p.nitroStage,
    drifting: p.drifting,
    currentS: p.currentS,
  };
}

/**
 * Time-buffered entity interpolation buffer for smooth remote vehicles across jitter/packet loss.
 */
export class NetworkInterpolationBuffer {
  private buffers = new Map<string, VehicleStatePacket[]>();
  private clockOffsetMs = 0;

  public updateClockOffset(serverNowMs: number, clientNowMs = Date.now()): void {
    const sample = serverNowMs - clientNowMs;
    if (this.clockOffsetMs === 0) {
      this.clockOffsetMs = sample;
    } else {
      this.clockOffsetMs = this.clockOffsetMs * 0.8 + sample * 0.2;
    }
  }

  public getClockOffsetMs(): number {
    return this.clockOffsetMs;
  }

  public pushSnapshot(packet: VehicleStatePacket): void {
    let list = this.buffers.get(packet.playerId);
    if (!list) {
      list = [];
      this.buffers.set(packet.playerId, list);
    }

    const last = list[list.length - 1];
    if (last && packet.serverTimeMs < last.serverTimeMs && packet.seq <= last.seq) {
      return;
    }

    // Road recovery or large teleport resets interpolation history so we snap cleanly
    if (
      last &&
      (packet.wasRecovery ||
        Math.hypot(packet.x - last.x, packet.z - last.z) > TELEPORT_SNAP_DIST)
    ) {
      list.length = 0;
    }

    list.push(packet);
    if (list.length > MAX_BUFFER_SIZE) {
      list.splice(0, list.length - MAX_BUFFER_SIZE);
    }
  }

  public removePlayer(playerId: string): void {
    this.buffers.delete(playerId);
  }

  public clear(): void {
    this.buffers.clear();
  }

  public getLatestPacket(playerId: string): VehicleStatePacket | null {
    const list = this.buffers.get(playerId);
    if (!list || list.length === 0) return null;
    return list[list.length - 1];
  }

  public sample(
    playerId: string,
    clientNowMs = Date.now()
  ): InterpolatedVehicleSample | null {
    const list = this.buffers.get(playerId);
    if (!list || list.length === 0) return null;

    if (list.length === 1) {
      const only = list[0];
      const estServerNow = clientNowMs + this.clockOffsetMs;
      const leadSec = Math.max(
        0,
        Math.min(MAX_EXTRAPOLATE_SEC, (estServerNow - only.serverTimeMs) / 1000)
      );
      return {
        ...packetToSample(only),
        x: only.x + only.vx * leadSec,
        z: only.z + only.vz * leadSec,
      };
    }

    const renderTimeMs = clientNowMs + this.clockOffsetMs - INTERPOLATION_BACKOFF_MS;

    // Older than oldest buffered frame
    if (renderTimeMs <= list[0].serverTimeMs) {
      return packetToSample(list[0]);
    }

    // Find bracketing pair
    for (let i = 0; i < list.length - 1; i++) {
      const a = list[i];
      const b = list[i + 1];
      if (renderTimeMs >= a.serverTimeMs && renderTimeMs <= b.serverTimeMs) {
        const span = Math.max(1, b.serverTimeMs - a.serverTimeMs);
        const t = Math.max(0, Math.min(1, (renderTimeMs - a.serverTimeMs) / span));
        return {
          x: lerp(a.x, b.x, t),
          y: lerp(a.y, b.y, t),
          z: lerp(a.z, b.z, t),
          vx: lerp(a.vx, b.vx, t),
          vy: lerp(a.vy, b.vy, t),
          vz: lerp(a.vz, b.vz, t),
          yaw: lerpShortestAngleRad(a.yaw, b.yaw, t),
          pitch: lerp(a.pitch, b.pitch, t),
          roll: lerp(a.roll, b.roll, t),
          steerAngle: lerp(a.steerAngle, b.steerAngle, t),
          speed: lerp(a.speed, b.speed, t),
          braking: t >= 0.5 ? b.braking : a.braking,
          reversing: t >= 0.5 ? b.reversing : a.reversing,
          headlightsOn: b.headlightsOn,
          nitroActive: b.nitroActive,
          nitroStage: b.nitroStage,
          drifting: b.drifting,
          currentS: lerp(a.currentS, b.currentS, t),
        };
      }
    }

    // Newer than newest frame -> bounded velocity dead reckoning up to 150ms
    const latest = list[list.length - 1];
    const extraSec = Math.max(
      0,
      Math.min(MAX_EXTRAPOLATE_SEC, (renderTimeMs - latest.serverTimeMs) / 1000)
    );
    return {
      ...packetToSample(latest),
      x: latest.x + latest.vx * extraSec,
      y: latest.y + latest.vy * extraSec * 0.4,
      z: latest.z + latest.vz * extraSec,
    };
  }
}
