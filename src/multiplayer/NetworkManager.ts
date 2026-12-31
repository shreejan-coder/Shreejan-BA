import type { AttackAbilityId, AttackCarId } from '../game/attackConfig';
import type {
  AttackActionRequest,
  AttackCompactSnapshot,
} from '../game/attackEngine';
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
  onPingUpdate?: (pingMs: number) => void;
  onPublicRoomsChange?: (rooms: PublicRoomSummary[]) => void;
  onRoomChange?: (room: RoomStateSnapshot | null) => void;
  onLoadingSessionStart?: (room: RoomStateSnapshot) => void;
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
  onAttackStateUpdate?: (snapshot: AttackCompactSnapshot) => void;
  onAttackAction?: (action: AttackActionRequest) => void;
}

export class NetworkManager {
  public readonly rtdbTransport: RtdbTransport;
  public readonly interpolation = new NetworkInterpolationBuffer();
  public readonly vehicleSync = new VehicleSyncManager();

  private callbacks: NetworkManagerCallbacks;
  private publicRooms: PublicRoomSummary[] = [];
  private disposed = false;

  constructor(callbacks: NetworkManagerCallbacks = {}) {
    this.callbacks = callbacks;

    this.rtdbTransport = new RtdbTransport(this.interpolation, {
      onStatusChange: (status, err) => {
        this.callbacks.onStatusChange?.(status, err);
      },
      onPingUpdate: (pingMs) => {
        this.callbacks.onPingUpdate?.(pingMs);
      },
      onPublicRoomsChange: (rooms) => {
        this.publicRooms = rooms;
        this.callbacks.onPublicRoomsChange?.(rooms);
      },
      onRoomChange: (room) => {
        this.callbacks.onRoomChange?.(room);
      },
      onLoadingSessionStart: (room) => {
        this.callbacks.onLoadingSessionStart?.(room);
      },
      onSessionLaunch: (payload) => {
        this.callbacks.onSessionLaunch?.(payload);
      },
      onKicked: (reason) => {
        this.callbacks.onKicked?.(reason);
      },
      onError: (msg) => {
        this.callbacks.onError?.(msg);
      },
      onRemoteHorn: (playerId, active) => {
        this.callbacks.onRemoteHorn?.(playerId, active);
      },
      onRemoteHeadlights: (playerId, on) => {
        this.callbacks.onRemoteHeadlights?.(playerId, on);
      },
      onStandingsUpdate: (standings) => {
        this.callbacks.onStandingsUpdate?.(standings);
      },
      onRaceFinished: (standings) => {
        this.callbacks.onRaceFinished?.(standings);
      },
      onAttackStateUpdate: (snapshot) => {
        this.callbacks.onAttackStateUpdate?.(snapshot);
      },
      onAttackAction: (action) => {
        this.callbacks.onAttackAction?.(action);
      },
    });
  }

  public getTransportMode(): MultiplayerTransportMode {
    return 'rtdb';
  }

  public connect(): void {
    if (this.disposed) return;
    void this.rtdbTransport.connect();
  }

  public reconnectActiveTransport(): void {
    if (this.disposed) return;
    void this.rtdbTransport.connect();
  }

  public getLocalPlayerId(): string | null {
    return this.rtdbTransport.getLocalPlayerId();
  }

  public getCurrentRoom(): RoomStateSnapshot | null {
    return this.rtdbTransport.getCurrentRoom();
  }

  public getSpawns(): Record<string, PlayerSpawnPoint> {
    return this.rtdbTransport.getSpawns();
  }

  public getSpawnProtectionUntilMs(): number {
    return this.rtdbTransport.getSpawnProtectionUntilMs();
  }

  public getPublicRooms(): PublicRoomSummary[] {
    return this.publicRooms;
  }

  public sampleRemotePlayer(playerId: string): InterpolatedVehicleSample | null {
    return this.interpolation.sample(playerId);
  }

  public setProfile(displayName: string, firebaseUid: string | null = null): void {
    this.rtdbTransport.setProfile(displayName, firebaseUid);
  }

