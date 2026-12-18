import { ConnectionManager } from './ConnectionManager';
import {
  NetworkInterpolationBuffer,
  type InterpolatedVehicleSample,
} from './NetworkInterpolation';
import { VehicleSyncManager, type LocalTelemetryInput } from './VehicleSyncManager';
import type {
  AckResult,
  ConnectionStatus,
  CreateRoomPayload,
  JoinRoomPayload,
  PlayerSpawnPoint,
  PublicRoomSummary,
  QuickPlayPayload,
  RaceStandingsItem,
  RoomSettings,
  RoomStateSnapshot,
  VehicleCustomization,
} from './types';

export interface NetworkManagerCallbacks {
  onStatusChange?: (status: ConnectionStatus, errorMessage: string | null) => void;
  onPingUpdate?: (pingMs: number) => void;
  onPublicRoomsChange?: (rooms: PublicRoomSummary[]) => void;
  onRoomChange?: (room: RoomStateSnapshot | null) => void;
  onSessionLaunch?: (payload: {
    room: RoomStateSnapshot;
    spawns: Record<string, PlayerSpawnPoint>;
    spawnProtectionUntilMs: number;
    immediateActive: boolean;
  }) => void;
  onKicked?: (reason: string) => void;
  onError?: (message: string) => void;
  onRemoteHorn?: (playerId: string, active: boolean) => void;
  onRemoteHeadlights?: (playerId: string, on: boolean) => void;
  onStandingsUpdate?: (standings: RaceStandingsItem[]) => void;
  onRaceFinished?: (standings: RaceStandingsItem[]) => void;
}

export class NetworkManager {
  public readonly connection: ConnectionManager;
  public readonly interpolation = new NetworkInterpolationBuffer();
  public readonly vehicleSync = new VehicleSyncManager();

  private callbacks: NetworkManagerCallbacks;
  private currentRoom: RoomStateSnapshot | null = null;
  private publicRooms: PublicRoomSummary[] = [];
  private spawns: Record<string, PlayerSpawnPoint> = {};
  private spawnProtectionUntilMs = 0;
  private listenersAttached = false;

  constructor(callbacks: NetworkManagerCallbacks = {}) {
    this.callbacks = callbacks;
    this.connection = new ConnectionManager({
      onStatusChange: (status, err) => this.callbacks.onStatusChange?.(status, err),
      onPingUpdate: (pingMs, offsetMs) => {
        this.callbacks.onPingUpdate?.(pingMs);
        this.interpolation.updateClockOffset(Date.now() + offsetMs, Date.now());
      },
      onWelcome: (welcome) => {
        this.interpolation.updateClockOffset(welcome.serverNowMs);
        if (welcome.rejoinedRoom) {
          this.currentRoom = welcome.rejoinedRoom;
          this.spawns = welcome.rejoinedSpawns ?? {};
          if (welcome.rejoinedStates) {
            for (const st of welcome.rejoinedStates) {
              this.interpolation.pushSnapshot(st);
            }
          }
          this.callbacks.onRoomChange?.(this.currentRoom);
        }
        void this.refreshRooms();
      },
    });
  }

