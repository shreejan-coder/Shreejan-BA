import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  Cloud,
  CloudFog,
  CloudRain,
  Coins,
  Copy,
  Crown,
  Lock,
  Play,
  RefreshCw,
  RotateCcw,
  Shield,
  Sun,
  Trophy,
  UserMinus,
  Users,
  Wifi,
  WifiOff,
  X,
  Zap,
} from 'lucide-react';
import {
  CAR_COLOR_OPTIONS,
  EVENTS_META,
  formatRallyTime,
  TIME_OF_DAY_OPTIONS,
} from '../game/career';
import { GLB_CAR_SPEC_BY_ID, GLB_CAR_SPECS } from '../game/glbCarCatalog';
import type { CarColorId, CareerState, EventId, GlbCarId, TimeOfDayId } from '../game/types';
import { sanitizePlateCode, validateMpRoomCode } from '../multiplayer/protocol';
import {
  MP_MAX_PLAYERS,
  MP_MIN_PLAYERS,
  type ConnectionStatus,
  type CreateRoomPayload,
  type GameModeId,
  type JoinRoomPayload,
  type MultiplayerTransportMode,
  type PublicRoomSummary,
  type QuickPlayPayload,
  type RaceStandingsItem,
  type RoomSettings,
  type RoomStateSnapshot,
  type VehicleCustomization,
  type WeatherModeId,
} from '../multiplayer/types';

export interface MultiplayerModalProps {
  career: CareerState;
  transportMode: MultiplayerTransportMode;
  rtdbAvailable: boolean;
  connectionStatus: ConnectionStatus;
  pingMs: number;
  localPlayerId: string | null;
  savedNickname: string;
  authDisplayName: string | null;
  room: RoomStateSnapshot | null;
  publicRooms: PublicRoomSummary[];
  standings: RaceStandingsItem[];
  raceResultsSummary: {
    standings: RaceStandingsItem[];
    coinsEarned: number;
    wonRace: boolean;
    stageTime: number;
    playerPosition: number;
    alreadyAwarded: boolean;
  } | null;
  busyAction: boolean;
  errorMessage: string | null;
  onSwitchTransport: (mode: MultiplayerTransportMode) => Promise<void>;
  onRetryConnection: () => void;
  onSaveNickname: (name: string) => void;
  onRefreshRooms: () => Promise<void>;
  onQuickPlay: (payload: QuickPlayPayload) => Promise<void>;
  onCreateRoom: (payload: CreateRoomPayload) => Promise<void>;
  onJoinRoom: (payload: JoinRoomPayload) => Promise<void>;
  onLeaveRoom: () => Promise<void>;
  onToggleReady: (ready: boolean) => Promise<void>;
  onUpdateSettings: (patch: Partial<RoomSettings>) => Promise<void>;
  onUpdateCustomization: (patch: Partial<VehicleCustomization>) => Promise<void>;
  onKickPlayer: (targetPlayerId: string) => Promise<void>;
  onStartSession: () => Promise<void>;
  onResetToLobby: () => Promise<void>;
  onClearError: () => void;
  onClose: () => void;
}

type HubTab = 'browse' | 'create' | 'code';

const WEATHER_OPTIONS: { id: WeatherModeId; label: string }[] = [
  { id: 'clear', label: 'Clear' },
  { id: 'mist', label: 'Mountain Mist' },
  { id: 'rain', label: 'Monsoon Rain' },
];

