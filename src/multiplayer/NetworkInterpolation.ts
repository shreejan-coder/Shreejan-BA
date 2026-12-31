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

const DEFAULT_INTERPOLATION_BACKOFF_MS = 135;
const MIN_INTERPOLATION_BACKOFF_MS = 115;
const MAX_INTERPOLATION_BACKOFF_MS = 260;
const MAX_EXTRAPOLATE_SEC = 0.22;
const TELEPORT_SNAP_DIST = 28;
const MAX_BUFFER_SIZE = 20;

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
 * Time-buffered entity interpolation buffer for smooth remote vehicles across
 * uneven network arrival cadence, jitter, and brief packet stalls.
 */
export class NetworkInterpolationBuffer {
  private buffers = new Map<string, VehicleStatePacket[]>();
  private adaptiveBackoffMs = new Map<string, number>();
  private jitterMs = new Map<string, number>();
  private clockOffsetMs = 0;

  public updateClockOffset(serverNowMs: number, clientNowMs = Date.now()): void {
    const sample = serverNowMs - clientNowMs;
    if (this.clockOffsetMs === 0) {
      this.clockOffsetMs = sample;
    } else {
      this.clockOffsetMs = this.clockOffsetMs * 0.85 + sample * 0.15;
    }
  }

  public getClockOffsetMs(): number {
    return this.clockOffsetMs;
  }

  public getBackoffMs(playerId: string): number {
    return this.adaptiveBackoffMs.get(playerId) ?? DEFAULT_INTERPOLATION_BACKOFF_MS;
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

    // Track observed inter-packet spacing so interpolation delay always covers jitter
    if (last && !packet.wasRecovery) {
      const gapMs = packet.serverTimeMs - last.serverTimeMs;
      if (gapMs > 15 && gapMs < 400) {
        const prev = this.adaptiveBackoffMs.get(packet.playerId) ?? DEFAULT_INTERPOLATION_BACKOFF_MS;
        const target = Math.max(
          MIN_INTERPOLATION_BACKOFF_MS,
          Math.min(MAX_INTERPOLATION_BACKOFF_MS, gapMs * 1.45)
        );
        this.adaptiveBackoffMs.set(packet.playerId, prev * 0.85 + target * 0.15);
        const expectedGapMs = 95;
        const jitterSample = Math.abs(gapMs - expectedGapMs);
        const prevJitter = this.jitterMs.get(packet.playerId) ?? 0;
        this.jitterMs.set(packet.playerId, prevJitter * 0.82 + jitterSample * 0.18);
      }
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
    this.adaptiveBackoffMs.delete(playerId);
    this.jitterMs.delete(playerId);
  }

  public clear(): void {
    this.buffers.clear();
    this.adaptiveBackoffMs.clear();
    this.jitterMs.clear();
  }

  public getDiagnostics(): {
    trackedPlayers: number;
    avgBackoffMs: number;
    avgJitterMs: number;
  } {
    const trackedPlayers = this.buffers.size;
    if (trackedPlayers === 0) {
      return { trackedPlayers: 0, avgBackoffMs: DEFAULT_INTERPOLATION_BACKOFF_MS, avgJitterMs: 0 };
    }
    let backoffSum = 0;
    let jitterSum = 0;
    for (const pid of this.buffers.keys()) {
      backoffSum += this.adaptiveBackoffMs.get(pid) ?? DEFAULT_INTERPOLATION_BACKOFF_MS;
      jitterSum += this.jitterMs.get(pid) ?? 0;
    }
    return {
      trackedPlayers,
      avgBackoffMs: Math.round(backoffSum / trackedPlayers),
      avgJitterMs: Math.round(jitterSum / trackedPlayers),
    };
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
      const dampedLead = leadSec * Math.exp(-2.2 * leadSec);
      return {
        ...packetToSample(only),
        x: only.x + only.vx * dampedLead,
        z: only.z + only.vz * dampedLead,
      };
    }

    const backoffMs = this.getBackoffMs(playerId);
    const renderTimeMs = clientNowMs + this.clockOffsetMs - backoffMs;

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

    // Newer than newest frame -> softly damped velocity extrapolation up to 220ms
    const latest = list[list.length - 1];
    const extraSec = Math.max(
      0,
      Math.min(MAX_EXTRAPOLATE_SEC, (renderTimeMs - latest.serverTimeMs) / 1000)
    );
    const damped = extraSec * Math.exp(-2.8 * extraSec);
    return {
      ...packetToSample(latest),
      x: latest.x + latest.vx * damped,
      y: latest.y + latest.vy * damped * 0.4,
      z: latest.z + latest.vz * damped,
    };
  }
}