  public connect(): void {
    const socket = this.connection.connect();
    if (this.listenersAttached) return;
    this.listenersAttached = true;

    socket.on('rooms:list_update', ({ rooms }) => {
      this.publicRooms = rooms;
      this.callbacks.onPublicRoomsChange?.(rooms);
    });

    socket.on('room:state', ({ room }) => {
      const prevRunId = this.currentRoom?.runId;
      this.currentRoom = room;
      this.interpolation.updateClockOffset(room.serverNowMs);
      if (prevRunId && prevRunId !== room.runId) {
        this.interpolation.clear();
        this.vehicleSync.reset();
      }
      this.callbacks.onRoomChange?.(room);
    });

    socket.on('room:player_joined', ({ player, spawn }) => {
      if (spawn && player?.playerId) {
        this.spawns[player.playerId] = spawn;
      }
    });

    socket.on('room:player_left', ({ playerId }) => {
      this.interpolation.removePlayer(playerId);
    });

    socket.on('room:kicked', ({ reason }) => {
      this.currentRoom = null;
      this.spawns = {};
      this.interpolation.clear();
      this.callbacks.onRoomChange?.(null);
      this.callbacks.onKicked?.(reason);
    });

    socket.on('room:error', ({ message }) => {
      this.callbacks.onError?.(message);
    });

    socket.on('game:countdown', ({ room, spawns, spawnProtectionUntilMs }) => {
      this.currentRoom = room;
      this.spawns = spawns;
      this.spawnProtectionUntilMs = spawnProtectionUntilMs;
      this.interpolation.clear();
      this.vehicleSync.reset();
      this.callbacks.onRoomChange?.(room);
      this.callbacks.onSessionLaunch?.({
        room,
        spawns,
        spawnProtectionUntilMs,
        immediateActive: false,
      });
    });

    socket.on('game:start', ({ room, spawns, spawnProtectionUntilMs, serverNowMs }) => {
      const wasCountdown =
        this.currentRoom?.runId === room.runId &&
        this.currentRoom?.phase === 'countdown';
      this.currentRoom = room;
      this.spawns = spawns;
      this.spawnProtectionUntilMs = spawnProtectionUntilMs;
      this.interpolation.updateClockOffset(serverNowMs);
      this.callbacks.onRoomChange?.(room);
      if (!wasCountdown) {
        this.interpolation.clear();
        this.vehicleSync.reset();
        this.callbacks.onSessionLaunch?.({
          room,
          spawns,
          spawnProtectionUntilMs,
          immediateActive: true,
        });
      }
    });

    socket.on('world:state', (world) => {
      if (!this.currentRoom || world.roomCode !== this.currentRoom.roomCode) return;
      this.interpolation.updateClockOffset(world.serverNowMs);
      const localId = this.getLocalPlayerId();
      for (const st of world.states) {
        if (st.playerId === localId) continue;
        this.interpolation.pushSnapshot(st);
      }
    });

    socket.on('player:horn', ({ playerId, active }) => {
      if (playerId === this.getLocalPlayerId()) return;
      this.callbacks.onRemoteHorn?.(playerId, active);
    });

    socket.on('player:headlights', ({ playerId, on }) => {
      if (playerId === this.getLocalPlayerId()) return;
      this.callbacks.onRemoteHeadlights?.(playerId, on);
    });

    socket.on('race:standings', ({ standings }) => {
      this.callbacks.onStandingsUpdate?.(standings);
    });

    socket.on('race:finished', ({ standings }) => {
      this.callbacks.onRaceFinished?.(standings);
    });
  }

  public getLocalPlayerId(): string | null {
    return this.connection.getIdentity()?.playerId ?? null;
  }

  public getCurrentRoom(): RoomStateSnapshot | null {
    return this.currentRoom;
  }

  public getSpawns(): Record<string, PlayerSpawnPoint> {
    return this.spawns;
  }

  public getSpawnProtectionUntilMs(): number {
    return this.spawnProtectionUntilMs;
  }

  public getPublicRooms(): PublicRoomSummary[] {
    return this.publicRooms;
  }

  public sampleRemotePlayer(playerId: string): InterpolatedVehicleSample | null {
    return this.interpolation.sample(playerId);
  }

  public setProfile(displayName: string, firebaseUid: string | null = null): void {
    this.connection.setProfile(displayName, firebaseUid);
  }