export function MultiplayerModal({
  career,
  transportMode,
  rtdbAvailable,
  connectionStatus,
  pingMs,
  localPlayerId,
  savedNickname,
  authDisplayName,
  room,
  publicRooms,
  standings,
  raceResultsSummary,
  busyAction,
  errorMessage,
  onSwitchTransport,
  onRetryConnection,
  onSaveNickname,
  onRefreshRooms,
  onQuickPlay,
  onCreateRoom,
  onJoinRoom,
  onLeaveRoom,
  onToggleReady,
  onUpdateSettings,
  onUpdateCustomization,
  onKickPlayer,
  onStartSession,
  onResetToLobby,
  onClearError,
  onClose,
}: MultiplayerModalProps) {
  const [nicknameInput, setNicknameInput] = useState(
    () => authDisplayName || savedNickname || 'Driver'
  );
  const [nicknameSavedNotice, setNicknameSavedNotice] = useState(false);

  const [activeTab, setActiveTab] = useState<HubTab>('browse');
  const [quickMode, setQuickMode] = useState<GameModeId>('free_roam');

  // Create Room Form State
  const [roomName, setRoomName] = useState(
    () => `${(authDisplayName || savedNickname || 'Nepal').slice(0, 14)}'s Drift Room`
  );
  const [isPublic, setIsPublic] = useState(true);
  const [createPassword, setCreatePassword] = useState('');
  const [maxPlayers, setMaxPlayers] = useState(6);
  const [gameMode, setGameMode] = useState<GameModeId>('free_roam');
  const [mapId, setMapId] = useState<EventId>(career.selectedEvent);
  const [timeOfDay, setTimeOfDay] = useState<TimeOfDayId>(career.timeOfDay);
  const [weather, setWeather] = useState<WeatherModeId>('clear');
  const [collisionsEnabled, setCollisionsEnabled] = useState(false);

  // Join by Code Form State
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [joinPasswordInput, setJoinPasswordInput] = useState('');
  const [joinValidationError, setJoinValidationError] = useState<string | null>(null);

  // Prompt password when clicking a password-protected public room
  const [promptRoomCode, setPromptRoomCode] = useState<string | null>(null);
  const [promptPassword, setPromptPassword] = useState('');

  // Local vehicle customization draft before/inside room
  const [draftColorId, setDraftColorId] = useState<CarColorId>('crimson');
  const [draftPlateCode, setDraftPlateCode] = useState(
    () => GLB_CAR_SPEC_BY_ID[career.selectedGlbCar]?.plateCode ?? 'B MP 0101'
  );
  const [copiedCode, setCopiedCode] = useState(false);

  useEffect(() => {
    if (authDisplayName && authDisplayName.trim().length >= 2) {
      setNicknameInput(authDisplayName.trim().slice(0, 18));
    }
  }, [authDisplayName]);

  const mePlayer = useMemo(() => {
    if (!room || !localPlayerId) return null;
    return room.players.find((p) => p.playerId === localPlayerId) ?? null;
  }, [room, localPlayerId]);

  const isHost = Boolean(
    room && localPlayerId && room.hostId === localPlayerId
  );

  const selectedCarId: GlbCarId =
    mePlayer?.customization.carId ?? career.selectedGlbCar;
  const selectedColorId: CarColorId =
    mePlayer?.customization.colorId ?? draftColorId;
  const selectedPlateCode =
    mePlayer?.customization.plateCode ?? draftPlateCode;

  const startEligibility = useMemo(() => {
    if (!room || !localPlayerId) {
      return { canStart: false, reason: 'Join a room first.' };
    }
    if (room.hostId !== localPlayerId) {
      return { canStart: false, reason: 'Waiting for the room host to launch.' };
    }
    if (room.phase !== 'lobby') {
      return { canStart: false, reason: 'Session already launching.' };
    }
    if (room.settings.gameMode === 'stage_race') {
      const unready = room.players.filter(
        (p) => p.connected && !p.isHost && !p.isReady
      );
      if (unready.length > 0) {
        return {
          canStart: false,
          reason: `Waiting for ${unready.length} driver${unready.length > 1 ? 's' : ''} to click Ready.`,
        };
      }
    }
    return { canStart: true, reason: null };
  }, [room, localPlayerId]);

  const currentCustomization = (): Partial<VehicleCustomization> => ({
    carId: selectedCarId,
    colorId: selectedColorId,
    plateCode: sanitizePlateCode(selectedPlateCode, 'B MP 0101'),
  });

  const handleNicknameSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = nicknameInput.trim().slice(0, 18);
    if (clean.length < 2) return;
    setNicknameInput(clean);
    onSaveNickname(clean);
    setNicknameSavedNotice(true);
    window.setTimeout(() => setNicknameSavedNotice(false), 1600);
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    onClearError();
    const cleanNick = nicknameInput.trim().slice(0, 18);
    if (cleanNick.length >= 2) onSaveNickname(cleanNick);
    await onCreateRoom({
      displayName: cleanNick || savedNickname,
      password: createPassword.trim() || undefined,
      customization: currentCustomization(),
      settings: {
        roomName: roomName.trim() || undefined,
        isPublic,
        maxPlayers,
        gameMode,
        mapId,
        timeOfDay,
        weather,
        collisionsEnabled,
        trafficEnabled: false,
      },
    });
  };

  const handleJoinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    onClearError();
    const check = validateMpRoomCode(joinCodeInput);
    if (!check.valid) {
      setJoinValidationError(check.error ?? 'Enter a valid 6-character code.');
      return;
    }
    setJoinValidationError(null);
    const cleanNick = nicknameInput.trim().slice(0, 18);
    if (cleanNick.length >= 2) onSaveNickname(cleanNick);
    await onJoinRoom({
      roomCode: check.code,
      password: joinPasswordInput.trim() || undefined,
      displayName: cleanNick || savedNickname,
      customization: currentCustomization(),
    });
  };

  const handleJoinPublicRoom = async (summary: PublicRoomSummary) => {
    onClearError();
    if (summary.hasPassword) {
      setPromptRoomCode(summary.roomCode);
      setPromptPassword('');
      return;
    }
    const cleanNick = nicknameInput.trim().slice(0, 18);
    if (cleanNick.length >= 2) onSaveNickname(cleanNick);
    await onJoinRoom({
      roomCode: summary.roomCode,
      displayName: cleanNick || savedNickname,
      customization: currentCustomization(),
    });
  };

  const handlePromptPasswordJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!promptRoomCode) return;
    const code = promptRoomCode;
    const pw = promptPassword;
    setPromptRoomCode(null);
    setPromptPassword('');
    await onJoinRoom({
      roomCode: code,
      password: pw,
      displayName: nicknameInput.trim().slice(0, 18) || savedNickname,
      customization: currentCustomization(),
    });
  };

  const handleCopyCode = async () => {
    if (!room) return;
    try {
      await navigator.clipboard.writeText(room.roomCode);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      setCopiedCode(false);
    }
  };

  const handleCarSelect = async (carId: GlbCarId) => {
    if (!career.ownedCars.includes(carId)) return;
    const defaultPlate =
      GLB_CAR_SPEC_BY_ID[carId]?.plateCode ?? selectedPlateCode;
    setDraftPlateCode(defaultPlate);
    await onUpdateCustomization({ carId, plateCode: defaultPlate });
  };

  const handleColorSelect = async (colorId: CarColorId) => {
    setDraftColorId(colorId);
    if (room) {
      await onUpdateCustomization({ colorId });
    }
  };

  const handlePlateApply = async () => {
    const clean = sanitizePlateCode(draftPlateCode, 'B MP 0101');
    setDraftPlateCode(clean);
    if (room) {
      await onUpdateCustomization({ plateCode: clean });
    }
  };

  const transportShortLabel = transportMode === 'rtdb' ? 'RTDB' : 'WS';

  const renderConnectionBadge = () => {
    if (connectionStatus === 'connected') {
      return (
        <span
          data-testid="mp-connection-badge"
          className="inline-flex items-center gap-1 rounded border border-emerald-400/60 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-300"
        >
          <Wifi className="w-3 h-3" />
          <span>
            Online · {transportShortLabel}
            {pingMs > 0 ? ` · ${pingMs}ms` : ''}
          </span>
        </span>
      );
    }
    if (connectionStatus === 'connecting' || connectionStatus === 'reconnecting') {
      return (
        <span
          data-testid="mp-connection-badge"
          className="inline-flex items-center gap-1 rounded border border-amber-400/60 bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-300"
        >
          <RefreshCw className="w-3 h-3 animate-spin" />
          <span>
            {connectionStatus === 'connecting' ? 'Connecting' : 'Reconnecting'} ·{' '}
            {transportShortLabel}
          </span>
        </span>
      );
    }
    return (
      <span
        data-testid="mp-connection-badge"
        className="inline-flex items-center gap-1 rounded border border-red-400/60 bg-red-500/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-red-300"
      >
        <WifiOff className="w-3 h-3" />
        <span>
          {connectionStatus === 'error' ? 'Connection Error' : 'Offline'} ·{' '}
          {transportShortLabel}
        </span>
      </span>
    );
  };

  const activeResults =
    raceResultsSummary?.standings ??
    (room?.phase === 'results' ? standings : null);

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-2 sm:p-4 safe-pt safe-pb safe-px"
      style={{ backgroundColor: 'rgba(10, 12, 16, 0.76)' }}
      role="dialog"
      aria-modal="true"
      aria-label="Online Multiplayer"
      data-testid="multiplayer-modal"
    >
      <div
        className="w-full max-w-3xl rounded-lg border border-zinc-700 p-3 sm:p-5 text-zinc-100 max-h-[94dvh] overflow-y-auto shadow-2xl"
        style={{ backgroundColor: 'rgba(16, 18, 24, 0.97)' }}
      >
        {/* Top Modal Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-zinc-800">
          <div className="flex items-center gap-2 min-w-0">
            <Users className="w-5 h-5 text-amber-400 shrink-0" />
            <h2 className="font-display text-lg sm:text-2xl font-extrabold italic tracking-wide text-amber-400 truncate">
              ONLINE MULTIPLAYER
            </h2>
            {renderConnectionBadge()}
          </div>

          <div className="flex items-center gap-2">
            {!room && (
              <button
                type="button"
                data-testid="mp-btn-refresh"
                onClick={() => void onRefreshRooms()}
                disabled={busyAction}
                className="min-h-[38px] inline-flex items-center gap-1.5 rounded-md border border-zinc-600 bg-zinc-900 hover:bg-zinc-800 text-zinc-100 text-xs font-semibold px-2.5 py-1.5 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${busyAction ? 'animate-spin' : ''}`} />
                <span className="hidden sm:inline">Refresh</span>
              </button>
            )}
            <button
              type="button"
              data-testid="mp-btn-back-menu"
              onClick={onClose}
              className="min-h-[38px] inline-flex items-center gap-1.5 rounded-md border border-zinc-600 bg-zinc-900 hover:bg-zinc-800 text-zinc-100 text-xs font-semibold px-3 py-1.5 cursor-pointer"
            >
              <X className="w-4 h-4" />
              <span>Back</span>
            </button>
          </div>
        </div>

        {/* Error Banner */}
        {errorMessage && (
          <div
            role="alert"
            data-testid="mp-error-banner"
            className="mt-3 flex items-start gap-2 rounded-md border border-red-500/70 bg-red-950/60 px-3 py-2 text-xs text-red-100"
          >
            <AlertCircle className="w-4 h-4 text-red-300 shrink-0 mt-0.5" />
            <div className="flex-1 leading-relaxed">{errorMessage}</div>
            {(connectionStatus === 'error' || connectionStatus === 'disconnected') && (
              <button
                type="button"
                data-testid="mp-btn-retry-connection"
                onClick={onRetryConnection}
                className="rounded border border-red-300/60 bg-red-900/70 hover:bg-red-800 px-2.5 py-1 text-[11px] font-bold text-white shrink-0 cursor-pointer"
              >
                Retry Connection
              </button>
            )}
            <button
              type="button"
              onClick={onClearError}
              aria-label="Dismiss error"
              className="p-0.5 text-red-200 hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* VIEW 1: RESULTS SCREEN */}
        {room && (raceResultsSummary || room.phase === 'results') && activeResults ? (
          <div data-testid="mp-results-view" className="mt-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-400/50 bg-amber-400/10 px-4 py-3">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
                  {EVENTS_META.find((e) => e.id === room.settings.mapId)?.name ??
                    room.settings.mapId}{' '}
                  · Online Results
                </div>
                <div className="font-display text-2xl font-extrabold italic text-white flex items-center gap-2 mt-0.5">
                  <Trophy className="w-6 h-6 text-amber-400" />
                  <span>
                    {raceResultsSummary
                      ? raceResultsSummary.wonRace
                        ? '1ST PLACE VICTORY!'
                        : `FINISHED P${raceResultsSummary.playerPosition}`
                      : 'STAGE COMPLETE'}
                  </span>
                </div>
              </div>

              {raceResultsSummary && raceResultsSummary.coinsEarned > 0 && (
                <div className="flex items-center gap-2 rounded-md border border-amber-400/60 bg-zinc-950/80 px-3 py-2">
                  <Coins className="w-4 h-4 text-amber-400" />
                  <div>
                    <div className="text-[10px] uppercase text-zinc-400">Reward</div>
                    <div className="font-display text-base font-extrabold text-amber-300">
                      +{raceResultsSummary.coinsEarned} CR
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="rounded-lg border border-zinc-800 bg-zinc-900/75 divide-y divide-zinc-800">
              {activeResults.map((row) => {
                const carLabel =
                  GLB_CAR_SPEC_BY_ID[row.carId]?.label ?? row.carId;
                const isSelf = row.playerId === localPlayerId;
                return (
                  <div
                    key={row.playerId}
                    className={`flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs ${
                      isSelf ? 'bg-amber-400/10' : ''
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="font-display text-base font-extrabold italic text-amber-400 w-6 text-center">
                        P{row.position}
                      </span>
                      <div className="min-w-0">
                        <div className="font-semibold text-white truncate">
                          {row.displayName}{' '}
                          {isSelf && <span className="text-amber-300">(You)</span>}
                        </div>
                        <div className="text-[11px] text-zinc-400 truncate">
                          {carLabel}
                        </div>
                      </div>
                    </div>
                    <div className="font-mono-tabular font-bold text-right shrink-0">
                      {row.finished && row.finishTimeSec !== null ? (
                        <span className="text-emerald-300">
                          {formatRallyTime(row.finishTimeSec)}
                        </span>
                      ) : (
                        <span className="text-zinc-400 uppercase text-[11px]">
                          {row.raceStatus}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <button
                type="button"
                data-testid="mp-btn-leave-results"
                onClick={() => void onLeaveRoom()}
                disabled={busyAction}
                className="min-h-[40px] rounded-md border border-zinc-600 bg-zinc-900 hover:bg-zinc-800 px-4 py-2 text-xs font-semibold text-zinc-200 cursor-pointer disabled:opacity-50"
              >
                Leave Room
              </button>

              {isHost ? (
                <button
                  type="button"
                  data-testid="mp-btn-play-again"
                  onClick={() => void onResetToLobby()}
                  disabled={busyAction}
                  className="min-h-[40px] inline-flex items-center gap-1.5 rounded-md border border-amber-300 bg-amber-400 hover:bg-amber-300 px-4 py-2 font-display text-sm font-extrabold italic tracking-wide text-zinc-950 cursor-pointer disabled:opacity-50"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>Return Room to Lobby</span>
                </button>
              ) : (
                <div className="text-xs text-zinc-400">
                  Waiting for host to return the room to lobby...
                </div>
              )}
            </div>
          </div>
        ) : room ? (
          /* VIEW 2: ROOM LOBBY */
          <div data-testid="mp-lobby-view" className="mt-3 space-y-3.5">
            {/* Room Banner & Join Code */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-zinc-800 bg-zinc-900/80 px-3.5 py-2.5">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-display text-base sm:text-lg font-extrabold italic text-white">
                    {room.settings.roomName}
                  </span>
                  {room.hasPassword && (
                    <Lock className="w-3.5 h-3.5 text-amber-300" aria-label="Password protected" />
                  )}
                  <span className="rounded border border-zinc-700 bg-zinc-950 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-zinc-300">
                    {room.settings.isPublic ? 'Public' : 'Private'}
                  </span>
                </div>
                <div className="text-[11px] text-zinc-400 mt-0.5">
                  {room.settings.gameMode === 'stage_race' ? 'Stage Race' : 'Free Roam'} ·{' '}
                  {EVENTS_META.find((e) => e.id === room.settings.mapId)?.name ??
                    room.settings.mapId}{' '}
                  · {room.players.filter((p) => p.connected).length}/{room.settings.maxPlayers}{' '}
                  Drivers
                </div>
              </div>

              <div className="flex items-center gap-2">
                <div className="text-right">
                  <div className="text-[10px] uppercase tracking-wider text-zinc-400">
                    Room Code
                  </div>
                  <div
                    data-testid="mp-room-code"
                    className="font-mono-tabular text-lg font-extrabold tracking-widest text-amber-300"
                  >
                    {room.roomCode}
                  </div>
                </div>
                <button
                  type="button"
                  data-testid="mp-btn-copy-code"
                  onClick={() => void handleCopyCode()}
                  aria-label="Copy room code"
                  className="min-h-[38px] inline-flex items-center gap-1 rounded-md border border-zinc-600 bg-zinc-950 hover:bg-zinc-800 px-2.5 py-1.5 text-xs font-semibold text-zinc-100 cursor-pointer"
                >
                  {copiedCode ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-[1.15fr_0.85fr] gap-3">
              {/* Driver Roster */}
              <div
                data-testid="mp-player-roster"
                className="rounded-lg border border-zinc-800 bg-zinc-900/65 p-3 space-y-2"
              >
                <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                  <span>Connected Drivers</span>
                  <span>
                    {room.players.length}/{room.settings.maxPlayers}
                  </span>
                </div>

                <div className="space-y-1.5 max-h-64 overflow-y-auto pr-0.5">
                  {room.players.map((p) => {
                    const isSelf = p.playerId === localPlayerId;
                    const carSpec = GLB_CAR_SPEC_BY_ID[p.customization.carId];
                    const colorOpt = CAR_COLOR_OPTIONS.find(
                      (c) => c.id === p.customization.colorId
                    );
                    return (
                      <div
                        key={p.playerId}
                        className={`flex items-center justify-between gap-2 rounded-md border px-2.5 py-2 ${
                          isSelf
                            ? 'border-amber-400/60 bg-amber-400/10'
                            : 'border-zinc-800 bg-zinc-950/70'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-3 h-3 rounded-full border border-white/50 shrink-0"
                            style={{ backgroundColor: colorOpt?.swatchCss ?? '#a61f24' }}
                            title={colorOpt?.name}
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 text-xs font-bold text-white truncate">
                              <span className="truncate">{p.displayName}</span>
                              {p.isHost && (
                                <Crown
                                  className="w-3.5 h-3.5 text-amber-400 shrink-0"
                                  aria-label="Host"
                                />
                              )}
                              {isSelf && (
                                <span className="text-[10px] text-amber-300">(You)</span>
                              )}
                            </div>
                            <div className="text-[11px] text-zinc-400 truncate">
                              {carSpec?.label ?? p.customization.carId} ·{' '}
                              <span className="font-mono-tabular">
                                {p.customization.plateCode}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {room.settings.gameMode === 'stage_race' ? (
                            <span
                              className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                                p.isReady
                                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40'
                                  : 'bg-zinc-800 text-zinc-300 border border-zinc-700'
                              }`}
                            >
                              {p.isHost ? 'Host' : p.isReady ? 'Ready' : 'Not Ready'}
                            </span>
                          ) : (
                            <span className="text-[10px] font-mono-tabular text-zinc-400">
                              {p.pingMs > 0 ? `${p.pingMs}ms` : 'Online'}
                            </span>
                          )}

                          {isHost && !isSelf && (
                            <button
                              type="button"
                              onClick={() => void onKickPlayer(p.playerId)}
                              disabled={busyAction}
                              aria-label={`Kick ${p.displayName}`}
                              title={`Kick ${p.displayName}`}
                              className="p-1.5 rounded border border-red-500/50 bg-red-950/60 hover:bg-red-900/80 text-red-200 cursor-pointer disabled:opacity-50"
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

              {/* Session Settings & Vehicle Setup */}
              <div className="space-y-2.5">
                {/* Room Settings (Host editable, guest read-only) */}
                <div className="rounded-lg border border-zinc-800 bg-zinc-900/65 p-3 space-y-2">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                    Session Settings {isHost ? '(Host)' : '(Host Controlled)'}
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <label className="block">
                      <span className="text-[10px] uppercase text-zinc-400">Mode</span>
                      <select
                        aria-label="Room Mode"
                        disabled={!isHost || busyAction}
                        value={room.settings.gameMode}
                        onChange={(e) =>
                          void onUpdateSettings({
                            gameMode: e.target.value as GameModeId,
                          })
                        }
                        className="mt-0.5 w-full rounded border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-xs text-white disabled:opacity-70"
                      >
                        <option value="free_roam">Free Roam</option>
                        <option value="stage_race">Stage Race</option>
                      </select>
                    </label>

                    <label className="block">
                      <span className="text-[10px] uppercase text-zinc-400">Map</span>
                      <select
                        aria-label="Track Map"
                        disabled={!isHost || busyAction}
                        value={room.settings.mapId}
                        onChange={(e) =>
                          void onUpdateSettings({
                            mapId: e.target.value as EventId,
                          })
                        }
                        className="mt-0.5 w-full rounded border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-xs text-white disabled:opacity-70"
                      >
                        {EVENTS_META.map((ev) => (
                          <option key={ev.id} value={ev.id}>
                            {ev.name}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="block">
                      <span className="text-[10px] uppercase text-zinc-400">Time</span>
                      <select
                        aria-label="Time of Day"
                        disabled={!isHost || busyAction}
                        value={room.settings.timeOfDay}
                        onChange={(e) =>
                          void onUpdateSettings({
                            timeOfDay: e.target.value as TimeOfDayId,
                          })
                        }
                        className="mt-0.5 w-full rounded border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-xs text-white disabled:opacity-70"
                      >
                        {TIME_OF_DAY_OPTIONS.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.label}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="block">
                      <span className="text-[10px] uppercase text-zinc-400">Weather</span>
                      <select
                        aria-label="Weather"
                        disabled={!isHost || busyAction}
                        value={room.settings.weather}
                        onChange={(e) =>
                          void onUpdateSettings({
                            weather: e.target.value as WeatherModeId,
                          })
                        }
                        className="mt-0.5 w-full rounded border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-xs text-white disabled:opacity-70"
                      >
                        {WEATHER_OPTIONS.map((w) => (
                          <option key={w.id} value={w.id}>
                            {w.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1 text-xs">
                    <span className="text-zinc-300">Car Collisions</span>
                    <button
                      type="button"
                      disabled={!isHost || busyAction}
                      onClick={() =>
                        void onUpdateSettings({
                          collisionsEnabled: !room.settings.collisionsEnabled,
                        })
                      }
                      className={`rounded border px-2.5 py-1 text-[11px] font-bold cursor-pointer disabled:opacity-65 ${
                        room.settings.collisionsEnabled
                          ? 'border-amber-400 bg-amber-400/20 text-amber-200'
                          : 'border-zinc-700 bg-zinc-950 text-zinc-300'
                      }`}
                    >
                      {room.settings.collisionsEnabled ? 'Enabled' : 'Ghost Cars'}
                    </button>
                  </div>
                </div>

                {/* Vehicle Customization */}
                <div className="rounded-lg border border-zinc-800 bg-zinc-900/65 p-3 space-y-2">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                    Your Vehicle
                  </div>

                  <select
                    aria-label="Select Online Car"
                    value={selectedCarId}
                    onChange={(e) => void handleCarSelect(e.target.value as GlbCarId)}
                    className="w-full rounded border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs text-white"
                  >
                    {GLB_CAR_SPECS.map((spec) => {
                      const owned = career.ownedCars.includes(spec.id);
                      return (
                        <option key={spec.id} value={spec.id} disabled={!owned}>
                          {spec.label} ({spec.performance.topSpeedKmh} km/h)
                          {!owned ? ' — Locked' : ''}
                        </option>
                      );
                    })}
                  </select>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {CAR_COLOR_OPTIONS.map((c) => {
                      const active = selectedColorId === c.id;
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => void handleColorSelect(c.id)}
                          aria-label={`Paint ${c.name}`}
                          title={c.name}
                          className={`w-6 h-6 rounded-full border-2 cursor-pointer transition-transform ${
                            active
                              ? 'border-amber-300 scale-110'
                              : 'border-zinc-600 hover:border-white/70'
                          }`}
                          style={{ backgroundColor: c.swatchCss }}
                        />
                      );
                    })}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      aria-label="Nepal License Plate"
                      value={draftPlateCode}
                      maxLength={12}
                      onChange={(e) => setDraftPlateCode(e.target.value.toUpperCase())}
                      placeholder="BA 12 CH 4401"
                      className="flex-1 rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-xs font-mono-tabular uppercase text-white"
                    />
                    <button
                      type="button"
                      onClick={() => void handlePlateApply()}
                      disabled={busyAction}
                      className="rounded border border-zinc-600 bg-zinc-800 hover:bg-zinc-700 px-2.5 py-1 text-[11px] font-semibold text-zinc-100 cursor-pointer"
                    >
                      Set Plate
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Lobby Footer Controls */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-zinc-800">
              <button
                type="button"
                data-testid="mp-btn-leave-room"
                onClick={() => void onLeaveRoom()}
                disabled={busyAction}
                className="min-h-[40px] rounded-md border border-red-500/50 bg-red-950/60 hover:bg-red-900/75 px-3.5 py-2 text-xs font-semibold text-red-100 cursor-pointer disabled:opacity-50"
              >
                Leave Room
              </button>

              <div className="flex flex-wrap items-center gap-2">
                {!isHost && room.settings.gameMode === 'stage_race' && mePlayer && (
                  <button
                    type="button"
                    data-testid="mp-btn-toggle-ready"
                    onClick={() => void onToggleReady(!mePlayer.isReady)}
                    disabled={busyAction}
                    className={`min-h-[40px] rounded-md border px-4 py-2 text-xs font-bold cursor-pointer disabled:opacity-50 ${
                      mePlayer.isReady
                        ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                        : 'border-amber-400 bg-amber-400/20 text-amber-200 hover:bg-amber-400/30'
                    }`}
                  >
                    {mePlayer.isReady ? 'Ready ✓ (Click to Unready)' : 'Mark Ready'}
                  </button>
                )}

                {isHost ? (
                  <button
                    type="button"
                    data-testid="mp-btn-start-session"
                    onClick={() => void onStartSession()}
                    disabled={busyAction || !startEligibility.canStart}
                    className="min-h-[40px] inline-flex items-center gap-1.5 rounded-md border border-amber-300 bg-amber-400 hover:bg-amber-300 px-5 py-2 font-display text-sm font-extrabold italic tracking-wide text-zinc-950 cursor-pointer disabled:opacity-50"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    <span>
                      {room.settings.gameMode === 'free_roam'
                        ? 'Launch Free Roam'
                        : 'Start Race'}
                    </span>
                  </button>
                ) : (
                  <div className="text-xs text-zinc-400 px-2">
                    {room.settings.gameMode === 'free_roam'
                      ? 'Waiting for host to launch Free Roam...'
                      : startEligibility.reason}
                  </div>
                )}
              </div>
            </div>
          </div>
        ) : (
          /* VIEW 3: MULTIPLAYER HUB (PROFILE + TRANSPORT + QUICK PLAY + BROWSE / CREATE / CODE) */
          <div data-testid="mp-hub-view" className="mt-3 space-y-3.5">
            {/* Transport Selector Bar */}
            <div
              data-testid="mp-transport-bar"
              className="rounded-lg border border-zinc-800 bg-zinc-900/75 px-3 py-2 space-y-1.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                  Network Mode
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    data-testid="mp-transport-rtdb"
                    disabled={busyAction || !rtdbAvailable}
                    onClick={() => void onSwitchTransport('rtdb')}
                    className={`rounded border px-2.5 py-1 text-[11px] font-bold cursor-pointer disabled:opacity-45 ${
                      transportMode === 'rtdb'
                        ? 'border-amber-400 bg-amber-400/20 text-amber-200'
                        : 'border-zinc-700 bg-zinc-950 text-zinc-300 hover:bg-zinc-800'
                    }`}
                  >
                    Firebase RTDB (Serverless)
                  </button>
                  <button
                    type="button"
                    data-testid="mp-transport-socketio"
                    disabled={busyAction}
                    onClick={() => void onSwitchTransport('socketio')}
                    className={`rounded border px-2.5 py-1 text-[11px] font-bold cursor-pointer disabled:opacity-45 ${
                      transportMode === 'socketio'
                        ? 'border-amber-400 bg-amber-400/20 text-amber-200'
                        : 'border-zinc-700 bg-zinc-950 text-zinc-300 hover:bg-zinc-800'
                    }`}
                  >
                    WebSocket Server
                  </button>
                </div>
              </div>
              {transportMode === 'rtdb' && (
                <p
                  data-testid="mp-rtdb-tradeoff-note"
                  className="text-[11px] text-zinc-400 leading-snug"
                >
                  Serverless Firebase RTDB mode uses 10 Hz delta vehicle sync (~80–200ms pub/sub latency). Ghost Cars mode is recommended for casual Free Roam; competitive races have no server-side anti-cheat.
                </p>
              )}
            </div>

            {/* Driver Nickname Bar */}
            <form
              onSubmit={handleNicknameSubmit}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-zinc-800 bg-zinc-900/75 px-3 py-2"
            >
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <label
                  htmlFor="mp-nickname-input"
                  className="text-[11px] font-bold uppercase tracking-wider text-zinc-400 shrink-0"
                >
                  Driver Name
                </label>
                <input
                  id="mp-nickname-input"
                  data-testid="mp-input-nickname"
                  type="text"
                  maxLength={18}
                  value={nicknameInput}
                  onChange={(e) => setNicknameInput(e.target.value)}
                  placeholder="Enter driver name"
                  className="w-40 sm:w-52 rounded border border-zinc-700 bg-zinc-950 px-2.5 py-1 text-xs font-semibold text-white"
                />
              </div>
              <div className="flex items-center gap-2">
                {nicknameSavedNotice && (
                  <span className="text-[11px] font-semibold text-emerald-300">
                    Saved
                  </span>
                )}
                <button
                  type="submit"
                  data-testid="mp-btn-save-nickname"
                  className="rounded border border-zinc-600 bg-zinc-800 hover:bg-zinc-700 px-2.5 py-1 text-xs font-semibold text-zinc-100 cursor-pointer"
                >
                  Update Name
                </button>
              </div>
            </form>

            {/* Quick Play Banner */}
            <div
              data-testid="mp-quick-play-card"
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-400/50 bg-amber-400/10 px-3.5 py-2.5"
            >
              <div>
                <div className="flex items-center gap-1.5 font-display text-base font-extrabold italic text-amber-300">
                  <Zap className="w-4 h-4" />
                  <span>QUICK PLAY</span>
                </div>
                <p className="text-xs text-zinc-300">
                  Join an open public session or auto-host a room immediately.
                </p>
              </div>

              <div className="flex items-center gap-2">
                <select
                  aria-label="Quick Play Mode"
                  value={quickMode}
                  onChange={(e) => setQuickMode(e.target.value as GameModeId)}
                  className="rounded border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs text-white"
                >
                  <option value="free_roam">Free Roam</option>
                  <option value="stage_race">Stage Race</option>
                </select>
                <button
                  type="button"
                  data-testid="mp-btn-quick-play"
                  disabled={busyAction}
                  onClick={() => {
                    const clean = nicknameInput.trim().slice(0, 18);
                    if (clean.length >= 2) onSaveNickname(clean);
                    void onQuickPlay({
                      gameMode: quickMode,
                      mapId: career.selectedEvent,
                      displayName: clean || savedNickname,
                      customization: currentCustomization(),
                    });
                  }}
                  className="min-h-[38px] inline-flex items-center gap-1.5 rounded-md border border-amber-300 bg-amber-400 hover:bg-amber-300 px-3.5 py-1.5 font-display text-xs sm:text-sm font-extrabold italic tracking-wide text-zinc-950 cursor-pointer disabled:opacity-50"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>Quick Match</span>
                </button>
              </div>
            </div>

            {/* Navigation Tabs */}
            <div className="flex items-center gap-1.5 border-b border-zinc-800 pb-2" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'browse'}
                data-testid="mp-tab-browse"
                onClick={() => setActiveTab('browse')}
                className={`rounded-md px-3 py-1.5 text-xs font-bold cursor-pointer ${
                  activeTab === 'browse'
                    ? 'bg-amber-400 text-zinc-950'
                    : 'bg-zinc-900 text-zinc-300 hover:bg-zinc-800'
                }`}
              >
                Public Rooms ({publicRooms.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'create'}
                data-testid="mp-tab-create"
                onClick={() => setActiveTab('create')}
                className={`rounded-md px-3 py-1.5 text-xs font-bold cursor-pointer ${
                  activeTab === 'create'
                    ? 'bg-amber-400 text-zinc-950'
                    : 'bg-zinc-900 text-zinc-300 hover:bg-zinc-800'
                }`}
              >
                Create Room
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'code'}
                data-testid="mp-tab-code"
                onClick={() => setActiveTab('code')}
                className={`rounded-md px-3 py-1.5 text-xs font-bold cursor-pointer ${
                  activeTab === 'code'
                    ? 'bg-amber-400 text-zinc-950'
                    : 'bg-zinc-900 text-zinc-300 hover:bg-zinc-800'
                }`}
              >
                Join by Code
              </button>
            </div>

            {/* Tab 1: Public Room Browser */}
            {activeTab === 'browse' && (
              <div data-testid="mp-public-rooms-list" className="space-y-2">
                {publicRooms.length === 0 ? (
                  <div
                    data-testid="mp-public-rooms-empty"
                    className="rounded-lg border border-dashed border-zinc-700 bg-zinc-900/50 px-4 py-8 text-center"
                  >
                    <div className="text-sm font-semibold text-zinc-200">
                      No public rooms live right now
                    </div>
                    <p className="mt-1 text-xs text-zinc-400">
                      Create a new room or press Quick Match to start a multiplayer session.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2 max-h-60 overflow-y-auto pr-0.5">
                    {publicRooms.map((r) => {
                      const mapName =
                        EVENTS_META.find((e) => e.id === r.mapId)?.name ?? r.mapId;
                      return (
                        <div
                          key={r.roomCode}
                          data-testid={`mp-public-room-${r.roomCode}`}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-zinc-800 bg-zinc-900/80 px-3 py-2.5"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 text-xs font-bold text-white">
                              {r.hasPassword && (
                                <Lock className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                              )}
                              <span className="truncate">{r.roomName}</span>
                              <span className="font-mono-tabular text-[10px] text-amber-300">
                                #{r.roomCode}
                              </span>
                            </div>
                            <div className="text-[11px] text-zinc-400 mt-0.5">
                              Host: {r.hostName} ·{' '}
                              {r.gameMode === 'stage_race' ? 'Stage Race' : 'Free Roam'} ·{' '}
                              {mapName}
                            </div>
                          </div>

                          <div className="flex items-center gap-2.5 shrink-0">
                            <span className="text-xs font-mono-tabular font-bold text-zinc-200">
                              {r.playerCount}/{r.maxPlayers}
                            </span>
                            <button
                              type="button"
                              disabled={busyAction || r.playerCount >= r.maxPlayers}
                              onClick={() => void handleJoinPublicRoom(r)}
                              className="min-h-[34px] rounded border border-amber-300 bg-amber-400 hover:bg-amber-300 px-3 py-1 text-xs font-bold text-zinc-950 cursor-pointer disabled:opacity-50"
                            >
                              {r.playerCount >= r.maxPlayers ? 'Full' : 'Join'}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {promptRoomCode && (
                  <form
                    onSubmit={handlePromptPasswordJoin}
                    className="flex flex-wrap items-center gap-2 rounded-md border border-amber-400/60 bg-zinc-900 px-3 py-2"
                  >
                    <Lock className="w-4 h-4 text-amber-300 shrink-0" />
                    <span className="text-xs font-semibold text-zinc-200">
                      Password for #{promptRoomCode}:
                    </span>
                    <input
                      type="password"
                      autoFocus
                      value={promptPassword}
                      onChange={(e) => setPromptPassword(e.target.value)}
                      placeholder="Enter room password"
                      className="flex-1 min-w-[140px] rounded border border-zinc-700 bg-zinc-950 px-2.5 py-1 text-xs text-white"
                    />
                    <button
                      type="submit"
                      className="rounded border border-amber-300 bg-amber-400 px-3 py-1 text-xs font-bold text-zinc-950 cursor-pointer"
                    >
                      Join
                    </button>
                    <button
                      type="button"
                      onClick={() => setPromptRoomCode(null)}
                      className="rounded border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-xs text-zinc-300 cursor-pointer"
                    >
                      Cancel
                    </button>
                  </form>
                )}
              </div>
            )}

            {/* Tab 2: Create Room */}
            {activeTab === 'create' && (
              <form
                data-testid="mp-create-room-form"
                onSubmit={handleCreateSubmit}
                className="space-y-3 rounded-lg border border-zinc-800 bg-zinc-900/65 p-3"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                  <label className="block">
                    <span className="text-[10px] uppercase font-bold text-zinc-400">
                      Room Name
                    </span>
                    <input
                      data-testid="mp-input-room-name"
                      type="text"
                      maxLength={32}
                      value={roomName}
                      onChange={(e) => setRoomName(e.target.value)}
                      placeholder="Katunje Drift"
                      className="mt-0.5 w-full rounded border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs text-white"
                    />
                  </label>

                  <label className="block">
                    <span className="text-[10px] uppercase font-bold text-zinc-400">
                      Password (Optional)
                    </span>
                    <input
                      data-testid="mp-input-create-password"
                      type="password"
                      maxLength={64}
                      value={createPassword}
                      onChange={(e) => setCreatePassword(e.target.value)}
                      placeholder="Leave blank for open room"
                      className="mt-0.5 w-full rounded border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs text-white"
                    />
                  </label>

                  <label className="block">
                    <span className="text-[10px] uppercase font-bold text-zinc-400">
                      Game Mode
                    </span>
                    <select
                      aria-label="Create Room Mode"
                      value={gameMode}
                      onChange={(e) => setGameMode(e.target.value as GameModeId)}
                      className="mt-0.5 w-full rounded border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs text-white"
                    >
                      <option value="free_roam">Free Roam (Open Map & Drop-In)</option>
                      <option value="stage_race">Stage Race (Timed Competition)</option>
                    </select>
                  </label>

                  <label className="block">
                    <span className="text-[10px] uppercase font-bold text-zinc-400">
                      Map / Route
                    </span>
                    <select
                      aria-label="Create Room Map"
                      value={mapId}
                      onChange={(e) => setMapId(e.target.value as EventId)}
                      className="mt-0.5 w-full rounded border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs text-white"
                    >
                      {EVENTS_META.map((ev) => (
                        <option key={ev.id} value={ev.id}>
                          {ev.name} ({ev.lengthLabel})
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block">
                    <span className="text-[10px] uppercase font-bold text-zinc-400">
                      Time of Day
                    </span>
                    <select
                      aria-label="Create Room Time of Day"
                      value={timeOfDay}
                      onChange={(e) => setTimeOfDay(e.target.value as TimeOfDayId)}
                      className="mt-0.5 w-full rounded border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs text-white"
                    >
                      {TIME_OF_DAY_OPTIONS.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.label}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block">
                    <span className="text-[10px] uppercase font-bold text-zinc-400">
                      Weather
                    </span>
                    <select
                      aria-label="Create Room Weather"
                      value={weather}
                      onChange={(e) => setWeather(e.target.value as WeatherModeId)}
                      className="mt-0.5 w-full rounded border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs text-white"
                    >
                      {WEATHER_OPTIONS.map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.label}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block">
                    <span className="text-[10px] uppercase font-bold text-zinc-400">
                      Max Drivers
                    </span>
                    <select
                      aria-label="Max Drivers"
                      value={maxPlayers}
                      onChange={(e) => setMaxPlayers(Number(e.target.value))}
                      className="mt-0.5 w-full rounded border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs text-white"
                    >
                      {Array.from(
                        { length: MP_MAX_PLAYERS - MP_MIN_PLAYERS + 1 },
                        (_, i) => MP_MIN_PLAYERS + i
                      ).map((n) => (
                        <option key={n} value={n}>
                          {n} Players
                        </option>
                      ))}
                    </select>
                  </label>

                  <div className="flex flex-col justify-end gap-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-zinc-300">Visibility</span>
                      <button
                        type="button"
                        onClick={() => setIsPublic((v) => !v)}
                        className={`rounded border px-2.5 py-1 text-[11px] font-bold cursor-pointer ${
                          isPublic
                            ? 'border-emerald-400/70 bg-emerald-500/15 text-emerald-200'
                            : 'border-zinc-700 bg-zinc-950 text-zinc-300'
                        }`}
                      >
                        {isPublic ? 'Public Room' : 'Private (Code Only)'}
                      </button>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-zinc-300">Car Collisions</span>
                      <button
                        type="button"
                        onClick={() => setCollisionsEnabled((v) => !v)}
                        className={`rounded border px-2.5 py-1 text-[11px] font-bold cursor-pointer ${
                          collisionsEnabled
                            ? 'border-amber-400 bg-amber-400/20 text-amber-200'
                            : 'border-zinc-700 bg-zinc-950 text-zinc-300'
                        }`}
                      >
                        {collisionsEnabled ? 'Enabled' : 'Ghost Cars'}
                      </button>
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-zinc-800">
                  <span className="inline-flex items-center gap-1.5 text-[11px] text-zinc-400">
                    <Shield className="w-3.5 h-3.5 text-amber-400" />
                    AI traffic disabled during multiplayer sessions.
                  </span>
                  <button
                    type="submit"
                    data-testid="mp-btn-create-room"
                    disabled={busyAction}
                    className="min-h-[40px] inline-flex items-center gap-1.5 rounded-md border border-amber-300 bg-amber-400 hover:bg-amber-300 px-4 py-2 font-display text-sm font-extrabold italic tracking-wide text-zinc-950 cursor-pointer disabled:opacity-50"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    <span>Create Room</span>
                  </button>
                </div>
              </form>
            )}

            {/* Tab 3: Join by 6-Character Code */}
            {activeTab === 'code' && (
              <form
                data-testid="mp-join-code-form"
                onSubmit={handleJoinSubmit}
                className="space-y-3 rounded-lg border border-zinc-800 bg-zinc-900/65 p-3"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                  <label className="block">
                    <span className="text-[10px] uppercase font-bold text-zinc-400">
                      6-Character Room Code
                    </span>
                    <input
                      data-testid="mp-input-room-code"
                      type="text"
                      maxLength={8}
                      value={joinCodeInput}
                      onChange={(e) => {
                        setJoinCodeInput(e.target.value.toUpperCase());
                        setJoinValidationError(null);
                      }}
                      placeholder="e.g. K7M9P2"
                      className="mt-0.5 w-full rounded border border-zinc-700 bg-zinc-950 px-3 py-2 font-mono-tabular text-sm font-bold tracking-widest uppercase text-white"
                    />
                  </label>

                  <label className="block">
                    <span className="text-[10px] uppercase font-bold text-zinc-400">
                      Room Password (If Required)
                    </span>
                    <input
                      data-testid="mp-input-join-password"
                      type="password"
                      maxLength={64}
                      value={joinPasswordInput}
                      onChange={(e) => setJoinPasswordInput(e.target.value)}
                      placeholder="Optional password"
                      className="mt-0.5 w-full rounded border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-white"
                    />
                  </label>
                </div>

                {joinValidationError && (
                  <p
                    data-testid="mp-join-validation-error"
                    className="text-xs font-semibold text-red-300"
                  >
                    {joinValidationError}
                  </p>
                )}

                <div className="flex justify-end">
                  <button
                    type="submit"
                    data-testid="mp-btn-join-room"
                    disabled={busyAction}
                    className="min-h-[40px] rounded-md border border-amber-300 bg-amber-400 hover:bg-amber-300 px-5 py-2 font-display text-sm font-extrabold italic tracking-wide text-zinc-950 cursor-pointer disabled:opacity-50"
                  >
                    Join Room
                  </button>
                </div>
              </form>
            )}

            {/* Quick Weather/Time Icons hint omitted when in Lobby; keep hub clean */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-400 pt-1">
              <span className="inline-flex items-center gap-2">
                <Sun className="w-3.5 h-3.5 text-amber-400" />
                <Cloud className="w-3.5 h-3.5 text-sky-300" />
                <CloudFog className="w-3.5 h-3.5 text-zinc-300" />
                <CloudRain className="w-3.5 h-3.5 text-blue-300" />
                <span>Synced weather, headlights [H], horn [G], and Nepal plates</span>
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
