import { io, type Socket } from 'socket.io-client';
import type {
  ClientToServerEvents,
  ConnectionStatus,
  ServerToClientEvents,
} from './types';

export interface ConnectionIdentity {
  playerId: string;
  sessionToken: string;
  displayName: string;
}

export interface ConnectionManagerCallbacks {
  onStatusChange?: (status: ConnectionStatus, errorMessage: string | null) => void;
  onPingUpdate?: (pingMs: number, clockOffsetMs: number) => void;
  onWelcome?: (
    payload: Parameters<ServerToClientEvents['auth:welcome']>[0]
  ) => void;
}

const NICKNAME_STORAGE_KEY = 'drift_race_nepal_mp_nickname_v1';

export function loadSavedNickname(): string {
  if (typeof window === 'undefined') return 'Driver';
  try {
    const raw = window.localStorage.getItem(NICKNAME_STORAGE_KEY);
    if (raw && raw.trim().length >= 2) return raw.trim().slice(0, 18);
  } catch {
    // ignore storage errors
  }
  return `Driver_${Math.floor(100 + Math.random() * 899)}`;
}

export function saveNicknameLocally(name: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(NICKNAME_STORAGE_KEY, name.trim().slice(0, 18));
  } catch {
    // ignore storage errors
  }
}

export class ConnectionManager {
  public socket: Socket<ServerToClientEvents, ClientToServerEvents> | null = null;
  private status: ConnectionStatus = 'disconnected';
  // Keep sessionToken strictly in memory (never in localStorage/sessionStorage)
  private identity: ConnectionIdentity | null = null;
  private desiredDisplayName: string;
  private firebaseUid: string | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private pingMs = 0;
  private clockOffsetMs = 0;
  private callbacks: ConnectionManagerCallbacks;

  constructor(callbacks: ConnectionManagerCallbacks = {}) {
    this.callbacks = callbacks;
    this.desiredDisplayName = loadSavedNickname();
  }

  public getStatus(): ConnectionStatus {
    return this.status;
  }

  public getPingMs(): number {
    return this.pingMs;
  }

  public getClockOffsetMs(): number {
    return this.clockOffsetMs;
  }

  public getIdentity(): ConnectionIdentity | null {
    return this.identity;
  }

  public getDisplayName(): string {
    return this.identity?.displayName ?? this.desiredDisplayName;
  }

  public setProfile(displayName: string, firebaseUid: string | null = null): void {
    const clean = displayName.trim().slice(0, 18) || this.desiredDisplayName;
    this.desiredDisplayName = clean;
    this.firebaseUid = firebaseUid;
    if (!firebaseUid) {
      saveNicknameLocally(clean);
    }
    if (this.socket?.connected) {
      this.identifyNow();
    }
  }

  private updateStatus(status: ConnectionStatus, errorMessage: string | null = null): void {
    this.status = status;
    this.callbacks.onStatusChange?.(status, errorMessage);
  }

  public connect(): Socket<ServerToClientEvents, ClientToServerEvents> {
    if (this.socket) {
      if (!this.socket.connected) {
        this.updateStatus('connecting');
        this.socket.connect();
      }
      return this.socket;
    }

    this.updateStatus('connecting');
    const socket: Socket<ServerToClientEvents, ClientToServerEvents> = io({
      path: '/socket.io',
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 800,
      reconnectionDelayMax: 4000,
      timeout: 15000,
      withCredentials: true,
    });

    socket.on('connect', () => {
      this.updateStatus('connected');
      this.identifyNow();
      this.startPingLoop();
    });

    socket.on('auth:welcome', (payload) => {
      this.identity = {
        playerId: payload.playerId,
        sessionToken: payload.sessionToken,
        displayName: payload.displayName,
      };
      this.clockOffsetMs = payload.serverNowMs - Date.now();
      this.callbacks.onWelcome?.(payload);
    });

    socket.on('disconnect', () => {
      this.stopPingLoop();
      this.updateStatus('reconnecting');
    });

    socket.io.on('reconnect_attempt', () => {
      this.updateStatus('reconnecting');
    });

    socket.on('connect_error', (err) => {
      this.updateStatus('error', err?.message || 'Unable to connect to multiplayer server.');
    });

    this.socket = socket;
    return socket;
  }

  public identifyNow(): void {
    if (!this.socket?.connected) return;
    this.socket.emit(
      'auth:identify',
      {
        playerId: this.identity?.playerId,
        sessionToken: this.identity?.sessionToken,
        displayName: this.desiredDisplayName,
        firebaseUid: this.firebaseUid,
      },
      (res) => {
        if (res?.ok && res.data) {
          this.identity = {
            playerId: res.data.playerId,
            sessionToken: res.data.sessionToken,
            displayName: res.data.displayName,
          };
        }
      }
    );
  }

  private startPingLoop(): void {
    this.stopPingLoop();
    const measure = () => {
      if (!this.socket?.connected) return;
      const t0 = Date.now();
      this.socket.emit('time:ping', { clientSentAtMs: t0 }, (res) => {
        const t1 = Date.now();
        if (!res) return;
        const rtt = Math.max(1, t1 - res.clientSentAtMs);
        this.pingMs = Math.round(rtt);
        const midpoint = (t0 + t1) * 0.5;
        const sampleOffset = res.serverNowMs - midpoint;
        this.clockOffsetMs =
          this.clockOffsetMs === 0
            ? sampleOffset
            : this.clockOffsetMs * 0.75 + sampleOffset * 0.25;
        this.callbacks.onPingUpdate?.(this.pingMs, this.clockOffsetMs);
      });
    };
    measure();
    this.pingTimer = setInterval(measure, 3000);
  }

  private stopPingLoop(): void {
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  public disconnect(): void {
    this.stopPingLoop();
    if (this.socket) {
      this.socket.removeAllListeners();
      this.socket.disconnect();
      this.socket = null;
    }
    this.updateStatus('disconnected');
  }
}