  private emitWithAck<T>(
    invoke: (resolve: (res: AckResult<T>) => void) => void
  ): Promise<AckResult<T>> {
    this.connect();
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        resolve({ ok: false, error: 'Server timed out. Check connection.' });
      }, 6500);
      invoke((res) => {
        clearTimeout(timer);
        resolve(res);
      });
    });
  }

  public async refreshRooms(): Promise<PublicRoomSummary[]> {
    const socket = this.connection.connect();
    if (!socket.connected) return this.publicRooms;
    const res = await this.emitWithAck<{ rooms: PublicRoomSummary[] }>((done) =>
      socket.emit('rooms:list', done)
    );
    if (res.ok && res.data) {
      this.publicRooms = res.data.rooms;
      this.callbacks.onPublicRoomsChange?.(this.publicRooms);
    }
    return this.publicRooms;
  }

  public async createRoom(payload: CreateRoomPayload): Promise<AckResult<{ room: RoomStateSnapshot }>> {
    const socket = this.connection.connect();
    const res = await this.emitWithAck<{ room: RoomStateSnapshot }>((done) =>
      socket.emit('room:create', payload, done)
    );
    if (res.ok && res.data) {
      this.currentRoom = res.data.room;
      this.callbacks.onRoomChange?.(res.data.room);
    }
    return res;
  }

  public async joinRoom(
    payload: JoinRoomPayload
  ): Promise<AckResult<{ room: RoomStateSnapshot; spawn?: PlayerSpawnPoint }>> {
    const socket = this.connection.connect();
    const res = await this.emitWithAck<{
      room: RoomStateSnapshot;
      spawn?: PlayerSpawnPoint;
      states?: Parameters<NetworkInterpolationBuffer['pushSnapshot']>[0][];
    }>((done) => socket.emit('room:join', payload, done));
    if (res.ok && res.data) {
      this.currentRoom = res.data.room;
      if (res.data.spawn && this.getLocalPlayerId()) {
        this.spawns[this.getLocalPlayerId()!] = res.data.spawn;
      }
      if (res.data.states) {
        for (const st of res.data.states) {
          if (st.playerId !== this.getLocalPlayerId()) {
            this.interpolation.pushSnapshot(st);
          }
        }
      }
      this.callbacks.onRoomChange?.(res.data.room);
      // Mid-session Free Roam join launches immediately
      if (res.data.room.phase === 'active' && res.data.spawn) {
        this.spawnProtectionUntilMs = Date.now() + 4000;
        this.callbacks.onSessionLaunch?.({
          room: res.data.room,
          spawns: this.spawns,
          spawnProtectionUntilMs: this.spawnProtectionUntilMs,
          immediateActive: true,
        });
      }
    }
    return res;
  }

  public async quickPlay(payload: QuickPlayPayload): Promise<AckResult<{ room: RoomStateSnapshot }>> {
    const socket = this.connection.connect();
    const res = await this.emitWithAck<{ room: RoomStateSnapshot }>((done) =>
      socket.emit('room:quick_play', payload, done)
    );
    if (res.ok && res.data) {
      this.currentRoom = res.data.room;
      this.callbacks.onRoomChange?.(res.data.room);
    }
    return res;
  }

  public async leaveRoom(): Promise<void> {
    const socket = this.connection.socket;
    if (socket?.connected) {
      await this.emitWithAck((done) => socket.emit('room:leave', done));
    }
    this.currentRoom = null;
    this.spawns = {};
    this.interpolation.clear();
    this.vehicleSync.reset();
    this.callbacks.onRoomChange?.(null);
  }

  public async setReady(ready: boolean): Promise<AckResult<{ room: RoomStateSnapshot }>> {
    const socket = this.connection.connect();
    return this.emitWithAck((done) => socket.emit('room:ready', { ready }, done));
  }

  public async updateSettings(
    settings: Partial<RoomSettings>
  ): Promise<AckResult<{ room: RoomStateSnapshot }>> {
    const socket = this.connection.connect();
    return this.emitWithAck((done) =>
      socket.emit('room:update_settings', { settings }, done)
    );
  }

  public async updateCustomization(
    customization: Partial<VehicleCustomization>
  ): Promise<AckResult<{ room: RoomStateSnapshot }>> {
    const socket = this.connection.connect();
    return this.emitWithAck((done) =>
      socket.emit('room:update_customization', { customization }, done)
    );
  }

  public async kickPlayer(targetPlayerId: string): Promise<AckResult> {
    const socket = this.connection.connect();
    return this.emitWithAck((done) =>
      socket.emit('room:kick', { targetPlayerId }, done)
    );
  }

  public async startSession(): Promise<AckResult<{ room: RoomStateSnapshot }>> {
    const socket = this.connection.connect();
    return this.emitWithAck((done) => socket.emit('room:start', done));
  }

  public async resetToLobby(): Promise<AckResult<{ room: RoomStateSnapshot }>> {
    const socket = this.connection.connect();
    return this.emitWithAck((done) => socket.emit('room:reset_to_lobby', done));
  }

  public emitLocalTelemetry(dtSec: number, input: LocalTelemetryInput, force = false): void {
    const socket = this.connection.socket;
    if (!socket?.connected || !this.currentRoom) return;
    const pkt = this.vehicleSync.stepAndBuildPacket(dtSec, input, force);
    if (pkt) {
      socket.emit('player:state', pkt);
    }
  }

  public sendHorn(active: boolean): void {
    const socket = this.connection.socket;
    if (!socket?.connected || !this.currentRoom) return;
    socket.emit('player:horn', { active });
  }

  public sendHeadlights(on: boolean): void {
    const socket = this.connection.socket;
    if (!socket?.connected || !this.currentRoom) return;
    socket.emit('player:headlights', { on });
  }

  public async submitRaceFinish(
    finishTimeSec: number,
    currentS: number,
    checkpointIndex: number
  ): Promise<AckResult<{ standings: RaceStandingsItem[] }>> {
    const socket = this.connection.connect();
    return this.emitWithAck((done) =>
      socket.emit('race:finish', { finishTimeSec, currentS, checkpointIndex }, done)
    );
  }

  public dispose(): void {
    this.interpolation.clear();
    this.connection.disconnect();
  }
}
