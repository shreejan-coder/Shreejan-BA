import { GLB_CAR_SPEC_BY_ID } from '../src/game/glbCarCatalog';
import { NITRO_TIERS } from '../src/game/nitro';
import { RALLY_TUNING } from '../src/game/tuning';
import type { GlbCarId } from '../src/game/types';
import type { VehicleStatePacket } from '../src/multiplayer/types';

export interface ValidationTrackRecord {
  lastAcceptedState: VehicleStatePacket;
  lastServerAtMs: number;
  lastSeq: number;
  violations: number;
}

export interface ValidationOutcome {
  accepted: boolean;
  reason?: string;
  sanitizedState?: VehicleStatePacket;
}

/**
 * Server-side sanity & anti-cheat validator for incoming vehicle packets.
 * Allows genuine nitro boosts, steep downhill momentum, and legitimate road recovery snaps,
 * while clamping/rejecting impossible teleport hacks and excessive speed tampering.
 */
export class PhysicsValidator {
  private records = new Map<string, ValidationTrackRecord>();

  public seedPlayer(playerId: string, initialState: VehicleStatePacket, nowMs: number): void {
    this.records.set(playerId, {
      lastAcceptedState: initialState,
      lastServerAtMs: nowMs,
      lastSeq: initialState.seq,
      violations: 0,
    });
  }

  public clearPlayer(playerId: string): void {
    this.records.delete(playerId);
  }

  public clearRoom(playerIds: readonly string[]): void {
    for (const id of playerIds) {
      this.records.delete(id);
    }
  }

  public validatePacket(
    packet: VehicleStatePacket,
    carId: GlbCarId,
    serverNowMs: number
  ): ValidationOutcome {
    const spec = GLB_CAR_SPEC_BY_ID[carId];
    const baseTopSpeed = RALLY_TUNING.maxForwardSpeed * (spec?.performance.topSpeedMult ?? 1);
    const nitroHeadroom = NITRO_TIERS[3].speedMult;
    // Downhill slopes + drift boost headroom (28% margin above theoretical max nitro top speed)
    const maxAllowedSpeed = Math.max(46, baseTopSpeed * nitroHeadroom * 1.28);

    if (packet.speed > maxAllowedSpeed * 1.25) {
      return {
        accepted: false,
        reason: `Speed ${packet.speed.toFixed(1)} m/s exceeds vehicle physical limit`,
      };
    }

    const horizVel = Math.hypot(packet.vx, packet.vz);
    if (horizVel > maxAllowedSpeed * 1.3) {
      return {
        accepted: false,
        reason: 'Velocity magnitude exceeds vehicle limit',
      };
    }

    const rec = this.records.get(packet.playerId);
    if (!rec) {
      const clamped: VehicleStatePacket = {
        ...packet,
        speed: Math.min(packet.speed, maxAllowedSpeed),
        serverTimeMs: serverNowMs,
      };
      this.records.set(packet.playerId, {
        lastAcceptedState: clamped,
        lastServerAtMs: serverNowMs,
        lastSeq: packet.seq,
        violations: 0,
      });
      return { accepted: true, sanitizedState: clamped };
    }

    // Reject out-of-order / replayed stale sequence numbers
    if (packet.seq <= rec.lastSeq) {
      return { accepted: false, reason: 'Stale sequence number' };
    }

    const dtSec = Math.max(0.016, (serverNowMs - rec.lastServerAtMs) / 1000);
    const dist = Math.hypot(
      packet.x - rec.lastAcceptedState.x,
      packet.z - rec.lastAcceptedState.z
    );

    // Legitimate recovery ('R' reset to safe road point) is permitted up to reasonable range
    const recoveryAllowed = Boolean(packet.wasRecovery) && dist <= 180 && packet.speed <= 22;
    const maxPlausibleDist = maxAllowedSpeed * dtSec + 18;

    if (!recoveryAllowed && dist > maxPlausibleDist) {
      rec.violations += 1;
      return {
        accepted: false,
        reason: `Implausible displacement (${dist.toFixed(1)}m in ${dtSec.toFixed(2)}s)`,
      };
    }

    const sanitized: VehicleStatePacket = {
      ...packet,
      speed: Math.min(packet.speed, maxAllowedSpeed),
      serverTimeMs: serverNowMs,
    };

    rec.lastAcceptedState = sanitized;
    rec.lastServerAtMs = serverNowMs;
    rec.lastSeq = packet.seq;
    rec.violations = Math.max(0, rec.violations - 1);

    return { accepted: true, sanitizedState: sanitized };
  }
}
