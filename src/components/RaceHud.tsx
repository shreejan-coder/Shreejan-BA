import { Flame, Gamepad2, Pause, Play } from 'lucide-react';
import { EVENTS_META, formatRallyTime } from '../game/career';
import { NITRO_TIERS } from '../game/nitro';
import { getSegmentData } from '../game/tracks';
import type { EventId, HudSnapshot } from '../game/types';
import { UpcomingRoadMap } from './UpcomingRoadMap';

interface RaceHudProps {
  eventId: EventId;
  carName: string;
  hud: HudSnapshot;
  showPerf: boolean;
  onPause: () => void;
  onStartNearbyStage: () => void;
  onTouchNitro: (active: boolean) => void;
}

const NITRO_ARC_PATH =
  'M 10 4 C 122 39 298 39 410 4 L 386 38 C 282 59 138 59 34 38 Z';

export function RaceHud({
  eventId,
  carName,
  hud,
  showPerf,
  onPause,
  onStartNearbyStage,
  onTouchNitro,
}: RaceHudProps) {
  const meta = EVENTS_META.find((e) => e.id === eventId) ?? EVENTS_META[0];
  const activeSeg = getSegmentData(hud.activeSegmentId);
  const nearbyMeta = hud.nearbyStartEvent
    ? EVENTS_META.find((e) => e.id === hud.nearbyStartEvent) ?? null
    : null;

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
    <div className="fixed inset-0 z-10 pointer-events-none flex flex-col justify-between p-4 md:p-6">
      {/* Top Edge-Anchored Race HUD: Position (left) | Speed & Curved Nitro Bar (center) | Timer & Single Pause (right) */}
      <div className="grid grid-cols-3 items-start gap-2">
        {/* Top-Left: Position / Stage & Car Name */}
        <div
          className="flex flex-col items-start leading-none"
          style={{ textShadow: '0 3px 12px rgba(0, 0, 0, 0.88)' }}
        >
          {hud.freeRoam ? (
            <div
              data-testid="hud-freeroam-badge"
              className="font-display text-2xl sm:text-3xl font-extrabold italic tracking-wide text-amber-300 uppercase"
            >
              FREE ROAM
            </div>
          ) : (
            <div
              data-testid="hud-race-pos"
              className="font-display flex items-baseline gap-1 font-extrabold italic leading-none"
            >
              <span className="text-4xl sm:text-5xl text-amber-400 font-mono-tabular">
                {hud.racePosition}
              </span>
              <span className="text-xl sm:text-2xl text-white tracking-wider">
                /{hud.totalRacers} POS.
              </span>
            </div>
          )}

          <div className="mt-1 flex items-center gap-2 font-display text-xs sm:text-sm font-bold italic uppercase tracking-wider text-white/95">
            <span>{hud.freeRoam ? activeSeg.name : meta.name}</span>
            <span className="text-amber-400">·</span>
            <span data-testid="hud-car-name" className="text-amber-300">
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

        {/* Top-Center: Speedometer, Gear & Asphalt Curved Nitro Bar */}
        <div
          className="flex flex-col items-center justify-start"
          style={{ textShadow: '0 3px 14px rgba(0, 0, 0, 0.9)' }}
        >
          <div className="font-display flex items-baseline gap-2 leading-none italic">
            <span className="text-sm sm:text-base font-extrabold text-zinc-200 tracking-wider">
              {hud.isReversing ? 'REV' : `G${hud.gear}`}
            </span>
            <span
              data-testid="hud-speed"
              className="text-4xl sm:text-5xl md:text-6xl font-extrabold font-mono-tabular text-amber-400 leading-none"
            >
              {hud.speedKmh}
            </span>
            <span className="text-base sm:text-lg font-extrabold text-amber-300">
              km/h
            </span>
          </div>

          {/* Asphalt-Style Curved Downward-Arc Nitro Bar */}
          <div
            data-testid="hud-nitro-bar"
            data-nitro-pct={Math.round(nitroPct * 100)}
            data-nitro-active={hud.nitroActive ? 'true' : 'false'}
            data-nitro-stage={hud.nitroStage}
            className="relative -mt-1.5 w-[210px] sm:w-[290px] md:w-[340px] flex flex-col items-center"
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

              {/* Empty curved wing track */}
              <path
                d={NITRO_ARC_PATH}
                fill="rgba(162, 171, 184, 0.56)"
                stroke="rgba(15, 23, 42, 0.65)"
                strokeWidth="1.5"
              />

              {/* Active curved fill clipped inside wing */}
              <g clipPath="url(#asphalt-nitro-clip)">
                <rect
                  x="0"
                  y="0"
                  width={fillWidth}
                  height="60"
                  fill="url(#asphalt-nitro-fill)"
                />
                {/* Subtle Asphalt stage notches */}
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

            <div className="-mt-1 flex items-center gap-2">
              {stageLabel ? (
                <span
                  data-testid="hud-nitro-stage"
                  className="font-display text-[11px] font-extrabold italic tracking-widest uppercase"
                  style={{ color: fillPrimary }}
                >
                  {stageLabel}
                </span>
              ) : (
                <button
                  type="button"
                  tabIndex={-1}
                  data-testid="hud-nitro-btn"
                  aria-label="Activate Nitro (Shift)"
                  onPointerDown={() => onTouchNitro(true)}
                  onPointerUp={() => onTouchNitro(false)}
                  onPointerLeave={() => onTouchNitro(false)}
                  onPointerCancel={() => onTouchNitro(false)}
                  className="pointer-events-auto inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-cyan-200/90 hover:text-white border border-cyan-400/35 bg-zinc-950/65 cursor-pointer"
                >
                  <Flame className="w-3 h-3 text-cyan-300" />
                  <span>SHIFT · NITRO</span>
                </button>
              )}
            </div>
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
              className="pointer-events-auto mt-3 inline-flex items-center gap-2 rounded-md border border-amber-300 bg-amber-400 hover:bg-amber-300 text-zinc-950 px-4 py-1.5 font-display text-sm font-extrabold italic tracking-wide shadow-lg cursor-pointer"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>Start {nearbyMeta.name} (E)</span>
            </button>
          )}
        </div>

        {/* Top-Right: Elapsed Timer & Single Pause Button */}
        <div className="flex flex-col items-end gap-2">
          <div className="flex items-center gap-3">
            {!hud.freeRoam && (
              <div
                data-testid="hud-timer"
                className="font-display text-2xl sm:text-3xl font-extrabold italic font-mono-tabular text-white leading-none"
                style={{ textShadow: '0 3px 12px rgba(0, 0, 0, 0.9)' }}
              >
                {formatRallyTime(hud.elapsedTime)}
              </div>
            )}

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
              className="pointer-events-auto w-10 h-10 rounded-md border border-zinc-600/80 hover:border-amber-400 flex items-center justify-center text-white hover:text-amber-300 shadow-lg transition-colors cursor-pointer"
              style={{ backgroundColor: 'rgba(16, 18, 24, 0.88)' }}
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
      <div className="flex flex-col items-center justify-center -mt-32">
        {!hud.freeRoam && hud.countdownLabel && (
          <div
            data-testid="hud-countdown"
            className="font-display text-7xl md:text-8xl font-extrabold italic tracking-tight text-amber-300"
            style={{ textShadow: '0 4px 18px rgba(0,0,0,0.8)' }}
          >
            {hud.countdownLabel}
          </div>
        )}
        {(hud.freeRoam || !hud.countdownLabel) && hud.recoverHintVisible && (
          <div
            className="rounded px-3 py-1 text-xs font-semibold text-amber-200 border border-amber-400/50"
            style={{ backgroundColor: 'rgba(16, 18, 24, 0.88)' }}
          >
            Press R to reset cleanly onto the road
          </div>
        )}
      </div>

      {/* Bottom Row: Empty Bottom-Left (No Gravel Box) + Bottom-Right GPS Radar Minimap */}
      <div className="flex items-end justify-end">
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
      </div>
    </div>
  );
}
