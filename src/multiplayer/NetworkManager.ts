import { getFirebaseAvailability, getFirebaseRtdb } from '../firebase/client';
import {
  ConnectionManager,
  getConfiguredMultiplayerServerUrl,
  probeSameOriginSocketIoBackend,
} from './ConnectionManager';
import {
  NetworkInterpolationBuffer,
  type InterpolatedVehicleSample,
} from './NetworkInterpolation';
import { RtdbTransport } from './RtdbTransport';
import type {
  AckResult,
  ConnectionStatus,
  CreateRoomPayload,
  JoinRoomPayload,
  MultiplayerTransportMode,
  PlayerSpawnPoint,
  PublicRoomSummary,
  QuickPlayPayload,
  RaceStandingsItem,
  RoomSettings,
  RoomStateSnapshot,
  VehicleCustomization,
} from './types';
import { VehicleSyncManager, type LocalTelemetryInput } from './VehicleSyncManager';

export interface NetworkManagerCallbacks {
  onStatusChange?: (status: ConnectionStatus, errorMessage: string | null) => void;
  onTransportChange?: (mode: MultiplayerTransportMode) => void;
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
  public readonly rtdbTransport: RtdbTransport;
  public readonly interpolation = new NetworkInterpolationBuffer();
  public readonly vehicleSync = new VehicleSyncManager();

  private callbacks: NetworkManagerCallbacks;
  private transportMode: MultiplayerTransportMode;
  private currentRoom: RoomStateSnapshot | null = null;
  private publicRooms: PublicRoomSummary[] = [];
  private spawns: Record<string, PlayerSpawnPoint> = {};
  private spawnProtectionUntilMs = 0;
  private attachedSocket: unknown = null;
  private initStarted = false;
  private disposed = false;

