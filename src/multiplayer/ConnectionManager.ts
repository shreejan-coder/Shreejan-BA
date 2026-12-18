import { io, type Socket } from 'socket.io-client';
import { getFirebaseAuth } from '../firebase/client';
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
const MAX_RECONNECT_ATTEMPTS = 4;

export function getConfiguredMultiplayerServerUrl(): string | null {
  const env =
    ((import.meta as unknown as { env?: Record<string, string | undefined> })
      ?.env as Record<string, string | undefined> | undefined) ?? {};
  const raw = (env.VITE_MULTIPLAYER_SERVER_URL ?? '').trim();
  if (!raw) return null;
  const normalized = raw
    .replace(/^wss:\/\//i, 'https://')
    .replace(/^ws:\/\//i, 'http://')
    .replace(/\/+$/, '');
  if (!/^https?:\/\/.+/i.test(normalized)) return null;
  return normalized;
}

export async function probeSameOriginSocketIoBackend(
  timeoutMs = 6000
): Promise<boolean> {
  if (typeof window === 'undefined' || typeof fetch === 'undefined') {
    return false;
  }
  const tryOnce = async (): Promise<boolean> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch('/api/health', {
        method: 'GET',
        cache: 'no-store',
        signal: controller.signal,
      });
      if (!res.ok) return false;
      const ct = res.headers.get('content-type') ?? '';
      if (!ct.toLowerCase().includes('application/json')) return false;
      const json = (await res.json()) as {
        ok?: unknown;
        protocolVersion?: unknown;
      };
      return json.ok === true && typeof json.protocolVersion === 'number';
    } finally {
      clearTimeout(timer);
    }
  };

  try {
    return await tryOnce();
  } catch (err) {
    console.info('[ConnectionManager] /api/health probe retry after transient error:', err);
    await new Promise((r) => setTimeout(r, 250));
    try {
      return await tryOnce();
    } catch {
      return false;
    }
  }
}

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

function formatSocketErrorMessage(
  rawMessage: string | undefined,
  targetUrl: string | null
): string {
  const host =
    typeof window !== 'undefined' ? window.location.hostname : 'this host';
  const isLocalHost = host === 'localhost' || host === '127.0.0.1';
  if (!targetUrl && !isLocalHost) {
    return `WebSocket server unavailable on ${host} (${rawMessage || 'no Socket.IO backend'}). Deploy the multiplayer server and set VITE_MULTIPLAYER_SERVER_URL, or switch to Firebase RTDB.`;
  }
  const dest = targetUrl ?? (typeof window !== 'undefined' ? window.location.origin : 'server');
  return `WebSocket connection failed (${rawMessage || 'timeout'}) at ${dest}. Verify the Socket.IO server is running, uses HTTPS/WSS, and allows CORS from ${host}.`;
}

export class ConnectionManager {
  public socket: Socket<ServerToClientEvents, ClientToServerEvents> | null = null;
  private status: ConnectionStatus = 'disconnected';
  // Keep sessionToken strictly in memory (never in localStorage/sessionStorage)
  private identity: ConnectionIdentity | null = null;
  private desiredDisplayName: string;
  private firebaseUid: string | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private connectWatchdog: ReturnType<typeof setTimeout> | null = null;
  private pingMs = 0;
  private clockOffsetMs = 0;
  private callbacks: ConnectionManagerCallbacks;
  private targetServerUrl: string | null = null;

  constructor(callbacks: ConnectionManagerCallbacks = {}) {
    this.callbacks = callbacks;
    this.desiredDisplayName = loadSavedNickname();
  }

  public getStatus(): ConnectionStatus {
    return this.status;
  }

