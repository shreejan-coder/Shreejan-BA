import { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Loader2, RotateCcw, Users, XCircle } from 'lucide-react';
import {
  LOADING_ACTION_LABELS,
  LOADING_GAMEPLAY_TIPS,
  type LoadingScreenState,
} from '../game/loadingProgress';

export const LOADING_SCREEN_IMAGE_URL = `${import.meta.env.BASE_URL}images/cars/loading-screen.webp.png`;
export const MP_LOADING_KICK_TIMEOUT_MS = 90_000;

interface LoadingScreenProps {
  state: LoadingScreenState;
  onRetry: () => void;
  onReturnToMenu: () => void;
  onKickSlowPlayer?: (playerId: string) => void;
}

export function LoadingScreen({
  state,
  onRetry,
  onReturnToMenu,
  onKickSlowPlayer,
}: LoadingScreenProps) {
  const [imageError, setImageError] = useState(false);
  const [imageReady, setImageReady] = useState(false);
  const [tipIndex, setTipIndex] = useState(() =>
    Math.floor(Math.random() * LOADING_GAMEPLAY_TIPS.length)
  );
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Preload and decode the exact uploaded loading artwork so it renders crisply without flicker
  useEffect(() => {
    let cancelled = false;
    const img = new Image();
    img.src = LOADING_SCREEN_IMAGE_URL;
    const finishLoad = () => {
      if (!cancelled) {
        setImageError(false);
        setImageReady(true);
      }
    };
    const handleErr = (err?: unknown) => {
      if (!cancelled) {
        console.error(
          `[LoadingScreen] Failed to load background image: ${LOADING_SCREEN_IMAGE_URL}`,
          err ?? ''
        );
        setImageError(true);
      }
    };
    if (typeof img.decode === 'function') {
      img.decode().then(finishLoad).catch(() => {
        if (img.complete && img.naturalWidth > 0) {
          finishLoad();
        } else {
          img.onload = finishLoad;
          img.onerror = handleErr;
        }
      });
    } else {
      img.onload = finishLoad;
      img.onerror = handleErr;
    }
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!state.active) return;
    const tipTimer = window.setInterval(() => {
      setTipIndex((i) => (i + 1) % LOADING_GAMEPLAY_TIPS.length);
    }, 4500);
    return () => window.clearInterval(tipTimer);
  }, [state.active]);

  useEffect(() => {
    if (!state.active || !state.waitingForPlayers) return;
    const clockTimer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(clockTimer);
  }, [state.active, state.waitingForPlayers]);

  if (!state.active) return null;

  const pct = Math.max(0, Math.min(100, Math.round(state.progressPct)));
  const actionLabel = LOADING_ACTION_LABELS[state.action];
  const canKickSlow =
    state.isHost &&
    state.mpLoadStartedAtMs !== null &&
    nowMs - state.mpLoadStartedAtMs >= MP_LOADING_KICK_TIMEOUT_MS;

  return (
    <div
      data-testid="loading-screen"
      role="status"
      aria-live="polite"
      aria-label={`${actionLabel} ${pct}%`}
      className="fixed inset-0 z-[70] flex flex-col justify-between overflow-hidden bg-stone-950 text-zinc-100 select-none"
    >
      {/* Background: exact uploaded artwork, full-bleed responsive crop with original anime colors */}
      {!imageError ? (
        <img
          src={LOADING_SCREEN_IMAGE_URL}
          alt="Drift Race Nepal loading artwork"
          onLoad={() => setImageReady(true)}
          onError={() => {
            console.error(
              `[LoadingScreen] Failed to display background image: ${LOADING_SCREEN_IMAGE_URL}`
            );
            setImageError(true);
          }}
          draggable={false}
          className={`absolute inset-0 w-full h-full object-cover object-center pointer-events-none transition-opacity duration-300 ${
            imageReady ? 'opacity-100' : 'opacity-0'
          }`}
        />
      ) : null}
      {(!imageReady || imageError) && (
        <div
          aria-hidden="true"
          className="absolute inset-0 pointer-events-none"
          style={{
            background:
              'linear-gradient(160deg, #0b1629 0%, #1b2840 42%, #2c1e2e 78%, #0f1116 100%)',
          }}
        />
      )}

      {/* Subtle corner/edge scrims only so center car & scenery stay completely clear */}
      <div
        aria-hidden="true"
        className="absolute inset-x-0 top-0 h-28 pointer-events-none"
        style={{
          background:
            'linear-gradient(to bottom, rgba(8, 10, 14, 0.72) 0%, rgba(8, 10, 14, 0.0) 100%)',
        }}
      />
      <div
        aria-hidden="true"
        className="absolute inset-x-0 bottom-0 h-56 pointer-events-none"
        style={{
          background:
            'linear-gradient(to top, rgba(8, 10, 14, 0.90) 0%, rgba(8, 10, 14, 0.56) 52%, rgba(8, 10, 14, 0.0) 100%)',
        }}
      />

      {/* Top Bar: Logo + Mode Meta */}
      <header className="relative z-10 flex flex-wrap items-start justify-between gap-3 px-4 sm:px-8 pt-4 sm:pt-6 safe-pt safe-px">
        <div>
          <div className="font-display text-2xl sm:text-4xl font-extrabold italic tracking-wide text-white drop-shadow-[0_2px_10px_rgba(0,0,0,0.85)]">
            DRIFT RACE <span className="text-amber-400">NEPAL</span>
          </div>
          <div className="mt-0.5 text-xs sm:text-sm font-semibold tracking-wider uppercase text-amber-200/95 drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)]">
            {actionLabel}
          </div>
        </div>

        <div
          className="flex flex-wrap items-center gap-2 text-[11px] sm:text-xs font-semibold text-zinc-100 rounded-lg border border-white/15 px-3 py-1.5 backdrop-blur-sm"
          style={{ backgroundColor: 'rgba(10, 12, 18, 0.62)' }}
        >
          <span>{state.mapName || 'Bhaktapur'}</span>
          {state.difficultyLabel && (
            <>
              <span className="text-white/35">•</span>
              <span className="text-amber-300">{state.difficultyLabel}</span>
            </>
          )}
          {state.vehicleName && (
            <>
              <span className="text-white/35">•</span>
              <span className="text-zinc-200">{state.vehicleName}</span>
            </>
          )}
        </div>
      </header>

      {/* Subtle scrim framing only at top/bottom — center car & mountain road stay completely clear */}

      {/* Optional Multiplayer Loading Readiness Panel (top-right corner so center stays clear) */}
      {state.multiplayerPlayers.length > 0 && (
        <aside
          data-testid="loading-multiplayer-panel"
          className="relative sm:fixed sm:top-20 sm:right-8 z-10 mx-4 sm:mx-0 mt-2 sm:mt-0 w-auto sm:w-72 rounded-xl border border-white/15 p-3 backdrop-blur-sm"
          style={{ backgroundColor: 'rgba(10, 12, 18, 0.78)' }}
        >
          <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-amber-300 mb-2">
            <span className="inline-flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5" />
              Drivers Ready
            </span>
            <span>
              {state.multiplayerPlayers.filter((p) => p.connected && p.loadState === 'ready').length}/
              {state.multiplayerPlayers.filter((p) => p.connected).length}
            </span>
          </div>
          <div className="space-y-1.5 max-h-36 overflow-y-auto pr-0.5">
            {state.multiplayerPlayers.map((p) => {
              const isReady = p.loadState === 'ready';
              const isErr = p.loadState === 'error';
              return (
                <div
                  key={p.playerId}
                  className="flex items-center justify-between gap-2 rounded-md border border-white/10 bg-black/30 px-2 py-1 text-xs"
                >
                  <span className="truncate font-medium text-zinc-100">
                    {p.displayName}
                    {p.isLocal ? ' (You)' : ''}
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {!p.connected ? (
                      <span className="text-[10px] font-semibold text-stone-400">Disconnected</span>
                    ) : isReady ? (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-400">
                        <CheckCircle2 className="w-3 h-3" />
                        Ready
                      </span>
                    ) : isErr ? (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold text-red-400">
                        <XCircle className="w-3 h-3" />
                        Failed
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[10px] font-mono-tabular text-amber-200">
                        <Loader2 className="w-3 h-3 animate-spin" />
                        Loading {Math.max(0, Math.min(99, Math.round(p.loadPct)))}%
                      </span>
                    )}
                    {canKickSlow && !p.isLocal && !isReady && onKickSlowPlayer && (
                      <button
                        type="button"
                        onClick={() => onKickSlowPlayer(p.playerId)}
                        className="rounded border border-red-400/60 bg-red-950/70 px-1.5 py-0.5 text-[10px] font-semibold text-red-200 hover:bg-red-900 cursor-pointer"
                      >
                        Kick
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          {state.waitingForPlayers && (
            <div className="mt-2 text-[11px] font-medium text-amber-200/95">
              Waiting for all players to be ready...
            </div>
          )}
        </aside>
      )}

      {/* Bottom Bar: Error Recovery OR Smooth Progress Bar + Stage + Tip */}
      <footer className="relative z-10 px-4 sm:px-8 pb-4 sm:pb-7 safe-pb safe-px">
        {state.error ? (
          <div
            data-testid="loading-error-panel"
            className="mx-auto max-w-lg rounded-xl border border-red-500/60 p-4 text-zinc-100 shadow-2xl backdrop-blur-sm"
            style={{ backgroundColor: 'rgba(24, 10, 12, 0.90)' }}
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
              <div className="flex-1 min-w-0">
                <div className="font-display text-base font-bold text-red-200">
                  Loading Failed
                </div>
                <p className="mt-0.5 text-xs text-red-100/90 leading-relaxed">
                  {state.error}
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    data-allow-longpress="true"
                    data-testid="loading-btn-retry"
                    onClick={onRetry}
                    className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-stone-950 font-bold text-xs px-4 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Retry
                  </button>
                  <button
                    type="button"
                    data-allow-longpress="true"
                    data-testid="loading-btn-menu"
                    onClick={onReturnToMenu}
                    className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border border-stone-600 bg-stone-800 hover:bg-stone-700 text-stone-100 font-semibold text-xs px-4 cursor-pointer"
                  >
                    Main Menu
                  </button>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="w-full max-w-4xl mx-auto">
            <div className="flex items-end justify-between gap-3 mb-2">
              <div
                data-testid="loading-stage-label"
                className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-zinc-100 drop-shadow-[0_1px_6px_rgba(0,0,0,0.9)]"
              >
                <Loader2 className="w-4 h-4 text-amber-400 animate-spin shrink-0" />
                <span>
                  {state.waitingForPlayers
                    ? 'Waiting for all players to be ready...'
                    : state.stageLabel}
                </span>
              </div>
              <div
                data-testid="loading-pct-label"
                className="font-mono-tabular text-lg sm:text-2xl font-extrabold text-amber-300 drop-shadow-[0_1px_6px_rgba(0,0,0,0.9)] shrink-0"
              >
                {pct}%
              </div>
            </div>

            {/* Synchronized Progress Track: uses exact shared pct and snaps flush at 100% */}
            <div
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={pct}
              className="w-full h-2.5 sm:h-3 rounded-full overflow-hidden bg-white/15 border border-white/20 backdrop-blur-sm shadow-inner"
            >
              <div
                data-testid="loading-progress-fill"
                className="h-full rounded-full"
                style={{
                  width: `${pct}%`,
                  transitionProperty: 'none',
                  transitionDuration: '0ms',
                  background:
                    'linear-gradient(90deg, #f59e0b 0%, #fbbf24 55%, #fef08a 100%)',
                  boxShadow: '0 0 14px rgba(251, 191, 36, 0.55)',
                }}
              />
            </div>

            {/* Rotating Gameplay Tip */}
            <p className="mt-2.5 text-[11px] sm:text-xs text-zinc-200/90 drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)] truncate">
              <span className="font-bold uppercase tracking-wider text-amber-300 mr-2">
                Tip
              </span>
              {LOADING_GAMEPLAY_TIPS[tipIndex]}
            </p>
          </div>
        )}
      </footer>
    </div>
  );
}
