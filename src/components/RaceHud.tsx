import { Activity, Pause, Play, RotateCcw, Volume2, VolumeX, Zap } from 'lucide-react';
import { EVENTS_META, formatRallyTime } from '../game/career';
import { getSegmentData } from '../game/tracks';
import type { EventId, HudSnapshot } from '../game/types';
import { PaceSignIcon } from './PaceSignIcon';
import { UpcomingRoadMap } from './UpcomingRoadMap';

interface RaceHudProps {
  eventId: EventId;
  carName: string;
  hud: HudSnapshot;
  muted: boolean;
  showPerf: boolean;
  onTogglePerf: () => void;
  onToggleMute: () => void;
  onPause: () => void;
  onRecover: () => void;
  onTriggerBoost: () => void;
  onStartNearbyStage: () => void;
}

const SURFACE_LABELS: Record<HudSnapshot['surface'], string> = {
  dry_pavement: 'DRY ASPHALT',
  wet_pavement: 'WET ASPHALT',
  gravel: 'GRAVEL',
  mud: 'MUDDY SHOULDER',
  bridge: 'STEEL BRIDGE',
};

export function RaceHud({
  eventId,
  carName,
  hud,
  muted,
  showPerf,
  onTogglePerf,
  onToggleMute,
  onPause,
  onRecover,
  onTriggerBoost,
  onStartNearbyStage,
}: RaceHudProps) {
  const meta = EVENTS_META.find((e) => e.id === eventId) ?? EVENTS_META[0];
  const activeSeg = getSegmentData(hud.activeSegmentId);
  const nearbyMeta = hud.nearbyStartEvent
    ? EVENTS_META.find((e) => e.id === hud.nearbyStartEvent) ?? null
    : null;
  const revPct = Math.round(hud.rpmNorm * 100);

  return (
    <div className="fixed inset-0 z-10 pointer-events-none flex flex-col justify-between p-4 md:p-6">
      {/* Top Row: Stage/Timer/Gates (left) | Pace Note or Free Roam Prompt (center) | Road Map + Controls (right) */}
      <div className="flex items-start justify-between gap-4">
        {/* Top-left: Stage name, car name, timer, ordered checkpoint counter or Free Roam segment */}
        <div
          className="rounded-md px-4 py-2.5 border border-stone-700/60"
          style={{
            backgroundColor: 'rgba(20, 19, 17, 0.88)',
            boxShadow: `inset 4px 0 0 ${hud.freeRoam ? activeSeg.routeColor : '#facc15'}`,
          }}
        >
          <div className="pl-2">
            <div className="flex items-center gap-2 font-display text-sm font-bold italic uppercase tracking-wider text-stone-200 leading-none">
              <span>{hud.freeRoam ? `FREE ROAM · ${activeSeg.name}` : meta.name}</span>
              <span className="text-stone-500">·</span>
              <span data-testid="hud-car-name" className="text-amber-300">
                {carName}
              </span>
            </div>
            {hud.freeRoam ? (
              <>
                <div
                  data-testid="hud-freeroam-badge"
                  className="font-display text-xl md:text-2xl font-extrabold italic text-amber-300 leading-tight mt-1"
                >
                  NEPAL HIGHLANDS
                </div>
                <div className="font-display text-xs font-bold uppercase tracking-wider text-stone-300 mt-0.5">
                  {activeSeg.isConnector ? 'TWO-WAY CONNECTOR' : 'OPEN STAGE ROUTE'}
                </div>
              </>
            ) : (
              <>
                <div className="flex items-baseline gap-4 mt-0.5">
                  <div
                    data-testid="hud-timer"
                    className="font-display text-3xl md:text-4xl font-extrabold italic font-mono-tabular text-stone-50 leading-tight"
                  >
                    {formatRallyTime(hud.elapsedTime)}
                  </div>
                  {hud.totalRacers > 1 && (
                    <div
                      data-testid="hud-race-pos"
                      className="font-display text-2xl md:text-3xl font-extrabold italic font-mono-tabular text-amber-400 leading-tight"
                    >
                      POS {hud.racePosition}/{hud.totalRacers}
                    </div>
                  )}
                </div>
                <div
                  data-testid="hud-checkpoints"
                  className="font-display text-sm font-bold uppercase tracking-wider text-stone-300 mt-0.5 tabular-nums flex items-center gap-3"
                >
                  <span>GATE {hud.checkpointIndex} / {hud.totalCheckpoints}</span>
                  {hud.totalRacers > 1 && (
                    <span className="text-xs text-amber-300/90 uppercase">
                      {hud.botDifficulty} BOTS
                    </span>
                  )}
                </div>
              </>
            )}
          </div>
        </div>

        {/* Top-center: Advance pace-note sign + text callout OR Free Roam start-stage prompt */}
        <div className="flex flex-col items-center">
          {!hud.freeRoam && hud.activePaceNote && (
            <div
              data-testid="hud-pacenote"
              className="flex flex-col items-center gap-1.5"
            >
              <PaceSignIcon sign={hud.activePaceNote.sign} size={58} />
              <div
                className="rounded px-3.5 py-1 text-sm font-semibold text-amber-100 border border-amber-400/50 text-center max-w-xs"
                style={{ backgroundColor: 'rgba(20, 19, 17, 0.88)' }}
              >
                {hud.activePaceNote.text}
              </div>
            </div>
          )}

          {hud.freeRoam && nearbyMeta && (
            <button
              type="button"
              tabIndex={-1}
              data-testid="btn-start-nearby-stage"
              onClick={(e) => {
                e.currentTarget.blur();
                onStartNearbyStage();
              }}
              className="pointer-events-auto inline-flex items-center gap-2 rounded-md border border-amber-400/80 bg-amber-400 hover:bg-amber-300 text-stone-950 px-4 py-2 font-display text-base font-extrabold italic tracking-wide shadow-lg cursor-pointer"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>Start {nearbyMeta.name} (E)</span>
            </button>
          )}
        </div>

        {/* Top-right: Live highlands minimap + utility buttons + optional F3 Perf Overlay */}
        <div className="flex flex-col items-end gap-2">
          <div className="flex items-start gap-2.5">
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
            <div className="pointer-events-auto flex flex-col gap-1.5">
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onPause();
                }}
                aria-label="Pause race (Escape)"
                title="Pause (Esc)"
                className="w-9 h-9 rounded-md border border-stone-600/60 flex items-center justify-center text-stone-100 hover:bg-stone-800 cursor-pointer"
                style={{ backgroundColor: 'rgba(20, 19, 17, 0.88)' }}
              >
                <Pause className="w-4 h-4" />
              </button>
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onToggleMute();
                }}
                aria-label={muted ? 'Unmute audio' : 'Mute audio'}
                title={muted ? 'Unmute' : 'Mute'}
                className="w-9 h-9 rounded-md border border-stone-600/60 flex items-center justify-center text-stone-100 hover:bg-stone-800 cursor-pointer"
                style={{ backgroundColor: 'rgba(20, 19, 17, 0.88)' }}
              >
                {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onRecover();
                }}
                aria-label="Recover car to road (R)"
                title="Recover to Road (R)"
                className="w-9 h-9 rounded-md border border-stone-600/60 flex items-center justify-center text-stone-100 hover:bg-stone-800 cursor-pointer"
                style={{ backgroundColor: 'rgba(20, 19, 17, 0.88)' }}
              >
                <RotateCcw className="w-4 h-4" />
              </button>
              <button
                type="button"
                tabIndex={-1}
                data-testid="btn-toggle-perf"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onTogglePerf();
                }}
                aria-label="Toggle performance overlay (F3)"
                title="Performance Stats (F3)"
                className={`w-9 h-9 rounded-md border flex items-center justify-center cursor-pointer ${
                  showPerf
                    ? 'border-amber-400 text-amber-300'
                    : 'border-stone-600/60 text-stone-200 hover:bg-stone-800'
                }`}
                style={{ backgroundColor: 'rgba(20, 19, 17, 0.88)' }}
              >
                <Activity className="w-4 h-4" />
              </button>
            </div>
          </div>

          {showPerf && (
            <div
              data-testid="perf-overlay"
              className="rounded-md border border-stone-600/70 px-3 py-2 text-[11px] font-mono-tabular text-stone-200 min-w-[202px]"
              style={{ backgroundColor: 'rgba(18, 16, 14, 0.92)' }}
            >
              <div className="flex items-center justify-between text-[10px] uppercase tracking-wider text-amber-400 font-semibold mb-1">
                <span>Performance (F3)</span>
                <span>{hud.perf.fps} FPS</span>
              </div>
              <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 text-stone-300">
                <span>Frame Time</span>
                <span className="text-right text-stone-100">{hud.perf.frameTimeMs.toFixed(1)} ms</span>
                <span>Draw Calls</span>
                <span className="text-right text-stone-100">{hud.perf.drawCalls}</span>
                <span>Loaded Chunks</span>
                <span className="text-right text-stone-100">{hud.perf.loadedChunks}</span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Center: 3-second Start Countdown or Off-road recovery prompt */}
      <div className="flex flex-col items-center justify-center -mt-48">
        {!hud.freeRoam && hud.countdownLabel && (
          <div
            data-testid="hud-countdown"
            className="font-display text-7xl md:text-8xl font-extrabold italic tracking-tight text-amber-300"
            style={{
              textShadow: '0 4px 18px rgba(0,0,0,0.75)',
            }}
          >
            {hud.countdownLabel}
          </div>
        )}
        {(hud.freeRoam || !hud.countdownLabel) && hud.recoverHintVisible && (
          <div
            className="rounded px-3 py-1 text-xs font-semibold text-amber-200 border border-amber-400/50"
            style={{ backgroundColor: 'rgba(20, 19, 17, 0.86)' }}
          >
            Press R to reset cleanly onto the road
          </div>
        )}
      </div>

      {/* Bottom Row: Surface readout (left) + Nitro Boost & Speedometer (right) */}
      <div className="flex items-end justify-between gap-4">
        <div
          className="rounded px-3 py-1.5 text-xs font-semibold tracking-wider text-stone-300 border border-stone-700/60"
          style={{ backgroundColor: 'rgba(20, 19, 17, 0.84)' }}
        >
          {SURFACE_LABELS[hud.surface]}
        </div>

        <div className="flex items-end gap-3">
          {/* Nitro Boost Charges & Trigger */}
          <div
            data-testid="hud-boost"
            className={`pointer-events-auto rounded-md px-3.5 py-2.5 border min-w-[152px] ${
              hud.boostActive
                ? 'border-cyan-400'
                : hud.boostCharges > 0
                  ? 'border-cyan-500/70'
                  : 'border-stone-700/60'
            }`}
            style={{ backgroundColor: 'rgba(20, 19, 17, 0.88)' }}
          >
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <span className="inline-flex items-center gap-1 font-display text-xs font-bold uppercase tracking-wider text-cyan-300">
                <Zap className="w-3.5 h-3.5" />
                Nitro
              </span>
              <span
                data-testid="hud-boost-count"
                className="font-mono-tabular text-xs font-bold text-stone-200"
              >
                {hud.boostCharges}/{hud.maxBoostCharges}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-1.5 mb-2">
              {Array.from({ length: hud.maxBoostCharges }).map((_, idx) => {
                const filled = idx < hud.boostCharges;
                return (
                  <div
                    key={idx}
                    className={`h-2 rounded-sm border ${
                      filled
                        ? 'bg-cyan-400 border-cyan-200'
                        : 'bg-stone-800/90 border-stone-700'
                    }`}
                  />
                );
              })}
            </div>

            {hud.boostActive ? (
              <div
                data-testid="hud-boost-active"
                className="space-y-1"
              >
                <div className="text-[11px] font-display font-bold uppercase tracking-wider text-cyan-300 text-center">
                  BOOSTING!
                </div>
                <div className="h-1.5 w-full rounded-sm bg-stone-800 overflow-hidden">
                  <div
                    className="h-full bg-cyan-400 origin-left"
                    style={{ transform: `scaleX(${Math.max(0.05, hud.boostProgress)})` }}
                  />
                </div>
              </div>
            ) : (
              <button
                type="button"
                tabIndex={-1}
                data-testid="btn-boost"
                disabled={hud.boostCharges <= 0}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onTriggerBoost();
                }}
                className={`w-full rounded px-2 py-1 text-[11px] font-display font-extrabold uppercase tracking-wider ${
                  hud.boostCharges > 0
                    ? 'bg-cyan-400 hover:bg-cyan-300 text-stone-950 cursor-pointer'
                    : 'bg-stone-800/80 text-stone-400 cursor-not-allowed'
                }`}
              >
                {hud.boostCharges > 0 ? 'BOOST [SHIFT]' : 'CLAIM BOOST'}
              </button>
            )}
          </div>

          <div
            className="rounded-md px-4 py-2.5 border border-stone-700/60 min-w-[168px]"
            style={{ backgroundColor: 'rgba(20, 19, 17, 0.88)' }}
          >
            <div className="flex items-baseline justify-between gap-3">
              <span className="font-display text-sm font-bold text-amber-400">
                {hud.isReversing ? 'REV' : `G${hud.gear}`}
              </span>
              <div className="flex items-baseline gap-1.5">
                <span
                  data-testid="hud-speed"
                  className="font-display text-4xl font-extrabold italic font-mono-tabular text-stone-50 leading-none"
                >
                  {hud.speedKmh}
                </span>
                <span className="text-xs font-semibold text-stone-300">km/h</span>
              </div>
            </div>
            {/* Rev bar */}
            <div className="mt-2 h-1.5 w-full rounded-sm bg-stone-800 overflow-hidden">
              <div
                className="h-full bg-amber-400 transition-transform duration-75 origin-left"
                style={{ transform: `scaleX(${Math.max(0.04, revPct / 100)})` }}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