  public getTargetServerUrl(): string | null {
    return this.targetServerUrl ?? getConfiguredMultiplayerServerUrl();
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
      void this.identifyNow();
    }
  }

  private updateStatus(status: ConnectionStatus, errorMessage: string | null = null): void {
    this.status = status;
    this.callbacks.onStatusChange?.(status, errorMessage);
  }

  private clearWatchdog(): void {
    if (this.connectWatchdog) {
      clearTimeout(this.connectWatchdog);
      this.connectWatchdog = null;
    }
  }

  private armWatchdog(targetUrl: string | null): void {
    this.clearWatchdog();
    this.connectWatchdog = setTimeout(() => {
      if (
        this.socket &&
        !this.socket.connected &&
        (this.status === 'connecting' || this.status === 'reconnecting')
      ) {
        this.stopPingLoop();
        this.socket.removeAllListeners();
        this.socket.io.off('reconnect_attempt');
        this.socket.io.off('reconnect_failed');
        this.socket.disconnect();
        this.socket = null;
        this.updateStatus(
          'error',
          formatSocketErrorMessage('connection timeout', targetUrl)
        );
      }
    }, 9000);
  }

  public connect(explicitServerUrl?: string | null): Socket<ServerToClientEvents, ClientToServerEvents> {
    const resolvedUrl =
      explicitServerUrl !== undefined
        ? explicitServerUrl
        : getConfiguredMultiplayerServerUrl();
    this.targetServerUrl = resolvedUrl;

    if (this.socket) {
      if (this.socket.connected) {
        return this.socket;
      }
      if (this.status === 'error' || this.status === 'disconnected') {
        this.socket.removeAllListeners();
        this.socket.disconnect();
        this.socket = null;
      } else {
        this.updateStatus('connecting');
        this.armWatchdog(resolvedUrl);
        this.socket.connect();
        return this.socket;
      }
    }

    this.updateStatus('connecting');
    this.armWatchdog(resolvedUrl);

    const ioOptions = {
      path: '/socket.io',
      transports: ['websocket', 'polling'] as ('websocket' | 'polling')[],
      reconnection: true,
      reconnectionAttempts: MAX_RECONNECT_ATTEMPTS,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 3000,
      timeout: 8000,
      withCredentials: true,
    };

    const socket: Socket<ServerToClientEvents, ClientToServerEvents> = resolvedUrl
      ? io(resolvedUrl, ioOptions)
      : io(ioOptions);

    socket.on('connect', () => {
      this.clearWatchdog();
      this.updateStatus('connected', null);
      void this.identifyNow();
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

    socket.on('disconnect', (reason) => {
      this.stopPingLoop();
      if (reason === 'io client disconnect') {
        this.clearWatchdog();
        this.updateStatus('disconnected');
        return;
      }
      this.updateStatus('reconnecting', 'Connection lost. Attempting to reconnect...');
      this.armWatchdog(resolvedUrl);
    });

    socket.io.on('reconnect_attempt', (attempt) => {
      this.updateStatus(
        'reconnecting',
        `Reconnecting to WebSocket server (${attempt}/${MAX_RECONNECT_ATTEMPTS})...`
      );
    });

    socket.io.on('reconnect_failed', () => {
      this.clearWatchdog();
      this.stopPingLoop();
      this.updateStatus(
        'error',
        formatSocketErrorMessage('reconnection failed', resolvedUrl)
      );
    });

    socket.on('connect_error', (err) => {
      const msg = formatSocketErrorMessage(err?.message, resolvedUrl);
      this.updateStatus('reconnecting', msg);
    });

    this.socket = socket;
    return socket;
  }

  public async identifyNow(): Promise<void> {
    if (!this.socket?.connected) return;
    let firebaseIdToken: string | null = null;
    try {
      const currentUser = getFirebaseAuth()?.currentUser ?? null;
      if (currentUser) {
        firebaseIdToken = await currentUser.getIdToken();
      }
    } catch {
      firebaseIdToken = null;
    }

    if (!this.socket?.connected) return;
    this.socket.emit(
      'auth:identify',
      {
        playerId: this.identity?.playerId,
        sessionToken: this.identity?.sessionToken,
        displayName: this.desiredDisplayName,
        firebaseUid: this.firebaseUid,
        firebaseIdToken,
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
    this.clearWatchdog();
    this.stopPingLoop();
    if (this.socket) {
      this.socket.removeAllListeners();
      this.socket.io.off('reconnect_attempt');
      this.socket.io.off('reconnect_failed');
      this.socket.disconnect();
      this.socket = null;
    }
    this.updateStatus('disconnected', null);
  }
}
