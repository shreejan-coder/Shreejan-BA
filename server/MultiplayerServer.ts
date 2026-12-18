import type { Server as HttpServer } from 'node:http';
import { Server, type Socket } from 'socket.io';
import {
  parseVehicleStatePacket,
  sanitizeDisplayName,
} from '../src/multiplayer/protocol';
import {
  MP_RECONNECT_GRACE_MS,
  MP_SPAWN_PROTECTION_MS,
  MP_TICK_HZ,
  PROTOCOL_VERSION,
  type ClientToServerEvents,
  type PlayerSpawnPoint,
  type ServerToClientEvents,
} from '../src/multiplayer/types';
import { verifyFirebaseIdToken } from './firebaseTokenVerifier';
import { PlayerManager } from './PlayerManager';
import { RoomManager, type ManagedRoom } from './RoomManager';

export interface MultiplayerServerOptions {
  allowedOrigins?: string[];
  reconnectGraceMs?: number;
  firebaseProjectId?: string;
}

export class MultiplayerServer {
  public readonly io: Server<ClientToServerEvents, ServerToClientEvents>;
  public readonly roomManager = new RoomManager();
  public readonly playerManager = new PlayerManager();
  private readonly reconnectGraceMs: number;
  private readonly firebaseProjectId: string;
  private tickInterval: ReturnType<typeof setInterval>;

  constructor(httpServer: HttpServer, options: MultiplayerServerOptions = {}) {
    this.reconnectGraceMs = options.reconnectGraceMs ?? MP_RECONNECT_GRACE_MS;
    this.firebaseProjectId =
      options.firebaseProjectId ?? process.env.FIREBASE_PROJECT_ID ?? 'drift-race-nepal';
    const allowedOrigins = options.allowedOrigins ?? [];

    this.io = new Server<ClientToServerEvents, ServerToClientEvents>(httpServer, {
      path: '/socket.io',
      cors: {
        origin: (origin, callback) => {
          if (!origin || allowedOrigins.length === 0 || allowedOrigins.includes('*')) {
            callback(null, true);
            return;
          }
          if (
            allowedOrigins.includes(origin) ||
            /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)
          ) {
            callback(null, true);
            return;
          }
          callback(new Error('Origin not allowed by multiplayer CORS policy'));
        },
        credentials: true,
      },
      pingInterval: 5000,
      pingTimeout: 12000,
      transports: ['websocket', 'polling'],
    });