  public async refreshRooms(): Promise<PublicRoomSummary[]> {
    const list = await this.rtdbTransport.refreshRooms();
    this.publicRooms = list;
    return list;
  }

  public async createRoom(
    payload: CreateRoomPayload
  ): Promise<AckResult<{ room: RoomStateSnapshot }>> {
    return this.rtdbTransport.createRoom(payload);
  }

  public async joinRoom(
    payload: JoinRoomPayload
  ): Promise<AckResult<{ room: RoomStateSnapshot; spawn?: PlayerSpawnPoint }>> {
    return this.rtdbTransport.joinRoom(payload);
  }

  public async quickPlay(
    payload: QuickPlayPayload
  ): Promise<AckResult<{ room: RoomStateSnapshot }>> {
    return this.rtdbTransport.quickPlay(payload);
  }

  public async leaveRoom(): Promise<void> {
    await this.rtdbTransport.leaveRoom();
  }

  public async setReady(ready: boolean): Promise<AckResult<{ room: RoomStateSnapshot }>> {
    return this.rtdbTransport.setReady(ready);
  }

  public async updateSettings(
    settings: Partial<RoomSettings>
  ): Promise<AckResult<{ room: RoomStateSnapshot }>> {
    return this.rtdbTransport.updateSettings(settings);
  }

  public async updateCustomization(
    customization: Partial<VehicleCustomization>
  ): Promise<AckResult<{ room: RoomStateSnapshot }>> {
    return this.rtdbTransport.updateCustomization(customization);
  }

  public async kickPlayer(targetPlayerId: string): Promise<AckResult> {
    return this.rtdbTransport.kickPlayer(targetPlayerId);
  }

  public async startSession(): Promise<AckResult<{ room: RoomStateSnapshot }>> {
    return this.rtdbTransport.startSession();
  }

  public async reportLoadProgress(
    runId: string,
    loadPct: number,
    loadState: 'loading' | 'ready' | 'error'
  ): Promise<void> {
    await this.rtdbTransport.reportLoadProgress(runId, loadPct, loadState);
  }

  public async resetToLobby(): Promise<AckResult<{ room: RoomStateSnapshot }>> {
    return this.rtdbTransport.resetToLobby();
  }

  public emitLocalTelemetry(dtSec: number, input: LocalTelemetryInput, force = false): void {
    this.rtdbTransport.emitLocalTelemetry(dtSec, input, force);
  }

  public sendHorn(active: boolean): void {
    this.rtdbTransport.sendHorn(active);
  }

  public sendHeadlights(on: boolean): void {
    this.rtdbTransport.sendHeadlights(on);
  }

  public async submitRaceFinish(
    finishTimeSec: number,
    currentS: number,
    checkpointIndex: number
  ): Promise<AckResult<{ standings: RaceStandingsItem[] }>> {
    return this.rtdbTransport.submitRaceFinish(finishTimeSec, currentS, checkpointIndex);
  }

  public async updateSelectedAbility(
    abilityId: AttackAbilityId
  ): Promise<AckResult<{ room: RoomStateSnapshot }>> {
    return this.rtdbTransport.updateSelectedAbility(abilityId);
  }

  public async updateAttackCarId(
    attackCarId: AttackCarId
  ): Promise<AckResult<{ room: RoomStateSnapshot }>> {
    return this.rtdbTransport.updateAttackCarId(attackCarId);
  }

  public submitAttackAction(action: AttackActionRequest): void {
    this.rtdbTransport.submitAttackAction(action);
  }

  public publishAttackState(snapshot: AttackCompactSnapshot): void {
    this.rtdbTransport.publishAttackState(snapshot);
  }

  public getLatestAttackSnapshot(): AttackCompactSnapshot | null {
    return this.rtdbTransport.getLatestAttackSnapshot();
  }

  public getDiagnostics() {
    return this.rtdbTransport.getDiagnostics();
  }

  public dispose(): void {
    this.disposed = true;
    this.interpolation.clear();
    this.rtdbTransport.disconnect();
  }
}
