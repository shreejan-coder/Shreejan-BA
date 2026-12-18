import crypto from 'node:crypto';
import {
  sanitizeCustomization,
  sanitizeDisplayName,
} from '../src/multiplayer/protocol';
import type { VehicleCustomization } from '../src/multiplayer/types';

export interface ConnectedSession {
  playerId: string;
  sessionToken: string;
  socketId: string;
  displayName: string;
  firebaseUid: string | null;
  roomCode: string | null;
  pingMs: number;
  customization: VehicleCustomization;
  lastStateAtMs: number;
  packetWindowStartMs: number;
  packetsInWindow: number;
  controlEventWindowStartMs: number;
  controlEventsInWindow: number;
}

export class PlayerManager {
  private sessionsByPlayerId = new Map<string, ConnectedSession>();
  private playerIdBySocketId = new Map<string, string>();
  private disconnectTimers = new Map<string, ReturnType<typeof setTimeout>>();

  public identify(params: {
    socketId: string;
    requestedPlayerId?: string;
    requestedToken?: string;
    displayName: string;
    firebaseUid?: string | null;
  }): { session: ConnectedSession; reconnected: boolean } {
    const cleanName = sanitizeDisplayName(
      params.displayName,
      `Driver_${Math.floor(100 + Math.random() * 899)}`
    );

    if (params.requestedPlayerId && params.requestedToken) {
      const existing = this.sessionsByPlayerId.get(params.requestedPlayerId);
      if (existing && this.tokensMatch(existing.sessionToken, params.requestedToken)) {
        const pendingTimer = this.disconnectTimers.get(existing.playerId);
        if (pendingTimer) {
          clearTimeout(pendingTimer);
          this.disconnectTimers.delete(existing.playerId);
        }
        if (existing.socketId && existing.socketId !== params.socketId) {
          this.playerIdBySocketId.delete(existing.socketId);
        }
        existing.socketId = params.socketId;
        existing.displayName = cleanName;
        if (params.firebaseUid !== undefined) {
          existing.firebaseUid = params.firebaseUid ?? null;
        }
        this.playerIdBySocketId.set(params.socketId, existing.playerId);
        return { session: existing, reconnected: true };
      }
    }

    const playerId = `plr_${crypto.randomBytes(8).toString('hex')}`;
    const sessionToken = crypto.randomBytes(24).toString('hex');
    const session: ConnectedSession = {
      playerId,
      sessionToken,
      socketId: params.socketId,
      displayName: cleanName,
      firebaseUid: params.firebaseUid ?? null,
      roomCode: null,
      pingMs: 0,
      customization: sanitizeCustomization(null, 0),
      lastStateAtMs: 0,
      packetWindowStartMs: 0,
      packetsInWindow: 0,
      controlEventWindowStartMs: 0,
      controlEventsInWindow: 0,
    };
    this.sessionsByPlayerId.set(playerId, session);
    this.playerIdBySocketId.set(params.socketId, playerId);
    return { session, reconnected: false };
  }

  private tokensMatch(a: string, b: string): boolean {
    const ab = Buffer.from(a, 'utf8');
    const bb = Buffer.from(b, 'utf8');
    if (ab.length !== bb.length) return false;
    return crypto.timingSafeEqual(ab, bb);
  }

  public getBySocketId(socketId: string): ConnectedSession | null {
    const id = this.playerIdBySocketId.get(socketId);
    if (!id) return null;
    return this.sessionsByPlayerId.get(id) ?? null;
  }

  public getByPlayerId(playerId: string): ConnectedSession | null {
    return this.sessionsByPlayerId.get(playerId) ?? null;
  }

  public countConnected(): number {
    return this.playerIdBySocketId.size;
  }

  public allowTelemetryPacket(session: ConnectedSession, nowMs: number): boolean {
    // Allow up to 45 telemetry packets/sec (nominal 25Hz + small burst margin)
    if (nowMs - session.packetWindowStartMs >= 1000) {
      session.packetWindowStartMs = nowMs;
      session.packetsInWindow = 0;
    }
    session.packetsInWindow += 1;
    session.lastStateAtMs = nowMs;
    return session.packetsInWindow <= 45;
  }

  public allowControlEvent(session: ConnectedSession, nowMs: number): boolean {
    // Allow up to 24 control/horn/lobby actions per 2 seconds
    if (nowMs - session.controlEventWindowStartMs >= 2000) {
      session.controlEventWindowStartMs = nowMs;
      session.controlEventsInWindow = 0;
    }
    session.controlEventsInWindow += 1;
    return session.controlEventsInWindow <= 24;
  }

  public markSocketDisconnected(
    socketId: string,
    graceMs: number,
    onGraceExpired: (session: ConnectedSession) => void
  ): ConnectedSession | null {
    const session = this.getBySocketId(socketId);
    if (!session) return null;
    this.playerIdBySocketId.delete(socketId);
    // Only run disconnect timer if this socket is still the session's active socket
    if (session.socketId !== socketId) return null;

    const prevTimer = this.disconnectTimers.get(session.playerId);
    if (prevTimer) clearTimeout(prevTimer);

    const timer = setTimeout(() => {
      this.disconnectTimers.delete(session.playerId);
      const latest = this.sessionsByPlayerId.get(session.playerId);
      if (latest && !this.playerIdBySocketId.has(latest.socketId)) {
        onGraceExpired(latest);
        if (!latest.roomCode) {
          this.sessionsByPlayerId.delete(latest.playerId);
        }
      }
    }, graceMs);

    this.disconnectTimers.set(session.playerId, timer);
    return session;
  }

  public removeSession(playerId: string): void {
    const existing = this.sessionsByPlayerId.get(playerId);
    if (existing) {
      this.playerIdBySocketId.delete(existing.socketId);
    }
    const timer = this.disconnectTimers.get(playerId);
    if (timer) {
      clearTimeout(timer);
      this.disconnectTimers.delete(playerId);
    }
    this.sessionsByPlayerId.delete(playerId);
  }

  public clearAllTimers(): void {
    for (const timer of this.disconnectTimers.values()) {
      clearTimeout(timer);
    }
    this.disconnectTimers.clear();
  }
}
