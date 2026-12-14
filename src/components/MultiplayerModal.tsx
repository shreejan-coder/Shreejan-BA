import { useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  Coins,
  Copy,
  Crown,
  LogIn,
  Play,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Trophy,
  UserMinus,
  Users,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import type { FirebaseAvailability } from '../firebase/client';
import { EVENTS_META, formatRallyTime } from '../game/career';
import { GLB_CAR_SPEC_BY_ID, GLB_CAR_SPECS } from '../game/glbCarCatalog';
import {
  canStartMultiplayerRace,
  DEFAULT_MAX_PLAYERS,
  MAX_MULTIPLAYER_PLAYERS,
  MIN_MULTIPLAYER_PLAYERS,
  validateRoomCode,
} from '../game/multiplayerPure';
import type {
  LobbySnapshot,
  MultiplayerConnectionState,
  MultiplayerStandingsEntry,
} from '../game/multiplayerTypes';
import type {
  BotDifficulty,
  CareerState,
  EventId,
  GlbCarId,
} from '../game/types';

export interface MultiplayerModalProps {
  career: CareerState;
  user: {
    uid: string;
    displayName: string;
    photoUrl?: string | null;
  } | null;
  authLoading: boolean;
  authError: string | null;
  firebaseAvailability: FirebaseAvailability;
  connectionState: MultiplayerConnectionState;
  lobbySnapshot: LobbySnapshot | null;
  lobbyError: string | null;
  busyAction: boolean;
  finalStandings: {
    standings: MultiplayerStandingsEntry[];
    coinsEarned: number;
    wonRace: boolean;
    stageTime: number;
    playerPosition: number;
    alreadyAwarded: boolean;
  } | null;
  onSignIn: () => void;
  onRetryAvailability: () => void;
  onCreateLobby: (opts: {
    eventId: EventId;
    difficulty: BotDifficulty;
    maxPlayers: number;
  }) => Promise<void>;
  onJoinLobby: (code: string) => Promise<void>;
  onLeaveLobby: () => Promise<void>;
  onToggleReady: (ready: boolean) => Promise<void>;
  onSelectCar: (carId: GlbCarId) => Promise<void>;
  onUpdateHostConfig: (patch: {
    eventId?: EventId;
    difficulty?: BotDifficulty;
    maxPlayers?: number;
  }) => Promise<void>;
  onKickPlayer: (targetUid: string, slotIndex: number) => Promise<void>;
  onStartRace: () => Promise<void>;
  onResetLobbyForNextRace: () => Promise<void>;
  onClearError: () => void;
  onClose: () => void;
}

export function MultiplayerModal({
  career,
  user,
  authLoading,
  authError,
  firebaseAvailability,
  connectionState,
  lobbySnapshot,
  lobbyError,
  busyAction,
  finalStandings,
  onSignIn,
  onRetryAvailability,
  onCreateLobby,
  onJoinLobby,
  onLeaveLobby,
  onToggleReady,
  onSelectCar,
  onUpdateHostConfig,
  onKickPlayer,
  onStartRace,
  onResetLobbyForNextRace,
  onClearError,
  onClose,
}: MultiplayerModalProps) {
  const [hostEventId, setHostEventId] = useState<EventId>(career.selectedEvent);
  const [hostDifficulty, setHostDifficulty] = useState<BotDifficulty>(career.botDifficulty);
  const [hostMaxPlayers, setHostMaxPlayers] = useState<number>(DEFAULT_MAX_PLAYERS);
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [joinValidationError, setJoinValidationError] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  const onlineReady =
    firebaseAvailability.configured && firebaseAvailability.rtdbAvailable;

  const playersList = useMemo(() => {
    if (!lobbySnapshot) return [];
    return Object.values(lobbySnapshot.players).sort(
      (a, b) => a.slotIndex - b.slotIndex
    );
  }, [lobbySnapshot]);

  const isHost = Boolean(
    user && lobbySnapshot && lobbySnapshot.meta.hostUid === user.uid
  );
  const mePlayer =
    user && lobbySnapshot ? lobbySnapshot.players[user.uid] ?? null : null;

  const startGate = useMemo(() => {
    if (!user || !lobbySnapshot) {
      return { canStart: false, reason: 'Join a lobby first.' };
    }
    return canStartMultiplayerRace(
      lobbySnapshot.meta,
      lobbySnapshot.players,
      user.uid
    );
  }, [lobbySnapshot, user]);

  const handleCopyCode = async () => {
    if (!lobbySnapshot) return;
    try {
      await navigator.clipboard.writeText(lobbySnapshot.meta.roomCode);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      setCopiedCode(false);
    }
  };

  const handleJoinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    onClearError();
    const check = validateRoomCode(joinCodeInput);
    if (!check.valid) {
      setJoinValidationError(check.error ?? 'Enter a valid 6-character code.');
      return;
    }
    setJoinValidationError(null);
    await onJoinLobby(check.code);
  };

  const renderConnectionBadge = () => {
    if (connectionState === 'connected') {
      return (
        <span className="inline-flex items-center gap-1 rounded border border-emerald-400/60 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-300">
          <Wifi className="w-3 h-3" />
          <span>Online</span>
        </span>
      );
    }
    if (connectionState === 'reconnecting') {
      return (
        <span className="inline-flex items-center gap-1 rounded border border-amber-400/60 bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-300">
          <RefreshCw className="w-3 h-3 animate-spin" />
          <span>Reconnecting</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 rounded border border-red-400/60 bg-red-500/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-red-300">
        <WifiOff className="w-3 h-3" />
        <span>{connectionState === 'unconfigured' ? 'Setup Needed' : 'Offline'}</span>
      </span>
    );
  };

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-2 sm:p-4 safe-pt safe-pb safe-px"
      style={{ backgroundColor: 'rgba(10, 12, 16, 0.72)' }}
      role="dialog"
      aria-modal="true"
      aria-label="Online Multiplayer"
      data-testid="multiplayer-modal"
    >
      <div
        className="w-full max-w-2xl rounded-lg border border-zinc-700 p-3 sm:p-5 text-zinc-100 max-h-[94dvh] overflow-y-auto shadow-2xl"
        style={{ backgroundColor: 'rgba(16, 18, 24, 0.96)' }}
      >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-zinc-800">
          <div className="flex items-center gap-2 min-w-0">
            <Users className="w-4 h-4 sm:w-5 sm:h-5 text-amber-400 shrink-0" />
            <h2 className="font-display text-lg sm:text-2xl font-extrabold italic tracking-wide text-amber-400 truncate">
              ONLINE MULTIPLAYER
            </h2>
            {renderConnectionBadge()}
          </div>

          <button
            type="button"
            data-testid="mp-btn-back-menu"
            onClick={onClose}
            className="min-h-[38px] sm:min-h-[42px] inline-flex items-center gap-1.5 rounded-md border border-zinc-600 bg-zinc-900 hover:bg-zinc-800 text-zinc-100 text-xs font-semibold px-2.5 sm:px-3 py-1.5 cursor-pointer"
          >
            <X className="w-4 h-4" />
            <span>Back</span>
          </button>
        </div>

        {/* Error Banner */}
        {(lobbyError || authError) && (
          <div
            role="alert"
            data-testid="mp-error-banner"
            className="mt-3 flex items-start gap-2 rounded-md border border-red-500/70 bg-red-950/55 px-3 py-2.5 text-xs text-red-100"
          >
            <AlertCircle className="w-4 h-4 text-red-300 shrink-0 mt-0.5" />
            <div className="flex-1 leading-relaxed">{lobbyError ?? authError}</div>
            <button
              type="button"
              onClick={onClearError}
              aria-label="Dismiss error"
              className="p-1 text-red-200 hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Case 1: Firebase / Realtime Database Not Configured */}
        {!onlineReady ? (
          <div
            data-testid="mp-setup-required"
            className="mt-3 rounded-md border border-amber-400/50 bg-zinc-900/90 p-3 sm:p-4 space-y-2.5"
          >
            <div className="flex items-center gap-2 text-amber-300 font-bold text-sm">
              <ShieldAlert className="w-5 h-5 shrink-0" />
              <span>Firebase Online Services Not Configured Yet</span>
            </div>
            <p className="text-xs text-zinc-300 leading-relaxed">
              {firebaseAvailability.reason ??
                'Online multiplayer requires Firebase Authentication (Google Sign-In) and Firebase Realtime Database. Single-player Career and Free Roam continue to work locally anytime.'}
            </p>
            <div className="rounded border border-zinc-700 bg-zinc-950/80 p-3 text-[11px] text-zinc-300 space-y-1.5">
              <div className="font-bold uppercase tracking-wider text-amber-300">
                Required Firebase Console Settings
              </div>
              <ol className="list-decimal list-inside space-y-1">
                <li>
                  Enable <strong>Authentication &rarr; Google</strong> sign-in provider and add this app&apos;s domain under Authorized Domains.
                </li>
                <li>
                  Create a <strong>Firestore Database</strong> and apply rules from <code className="text-amber-200">firestore.rules</code>.
                </li>
                <li>
                  Create a <strong>Realtime Database</strong> (RTDB) and apply rules from <code className="text-amber-200">database.rules.json</code>.
                </li>
                <li>
                  Provide your Firebase web config via <code className="text-amber-200">VITE_FIREBASE_*</code> secrets or <code className="text-amber-200">firebase-applet-config.json</code>.
                </li>
              </ol>
            </div>
            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                data-start="true"
                data-testid="mp-btn-retry-connection"
                onClick={onRetryAvailability}
                className="min-h-[44px] inline-flex items-center gap-2 rounded-md bg-amber-400 hover:bg-amber-300 text-zinc-950 font-bold text-xs px-4 py-2 cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
                <span>Retry Connection</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] inline-flex items-center gap-2 rounded-md border border-zinc-600 bg-zinc-800 hover:bg-zinc-700 text-zinc-100 font-semibold text-xs px-4 py-2 cursor-pointer"
              >
                <span>Back to Main Menu</span>
              </button>
            </div>
          </div>
        ) : !user ? (
          /* Case 2: Signed Out Prompt */
          <div
            data-testid="mp-signin-required"
            className="mt-4 rounded-md border border-zinc-700 bg-zinc-900/90 p-5 text-center space-y-3"
          >
            <h3 className="font-display text-xl font-extrabold italic text-white">
              SIGN IN TO RACE ONLINE
            </h3>
            <p className="text-xs text-zinc-300 max-w-md mx-auto leading-relaxed">
              Sign in with your Google account to host private 6-character rooms, sync your garage across devices, and race live against other players.
            </p>
            <div className="pt-2 flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                data-start="true"
                data-testid="mp-btn-google-signin"
                disabled={authLoading}
                onClick={onSignIn}
                className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-md bg-amber-400 hover:bg-amber-300 text-zinc-950 font-display text-base font-extrabold italic tracking-wide px-5 py-2.5 cursor-pointer disabled:opacity-60"
              >
                <LogIn className="w-4 h-4" />
                <span>{authLoading ? 'Signing In...' : 'Sign In with Google'}</span>
              </button>
            </div>
          </div>
        ) : finalStandings ? (
          /* Case 3: Post-Race Online Results inside Lobby */
          <div data-testid="mp-results-view" className="mt-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-400/50 bg-amber-400/10 p-3.5">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
                  {EVENTS_META.find((e) => e.id === lobbySnapshot?.meta.eventId)?.name ?? 'Stage'} · Online Race Results
                </div>
                <div className="font-display text-2xl sm:text-3xl font-extrabold italic text-white mt-0.5">
                  {finalStandings.wonRace
                    ? '1ST PLACE VICTORY!'
                    : `FINISHED #${finalStandings.playerPosition} OF ${finalStandings.standings.length}`}
                </div>
              </div>
              <div className="text-right font-mono-tabular">
                <div className="text-xs text-zinc-300">
                  Time: <span className="font-bold text-white">{formatRallyTime(finalStandings.stageTime)}</span>
                </div>
                <div className="mt-0.5 inline-flex items-center gap-1 text-sm font-extrabold text-amber-300">
                  <Coins className="w-4 h-4" />
                  {finalStandings.alreadyAwarded
                    ? 'Already claimed'
                    : `+${finalStandings.coinsEarned} Coins`}
                </div>
              </div>
            </div>

            <div className="rounded-md border border-zinc-700 bg-zinc-900/85 p-3 space-y-1.5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-400 px-1 mb-1">
                Live Classification
              </div>
              {finalStandings.standings.map((row, idx) => (
                <div
                  key={row.uid}
                  className={`flex items-center justify-between gap-2 rounded px-2.5 py-2 text-xs font-mono-tabular ${
                    row.isLocal
                      ? 'border border-amber-400/60 bg-amber-400/15 text-amber-200 font-bold'
                      : 'border border-zinc-800 bg-zinc-950/65 text-zinc-200'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-6 text-zinc-400 shrink-0">#{idx + 1}</span>
                    {idx === 0 && <Trophy className="w-3.5 h-3.5 text-amber-400 shrink-0" />}
                    <span className="font-sans truncate">{row.displayName}</span>
                    <span className="font-sans text-[11px] text-zinc-400 truncate">
                      · {row.carName}
                    </span>
                  </div>
                  <span className="shrink-0">
                    {row.finishTimeSec !== null
                      ? formatRallyTime(row.finishTimeSec)
                      : !row.connected
                        ? 'Disconnected'
                        : row.raceStatus === 'retired'
                          ? 'Retired'
                          : 'Racing...'}
                  </span>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              {isHost && (
                <button
                  type="button"
                  data-allow-longpress="true"
                  data-start="true"
                  data-testid="mp-btn-play-again"
                  disabled={busyAction}
                  onClick={() => void onResetLobbyForNextRace()}
                  className="min-h-[44px] inline-flex items-center gap-2 rounded-md bg-amber-400 hover:bg-amber-300 text-zinc-950 font-display text-base font-extrabold italic tracking-wide px-5 py-2 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>Return Lobby to Waiting</span>
                </button>
              )}
              <button
                type="button"
                data-allow-longpress="true"
                data-start={!isHost ? 'true' : undefined}
                data-testid="mp-btn-leave-results"
                disabled={busyAction}
                onClick={() => void onLeaveLobby()}
                className="min-h-[44px] inline-flex items-center gap-2 rounded-md border border-zinc-600 bg-zinc-800 hover:bg-zinc-700 text-zinc-100 font-semibold text-xs px-4 py-2 cursor-pointer"
              >
                <span>Leave Lobby</span>
              </button>
            </div>
          </div>
        ) : lobbySnapshot ? (
          /* Case 4: Active Waiting Lobby Room */
          <div data-testid="mp-lobby-view" className="mt-3 space-y-3">
            {/* Room Code + Stage Summary */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-md border border-amber-400/55 bg-zinc-900/90 p-2.5 sm:p-3.5">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                  Share Room Code
                </div>
                <div className="flex items-center gap-2 mt-0.5">
                  <span
                    data-testid="mp-room-code"
                    className="font-mono-tabular text-xl sm:text-3xl font-extrabold tracking-[0.2em] text-amber-300"
                  >
                    {lobbySnapshot.meta.roomCode}
                  </span>
                  <button
                    type="button"
                    data-testid="mp-btn-copy-code"
                    onClick={() => void handleCopyCode()}
                    className="min-h-[44px] inline-flex items-center gap-1.5 rounded border border-zinc-600 bg-zinc-800 hover:bg-zinc-700 px-3 py-1.5 text-xs font-semibold text-zinc-100 cursor-pointer"
                  >
                    {copiedCode ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copy Code</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              <div className="text-left sm:text-right text-xs">
                <div className="font-bold text-white">
                  {EVENTS_META.find((e) => e.id === lobbySnapshot.meta.eventId)?.name ??
                    lobbySnapshot.meta.eventId}
                </div>
                <div className="text-zinc-400 capitalize">
                  {lobbySnapshot.meta.difficulty} · {playersList.length}/{lobbySnapshot.meta.maxPlayers} Drivers
                </div>
              </div>
            </div>

            {/* Host Controls vs Guest Read-Only Info */}
            {isHost && lobbySnapshot.meta.status === 'waiting' && (
              <div className="rounded-md border border-zinc-800 bg-zinc-900/75 p-3 space-y-3">
                <div className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
                  Host Race Settings
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <label className="text-xs">
                    <span className="block text-[10px] uppercase tracking-wider text-zinc-400 mb-1">
                      Unlocked Stage
                    </span>
                    <select
                      aria-label="Host stage selection"
                      value={lobbySnapshot.meta.eventId}
                      onChange={(e) =>
                        void onUpdateHostConfig({ eventId: e.target.value as EventId })
                      }
                      className="w-full min-h-[44px] rounded border border-zinc-700 bg-zinc-950 px-2.5 py-2 text-xs text-white"
                    >
                      {EVENTS_META.filter((ev) =>
                        career.unlockedEvents.includes(ev.id)
                      ).map((ev) => (
                        <option key={ev.id} value={ev.id}>
                          {ev.order}. {ev.name}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="text-xs">
                    <span className="block text-[10px] uppercase tracking-wider text-zinc-400 mb-1">
                      Difficulty
                    </span>
                    <select
                      aria-label="Host difficulty selection"
                      value={lobbySnapshot.meta.difficulty}
                      onChange={(e) =>
                        void onUpdateHostConfig({
                          difficulty: e.target.value as BotDifficulty,
                        })
                      }
                      className="w-full min-h-[44px] rounded border border-zinc-700 bg-zinc-950 px-2.5 py-2 text-xs text-white capitalize"
                    >
                      <option value="easy">Easy</option>
                      <option value="medium">Medium</option>
                      <option value="hard">Hard</option>
                    </select>
                  </label>

                  <label className="text-xs">
                    <span className="block text-[10px] uppercase tracking-wider text-zinc-400 mb-1">
                      Max Players (2–7)
                    </span>
                    <select
                      aria-label="Max players"
                      value={lobbySnapshot.meta.maxPlayers}
                      onChange={(e) =>
                        void onUpdateHostConfig({
                          maxPlayers: Number(e.target.value),
                        })
                      }
                      className="w-full min-h-[44px] rounded border border-zinc-700 bg-zinc-950 px-2.5 py-2 text-xs text-white"
                    >
                      {Array.from(
                        { length: MAX_MULTIPLAYER_PLAYERS - MIN_MULTIPLAYER_PLAYERS + 1 },
                        (_, idx) => MIN_MULTIPLAYER_PLAYERS + idx
                      ).map((count) => (
                        <option key={count} value={count}>
                          {count} Players
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              </div>
            )}

            {/* Player Roster */}
            <div className="rounded-md border border-zinc-800 bg-zinc-900/80 p-3 space-y-2">
              <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                <span>Drivers in Lobby</span>
                <span>
                  {playersList.filter((p) => p.connected).length} Connected
                </span>
              </div>
              <div className="space-y-1.5 max-h-48 overflow-y-auto">
                {playersList.map((p) => {
                  const pIsHost = p.uid === lobbySnapshot.meta.hostUid;
                  const pCarName =
                    GLB_CAR_SPEC_BY_ID[p.carId]?.label ?? p.carId;
                  return (
                    <div
                      key={p.uid}
                      className="flex flex-wrap items-center justify-between gap-2 rounded border border-zinc-800 bg-zinc-950/75 px-3 py-2 text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                            p.connected ? 'bg-emerald-400' : 'bg-red-400'
                          }`}
                          title={p.connected ? 'Connected' : 'Disconnected'}
                        />
                        <span className="font-bold text-white truncate">
                          {p.displayName}
                        </span>
                        {pIsHost && (
                          <span className="inline-flex items-center gap-1 rounded border border-amber-400/60 bg-amber-400/15 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                            <Crown className="w-3 h-3" />
                            HOST
                          </span>
                        )}
                        <span className="text-[11px] text-zinc-400 truncate">
                          · {pCarName}
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        <span
                          className={`rounded px-2 py-0.5 text-[10px] font-bold uppercase ${
                            pIsHost || p.ready
                              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/50'
                              : 'bg-zinc-800 text-zinc-400 border border-zinc-700'
                          }`}
                        >
                          {pIsHost ? 'Ready' : p.ready ? 'Ready' : 'Not Ready'}
                        </span>
                        {isHost && p.uid !== user.uid && lobbySnapshot.meta.status === 'waiting' && (
                          <button
                            type="button"
                            onClick={() => void onKickPlayer(p.uid, p.slotIndex)}
                            aria-label={`Kick ${p.displayName}`}
                            title="Kick player"
                            className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded border border-red-700/70 bg-red-950/50 hover:bg-red-900/70 text-red-200 cursor-pointer"
                          >
                            <UserMinus className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Local Player Unlocked Car Selector */}
            <div className="rounded-md border border-zinc-800 bg-zinc-900/80 p-3">
              <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-2">
                Your Vehicle (Unlocked Only)
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                {GLB_CAR_SPECS.filter((s) => career.ownedCars.includes(s.id)).map(
                  (spec) => {
                    const selected = (mePlayer?.carId ?? career.selectedGlbCar) === spec.id;
                    return (
                      <button
                        key={spec.id}
                        type="button"
                        onClick={() => void onSelectCar(spec.id)}
                        className={`min-h-[44px] rounded border px-2.5 py-1.5 text-left text-xs transition-colors cursor-pointer ${
                          selected
                            ? 'border-amber-400 bg-amber-400/20 text-amber-200 font-bold'
                            : 'border-zinc-700 bg-zinc-950/70 text-zinc-300 hover:border-zinc-500'
                        }`}
                      >
                        <div className="truncate">{spec.label}</div>
                        <div className="text-[10px] font-mono-tabular text-zinc-400">
                          {spec.performance.topSpeedKmh} km/h
                        </div>
                      </button>
                    );
                  }
                )}
              </div>
            </div>

            {/* Bottom Lobby Actions */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 pt-1">
              <div className="flex flex-wrap items-center gap-2">
                {!isHost && mePlayer && (
                  <button
                    type="button"
                    data-testid="mp-btn-toggle-ready"
                    disabled={busyAction}
                    onClick={() => void onToggleReady(!mePlayer.ready)}
                    className={`min-h-[44px] inline-flex items-center gap-2 rounded-md font-display text-base font-extrabold italic tracking-wide px-5 py-2 cursor-pointer ${
                      mePlayer.ready
                        ? 'border border-emerald-400 bg-emerald-500/20 text-emerald-200'
                        : 'bg-amber-400 hover:bg-amber-300 text-zinc-950'
                    }`}
                  >
                    <Check className="w-4 h-4" />
                    <span>{mePlayer.ready ? 'Ready (Click to Cancel)' : 'Ready Up'}</span>
                  </button>
                )}

                {isHost && (
                  <div className="flex flex-col gap-1">
                    <button
                      type="button"
                      data-testid="mp-btn-start-race"
                      disabled={busyAction || !startGate.canStart}
                      onClick={() => void onStartRace()}
                      className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-md bg-amber-400 hover:bg-amber-300 disabled:bg-zinc-800 disabled:text-zinc-500 text-zinc-950 font-display text-base font-extrabold italic tracking-wide px-6 py-2 cursor-pointer disabled:cursor-not-allowed"
                    >
                      <Play className="w-4 h-4 fill-current" />
                      <span>Start Race</span>
                    </button>
                    {!startGate.canStart && startGate.reason && (
                      <span className="text-[11px] text-amber-300/90">
                        {startGate.reason}
                      </span>
                    )}
                  </div>
                )}
              </div>

              <button
                type="button"
                data-testid="mp-btn-leave-lobby"
                disabled={busyAction}
                onClick={() => void onLeaveLobby()}
                className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-md border border-red-700/70 bg-red-950/40 hover:bg-red-900/60 text-red-200 font-semibold text-xs px-4 py-2 cursor-pointer"
              >
                <span>Leave Lobby</span>
              </button>
            </div>
          </div>
        ) : (
          /* Case 5: Signed-In Hub — Host Lobby or Join by Code */
          <div data-testid="mp-hub-view" className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* Host Lobby Card */}
            <div className="rounded-md border border-zinc-700/90 bg-zinc-900/85 p-3 sm:p-4 flex flex-col justify-between gap-2.5">
              <div className="space-y-3">
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-amber-400">
                    Create Private Room
                  </div>
                  <h3 className="font-display text-lg font-extrabold italic text-white">
                    HOST LOBBY
                  </h3>
                </div>

                <label className="block text-xs">
                  <span className="block text-[10px] uppercase tracking-wider text-zinc-400 mb-1">
                    Stage (Unlocked)
                  </span>
                  <select
                    aria-label="Host stage"
                    value={hostEventId}
                    onChange={(e) => setHostEventId(e.target.value as EventId)}
                    className="w-full min-h-[44px] rounded border border-zinc-700 bg-zinc-950 px-2.5 py-2 text-xs text-white"
                  >
                    {EVENTS_META.filter((ev) =>
                      career.unlockedEvents.includes(ev.id)
                    ).map((ev) => (
                      <option key={ev.id} value={ev.id}>
                        {ev.order}. {ev.name}
                      </option>
                    ))}
                  </select>
                </label>

                <div className="grid grid-cols-2 gap-2">
                  <label className="block text-xs">
                    <span className="block text-[10px] uppercase tracking-wider text-zinc-400 mb-1">
                      Difficulty
                    </span>
                    <select
                      aria-label="Host difficulty"
                      value={hostDifficulty}
                      onChange={(e) =>
                        setHostDifficulty(e.target.value as BotDifficulty)
                      }
                      className="w-full min-h-[44px] rounded border border-zinc-700 bg-zinc-950 px-2.5 py-2 text-xs text-white capitalize"
                    >
                      <option value="easy">Easy</option>
                      <option value="medium">Medium</option>
                      <option value="hard">Hard</option>
                    </select>
                  </label>

                  <label className="block text-xs">
                    <span className="block text-[10px] uppercase tracking-wider text-zinc-400 mb-1">
                      Max Players
                    </span>
                    <select
                      aria-label="Host max players"
                      value={hostMaxPlayers}
                      onChange={(e) => setHostMaxPlayers(Number(e.target.value))}
                      className="w-full min-h-[44px] rounded border border-zinc-700 bg-zinc-950 px-2.5 py-2 text-xs text-white"
                    >
                      {Array.from(
                        { length: MAX_MULTIPLAYER_PLAYERS - MIN_MULTIPLAYER_PLAYERS + 1 },
                        (_, idx) => MIN_MULTIPLAYER_PLAYERS + idx
                      ).map((n) => (
                        <option key={n} value={n}>
                          {n} Drivers
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              </div>

              <button
                type="button"
                data-start="true"
                data-testid="mp-btn-host-lobby"
                disabled={busyAction}
                onClick={() =>
                  void onCreateLobby({
                    eventId: hostEventId,
                    difficulty: hostDifficulty,
                    maxPlayers: hostMaxPlayers,
                  })
                }
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-md bg-amber-400 hover:bg-amber-300 text-zinc-950 font-display text-base font-extrabold italic tracking-wide px-4 py-2.5 cursor-pointer disabled:opacity-60"
              >
                <Crown className="w-4 h-4" />
                <span>{busyAction ? 'Creating...' : 'Host Lobby'}</span>
              </button>
            </div>

            {/* Join Lobby Card */}
            <form
              onSubmit={(e) => void handleJoinSubmit(e)}
              className="rounded-md border border-zinc-700/90 bg-zinc-900/85 p-3 sm:p-4 flex flex-col justify-between gap-2.5"
            >
              <div className="space-y-3">
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-amber-400">
                    Enter 6-Char Room Code
                  </div>
                  <h3 className="font-display text-lg font-extrabold italic text-white">
                    JOIN LOBBY
                  </h3>
                </div>

                <label className="block text-xs">
                  <span className="block text-[10px] uppercase tracking-wider text-zinc-400 mb-1">
                    Room Code
                  </span>
                  <input
                    type="text"
                    data-testid="mp-input-room-code"
                    value={joinCodeInput}
                    maxLength={6}
                    placeholder="E.G. K7M4P9"
                    onChange={(e) => {
                      setJoinValidationError(null);
                      setJoinCodeInput(e.target.value.toUpperCase().replace(/\s+/g, ''));
                    }}
                    className="w-full min-h-[44px] rounded border border-zinc-600 focus:border-amber-400 bg-zinc-950 px-3 py-2 font-mono-tabular text-lg font-extrabold tracking-[0.22em] text-amber-200 uppercase outline-none"
                  />
                </label>

                {joinValidationError && (
                  <p
                    data-testid="mp-join-validation-error"
                    className="text-xs font-medium text-red-300"
                  >
                    {joinValidationError}
                  </p>
                )}

                <p className="text-[11px] text-zinc-400 leading-relaxed">
                  You&apos;ll race with your currently owned vehicles from the garage. Ambiguous characters O, 0, I, 1 are never used.
                </p>
              </div>

              <button
                type="button"
                data-testid="mp-btn-join-lobby"
                disabled={busyAction}
                onClick={(e) => void handleJoinSubmit(e)}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-md border border-amber-400/80 bg-amber-400/15 hover:bg-amber-400 hover:text-zinc-950 text-amber-200 font-display text-base font-extrabold italic tracking-wide px-4 py-2.5 transition-colors cursor-pointer disabled:opacity-60"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>{busyAction ? 'Joining...' : 'Join Lobby'}</span>
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