  constructor(callbacks: NetworkManagerCallbacks = {}) {
    this.callbacks = callbacks;
    const configuredUrl = getConfiguredMultiplayerServerUrl();
    this.transportMode = configuredUrl ? 'socketio' : 'socketio';

    this.connection = new ConnectionManager({
      onStatusChange: (status, err) => {
        if (this.transportMode !== 'socketio') return;
        this.callbacks.onStatusChange?.(status, err);
      },
      onPingUpdate: (pingMs, offsetMs) => {
        if (this.transportMode !== 'socketio') return;
        this.callbacks.onPingUpdate?.(pingMs);
        this.interpolation.updateClockOffset(Date.now() + offsetMs, Date.now());
      },
      onWelcome: (welcome) => {
        if (this.transportMode !== 'socketio') return;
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

    this.rtdbTransport = new RtdbTransport(this.interpolation, {
      onStatusChange: (status, err) => {
        if (this.transportMode !== 'rtdb') return;
        this.callbacks.onStatusChange?.(status, err);
      },
      onPingUpdate: (pingMs) => {
        if (this.transportMode !== 'rtdb') return;
        this.callbacks.onPingUpdate?.(pingMs);
      },
      onPublicRoomsChange: (rooms) => {
        if (this.transportMode !== 'rtdb') return;
        this.publicRooms = rooms;
        this.callbacks.onPublicRoomsChange?.(rooms);
      },
      onRoomChange: (room) => {
        if (this.transportMode !== 'rtdb') return;
        this.currentRoom = room;
        this.spawns = this.rtdbTransport.getSpawns();
        this.callbacks.onRoomChange?.(room);
      },
      onSessionLaunch: (payload) => {
        if (this.transportMode !== 'rtdb') return;
        this.currentRoom = payload.room;
        this.spawns = payload.spawns;
        this.spawnProtectionUntilMs = payload.spawnProtectionUntilMs;
        this.callbacks.onSessionLaunch?.(payload);
      },
      onKicked: (reason) => {
        if (this.transportMode !== 'rtdb') return;
        this.currentRoom = null;
        this.spawns = {};
        this.callbacks.onKicked?.(reason);
      },
      onError: (msg) => {
        if (this.transportMode !== 'rtdb') return;
        this.callbacks.onError?.(msg);
      },
      onRemoteHorn: (playerId, active) => {
        if (this.transportMode !== 'rtdb') return;
        this.callbacks.onRemoteHorn?.(playerId, active);
      },
      onRemoteHeadlights: (playerId, on) => {
        if (this.transportMode !== 'rtdb') return;
        this.callbacks.onRemoteHeadlights?.(playerId, on);
      },
      onStandingsUpdate: (standings) => {
        if (this.transportMode !== 'rtdb') return;
        this.callbacks.onStandingsUpdate?.(standings);
      },
      onRaceFinished: (standings) => {
        if (this.transportMode !== 'rtdb') return;
        this.callbacks.onRaceFinished?.(standings);
      },
    });
  }

  public getTransportMode(): MultiplayerTransportMode {
    return this.transportMode;
  }

  public connect(): void {
    if (this.initStarted) {
      if (this.transportMode === 'rtdb') {
        void this.rtdbTransport.connect();
      } else {
        this.connectSocketIo();
      }
      return;
    }
    this.initStarted = true;

    const configuredUrl = getConfiguredMultiplayerServerUrl();
    if (configuredUrl) {
      this.transportMode = 'socketio';
      this.callbacks.onTransportChange?.('socketio');
      this.connectSocketIo(configuredUrl);
      return;
    }

    this.callbacks.onStatusChange?.('connecting', null);
    void probeSameOriginSocketIoBackend().then((hasLocalBackend) => {
      if (this.disposed) return;
      if (hasLocalBackend) {
        this.transportMode = 'socketio';
        this.callbacks.onTransportChange?.('socketio');
        this.connectSocketIo(null);
        return;
      }
      const rtdbAvailable = Boolean(getFirebaseRtdb() && getFirebaseAvailability().rtdbAvailable);
      if (rtdbAvailable) {
        this.transportMode = 'rtdb';
        this.callbacks.onTransportChange?.('rtdb');
        void this.rtdbTransport.connect();
      } else {
        this.transportMode = 'socketio';
        this.callbacks.onTransportChange?.('socketio');
        this.connectSocketIo(null);
      }
    });
  }

  public async switchTransport(nextMode: MultiplayerTransportMode): Promise<void> {
    if (this.currentRoom) {
      await this.leaveRoom();
    }
    if (nextMode === this.transportMode) {
      this.reconnectActiveTransport();
      return;
    }

    if (this.transportMode === 'socketio') {
      this.connection.disconnect();
      this.attachedSocket = null;
    } else {
      this.rtdbTransport.disconnect();
    }

    this.transportMode = nextMode;
    this.currentRoom = null;
    this.publicRooms = [];
    this.spawns = {};
    this.interpolation.clear();
    this.callbacks.onPublicRoomsChange?.([]);
    this.callbacks.onRoomChange?.(null);
    this.callbacks.onTransportChange?.(nextMode);

    if (nextMode === 'rtdb') {
      await this.rtdbTransport.connect();
    } else {
      this.connectSocketIo(getConfiguredMultiplayerServerUrl());
    }
  }

  public reconnectActiveTransport(): void {
    if (this.transportMode === 'rtdb') {
      void this.rtdbTransport.connect();
    } else {
      this.connectSocketIo(getConfiguredMultiplayerServerUrl());
    }
  }

  private connectSocketIo(serverUrl?: string | null): void {
    const socket = this.connection.connect(serverUrl);
    if (this.attachedSocket === socket) return;
    this.attachedSocket = socket;

    socket.on('rooms:list_update', ({ rooms }) => {
      if (this.transportMode !== 'socketio') return;
      this.publicRooms = rooms;
      this.callbacks.onPublicRoomsChange?.(rooms);
    });

    socket.on('room:state', ({ room }) => {
      if (this.transportMode !== 'socketio') return;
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
      if (this.transportMode !== 'socketio') return;
      if (spawn && player?.playerId) {
        this.spawns[player.playerId] = spawn;
      }
    });

    socket.on('room:player_left', ({ playerId }) => {
      if (this.transportMode !== 'socketio') return;
      this.interpolation.removePlayer(playerId);
    });

    socket.on('room:kicked', ({ reason }) => {
      if (this.transportMode !== 'socketio') return;
      this.currentRoom = null;
      this.spawns = {};
      this.interpolation.clear();
      this.callbacks.onRoomChange?.(null);
      this.callbacks.onKicked?.(reason);
    });

    socket.on('room:error', ({ message }) => {
      if (this.transportMode !== 'socketio') return;
      this.callbacks.onError?.(message);
    });

    socket.on('game:countdown', ({ room, spawns, spawnProtectionUntilMs }) => {
      if (this.transportMode !== 'socketio') return;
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
      if (this.transportMode !== 'socketio') return;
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
      if (this.transportMode !== 'socketio') return;
      if (!this.currentRoom || world.roomCode !== this.currentRoom.roomCode) return;
      this.interpolation.updateClockOffset(world.serverNowMs);
      const localId = this.getLocalPlayerId();
      for (const st of world.states) {
        if (st.playerId === localId) continue;
        this.interpolation.pushSnapshot(st);
      }
    });

    socket.on('player:horn', ({ playerId, active }) => {
      if (this.transportMode !== 'socketio') return;
      if (playerId === this.getLocalPlayerId()) return;
      this.callbacks.onRemoteHorn?.(playerId, active);
    });

    socket.on('player:headlights', ({ playerId, on }) => {
      if (this.transportMode !== 'socketio') return;
      if (playerId === this.getLocalPlayerId()) return;
      this.callbacks.onRemoteHeadlights?.(playerId, on);
    });

    socket.on('race:standings', ({ standings }) => {
      if (this.transportMode !== 'socketio') return;
      this.callbacks.onStandingsUpdate?.(standings);
    });

    socket.on('race:finished', ({ standings }) => {
      if (this.transportMode !== 'socketio') return;
      this.callbacks.onRaceFinished?.(standings);
    });
  }

  public getLocalPlayerId(): string | null {
    return this.transportMode === 'rtdb'
      ? this.rtdbTransport.getLocalPlayerId()
      : this.connection.getIdentity()?.playerId ?? null;
  }

  public getCurrentRoom(): RoomStateSnapshot | null {
    return this.transportMode === 'rtdb'
      ? this.rtdbTransport.getCurrentRoom()
      : this.currentRoom;
  }

  public getSpawns(): Record<string, PlayerSpawnPoint> {
    return this.transportMode === 'rtdb'
      ? this.rtdbTransport.getSpawns()
      : this.spawns;
  }

  public getSpawnProtectionUntilMs(): number {
    return this.transportMode === 'rtdb'
      ? this.rtdbTransport.getSpawnProtectionUntilMs()
      : this.spawnProtectionUntilMs;
  }

  public getPublicRooms(): PublicRoomSummary[] {
    return this.publicRooms;
  }

  public sampleRemotePlayer(playerId: string): InterpolatedVehicleSample | null {
    return this.interpolation.sample(playerId);
  }

  public setProfile(displayName: string, firebaseUid: string | null = null): void {
    this.connection.setProfile(displayName, firebaseUid);
    this.rtdbTransport.setProfile(displayName, firebaseUid);
  }

  private emitWithAck<T>(
    invoke: (resolve: (res: AckResult<T>) => void) => void
  ): Promise<AckResult<T>> {
    this.connectSocketIo(getConfiguredMultiplayerServerUrl());
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        resolve({ ok: false, error: 'WebSocket server timed out. Check connection.' });
      }, 6500);
      invoke((res) => {
        clearTimeout(timer);
        resolve(res);
      });
    });
  }

  public async refreshRooms(): Promise<PublicRoomSummary[]> {
    if (this.transportMode === 'rtdb') {
      const list = await this.rtdbTransport.refreshRooms();
      this.publicRooms = list;
      return list;
    }
    const socket = this.connection.connect(getConfiguredMultiplayerServerUrl());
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

  public async createRoom(
    payload: CreateRoomPayload
  ): Promise<AckResult<{ room: RoomStateSnapshot }>> {
    if (this.transportMode === 'rtdb') {
      return this.rtdbTransport.createRoom(payload);
    }
    const socket = this.connection.connect(getConfiguredMultiplayerServerUrl());
    if (!socket.connected) {
      return {
        ok: false,
        error: 'Not connected to Socket.IO multiplayer server. Check connection or switch to Firebase RTDB.',
      };
    }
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
    if (this.transportMode === 'rtdb') {
      return this.rtdbTransport.joinRoom(payload);
    }
    const socket = this.connection.connect(getConfiguredMultiplayerServerUrl());
    if (!socket.connected) {
      return {
        ok: false,
        error: 'Not connected to Socket.IO multiplayer server. Check connection or switch to Firebase RTDB.',
      };
    }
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

  public async quickPlay(
    payload: QuickPlayPayload
  ): Promise<AckResult<{ room: RoomStateSnapshot }>> {
    if (this.transportMode === 'rtdb') {
      return this.rtdbTransport.quickPlay(payload);
    }
    const socket = this.connection.connect(getConfiguredMultiplayerServerUrl());
    if (!socket.connected) {
      return {
        ok: false,
        error: 'Not connected to Socket.IO multiplayer server. Check connection or switch to Firebase RTDB.',
      };
    }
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
    if (this.transportMode === 'rtdb') {
      await this.rtdbTransport.leaveRoom();
      this.currentRoom = null;
      this.spawns = {};
      return;
    }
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
    if (this.transportMode === 'rtdb') {
      return this.rtdbTransport.setReady(ready);
    }
    const socket = this.connection.connect(getConfiguredMultiplayerServerUrl());
    return this.emitWithAck((done) => socket.emit('room:ready', { ready }, done));
  }

  public async updateSettings(
    settings: Partial<RoomSettings>
  ): Promise<AckResult<{ room: RoomStateSnapshot }>> {
    if (this.transportMode === 'rtdb') {
      return this.rtdbTransport.updateSettings(settings);
    }
    const socket = this.connection.connect(getConfiguredMultiplayerServerUrl());
    return this.emitWithAck((done) =>
      socket.emit('room:update_settings', { settings }, done)
    );
  }

  public async updateCustomization(
    customization: Partial<VehicleCustomization>
  ): Promise<AckResult<{ room: RoomStateSnapshot }>> {
    if (this.transportMode === 'rtdb') {
      return this.rtdbTransport.updateCustomization(customization);
    }
    const socket = this.connection.connect(getConfiguredMultiplayerServerUrl());
    return this.emitWithAck((done) =>
      socket.emit('room:update_customization', { customization }, done)
    );
  }

  public async kickPlayer(targetPlayerId: string): Promise<AckResult> {
    if (this.transportMode === 'rtdb') {
      return this.rtdbTransport.kickPlayer(targetPlayerId);
    }
    const socket = this.connection.connect(getConfiguredMultiplayerServerUrl());
    return this.emitWithAck((done) =>
      socket.emit('room:kick', { targetPlayerId }, done)
    );
  }

  public async startSession(): Promise<AckResult<{ room: RoomStateSnapshot }>> {
    if (this.transportMode === 'rtdb') {
      return this.rtdbTransport.startSession();
    }
    const socket = this.connection.connect(getConfiguredMultiplayerServerUrl());
    return this.emitWithAck((done) => socket.emit('room:start', done));
  }

  public async resetToLobby(): Promise<AckResult<{ room: RoomStateSnapshot }>> {
    if (this.transportMode === 'rtdb') {
      return this.rtdbTransport.resetToLobby();
    }
    const socket = this.connection.connect(getConfiguredMultiplayerServerUrl());
    return this.emitWithAck((done) => socket.emit('room:reset_to_lobby', done));
  }

  public emitLocalTelemetry(dtSec: number, input: LocalTelemetryInput, force = false): void {
    if (this.transportMode === 'rtdb') {
      this.rtdbTransport.emitLocalTelemetry(dtSec, input, force);
      return;
    }
    const socket = this.connection.socket;
    if (!socket?.connected || !this.currentRoom) return;
    const pkt = this.vehicleSync.stepAndBuildPacket(dtSec, input, force);
    if (pkt) {
      socket.emit('player:state', pkt);
    }
  }

  public sendHorn(active: boolean): void {
    if (this.transportMode === 'rtdb') {
      this.rtdbTransport.sendHorn(active);
      return;
    }
    const socket = this.connection.socket;
    if (!socket?.connected || !this.currentRoom) return;
    socket.emit('player:horn', { active });
  }

  public sendHeadlights(on: boolean): void {
    if (this.transportMode === 'rtdb') {
      this.rtdbTransport.sendHeadlights(on);
      return;
    }
    const socket = this.connection.socket;
    if (!socket?.connected || !this.currentRoom) return;
    socket.emit('player:headlights', { on });
  }

  public async submitRaceFinish(
    finishTimeSec: number,
    currentS: number,
    checkpointIndex: number
  ): Promise<AckResult<{ standings: RaceStandingsItem[] }>> {
    if (this.transportMode === 'rtdb') {
      return this.rtdbTransport.submitRaceFinish(finishTimeSec, currentS, checkpointIndex);
    }
    const socket = this.connection.connect(getConfiguredMultiplayerServerUrl());
    return this.emitWithAck((done) =>
      socket.emit('race:finish', { finishTimeSec, currentS, checkpointIndex }, done)
    );
  }

  public dispose(): void {
    this.disposed = true;
    this.interpolation.clear();
    this.connection.disconnect();
    this.rtdbTransport.disconnect();
  }
}