    this.io.on('connection', (socket) => this.handleConnection(socket));
    this.tickInterval = setInterval(
      () => this.broadcastWorldTicks(),
      Math.round(1000 / MP_TICK_HZ)
    );
  }

  public getStats(): { activeRooms: number; connectedPlayers: number } {
    return {
      activeRooms: this.roomManager.getActiveRoomCount(),
      connectedPlayers: this.playerManager.countConnected(),
    };
  }

  private emitRoomsDirectory(): void {
    this.io.emit('rooms:list_update', {
      rooms: this.roomManager.listPublicRooms(),
    });
  }

  private emitRoomState(room: ManagedRoom): void {
    this.io.to(room.roomCode).emit('room:state', {
      room: this.roomManager.toSnapshot(room),
    });
  }

  private spawnsRecord(room: ManagedRoom): Record<string, PlayerSpawnPoint> {
    const out: Record<string, PlayerSpawnPoint> = {};
    for (const [pid, sp] of room.spawns.entries()) {
      out[pid] = sp;
    }
    return out;
  }

  private handleConnection(
    socket: Socket<ClientToServerEvents, ServerToClientEvents>
  ): void {
    socket.on('auth:identify', async (payload, ack) => {
      const nowMs = Date.now();
      let verifiedUid: string | null = null;
      if (typeof payload?.firebaseIdToken === 'string' && payload.firebaseIdToken.trim()) {
        const verified = await verifyFirebaseIdToken(
          payload.firebaseIdToken.trim(),
          this.firebaseProjectId
        );
        if (verified) {
          verifiedUid = verified.uid;
        }
      }
      const { session, reconnected } = this.playerManager.identify({
        socketId: socket.id,
        requestedPlayerId: payload?.playerId,
        requestedToken: payload?.sessionToken,
        displayName: payload?.displayName ?? 'Driver',
        firebaseUid: verifiedUid,
      });

      let rejoinedRoom = null;
      let rejoinedSpawns: Record<string, PlayerSpawnPoint> | undefined;
      let rejoinedStates = undefined;

      if (reconnected) {
        const room = this.roomManager.markPlayerReconnected(session.playerId, nowMs);
        if (room) {
          socket.join(room.roomCode);
          const roomPlayer = room.players.get(session.playerId);
          if (roomPlayer) {
            roomPlayer.displayName = session.displayName;
          }
          rejoinedRoom = this.roomManager.toSnapshot(room, nowMs);
          if (room.phase === 'active' || room.phase === 'countdown') {
            rejoinedSpawns = this.spawnsRecord(room);
            rejoinedStates = Array.from(room.states.values());
          }
          this.emitRoomState(room);
          this.emitRoomsDirectory();
        }
      }

      socket.emit('auth:welcome', {
        protocolVersion: PROTOCOL_VERSION,
        playerId: session.playerId,
        sessionToken: session.sessionToken,
        displayName: session.displayName,
        serverNowMs: nowMs,
        rejoinedRoom,
        rejoinedSpawns,
        rejoinedStates,
      });

      ack?.({
        ok: true,
        data: {
          playerId: session.playerId,
          sessionToken: session.sessionToken,
          displayName: session.displayName,
        },
      });
    });

    socket.on('time:ping', (payload, ack) => {
      const serverNowMs = Date.now();
      const session = this.playerManager.getBySocketId(socket.id);
      if (session && typeof payload?.clientSentAtMs === 'number') {
        const estRtt = serverNowMs - payload.clientSentAtMs;
        if (Number.isFinite(estRtt) && estRtt >= 0 && estRtt < 10_000) {
          session.pingMs = Math.round(estRtt);
          const room = this.roomManager.getRoomForPlayer(session.playerId);
          const rp = room?.players.get(session.playerId);
          if (rp) rp.pingMs = session.pingMs;
        }
      }
      ack?.({
        clientSentAtMs: Number(payload?.clientSentAtMs ?? serverNowMs),
        serverNowMs,
      });
    });

    socket.on('rooms:list', (ack) => {
      ack?.({
        ok: true,
        data: { rooms: this.roomManager.listPublicRooms() },
      });
    });

    socket.on('room:create', (payload, ack) => {
      const session = this.requireSession(socket);
      if (!session) {
        ack?.({ ok: false, error: 'Identify session before creating a room.' });
        return;
      }
      if (!this.playerManager.allowControlEvent(session, Date.now())) {
        ack?.({ ok: false, error: 'Too many requests. Please wait a moment.' });
        return;
      }

      const prevRoomCode = session.roomCode;
      if (prevRoomCode) socket.leave(prevRoomCode);

      if (payload?.displayName) {
        session.displayName = sanitizeDisplayName(payload.displayName, session.displayName);
      }

      const res = this.roomManager.createRoom({
        hostId: session.playerId,
        hostName: session.displayName,
        pingMs: session.pingMs,
        payload,
      });
      if (!res.ok) {
        ack?.({ ok: false, error: res.error });
        return;
      }

      session.roomCode = res.room.roomCode;
      socket.join(res.room.roomCode);
      const snapshot = this.roomManager.toSnapshot(res.room);
      this.emitRoomState(res.room);
      this.emitRoomsDirectory();
      ack?.({ ok: true, data: { room: snapshot } });
    });

    socket.on('room:join', (payload, ack) => {
      const session = this.requireSession(socket);
      if (!session) {
        ack?.({ ok: false, error: 'Identify session before joining a room.' });
        return;
      }
      if (!this.playerManager.allowControlEvent(session, Date.now())) {
        ack?.({ ok: false, error: 'Too many requests. Please wait a moment.' });
        return;
      }

      if (payload?.displayName) {
        session.displayName = sanitizeDisplayName(payload.displayName, session.displayName);
      }

      const prevRoomCode = session.roomCode;
      const res = this.roomManager.joinRoom({
        playerId: session.playerId,
        displayName: session.displayName,
        pingMs: session.pingMs,
        payload,
      });
      if (!res.ok) {
        ack?.({ ok: false, error: res.error });
        return;
      }

      if (prevRoomCode && prevRoomCode !== res.room.roomCode) {
        socket.leave(prevRoomCode);
      }
      session.roomCode = res.room.roomCode;
      socket.join(res.room.roomCode);

      const snapshot = this.roomManager.toSnapshot(res.room);
      this.io.to(res.room.roomCode).emit('room:player_joined', {
        roomCode: res.room.roomCode,
        player: res.player,
        spawn: res.spawn,
      });
      this.emitRoomState(res.room);
      this.emitRoomsDirectory();

      ack?.({
        ok: true,
        data: {
          room: snapshot,
          spawn: res.spawn,
          states: res.states,
        },
      });
    });

    socket.on('room:quick_play', (payload, ack) => {
      const session = this.requireSession(socket);
      if (!session) {
        ack?.({ ok: false, error: 'Identify session first.' });
        return;
      }
      if (!this.playerManager.allowControlEvent(session, Date.now())) {
        ack?.({ ok: false, error: 'Too many requests. Please wait a moment.' });
        return;
      }

      if (payload?.displayName) {
        session.displayName = sanitizeDisplayName(payload.displayName, session.displayName);
      }

      const prevRoomCode = session.roomCode;
      const res = this.roomManager.quickPlay({
        playerId: session.playerId,
        displayName: session.displayName,
        pingMs: session.pingMs,
        payload,
      });
      if (!res.ok || !res.room) {
        ack?.({ ok: false, error: res.error ?? 'Quick Play failed.' });
        return;
      }

      if (prevRoomCode && prevRoomCode !== res.room.roomCode) {
        socket.leave(prevRoomCode);
      }
      session.roomCode = res.room.roomCode;
      socket.join(res.room.roomCode);

      if (res.joinedExisting && res.player) {
        this.io.to(res.room.roomCode).emit('room:player_joined', {
          roomCode: res.room.roomCode,
          player: res.player,
          spawn: res.spawn,
        });
      }
      const snapshot = this.roomManager.toSnapshot(res.room);
      this.emitRoomState(res.room);
      this.emitRoomsDirectory();
      ack?.({ ok: true, data: { room: snapshot } });
    });

    socket.on('room:leave', (ack) => {
      const session = this.playerManager.getBySocketId(socket.id);
      if (!session) {
        ack?.({ ok: true });
        return;
      }
      const outcome = this.roomManager.leaveRoom(session.playerId);
      session.roomCode = null;
      if (outcome) {
        socket.leave(outcome.roomCode);
        if (outcome.room) {
          this.io.to(outcome.roomCode).emit('room:player_left', {
            roomCode: outcome.roomCode,
            playerId: session.playerId,
            reason: 'left',
          });
          this.emitRoomState(outcome.room);
        }
        this.emitRoomsDirectory();
      }
      ack?.({ ok: true });
    });

    socket.on('room:ready', (payload, ack) => {
      const session = this.requireSession(socket);
      if (!session) {
        ack?.({ ok: false, error: 'Session not identified.' });
        return;
      }
      const res = this.roomManager.setPlayerReady(session.playerId, Boolean(payload?.ready));
      if (!res.ok) {
        ack?.({ ok: false, error: res.error });
        return;
      }
      this.emitRoomState(res.room);
      ack?.({ ok: true, data: { room: this.roomManager.toSnapshot(res.room) } });
    });

    socket.on('room:update_settings', (payload, ack) => {
      const session = this.requireSession(socket);
      if (!session) {
        ack?.({ ok: false, error: 'Session not identified.' });
        return;
      }
      const res = this.roomManager.updateSettings(session.playerId, payload?.settings ?? {});
      if (!res.ok) {
        ack?.({ ok: false, error: res.error });
        return;
      }
      this.emitRoomState(res.room);
      this.emitRoomsDirectory();
      ack?.({ ok: true, data: { room: this.roomManager.toSnapshot(res.room) } });
    });

    socket.on('room:update_customization', (payload, ack) => {
      const session = this.requireSession(socket);
      if (!session) {
        ack?.({ ok: false, error: 'Session not identified.' });
        return;
      }
      const res = this.roomManager.updateCustomization(
        session.playerId,
        payload?.customization ?? {}
      );
      if (!res.ok) {
        ack?.({ ok: false, error: res.error });
        return;
      }
      this.emitRoomState(res.room);
      ack?.({ ok: true, data: { room: this.roomManager.toSnapshot(res.room) } });
    });

    socket.on('room:kick', (payload, ack) => {
      const session = this.requireSession(socket);
      if (!session) {
        ack?.({ ok: false, error: 'Session not identified.' });
        return;
      }
      const targetId = String(payload?.targetPlayerId ?? '');
      const res = this.roomManager.kickPlayer(session.playerId, targetId);
      if (!res.ok) {
        ack?.({ ok: false, error: res.error });
        return;
      }

      const targetSession = this.playerManager.getByPlayerId(targetId);
      if (targetSession) {
        targetSession.roomCode = null;
        const targetSocket = this.io.sockets.sockets.get(targetSession.socketId);
        if (targetSocket) {
          targetSocket.leave(res.room.roomCode);
          targetSocket.emit('room:kicked', {
            roomCode: res.room.roomCode,
            reason: 'You were removed from the room by the host.',
          });
        }
      }

      this.io.to(res.room.roomCode).emit('room:player_left', {
        roomCode: res.room.roomCode,
        playerId: targetId,
        reason: 'kicked',
      });
      this.emitRoomState(res.room);
      this.emitRoomsDirectory();
      ack?.({ ok: true });
    });

    socket.on('room:start', (ack) => {
      const session = this.requireSession(socket);
      if (!session) {
        ack?.({ ok: false, error: 'Session not identified.' });
        return;
      }
      const res = this.roomManager.startSession(session.playerId, (activeRoom) => {
        const nowMs = Date.now();
        this.io.to(activeRoom.roomCode).emit('game:start', {
          room: this.roomManager.toSnapshot(activeRoom, nowMs),
          spawns: this.spawnsRecord(activeRoom),
          spawnProtectionUntilMs: activeRoom.spawnProtectionUntilMs,
          serverNowMs: nowMs,
        });
        this.emitRoomState(activeRoom);
      });
      if (!res.ok) {
        ack?.({ ok: false, error: res.error });
        return;
      }

      const nowMs = Date.now();
      const snap = this.roomManager.toSnapshot(res.room, nowMs);
      if (res.immediateActive) {
        this.io.to(res.room.roomCode).emit('game:start', {
          room: snap,
          spawns: res.spawns,
          spawnProtectionUntilMs: nowMs + MP_SPAWN_PROTECTION_MS,
          serverNowMs: nowMs,
        });
      } else {
        this.io.to(res.room.roomCode).emit('game:countdown', {
          room: snap,
          spawns: res.spawns,
          spawnProtectionUntilMs: nowMs + MP_SPAWN_PROTECTION_MS,
        });
      }
      this.emitRoomState(res.room);
      this.emitRoomsDirectory();
      ack?.({ ok: true, data: { room: snap } });
    });

    socket.on('room:reset_to_lobby', (ack) => {
      const session = this.requireSession(socket);
      if (!session) {
        ack?.({ ok: false, error: 'Session not identified.' });
        return;
      }
      const res = this.roomManager.resetToLobby(session.playerId);
      if (!res.ok) {
        ack?.({ ok: false, error: res.error });
        return;
      }
      const snap = this.roomManager.toSnapshot(res.room);
      this.emitRoomState(res.room);
      this.emitRoomsDirectory();
      ack?.({ ok: true, data: { room: snap } });
    });

    socket.on('player:state', (rawPayload) => {
      const session = this.playerManager.getBySocketId(socket.id);
      if (!session) return;
      const nowMs = Date.now();
      if (!this.playerManager.allowTelemetryPacket(session, nowMs)) return;

      const parsed = parseVehicleStatePacket(rawPayload, session.playerId, nowMs);
      if (!parsed) return;
      this.roomManager.ingestPlayerState(session.playerId, parsed, nowMs);
    });

    socket.on('player:horn', (payload) => {
      const session = this.playerManager.getBySocketId(socket.id);
      if (!session || !session.roomCode) return;
      const nowMs = Date.now();
      if (!this.playerManager.allowControlEvent(session, nowMs)) return;
      socket.to(session.roomCode).emit('player:horn', {
        playerId: session.playerId,
        active: Boolean(payload?.active),
        serverNowMs: nowMs,
      });
    });

    socket.on('player:headlights', (payload) => {
      const session = this.playerManager.getBySocketId(socket.id);
      if (!session || !session.roomCode) return;
      const nowMs = Date.now();
      if (!this.playerManager.allowControlEvent(session, nowMs)) return;
      const room = this.roomManager.getRoomForPlayer(session.playerId);
      const st = room?.states.get(session.playerId);
      if (st) st.headlightsOn = Boolean(payload?.on);
      socket.to(session.roomCode).emit('player:headlights', {
        playerId: session.playerId,
        on: Boolean(payload?.on),
      });
    });

    socket.on('race:finish', (payload, ack) => {
      const session = this.requireSession(socket);
      if (!session) {
        ack?.({ ok: false, error: 'Session not identified.' });
        return;
      }
      const finishTimeSec = Number(payload?.finishTimeSec);
      const currentS = Number(payload?.currentS ?? 0);
      const checkpointIndex = Number(payload?.checkpointIndex ?? 0);
      if (!Number.isFinite(finishTimeSec) || finishTimeSec <= 0) {
        ack?.({ ok: false, error: 'Invalid finish time.' });
        return;
      }

      const outcome = this.roomManager.recordFinish(
        session.playerId,
        finishTimeSec,
        Number.isFinite(currentS) ? currentS : 0,
        Number.isFinite(checkpointIndex) ? checkpointIndex : 0
      );
      if (!outcome) {
        ack?.({ ok: false, error: 'No active race found.' });
        return;
      }

      this.io.to(outcome.room.roomCode).emit('race:standings', {
        roomCode: outcome.room.roomCode,
        runId: outcome.room.runId,
        standings: outcome.standings,
      });
      this.emitRoomState(outcome.room);

      if (outcome.allConnectedFinished) {
        this.io.to(outcome.room.roomCode).emit('race:finished', {
          roomCode: outcome.room.roomCode,
          runId: outcome.room.runId,
          standings: outcome.standings,
        });
      }

      ack?.({ ok: true, data: { standings: outcome.standings } });
    });

    socket.on('disconnect', () => {
      const session = this.playerManager.markSocketDisconnected(
        socket.id,
        this.reconnectGraceMs,
        (expired) => {
          const outcome = this.roomManager.leaveRoom(expired.playerId);
          expired.roomCode = null;
          if (outcome && outcome.room) {
            this.io.to(outcome.roomCode).emit('room:player_left', {
              roomCode: outcome.roomCode,
              playerId: expired.playerId,
              reason: 'timeout',
            });
            this.emitRoomState(outcome.room);
          }
          this.emitRoomsDirectory();
        }
      );

      if (session) {
        const res = this.roomManager.markPlayerDisconnected(session.playerId);
        if (res) {
          this.io.to(res.room.roomCode).emit('room:player_left', {
            roomCode: res.room.roomCode,
            playerId: session.playerId,
            reason: 'disconnected',
          });
          this.emitRoomState(res.room);
          this.emitRoomsDirectory();
        }
      }
    });
  }

  private requireSession(socket: Socket) {
    return this.playerManager.getBySocketId(socket.id);
  }

  private broadcastWorldTicks(): void {
    const nowMs = Date.now();
    for (const room of this.roomManager.getAllActiveRooms()) {
      if (room.phase !== 'active' && room.phase !== 'countdown') continue;
      if (room.states.size === 0) continue;
      this.io.to(room.roomCode).emit('world:state', {
        roomCode: room.roomCode,
        runId: room.runId,
        serverNowMs: nowMs,
        states: Array.from(room.states.values()),
      });
    }
  }

  public async close(): Promise<void> {
    clearInterval(this.tickInterval);
    this.playerManager.clearAllTimers();
    this.roomManager.shutdown();
    await new Promise<void>((resolve) => {
      this.io.close(() => resolve());
    });
  }
}
