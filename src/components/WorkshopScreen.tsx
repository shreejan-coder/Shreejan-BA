import { useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  ChevronLeft,
  ChevronRight,
  Cloud,
  Coins,
  Compass,
  Copy,
  Lock,
  LogIn,
  LogOut,
  MapPin,
  Maximize2,
  Minimize2,
  Play,
  RefreshCw,
  Settings,
  ShoppingCart,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { getCurrentAppHostname } from '../firebase/client';
import type { CloudSaveStatusKind } from '../game/playerCloudStore';
import {
  CAR_COLOR_OPTIONS,
  EVENTS_META,
  formatRallyTime,
  getBaseRewardForDifficulty,
  getCarShortfall,
} from '../game/career';
import { GLB_CAR_SPEC_BY_ID, GLB_CAR_SPECS } from '../game/glbCarCatalog';
import { STAGE_THUMBNAIL_BY_EVENT } from '../game/mapThumbnails';
import type {
  BotDifficulty,
  CarColorId,
  CareerState,
  EventId,
  GlbCarId,
  GlbCarLoadInfo,
} from '../game/types';

interface WorkshopScreenProps {
  career: CareerState;
  focusedCarId: GlbCarId;
  glbCarStatuses: GlbCarLoadInfo[];
  carErrorDismissed: boolean;
  authUser: {
    uid: string;
    displayName: string;
    photoUrl?: string | null;
  } | null;
  authLoading: boolean;
  authError: string | null;
  cloudSaveStatus: CloudSaveStatusKind;
  signingOut?: boolean;
  purchaseBusy?: boolean;
  firebaseConfigured: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
  onDismissAuthError: () => void;
  onOpenMultiplayer: () => void;
  onRetryCarModels: () => void;
  onSelectDifficulty: (difficulty: BotDifficulty) => void;
  onFocusCar: (carId: GlbCarId) => void;
  onSelectGlbCar: (carId: GlbCarId) => void;
  onSelectColor: (colorId: CarColorId) => void;
  onBuyGlbCar: (
    carId: GlbCarId
  ) =>
    | { ok: boolean; shortfall: number; message?: string }
    | Promise<{ ok: boolean; shortfall: number; message?: string }>;
  onOpenGarage: (focusCarId?: GlbCarId) => void;
  onOpenMap: () => void;
  onOpenSettings: () => void;
  onStartStage: (eventId: EventId) => void;
  onStartFreeRoam: (eventId: EventId) => void;
  onToggleMute: () => void;
  onDismissCarErrors: () => void;
  compactLandscape?: boolean;
  showFullscreenButton?: boolean;
  fullscreenActive?: boolean;
  onRequestFullscreen?: () => void;
  hideColorCustomization?: boolean;
}

const STAT_METRICS: {
  key: 'speedRating' | 'accelRating' | 'handlingRating' | 'offRoadRating';
  label: string;
}[] = [
  { key: 'speedRating', label: 'TOP SPEED' },
  { key: 'accelRating', label: 'ACCELERATION' },
  { key: 'handlingRating', label: 'HANDLING' },
  { key: 'offRoadRating', label: 'OFF-ROAD' },
];

export function WorkshopScreen({
  career,
  focusedCarId,
  glbCarStatuses,
  carErrorDismissed,
  authUser,
  authLoading,
  authError,
  cloudSaveStatus,
  signingOut = false,
  purchaseBusy = false,
  firebaseConfigured,
  onSignIn,
  onSignOut,
  onDismissAuthError,
  onOpenMultiplayer,
  onRetryCarModels,
  onSelectDifficulty,
  onFocusCar,
  onSelectGlbCar,
  onSelectColor,
  onBuyGlbCar,
  onOpenGarage: _onOpenGarage,
  onOpenMap,
  onOpenSettings,
  onStartStage,
  onStartFreeRoam,
  onToggleMute,
  onDismissCarErrors,
  compactLandscape = false,
  showFullscreenButton = false,
  fullscreenActive = false,
  onRequestFullscreen,
  hideColorCustomization = false,
}: WorkshopScreenProps) {
  const [confirmingPurchase, setConfirmingPurchase] = useState(false);
  const [localBuying, setLocalBuying] = useState(false);
  const [purchaseNotice, setPurchaseNotice] = useState<string | null>(null);
  const [copiedDomain, setCopiedDomain] = useState(false);
  const currentHostname = getCurrentAppHostname();
  const isBuying = purchaseBusy || localBuying;
  const isUnauthorizedDomainAuthError = Boolean(
    authError &&
      (authError.includes('Authorized domains') ||
        authError.includes('Authorized Domains') ||
        authError.includes('auth/unauthorized-domain'))
  );
  const cloudStatusLabel =
    cloudSaveStatus === 'saving'
      ? 'Saving...'
      : cloudSaveStatus === 'loading'
        ? 'Loading...'
        : cloudSaveStatus === 'offline_pending'
          ? 'Offline — pending'
          : cloudSaveStatus === 'error'
            ? 'Save failed — retrying'
            : 'Progress saved';
  const cloudStatusTone =
    cloudSaveStatus === 'error'
      ? 'text-rose-300'
      : cloudSaveStatus === 'offline_pending'
        ? 'text-amber-300'
        : cloudSaveStatus === 'saving' || cloudSaveStatus === 'loading'
          ? 'text-sky-300'
          : 'text-emerald-300';

  useEffect(() => {
    setConfirmingPurchase(false);
    setPurchaseNotice(null);
  }, [focusedCarId]);

  const selectedMeta =
    EVENTS_META.find((e) => e.id === career.selectedEvent) ?? EVENTS_META[0];
  const focusedIdx = Math.max(
    0,
    GLB_CAR_SPECS.findIndex((s) => s.id === focusedCarId)
  );
  const focusedSpec = GLB_CAR_SPECS[focusedIdx] ?? GLB_CAR_SPECS[0];
  const focusedOwned = career.ownedCars.includes(focusedSpec.id);
  const focusedSelected = focusedOwned && career.selectedGlbCar === focusedSpec.id;
  const focusedShortfall = getCarShortfall(career, focusedSpec.id);
  const canAffordFocused = !focusedOwned && focusedShortfall === 0;
  const focusedStatus = glbCarStatuses.find((s) => s.id === focusedSpec.id);
  const carLoadErrors = glbCarStatuses.filter((s) => s.status === 'error');
  const activeBaseReward = getBaseRewardForDifficulty(career.botDifficulty);

  const cycleFocusedCar = (delta: number) => {
    const nextIdx =
      (focusedIdx + delta + GLB_CAR_SPECS.length) % GLB_CAR_SPECS.length;
    const nextSpec = GLB_CAR_SPECS[nextIdx];
    if (!nextSpec) return;
    onFocusCar(nextSpec.id);
    if (career.ownedCars.includes(nextSpec.id)) {
      onSelectGlbCar(nextSpec.id);
    }
  };

  const handleConfirmPurchase = async () => {
    if (isBuying) return;
    setLocalBuying(true);
    setPurchaseNotice(null);
    try {
      const res = await onBuyGlbCar(focusedSpec.id);
      setConfirmingPurchase(false);
      if (res.ok) {
        setPurchaseNotice(res.message ?? `${focusedSpec.label} unlocked & selected!`);
      } else {
        setPurchaseNotice(
          res.message ?? `Need ${res.shortfall} more Coins.`
        );
      }
    } finally {
      setLocalBuying(false);
    }
  };

  return (
    <div
      className={`fixed inset-0 z-10 pointer-events-none flex flex-col ${
        compactLandscape
          ? 'justify-between overflow-hidden'
          : 'lg:justify-between overflow-y-auto lg:overflow-hidden'
      }`}
    >
      {/* Top Gradient Scrim & Clean Single-Row Header */}
      <header
        className={`w-full safe-px flex items-center justify-between gap-2 ${
          compactLandscape
            ? 'pt-1.5 pb-1 flex-nowrap shrink-0'
            : 'safe-pt pb-3.5 flex-wrap sm:flex-nowrap'
        }`}
        style={{
          background:
            'linear-gradient(180deg, rgba(8, 10, 15, 0.88) 0%, rgba(8, 10, 15, 0.42) 68%, rgba(8, 10, 15, 0) 100%)',
        }}
      >
        <div className="pointer-events-auto flex items-center gap-2 sm:gap-3 min-w-0 shrink-0">
          <h1
            className={`font-display font-bold italic tracking-[0.04em] text-white leading-none whitespace-nowrap ${
              compactLandscape
                ? 'text-sm sm:text-base md:text-lg'
                : 'text-lg sm:text-2xl md:text-[26px]'
            }`}
            style={{ textShadow: '0 2px 12px rgba(0, 0, 0, 0.85)' }}
          >
            DRIFT RACE <span className="text-amber-400">NEPAL</span>
          </h1>
        </div>

        {/* Right Utility Cluster: Multiplayer + Audio + Settings + Account + Coins */}
        <div className="flex flex-col items-end gap-1 ml-auto min-w-0">
          <div className="pointer-events-auto flex items-center justify-end gap-1.5 flex-nowrap">
            <button
              type="button"
              data-testid="btn-open-multiplayer"
              onClick={onOpenMultiplayer}
              aria-label="Online Multiplayer"
              title="Online Multiplayer"
              className={`inline-flex items-center gap-1.5 rounded-lg border border-amber-400/35 bg-zinc-950/80 font-semibold text-amber-200 hover:bg-amber-400 hover:text-zinc-950 hover:border-amber-400 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                compactLandscape
                  ? 'h-[30px] px-2.5 text-[10px]'
                  : 'h-[36px] px-3 text-xs'
              }`}
            >
              <Users className="w-3.5 h-3.5 shrink-0" />
              <span>{compactLandscape ? 'Online' : 'Multiplayer'}</span>
            </button>

            <button
              type="button"
              onClick={onToggleMute}
              aria-label={career.muted ? 'Unmute audio' : 'Mute audio'}
              title={career.muted ? 'Unmute audio' : 'Mute audio'}
              className={`inline-flex items-center justify-center rounded-lg border border-white/10 bg-zinc-950/80 text-zinc-200 hover:border-white/25 hover:text-white transition-colors cursor-pointer shrink-0 ${
                compactLandscape ? 'w-[30px] h-[30px]' : 'w-[36px] h-[36px]'
              }`}
            >
              {career.muted ? (
                <VolumeX className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-rose-400" />
              ) : (
                <Volume2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              )}
            </button>

            <button
              type="button"
              data-testid="btn-open-settings"
              onClick={onOpenSettings}
              aria-label="Settings"
              title="Settings"
              className={`inline-flex items-center justify-center rounded-lg border border-white/10 bg-zinc-950/80 text-zinc-200 hover:border-white/25 hover:text-white transition-colors cursor-pointer shrink-0 ${
                compactLandscape ? 'w-[30px] h-[30px]' : 'w-[36px] h-[36px]'
              }`}
            >
              <Settings className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            </button>

            {showFullscreenButton && onRequestFullscreen && (
              <button
                type="button"
                data-testid="btn-play-fullscreen"
                onClick={onRequestFullscreen}
                aria-label={fullscreenActive ? 'Exit Fullscreen' : 'Play Fullscreen'}
                title={fullscreenActive ? 'Exit Fullscreen' : 'Enter Fullscreen'}
                className={`inline-flex items-center justify-center rounded border border-zinc-700/70 bg-zinc-950/75 text-amber-300 hover:border-amber-400/60 transition-colors cursor-pointer shrink-0 ${
                  compactLandscape ? 'w-[30px] h-[30px]' : 'w-[36px] h-[36px]'
                }`}
              >
                {fullscreenActive ? (
                  <Minimize2 className="w-3.5 h-3.5" />
                ) : (
                  <Maximize2 className="w-3.5 h-3.5" />
                )}
              </button>
            )}

            {authUser ? (
              <div
                data-testid="account-profile-badge"
                className={`inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-zinc-950/85 shrink-0 ${
                  compactLandscape ? 'h-[30px] px-1.5' : 'h-[36px] px-2.5'
                }`}
              >
                {authUser.photoUrl ? (
                  <img
                    src={authUser.photoUrl}
                    alt={authUser.displayName}
                    referrerPolicy="no-referrer"
                    className={`${compactLandscape ? 'w-5 h-5' : 'w-5 h-5 sm:w-6 sm:h-6'} rounded-full object-cover border border-amber-400/60 shrink-0`}
                  />
                ) : (
                  <span className={`${compactLandscape ? 'w-5 h-5 text-[10px]' : 'w-6 h-6 text-[11px]'} rounded-full bg-amber-400/20 border border-amber-400/60 text-amber-300 font-bold inline-flex items-center justify-center shrink-0`}>
                    {authUser.displayName.charAt(0).toUpperCase()}
                  </span>
                )}
                <div className="hidden lg:flex flex-col leading-none max-w-[138px]">
                  <span className="text-[11px] font-bold text-zinc-100 truncate">
                    {authUser.displayName}
                  </span>
                  <span
                    data-testid="cloud-save-status"
                    className={`mt-0.5 inline-flex items-center gap-1 text-[9px] whitespace-nowrap ${cloudStatusTone}`}
                  >
                    <Cloud className="w-2.5 h-2.5 shrink-0" />
                    {cloudStatusLabel}
                  </span>
                </div>
                <button
                  type="button"
                  data-testid="btn-sign-out"
                  disabled={signingOut}
                  onClick={onSignOut}
                  aria-label="Sign out"
                  title={
                    signingOut
                      ? 'Saving progress...'
                      : `Sign out (${authUser.displayName})`
                  }
                  className="inline-flex items-center justify-center rounded p-1 text-zinc-300 hover:text-amber-300 hover:bg-zinc-800/80 disabled:opacity-50 transition-colors cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                data-testid="btn-sign-in"
                disabled={authLoading}
                onClick={onSignIn}
                title={
                  firebaseConfigured
                    ? 'Sign in with Google to save progress & play online'
                    : 'Firebase configuration needed for Google Sign-In'
                }
                className={`inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-zinc-950/80 hover:border-amber-400/60 font-semibold text-zinc-100 hover:text-amber-300 transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap shrink-0 ${
                  compactLandscape
                    ? 'h-[30px] px-2.5 text-[10px]'
                    : 'h-[36px] px-3 text-xs'
                }`}
              >
                <LogIn className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <span>{authLoading ? 'Signing In...' : compactLandscape ? 'Sign In' : 'Sign In'}</span>
              </button>
            )}

            <div
              data-testid="workshop-coin-balance"
              className={`inline-flex items-center gap-1.5 rounded-lg border border-amber-400/35 bg-zinc-950/85 whitespace-nowrap shrink-0 font-mono-tabular ${
                compactLandscape ? 'h-[30px] px-2.5' : 'h-[36px] px-3'
              }`}
            >
              <Coins className={`${compactLandscape ? 'w-3.5 h-3.5' : 'w-4 h-4'} text-amber-400 shrink-0`} />
              <span
                className={`font-bold text-amber-300 leading-none ${
                  compactLandscape ? 'text-xs' : 'text-sm sm:text-base'
                }`}
              >
                {career.coins}
              </span>
            </div>
          </div>

          {authError && (
            <div
              role="alert"
              data-testid="auth-error-banner"
              className="pointer-events-auto flex items-start gap-2 rounded border border-amber-500/70 px-3 py-2 text-xs text-amber-100 w-72 sm:w-80 max-w-[90vw]"
              style={{ backgroundColor: 'rgba(38, 26, 10, 0.94)' }}
            >
              <AlertCircle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
              <div className="flex-1 min-w-0 leading-snug break-words">
                <div>{authError}</div>
                {isUnauthorizedDomainAuthError && currentHostname && (
                  <div className="mt-1.5 flex items-center justify-between gap-1.5 rounded border border-amber-500/40 bg-zinc-950/75 px-2 py-1">
                    <code
                      data-testid="auth-detected-domain"
                      className="text-[11px] font-mono text-amber-200 truncate"
                    >
                      {currentHostname}
                    </code>
                    <button
                      type="button"
                      data-testid="btn-copy-auth-domain"
                      onClick={() => {
                        void navigator.clipboard?.writeText(currentHostname).then(() => {
                          setCopiedDomain(true);
                          window.setTimeout(() => setCopiedDomain(false), 1800);
                        });
                      }}
                      className="inline-flex items-center gap-1 rounded border border-amber-400/50 bg-amber-400/15 hover:bg-amber-400/25 px-1.5 py-0.5 text-[10px] font-bold uppercase text-amber-200 cursor-pointer shrink-0"
                    >
                      {copiedDomain ? (
                        <>
                          <Check className="w-3 h-3 text-emerald-300" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          <span>Copy</span>
                        </>
                      )}
                    </button>
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={onDismissAuthError}
                aria-label="Dismiss auth message"
                className="p-0.5 rounded hover:bg-amber-800/40 text-amber-200 cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {carLoadErrors.length > 0 && !carErrorDismissed && (
            <div
              role="alert"
              data-testid="car-model-error"
              className="pointer-events-auto flex items-start gap-2 rounded border border-red-500/70 px-3 py-2 text-xs text-red-100 w-72 max-w-[90vw]"
              style={{ backgroundColor: 'rgba(55, 16, 16, 0.94)' }}
            >
              <AlertCircle className="w-4 h-4 text-red-300 shrink-0 mt-0.5" />
              <div className="flex-1 min-w-0 leading-snug break-words">
                <div className="font-semibold text-red-200">Fallback car active</div>
                <p className="mt-0.5 text-red-100/95">
                  {carLoadErrors.map((e) => e.fileName).join(', ')} could not load.
                </p>
                <button
                  type="button"
                  onClick={onRetryCarModels}
                  className="mt-1.5 inline-flex items-center gap-1 rounded border border-red-300/60 bg-red-900/60 hover:bg-red-800 px-2 py-0.5 text-[11px] font-semibold text-white cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Retry Cars</span>
                </button>
              </div>
              <button
                type="button"
                onClick={onDismissCarErrors}
                aria-label="Dismiss car model error"
                className="p-0.5 rounded hover:bg-red-800/60 text-red-200 cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      </header>

      {/* Center Showroom Row: Top-Left Car Stats + Left/Right < > Arrows + Compact Race Config Right */}
      <div
        className={`relative flex min-h-0 ${
          compactLandscape
            ? 'flex-1 flex-row items-center justify-between gap-2 px-2 sm:px-4'
            : 'shrink-0 lg:shrink lg:flex-1 flex-col lg:flex-row lg:items-stretch lg:justify-between gap-3 px-3 sm:px-5 md:px-6'
        }`}
      >
        {/* Mobile Portrait Showroom Preview Window only when stacked vertically */}
        {!compactLandscape && (
          <div className="flex lg:hidden items-center justify-between h-[200px] sm:h-[240px] shrink-0 px-1 pointer-events-none">
            <button
              type="button"
              onClick={() => cycleFocusedCar(-1)}
              aria-label="Previous car (mobile)"
              className="pointer-events-auto w-10 h-10 rounded-md border border-zinc-600/80 hover:border-amber-400 text-zinc-100 hover:text-amber-300 flex items-center justify-center shadow-lg transition-colors cursor-pointer"
              style={{ backgroundColor: 'rgba(16, 18, 24, 0.84)' }}
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => cycleFocusedCar(1)}
              aria-label="Next car (mobile)"
              className="pointer-events-auto w-10 h-10 rounded-md border border-zinc-600/80 hover:border-amber-400 text-zinc-100 hover:text-amber-300 flex items-center justify-center shadow-lg transition-colors cursor-pointer"
              style={{ backgroundColor: 'rgba(16, 18, 24, 0.84)' }}
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </div>
        )}

        {/* Left Column: Car Name + 4 Non-NOS Stat Bars + Inline Select/Buy */}
        <div
          className={`flex flex-col justify-center shrink-0 z-10 ${
            compactLandscape ? 'w-[158px] sm:w-[186px] md:w-[210px] gap-1' : 'w-full lg:w-[306px] gap-2 justify-between'
          }`}
        >
          <div
            data-testid="panel-car-stats"
            className={`pointer-events-auto rounded-xl border border-white/10 text-zinc-100 shadow-2xl ${
              compactLandscape ? 'p-2' : 'p-4'
            }`}
            style={{ backgroundColor: 'rgba(11, 14, 20, 0.86)' }}
          >
            <div
              className={`flex items-start justify-between gap-2 border-b border-white/10 ${
                compactLandscape ? 'pb-1.5' : 'pb-3'
              }`}
            >
              <div className="min-w-0">
                <h2
                  data-testid="workshop-active-car-name"
                  className={`font-display font-bold italic tracking-wide text-white leading-tight truncate ${
                    compactLandscape ? 'text-sm sm:text-base' : 'text-[22px]'
                  }`}
                >
                  {focusedSpec.label}
                </h2>
                <div
                  className={`font-medium text-zinc-400 flex items-center gap-1.5 whitespace-nowrap ${
                    compactLandscape ? 'mt-0.5 text-[9px] sm:text-[10px]' : 'mt-1 text-xs'
                  }`}
                >
                  <span>{focusedSpec.performance.classLabel}</span>
                  <span className="text-zinc-600" aria-hidden="true">·</span>
                  <span className="font-mono-tabular font-semibold text-zinc-200">
                    {focusedSpec.performance.topSpeedKmh} km/h
                  </span>
                </div>
              </div>
              {!focusedOwned ? (
                <span
                  data-testid="workshop-focused-locked-badge"
                  className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-300 shrink-0 pt-1"
                >
                  <Lock className="w-3 h-3" />
                  Locked
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-300 shrink-0 pt-1">
                  <Check className="w-3 h-3" />
                  {focusedSelected ? 'Active' : 'Owned'}
                </span>
              )}
            </div>

            {focusedStatus?.status === 'error' && (
              <div className="mt-1.5 text-[10px] font-medium text-red-300">
                Fallback car active
              </div>
            )}

            {/* 4 Motorsport Stat Bars */}
            <div className={compactLandscape ? 'mt-1.5 space-y-1' : 'mt-3.5 space-y-2.5'}>
              {STAT_METRICS.map(({ key, label }) => {
                const value = focusedSpec.performance[key];
                return (
                  <div key={key}>
                    <div
                      className={`flex items-center justify-between font-medium text-zinc-400 leading-none ${
                        compactLandscape ? 'text-[8px] sm:text-[9px] mb-0.5' : 'text-[11px] mb-1.5'
                      }`}
                    >
                      <span>{label.charAt(0) + label.slice(1).toLowerCase()}</span>
                      <span className="font-mono-tabular font-semibold text-zinc-100">{value}</span>
                    </div>
                    <div
                      className={`rounded-full bg-white/10 overflow-hidden ${
                        compactLandscape ? 'h-1' : 'h-1.5'
                      }`}
                    >
                      <div
                        className="h-full rounded-full transition-all duration-200"
                        style={{
                          width: `${value}%`,
                          background:
                            'linear-gradient(90deg, #f59e0b 0%, #fbbf24 100%)',
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Car Paint Color Selector (desktop only when mobile customization is disabled) */}
            {!hideColorCustomization && (
              <div
                data-testid="workshop-color-picker"
                className={`flex items-center justify-between gap-2 border-t border-zinc-700/70 ${
                  compactLandscape ? 'mt-1.5 pt-1.5' : 'mt-2.5 pt-2'
                }`}
              >
                <span
                  className={`font-bold uppercase tracking-wider text-zinc-400 ${
                    compactLandscape ? 'text-[8px]' : 'text-[10px]'
                  }`}
                >
                  Paint
                </span>
                <div className="flex items-center gap-1.5" role="group" aria-label="Car paint color">
                  {CAR_COLOR_OPTIONS.map((opt) => {
                    const active = career.selectedColor === opt.id;
                    const label = opt.id === 'crimson' ? 'Original Paint' : opt.name;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        data-testid={`workshop-color-${opt.id}`}
                        aria-label={label}
                        aria-pressed={active}
                        title={label}
                        onClick={() => onSelectColor(opt.id)}
                        className={`rounded-full border-2 transition-transform cursor-pointer ${
                          compactLandscape ? 'w-3.5 h-3.5' : 'w-5 h-5'
                        } ${
                          active
                            ? 'border-amber-300 scale-115 ring-1 ring-amber-300/60'
                            : 'border-white/30 hover:border-white/80 hover:scale-105'
                        }`}
                        style={{ backgroundColor: opt.swatchCss }}
                      />
                    );
                  })}
                </div>
              </div>
            )}

            {/* Inline SELECT / BUY Controls */}
            <div className={compactLandscape ? 'mt-1.5 pt-1.5 border-t border-zinc-700/70' : 'mt-2.5 pt-2 border-t border-zinc-700/70'}>
              {purchaseNotice && (
                <div
                  data-testid="workshop-purchase-notice"
                  className="mb-2 rounded border border-amber-400/60 bg-amber-400/15 px-2.5 py-1 text-[11px] font-semibold text-amber-200 text-center"
                >
                  {purchaseNotice}
                </div>
              )}

              {focusedOwned ? (
                <button
                  type="button"
                  data-testid="workshop-btn-select-focused"
                  disabled={focusedSelected}
                  onClick={() => onSelectGlbCar(focusedSpec.id)}
                  className={`w-full inline-flex items-center justify-center gap-1.5 rounded border py-1.5 text-xs font-extrabold uppercase tracking-wider transition-colors ${
                    focusedSelected
                      ? 'border-amber-400/75 bg-amber-400/15 text-amber-200 cursor-default'
                      : 'border-amber-400 bg-amber-400 hover:bg-amber-300 text-zinc-950 cursor-pointer'
                  }`}
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>{focusedSelected ? 'Selected' : 'Select Car'}</span>
                </button>
              ) : confirmingPurchase ? (
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    data-testid="workshop-btn-confirm-buy"
                    disabled={isBuying}
                    onClick={() => void handleConfirmPurchase()}
                    className="rounded bg-amber-400 hover:bg-amber-300 disabled:opacity-60 text-zinc-950 font-extrabold text-xs py-1.5 cursor-pointer"
                  >
                    {isBuying ? 'Buying...' : `Buy · ${focusedSpec.price} C`}
                  </button>
                  <button
                    type="button"
                    data-testid="workshop-btn-cancel-buy"
                    disabled={isBuying}
                    onClick={() => setConfirmingPurchase(false)}
                    className="rounded border border-zinc-600 bg-zinc-900 hover:bg-zinc-800 disabled:opacity-60 text-zinc-200 font-semibold text-xs py-1.5 cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  data-testid="workshop-btn-buy-focused"
                  disabled={!canAffordFocused}
                  onClick={() => {
                    if (canAffordFocused) setConfirmingPurchase(true);
                  }}
                  className={`w-full inline-flex items-center justify-center gap-1.5 rounded border py-1.5 px-2.5 text-xs font-extrabold uppercase tracking-wider transition-colors ${
                    canAffordFocused
                      ? 'border-amber-300 bg-amber-400 hover:bg-amber-300 text-zinc-950 cursor-pointer'
                      : 'border-amber-500/45 bg-zinc-900/95 text-amber-300/90 cursor-not-allowed'
                  }`}
                >
                  {canAffordFocused ? (
                    <>
                      <ShoppingCart className="w-3.5 h-3.5 shrink-0" />
                      <span>BUY · {focusedSpec.price} Coins</span>
                    </>
                  ) : (
                    <>
                      <Lock className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        BUY {focusedSpec.price} C (Need {focusedShortfall})
                      </span>
                    </>
                  )}
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Center Showroom Viewport Carousel Arrows Flanking the Car (Desktop & Compact Landscape) */}
        <div
          className={`flex-1 items-center justify-between pointer-events-none ${
            compactLandscape ? 'flex px-1' : 'hidden lg:flex px-3'
          }`}
        >
          <button
            type="button"
            data-testid="btn-prev-car"
            onClick={() => cycleFocusedCar(-1)}
            aria-label="Previous car"
            className={`pointer-events-auto rounded-full border border-white/15 hover:border-amber-400/70 text-zinc-100 hover:text-amber-300 flex items-center justify-center shadow-lg transition-colors cursor-pointer ${
              compactLandscape ? 'w-8 h-8 sm:w-9 sm:h-9' : 'w-11 h-11'
            }`}
            style={{ backgroundColor: 'rgba(11, 14, 20, 0.82)' }}
          >
            <ChevronLeft className={compactLandscape ? 'w-4 h-4 sm:w-5 sm:h-5' : 'w-6 h-6'} />
          </button>
          <button
            type="button"
            data-testid="btn-next-car"
            onClick={() => cycleFocusedCar(1)}
            aria-label="Next car"
            className={`pointer-events-auto rounded-full border border-white/15 hover:border-amber-400/70 text-zinc-100 hover:text-amber-300 flex items-center justify-center shadow-lg transition-colors cursor-pointer ${
              compactLandscape ? 'w-8 h-8 sm:w-9 sm:h-9' : 'w-11 h-11'
            }`}
            style={{ backgroundColor: 'rgba(11, 14, 20, 0.82)' }}
          >
            <ChevronRight className={compactLandscape ? 'w-4 h-4 sm:w-5 sm:h-5' : 'w-6 h-6'} />
          </button>
        </div>

        {/* Right Column: Separate Clickable Map Card + Difficulty + RACE & Free Roam CTAs */}
        <div
          className={`flex flex-col justify-center shrink-0 z-10 ${
            compactLandscape ? 'w-[164px] sm:w-[194px] md:w-[218px] gap-1' : 'w-full lg:w-[290px] gap-2 justify-between'
          }`}
        >
          {/* Separate Clickable Map Card with Clean Scrim */}
          <button
            type="button"
            data-testid="btn-open-map-card"
            onClick={onOpenMap}
            aria-label={`Open Map Selection (Active: ${selectedMeta.name})`}
            className="pointer-events-auto relative w-full rounded-xl border border-white/10 hover:border-amber-400/70 text-left text-zinc-100 shadow-2xl transition-colors cursor-pointer overflow-hidden bg-zinc-950"
          >
            <img
              src={STAGE_THUMBNAIL_BY_EVENT[selectedMeta.id]}
              alt=""
              draggable={false}
              className="absolute inset-0 w-full h-full object-cover opacity-55 pointer-events-none select-none"
            />
            <div
              className="relative z-10 w-full"
              style={{
                background:
                  'linear-gradient(90deg, rgba(10,13,18,0.92) 0%, rgba(10,13,18,0.62) 100%)',
              }}
            >
              <div className={compactLandscape ? 'p-2' : 'p-3.5'}>
                <div
                  className={`flex items-center justify-between font-medium ${
                    compactLandscape ? 'text-[9px]' : 'text-[11px]'
                  }`}
                >
                  <span className="inline-flex items-center gap-1 text-amber-300">
                    <MapPin className="w-3 h-3 shrink-0" />
                    <span>Stage</span>
                  </span>
                  <span className="font-mono-tabular text-zinc-300">
                    {career.wonEvents.length}/{EVENTS_META.length}
                  </span>
                </div>
                <div className="mt-1 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div
                      data-testid="workshop-selected-map-name"
                      className={`font-display font-bold italic tracking-wide text-white truncate ${
                        compactLandscape ? 'text-xs sm:text-sm' : 'text-lg'
                      }`}
                    >
                      {selectedMeta.order}. {selectedMeta.name}
                    </div>
                    <div
                      className={`text-zinc-300 truncate ${
                        compactLandscape ? 'text-[9px]' : 'text-xs'
                      }`}
                    >
                      {career.bestTimes[selectedMeta.id] !== undefined
                        ? `Best ${formatRallyTime(career.bestTimes[selectedMeta.id]!).slice(0, 5)}`
                        : selectedMeta.lengthLabel}
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-amber-300 shrink-0" />
                </div>
              </div>
            </div>
          </button>

          {/* Race Difficulty Segmented Control */}
          <div
            data-testid="panel-stage-left"
            className={`pointer-events-auto rounded-xl border border-white/10 text-zinc-100 shadow-2xl ${
              compactLandscape ? 'p-1.5 space-y-1' : 'p-3 space-y-2'
            }`}
            style={{ backgroundColor: 'rgba(11, 14, 20, 0.86)' }}
          >
            <div>
              {!compactLandscape && (
                <div className="flex items-center justify-between mb-2 text-[11px] font-medium">
                  <span className="text-zinc-400">Difficulty</span>
                  <span
                    data-testid="workshop-base-reward"
                    className="font-mono-tabular font-semibold text-amber-300"
                  >
                    {activeBaseReward} C
                  </span>
                </div>
              )}
              {compactLandscape && (
                <span data-testid="workshop-base-reward" className="sr-only">
                  Base: {activeBaseReward} C
                </span>
              )}
              <div className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-black/40" role="group" aria-label="Bot difficulty">
                {(['easy', 'medium', 'hard'] as BotDifficulty[]).map((diffId) => {
                  const active = career.botDifficulty === diffId;
                  const baseCoins = getBaseRewardForDifficulty(diffId);
                  const label =
                    diffId === 'easy' ? 'Easy' : diffId === 'medium' ? 'Med' : 'Hard';
                  return (
                    <button
                      key={diffId}
                      type="button"
                      data-testid={`btn-difficulty-${diffId}`}
                      aria-pressed={active}
                      onClick={() => onSelectDifficulty(diffId)}
                      className={`rounded-md font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                        compactLandscape
                          ? 'py-[3px] px-0.5 text-[9px]'
                          : 'py-1.5 px-1 text-[11px]'
                      } ${
                        active
                          ? 'bg-amber-400 text-zinc-950 shadow-sm'
                          : 'text-zinc-300 hover:text-white hover:bg-white/5'
                      }`}
                    >
                      {compactLandscape ? `${label} ${baseCoins}` : `${label} · ${baseCoins}`}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="pointer-events-auto flex flex-col gap-2">
            <button
              type="button"
              data-start="true"
              onClick={() => onStartStage(career.selectedEvent)}
              className={`w-full inline-flex items-center justify-center gap-2 rounded-xl text-zinc-950 font-display font-bold italic tracking-[0.06em] shadow-xl transition-all hover:brightness-105 active:scale-[0.99] cursor-pointer ${
                compactLandscape ? 'text-sm sm:text-base px-3 py-1.5' : 'text-2xl px-4 py-2.5'
              }`}
              style={{
                background: 'linear-gradient(180deg, #fcd34d 0%, #f59e0b 100%)',
              }}
            >
              <span>RACE</span>
              <Play className={compactLandscape ? 'w-3.5 h-3.5 fill-current shrink-0' : 'w-5 h-5 fill-current shrink-0'} />
            </button>

            <button
              type="button"
              data-testid="btn-free-roam"
              onClick={() => onStartFreeRoam(career.selectedEvent)}
              className={`w-full inline-flex items-center justify-center gap-2 rounded-xl border border-white/15 hover:border-amber-400/60 text-white font-semibold tracking-wide transition-colors cursor-pointer shadow-lg ${
                compactLandscape
                  ? 'min-h-[34px] text-xs px-2.5 py-1'
                  : 'min-h-[44px] text-sm px-4 py-2.5'
              }`}
              style={{ backgroundColor: 'rgba(13, 17, 24, 0.90)' }}
            >
              <Compass className={compactLandscape ? 'w-3.5 h-3.5 text-amber-400 shrink-0' : 'w-4 h-4 text-amber-400 shrink-0'} />
              <span className="truncate">Free Roam</span>
            </button>
          </div>
        </div>
      </div>

      {/* Bottom 7-Car Showroom Selector Dock + Clean Controls Hint */}
      <div
        className={`flex flex-col gap-1 shrink-0 ${
          compactLandscape
            ? 'px-2 sm:px-4 pb-1 pt-0.5'
            : 'px-3 sm:px-5 md:px-6 pb-4 lg:pb-2.5 pt-3 lg:pt-1'
        }`}
      >
        <div
          className={`pointer-events-auto w-full mx-auto rounded-xl border border-white/10 shadow-2xl overflow-x-hidden ${
            compactLandscape ? 'max-w-full lg:max-w-6xl p-1' : 'max-w-6xl p-2'
          }`}
          style={{ backgroundColor: 'rgba(11, 14, 20, 0.88)' }}
        >
          <div
            data-testid="workshop-car-dock-list"
            className={
              compactLandscape
                ? 'grid grid-cols-7 gap-1 w-full'
                : 'flex lg:grid lg:grid-cols-7 overflow-x-auto gap-1.5 pb-0.5 lg:pb-0'
            }
            role="group"
            aria-label="Player car selection"
          >
            {GLB_CAR_SPECS.map((spec) => {
              const st = glbCarStatuses.find((s) => s.id === spec.id);
              const owned = career.ownedCars.includes(spec.id);
              const focused = focusedSpec.id === spec.id;
              const equipped = owned && career.selectedGlbCar === spec.id;
              const affordable = !owned && career.coins >= spec.price;
              const isErr = st?.status === 'error';

              return (
                <button
                  key={spec.id}
                  type="button"
                  data-testid={`btn-select-${spec.id}`}
                  aria-pressed={focused}
                  title={
                    owned
                      ? `${spec.label} (${spec.performance.topSpeedKmh} km/h)`
                      : `${spec.label} · ${spec.price} Coins`
                  }
                  onClick={() => {
                    onFocusCar(spec.id);
                    if (owned) {
                      onSelectGlbCar(spec.id);
                    }
                  }}
                  className={`relative text-left rounded-lg border transition-all cursor-pointer overflow-hidden ${
                    compactLandscape
                      ? 'w-full min-w-0'
                      : 'shrink-0 lg:shrink min-w-[122px] lg:min-w-0'
                  } ${
                    focused
                      ? isErr
                        ? 'border-red-400 ring-1 ring-red-400/70'
                        : 'border-amber-400 ring-1 ring-amber-400/70'
                      : equipped
                        ? 'border-amber-400/50'
                        : affordable
                          ? 'border-amber-300/40 hover:border-amber-300'
                          : 'border-white/10 hover:border-white/25'
                  }`}
                  style={{
                    background:
                      'linear-gradient(160deg, rgba(36, 41, 52, 0.92) 0%, rgba(16, 18, 24, 0.96) 100%)',
                  }}
                >
                  <div
                    className={`relative flex items-center justify-center w-full overflow-hidden ${
                      compactLandscape ? 'h-5 sm:h-6 px-1 pt-0.5' : 'h-14 px-1.5 pt-1'
                    }`}
                  >
                    <img
                      src={spec.thumbnailUrl}
                      alt={spec.label}
                      draggable={false}
                      className={`max-h-full max-w-full w-auto h-full object-contain pointer-events-none select-none drop-shadow-[0_4px_6px_rgba(0,0,0,0.8)] ${
                        !owned ? 'opacity-80' : ''
                      }`}
                    />
                    {!owned ? (
                      <span
                        data-testid={`workshop-lock-${spec.id}`}
                        aria-label="Locked"
                        className={`absolute inline-flex items-center justify-center rounded bg-zinc-950/90 border border-amber-400/75 text-amber-300 shadow ${
                          compactLandscape ? 'top-0.5 right-0.5 p-[1px]' : 'top-1 right-1 p-0.5'
                        }`}
                      >
                        <Lock className={compactLandscape ? 'w-2 h-2' : 'w-2.5 h-2.5'} />
                      </span>
                    ) : (
                      equipped && (
                        <span
                          className={`absolute inline-flex items-center justify-center rounded bg-amber-400 font-extrabold uppercase text-zinc-950 shadow ${
                            compactLandscape ? 'top-0.5 right-0.5 px-[2px] py-[1px]' : 'top-1 right-1 px-1 py-0.5'
                          }`}
                        >
                          <Check className={compactLandscape ? 'w-2 h-2' : 'w-2.5 h-2.5'} />
                        </span>
                      )
                    )}
                  </div>

                  <div
                    className={`bg-zinc-950/92 border-t border-white/10 ${
                      compactLandscape ? 'px-1 py-[2px]' : 'px-2 py-1'
                    }`}
                  >
                    <div
                      className={`font-display font-extrabold italic tracking-wide text-white truncate leading-tight ${
                        compactLandscape ? 'text-[9px]' : 'text-xs'
                      }`}
                    >
                      {spec.label}
                    </div>
                    <div
                      className={`flex items-center justify-between gap-0.5 leading-tight ${
                        compactLandscape ? 'text-[8px] mt-[1px]' : 'text-[10px] mt-0.5'
                      }`}
                    >
                      <span className="font-mono-tabular font-semibold text-zinc-300">
                        {spec.performance.topSpeedKmh}
                      </span>
                      {owned ? (
                        <span
                          className={`font-bold ${
                            equipped ? 'text-amber-300' : 'text-emerald-300'
                          }`}
                        >
                          {equipped ? 'Active' : 'Owned'}
                        </span>
                      ) : (
                        <span
                          className={`font-mono-tabular font-bold ${
                            affordable ? 'text-amber-300' : 'text-zinc-400'
                          }`}
                        >
                          {spec.price} C
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
