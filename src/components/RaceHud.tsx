import { Camera, Gamepad2, Pause, Play, RefreshCw, WifiOff } from 'lucide-react';
import { EVENTS_META, formatRallyTime } from '../game/career';
import type { MultiplayerConnectionState } from '../game/multiplayerTypes';
import { NITRO_TIERS } from '../game/nitro';
import { getSegmentData } from '../game/tracks';
import type { EventId, HudSnapshot } from '../game/types';
import { UpcomingRoadMap } from './UpcomingRoadMap';

interface RaceHudProps {
  eventId: EventId;
  carName: string;
  hud: HudSnapshot;
  showPerf: boolean;
  touchControlsVisible?: boolean;
  multiplayerConnectionState?: MultiplayerConnectionState | null;
  onReconnectMultiplayer?: () => void;
  onPause: () => void;
  onCycleCamera: () => void;
  onStartNearbyStage: () => void;
}

const NITRO_ARC_PATH =
  'M 10 4 C 122 39 298 39 410 4 L 386 38 C 282 59 138 59 34 38 Z';

export function RaceHud({
  eventId,
  carName,
  hud,
  showPerf,
  touchControlsVisible = false,
  multiplayerConnectionState = null,
  onReconnectMultiplayer,
  onPause,
  onCycleCamera,
  onStartNearbyStage,
}: RaceHudProps) {
  const meta = EVENTS_META.find((e) => e.id === eventId) ?? EVENTS_META[0];
  const activeSeg = getSegmentData(hud.activeSegmentId);
  const nearbyMeta = hud.nearbyStartEvent
    ? EVENTS_META.find((e) => e.id === hud.nearbyStartEvent) ?? null
    : null;
  const cameraLabel =
    hud.cameraMode === 'bird'
      ? "Bird's-Eye"
      : hud.cameraMode === 'close'
        ? 'Close'
        : 'Chase';

  const nitroPct = Math.max(0, Math.min(1, hud.nitro));
  const fillWidth = Math.round(nitroPct * 420);

  let fillPrimary = '#00d4ff';
  let fillSecondary = '#38bdf8';
  let stageLabel = '';
  if (hud.nitroActive && hud.nitroStage > 0) {
    const tier = NITRO_TIERS[hud.nitroStage];
    fillPrimary = tier.barColor;
    fillSecondary = tier.glowColor;
    stageLabel =
      hud.nitroStage === 3
        ? 'SHOCKWAVE'
        : hud.nitroStage === 2
          ? 'NITRO X2'
          : 'NITRO';
  } else if (nitroPct >= 0.96) {
    fillPrimary = '#f97316';
    fillSecondary = '#fbbf24';
  } else if (nitroPct >= 0.62) {
    fillPrimary = '#d946ef';
    fillSecondary = '#a855f7';
  }

  return (
    <div className="fixed inset-0 z-10 pointer-events-none flex flex-col justify-between safe-pt safe-pb safe-px">
      {/* Top Edge-Anchored Race HUD: Position + Stage + Car (left) | Speed & Curved Nitro Bar (center) | Timer + Camera + Pause (right) */}
      <div className="grid grid-cols-[1fr_auto_1fr] items-start gap-1.5 sm:gap-2">
        {/* Top-Left: Position + Stage Name together, Car Name below, plus Compact Minimap on Mobile */}
        <div className="flex flex-col items-start min-w-0">
          <div
            className="rounded-md border border-white/12 px-2.5 py-1.5 sm:px-3 sm:py-2 leading-none max-w-full shadow-lg"
            style={{
              backgroundColor: 'rgba(12, 14, 20, 0.72)',
              textShadow: '0 2px 8px rgba(0, 0, 0, 0.85)',
            }}
          >
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              {hud.freeRoam ? (
                <div
                  data-testid="hud-freeroam-badge"
                  className="font-display text-base sm:text-2xl font-extrabold italic tracking-wide text-amber-300 uppercase"
                >
                  FREE ROAM
                </div>
              ) : (
                <div
                  data-testid="hud-race-pos"
                  className="font-display flex items-baseline gap-0.5 font-extrabold italic leading-none"
                >
                  <span className="text-xl sm:text-4xl text-amber-400 font-mono-tabular">
                    {hud.racePosition}
                  </span>
                  <span className="text-xs sm:text-xl text-white tracking-wider">
                    /{hud.totalRacers} POS.
                  </span>
                </div>
              )}

              <span className="font-display text-[11px] sm:text-sm font-bold italic uppercase tracking-wider text-zinc-100 truncate max-w-[140px] sm:max-w-none">
                {hud.freeRoam ? activeSeg.name : meta.name}
              </span>
            </div>

            <div className="mt-1 flex items-center gap-2 font-display text-[10px] sm:text-xs font-bold italic uppercase tracking-wider text-amber-300 leading-none">
              <span data-testid="hud-car-name" className="truncate max-w-[170px] sm:max-w-none">
                {carName}
              </span>
              {hud.gamepadConnected && (
                <span
                  data-testid="hud-gamepad-badge"
                  title="Controller connected"
                  className="inline-flex items-center gap-1 rounded bg-emerald-500/25 border border-emerald-400/60 px-1.5 py-0.5 text-[10px] not-italic text-emerald-200"
                >
                  <Gamepad2 className="w-3 h-3" />
                  <span>PAD</span>
                </span>
              )}
            </div>
          </div>

          {multiplayerConnectionState && multiplayerConnectionState !== 'connected' && (
            <div className="pointer-events-auto mt-1.5 inline-flex items-center gap-1.5 rounded border border-red-400/70 bg-red-950/85 px-2 py-1 text-[10px] font-bold text-red-100">
              {multiplayerConnectionState === 'reconnecting' ? (
                <>
                  <RefreshCw className="w-3 h-3 animate-spin" />
                  <span>Reconnecting...</span>
                </>
              ) : (
                <>
                  <WifiOff className="w-3 h-3" />
                  <span>Offline</span>
                  {onReconnectMultiplayer && (
                    <button
                      type="button"
                      onClick={onReconnectMultiplayer}
                      className="underline text-amber-300 cursor-pointer"
                    >
                      Retry
                    </button>
                  )}
                </>
              )}
            </div>
          )}

          {/* Compact top-left radar when mobile touch controls occupy bottom corners */}
          {touchControlsVisible && (
            <div className="mt-1.5">
              <UpcomingRoadMap
                compact
                eventId={eventId}
                activeSegmentId={hud.activeSegmentId}
                freeRoam={hud.freeRoam}
                carProgressS={hud.carProgressS}
                carX={hud.carX}
                carZ={hud.carZ}
                carYaw={hud.carYaw}
                checkpointIndex={hud.checkpointIndex}
                nearbyStartEvent={hud.nearbyStartEvent}
                raceStandings={hud.raceStandings}
              />
            </div>
          )}
        </div>

        {/* Top-Center: Large Readable Speedometer & Asphalt Curved Nitro Bar */}
        <div
          className="flex flex-col items-center justify-start pt-0.5 justify-self-center"
          style={{ textShadow: '0 3px 14px rgba(0, 0, 0, 0.9)' }}
        >
          <div className="font-display flex items-baseline gap-1 sm:gap-2 leading-none italic">
            <span className="text-xs sm:text-sm lg:text-base font-extrabold text-zinc-200 tracking-wider">
              {hud.isReversing ? 'REV' : `G${hud.gear}`}
            </span>
            <span
              data-testid="hud-speed"
              className={`font-extrabold font-mono-tabular text-amber-400 leading-none ${
                touchControlsVisible
                  ? 'text-3xl sm:text-4xl'
                  : 'text-3xl sm:text-5xl md:text-6xl'
              }`}
            >
              {hud.speedKmh}
            </span>
            <span
              className={`font-extrabold text-amber-300 ${
                touchControlsVisible ? 'text-xs sm:text-sm' : 'text-xs sm:text-lg'
              }`}
            >
              km/h
            </span>
          </div>

          {/* Asphalt-Style Curved Downward-Arc Nitro Bar */}
          <div
            data-testid="hud-nitro-bar"
            data-nitro-pct={Math.round(nitroPct * 100)}
            data-nitro-active={hud.nitroActive ? 'true' : 'false'}
            data-nitro-stage={hud.nitroStage}
            className={`relative -mt-1 flex flex-col items-center ${
              touchControlsVisible
                ? 'w-[158px] sm:w-[196px]'
                : 'w-[138px] sm:w-[270px] md:w-[340px]'
            }`}
          >
            <svg
              viewBox="0 0 420 58"
              className="w-full h-auto overflow-visible drop-shadow-[0_3px_10px_rgba(0,0,0,0.72)]"
              aria-hidden="true"
            >
              <defs>
                <clipPath id="asphalt-nitro-clip">
                  <path d={NITRO_ARC_PATH} />
                </clipPath>
                <linearGradient id="asphalt-nitro-fill" x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor={fillPrimary} />
                  <stop offset="100%" stopColor={fillSecondary} />
                </linearGradient>
              </defs>

              <path
                d={NITRO_ARC_PATH}
                fill="rgba(162, 171, 184, 0.52)"
                stroke="rgba(15, 23, 42, 0.65)"
                strokeWidth="1.5"
              />

              <g clipPath="url(#asphalt-nitro-clip)">
                <rect
                  x="0"
                  y="0"
                  width={fillWidth}
                  height="60"
                  fill="url(#asphalt-nitro-fill)"
                />
                <line
                  x1="145"
                  y1="0"
                  x2="145"
                  y2="60"
                  stroke="rgba(12, 16, 24, 0.42)"
                  strokeWidth="2"
                />
                <line
                  x1="275"
                  y1="0"
                  x2="275"
                  y2="60"
                  stroke="rgba(12, 16, 24, 0.42)"
                  strokeWidth="2"
                />
              </g>
            </svg>

            {stageLabel && (
              <span
                data-testid="hud-nitro-stage"
                className="-mt-1 font-display text-[11px] font-extrabold italic tracking-widest uppercase"
                style={{ color: fillPrimary }}
              >
                {stageLabel}
              </span>
            )}
          </div>

          {hud.freeRoam && nearbyMeta && (
            <button
              type="button"
              tabIndex={-1}
              data-testid="btn-start-nearby-stage"
              onClick={(e) => {
                e.currentTarget.blur();
                onStartNearbyStage();
              }}
              className="pointer-events-auto mt-2 inline-flex items-center gap-2 rounded-md border border-amber-300 bg-amber-400 hover:bg-amber-300 text-zinc-950 px-4 py-1.5 font-display text-sm font-extrabold italic tracking-wide shadow-lg cursor-pointer"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>Start {nearbyMeta.name} (E)</span>
            </button>
          )}
        </div>

        {/* Top-Right: Elapsed Timer, Camera Toggle [C] & Single Pause Button */}
        <div className="flex flex-col items-end gap-2 justify-self-end">
          <div
            className="flex items-center gap-1.5 sm:gap-2 rounded-md border border-white/12 px-2 py-1 sm:px-2.5 sm:py-1.5 shadow-lg"
            style={{ backgroundColor: 'rgba(12, 14, 20, 0.72)' }}
          >
            {!hud.freeRoam && (
              <div
                data-testid="hud-timer"
                className="font-display text-sm sm:text-xl lg:text-2xl font-extrabold italic font-mono-tabular text-white leading-none pr-0.5"
                style={{ textShadow: '0 2px 10px rgba(0, 0, 0, 0.85)' }}
              >
                {formatRallyTime(hud.elapsedTime)}
              </div>
            )}

            <button
              type="button"
              tabIndex={-1}
              data-testid="btn-camera-mode"
              onClick={(e) => {
                e.currentTarget.blur();
                onCycleCamera();
              }}
              aria-label={`Camera View: ${cameraLabel} (Press C)`}
              title="Switch Camera (C / Xbox Y)"
              className="pointer-events-auto min-w-[40px] min-h-[40px] lg:min-w-[44px] lg:min-h-[44px] px-2 lg:px-2.5 rounded-md border border-zinc-600/80 hover:border-amber-400 inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-zinc-100 hover:text-amber-300 transition-colors cursor-pointer"
              style={{ backgroundColor: 'rgba(16, 18, 24, 0.9)' }}
            >
              <Camera className="w-4 h-4 text-amber-300 shrink-0" />
              <span className="hidden lg:inline font-display tracking-wide">{cameraLabel}</span>
              <span className="hidden lg:inline text-[10px] text-zinc-400 font-mono-tabular">[C]</span>
            </button>

            <button
              type="button"
              tabIndex={-1}
              data-testid="btn-pause"
              onClick={(e) => {
                e.currentTarget.blur();
                onPause();
              }}
              aria-label="Pause race (Escape)"
              title="Pause (Esc)"
              className="pointer-events-auto min-w-[40px] min-h-[40px] sm:min-w-[44px] sm:min-h-[44px] rounded-md border border-zinc-600/80 hover:border-amber-400 flex items-center justify-center text-white hover:text-amber-300 transition-colors cursor-pointer"
              style={{ backgroundColor: 'rgba(16, 18, 24, 0.9)' }}
            >
              <Pause className="w-5 h-5" />
            </button>
          </div>

          {showPerf && (
            <div
              data-testid="perf-overlay"
              className="rounded-md border border-zinc-700/80 px-3 py-2 text-[11px] font-mono-tabular text-zinc-200 min-w-[202px]"
              style={{ backgroundColor: 'rgba(16, 18, 24, 0.92)' }}
            >
              <div className="flex items-center justify-between text-[10px] uppercase tracking-wider text-amber-400 font-bold mb-1">
                <span>Performance (F3)</span>
                <span>{hud.perf.fps} FPS</span>
              </div>
              <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 text-zinc-300">
                <span>Frame Time</span>
                <span className="text-right text-white">{hud.perf.frameTimeMs.toFixed(1)} ms</span>
                <span>Draw Calls</span>
                <span className="text-right text-white">{hud.perf.drawCalls}</span>
                <span>Loaded Chunks</span>
                <span className="text-right text-white">{hud.perf.loadedChunks}</span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Center: Start Countdown or Off-road Recovery Prompt */}
      <div className="flex flex-col items-center justify-center -mt-20 sm:-mt-28">
        {!hud.freeRoam && hud.countdownLabel && (
          <div
            data-testid="hud-countdown"
            className="font-display text-6xl sm:text-7xl md:text-8xl font-extrabold italic tracking-tight text-amber-300"
            style={{ textShadow: '0 4px 18px rgba(0,0,0,0.85)' }}
          >
            {hud.countdownLabel}
          </div>
        )}
        {(hud.freeRoam || !hud.countdownLabel) && hud.recoverHintVisible && (
          <div
            className="rounded px-3 py-1 text-xs font-semibold text-amber-200 border border-amber-400/50"
            style={{ backgroundColor: 'rgba(16, 18, 24, 0.88)' }}
          >
            {touchControlsVisible
              ? 'Use Pause -> Retry if stuck off-road'
              : 'Press R to reset cleanly onto the road'}
          </div>
        )}
      </div>

      {/* Bottom Row: Desktop Hints (left) & Desktop GPS Radar Minimap (right); omitted when touch controls active */}
      <div className="flex items-end justify-between gap-4">
        {!touchControlsVisible ? (
          <div
            data-testid="desktop-controls-hint"
            className="hidden sm:inline-flex items-center rounded px-2.5 py-1 text-[11px] font-medium tracking-wider uppercase text-zinc-200/90"
            style={{
              backgroundColor: 'rgba(12, 14, 20, 0.62)',
              textShadow: '0 1px 4px rgba(0,0,0,0.9)',
            }}
          >
            {hud.gamepadConnected
              ? 'LS Steer · RT Gas · LT Brake · A Drift · B Nitro · Y Camera · Menu Pause'
              : 'WASD / Arrows Drive · Space Drift · Shift Nitro · C Camera · R Recover · Esc Pause'}
          </div>
        ) : (
          <div />
        )}

        {!touchControlsVisible && (
          <UpcomingRoadMap
            eventId={eventId}
            activeSegmentId={hud.activeSegmentId}
            freeRoam={hud.freeRoam}
            carProgressS={hud.carProgressS}
            carX={hud.carX}
            carZ={hud.carZ}
            carYaw={hud.carYaw}
            checkpointIndex={hud.checkpointIndex}
            nearbyStartEvent={hud.nearbyStartEvent}
            raceStandings={hud.raceStandings}
          />
        )}
      </div>
    </div>
  );
}

