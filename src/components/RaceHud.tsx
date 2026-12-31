import { Camera, Gamepad2, Pause, Play, RefreshCw, WifiOff } from 'lucide-react';
import { EVENTS_META, formatRallyTime } from '../game/career';
import type { MultiplayerConnectionState } from '../game/multiplayerTypes';
import { NITRO_TIERS } from '../game/nitro';
import type { DiagShaderView, EventId, HudSnapshot } from '../game/types';
import { UpcomingRoadMap } from './UpcomingRoadMap';

interface RaceHudProps {
  eventId: EventId;
  carName: string;
  hud: HudSnapshot;
  showPerf: boolean;
  diagControlsEnabled?: boolean;
  onSetDiagView?: (view: DiagShaderView) => void;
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
  hud,
  showPerf,
  diagControlsEnabled = false,
  onSetDiagView,
  touchControlsVisible = false,
  multiplayerConnectionState = null,
  onReconnectMultiplayer,
  onPause,
  onCycleCamera,
  onStartNearbyStage,
}: RaceHudProps) {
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
      {/* Top Edge-Anchored Race HUD: Position (left) | Speed & Curved Nitro Bar (center) | Timer + Camera + Pause (right) */}
      <div className="grid grid-cols-[1fr_auto_1fr] items-start gap-1.5 sm:gap-2">
        {/* Top-Left: Clean box-free position readout + Compact Minimap on Mobile */}
        <div className="flex flex-col items-start min-w-0">
          <div
            className="leading-none max-w-full pt-0.5"
            style={{
              textShadow: '0 2px 6px rgba(0, 0, 0, 0.95), 0 0 3px rgba(0, 0, 0, 0.85)',
            }}
          >
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              {hud.freeRoam ? (
                <div
                  data-testid="hud-freeroam-badge"
                  className="font-display text-xs sm:text-sm font-bold tracking-[0.14em] text-amber-300 uppercase"
                >
                  Free Roam
                </div>
              ) : (
                <div
                  data-testid="hud-race-pos"
                  className="font-display flex items-baseline gap-1 font-bold italic leading-none"
                >
                  <span className="text-lg sm:text-2xl md:text-[28px] text-amber-400 font-mono-tabular">
                    {hud.racePosition}
                  </span>
                  <span className="text-[11px] sm:text-xs md:text-sm text-zinc-200 tracking-wider">
                    / {hud.totalRacers}
                  </span>
                </div>
              )}

              {hud.gamepadConnected && (
                <span
                  data-testid="hud-gamepad-badge"
                  title="Controller connected"
                  className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase text-emerald-300"
                >
                  <Gamepad2 className="w-3 h-3" />
                  <span>Pad</span>
                </span>
              )}
            </div>
          </div>

          {multiplayerConnectionState && multiplayerConnectionState !== 'connected' && (
            <div
              className="pointer-events-auto mt-1 inline-flex items-center gap-1.5 text-[10px] font-bold text-red-200"
              style={{ textShadow: '0 2px 6px rgba(0, 0, 0, 0.95)' }}
            >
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

          {/* Compact mobile radar moved to top-right when touch controls occupy top-left Pause/Camera */}
        </div>

        {/* Top-Center: Readable Speedometer & Asphalt Curved Nitro Bar */}
        <div
          className="flex flex-col items-center justify-start pt-0.5 justify-self-center"
          style={{ textShadow: '0 2px 8px rgba(0, 0, 0, 0.95)' }}
        >
          <div className="font-display flex items-baseline gap-1.5 leading-none italic">
            <span className="text-[11px] sm:text-xs lg:text-sm font-bold text-zinc-200 tracking-wider">
              {hud.isReversing ? 'R' : `G${hud.gear}`}
            </span>
            <span
              data-testid="hud-speed"
              className={`font-bold font-mono-tabular text-white leading-none tracking-tight ${
                touchControlsVisible
                  ? 'text-2xl sm:text-3xl [@media(max-height:540px)]:text-2xl'
                  : 'text-3xl sm:text-4xl md:text-[46px] [@media(max-height:540px)]:text-2xl'
              }`}
            >
              {hud.speedKmh}
            </span>
            <span
              className={`font-semibold text-amber-300 not-italic ${
                touchControlsVisible
                  ? 'text-[10px] sm:text-xs [@media(max-height:540px)]:text-[10px]'
                  : 'text-xs sm:text-sm [@media(max-height:540px)]:text-[10px]'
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
            className={`relative -mt-0.5 flex flex-col items-center ${
              touchControlsVisible
                ? 'w-[138px] sm:w-[172px] [@media(max-height:540px)]:w-[138px]'
                : 'w-[138px] sm:w-[240px] md:w-[300px] [@media(max-height:540px)]:w-[138px]'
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
                className="-mt-1 font-display text-[10px] font-extrabold italic tracking-widest uppercase"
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
              className="pointer-events-auto mt-2 inline-flex items-center gap-2 rounded-lg bg-amber-400 hover:bg-amber-300 text-zinc-950 px-4 py-1.5 font-display text-xs sm:text-sm font-bold tracking-wide shadow-lg cursor-pointer transition-colors"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>Start Race (E)</span>
            </button>
          )}
        </div>

        {/* Top-Right: Box-Free Elapsed Timer, Camera Toggle [C] & Pause Button */}
        <div className="flex flex-col items-end gap-1.5 justify-self-end">
          <div className="flex items-center gap-2 sm:gap-2.5 pt-0.5">
            {!hud.freeRoam && (
              <div
                data-testid="hud-timer"
                className="font-display text-xs sm:text-base md:text-lg font-extrabold italic font-mono-tabular text-white leading-none"
                style={{ textShadow: '0 2px 8px rgba(0, 0, 0, 0.95), 0 0 3px rgba(0, 0, 0, 0.85)' }}
              >
                {formatRallyTime(hud.elapsedTime)}
              </div>
            )}

            {!touchControlsVisible && (
              <>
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
                  className="pointer-events-auto min-w-[46px] min-h-[46px] sm:min-w-[52px] sm:min-h-[52px] px-1.5 lg:px-2 bg-transparent border-0 inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-zinc-100 hover:text-amber-300 transition-colors cursor-pointer drop-shadow-[0_2px_8px_rgba(0,0,0,0.95)]"
                >
                  <Camera className="w-7 h-7 sm:w-8 sm:h-8 text-amber-300 shrink-0" strokeWidth={2.2} />
                  <span className="hidden lg:inline font-display tracking-wide">{cameraLabel}</span>
                  <span className="hidden lg:inline text-[10px] text-zinc-200 font-mono-tabular">[C]</span>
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
                  className="pointer-events-auto min-w-[36px] min-h-[36px] sm:min-w-[40px] sm:min-h-[40px] bg-transparent border-0 flex items-center justify-center text-white hover:text-amber-300 transition-colors cursor-pointer drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)]"
                >
                  <Pause className="w-4 h-4 sm:w-5 sm:h-5" />
                </button>
              </>
            )}
          </div>

          {touchControlsVisible && (
            <div className="mt-0.5">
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

          {showPerf && (
            <div
              data-testid="perf-overlay"
              className="rounded-md border border-zinc-700/80 px-2.5 py-1.5 text-[10px] leading-tight font-mono-tabular text-zinc-200 min-w-[208px] max-w-[250px] max-h-[82vh] overflow-y-auto pointer-events-auto"
              style={{ backgroundColor: 'rgba(16, 18, 24, 0.92)' }}
            >
              <div className="flex items-center justify-between text-[10px] uppercase tracking-wider text-amber-400 font-bold mb-1">
                <span>Perf {hud.perf.presetLabel ? `· ${hud.perf.presetLabel}` : '(F3)'}</span>
                <span>{hud.perf.fps} FPS</span>
              </div>
              <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 text-zinc-300">
                <span>Frame Time</span>
                <span className="text-right text-white">
                  {hud.perf.frameTimeMs.toFixed(1)} ms
                  {typeof hud.perf.diag?.p95FrameTimeMs === 'number'
                    ? ` (p95 ${hud.perf.diag.p95FrameTimeMs.toFixed(1)})`
                    : ''}
                </span>
                <span>Draw Calls</span>
                <span className="text-right text-white">{hud.perf.drawCalls}</span>
                <span>Triangles</span>
                <span className="text-right text-white">{hud.perf.triangles.toLocaleString()}</span>
                <span>Chunks</span>
                <span className="text-right text-white">{hud.perf.loadedChunks}</span>
                {typeof hud.perf.renderScale === 'number' && (
                  <>
                    <span>Render Scale</span>
                    <span className="text-right text-white">{Math.round(hud.perf.renderScale * 100)}%</span>
                  </>
                )}
                {hud.perf.diag && (
                  <>
                    {hud.perf.diag.buildRev && (
                      <>
                        <span>Build / Preset</span>
                        <span className="text-right text-amber-300">
                          {hud.perf.diag.buildRev} · {hud.perf.diag.preset ?? '-'}
                        </span>
                      </>
                    )}
                    <span>API / PostFX</span>
                    <span className="text-right text-white">
                      {hud.perf.diag.webglVersion} · {hud.perf.diag.postFxMode}
                    </span>
                    <span>Env / Ctx / GL</span>
                    <span className="text-right text-white">
                      {hud.perf.diag.envMapActive ? 'PMREM' : 'Hemi'} · {hud.perf.diag.contextLost ? 'LOST' : 'OK'} · {hud.perf.diag.glError ?? 'OK'}
                    </span>
                    <span>Mode / Adapt</span>
                    <span className="text-right text-white">
                      {hud.perf.diag.desktopGlMode ? 'DesktopGL' : hud.perf.diag.mobileProfile ? 'Mobile' : 'Desktop'} · {hud.perf.diag.adaptiveLowQuality ? 'LowFB' : 'Full'}
                    </span>
                    <span>Textures / Geo</span>
                    <span className="text-right text-white">
                      {hud.perf.diag.textureCount} / {hud.perf.diag.geometryCount}
                    </span>
                    <span>Particles</span>
                    <span className="text-right text-white">
                      {hud.perf.diag.activeParticles ?? 0}
                    </span>
                    <span>MaxTex / Units</span>
                    <span className="text-right text-white">
                      {hud.perf.diag.maxTextureSize} / {hud.perf.diag.maxTextureUnits}
                    </span>
                    <span>Weather / Exp</span>
                    <span className="text-right text-white">
                      {hud.perf.diag.weather} ({hud.perf.diag.timePhase}) · {hud.perf.diag.exposure}
                    </span>
                    <span>GLB Err (V/C)</span>
                    <span className="text-right text-white">
                      {hud.perf.diag.vegErrors} / {hud.perf.diag.carErrors}
                    </span>
                    {hud.perf.diag.net && (
                      <>
                        <span>Net (Ping / Jit)</span>
                        <span className="text-right text-white">
                          {hud.perf.diag.net.connected ? `${hud.perf.diag.net.pingMs}ms / ${hud.perf.diag.net.jitterMs}ms` : 'Offline'}
                        </span>
                        <span>Net (Hz / KB / L)</span>
                        <span className="text-right text-white">
                          {hud.perf.diag.net.sendRateHz} Hz / {hud.perf.diag.net.bytesSentKb} KB / {hud.perf.diag.net.listeners}
                        </span>
                      </>
                    )}
                    {hud.perf.diag.fallbacks.length > 0 && (
                      <>
                        <span className="col-span-2 text-[10px] text-amber-300/90 mt-0.5 truncate" title={hud.perf.diag.fallbacks.join(', ')}>
                          FB: {hud.perf.diag.fallbacks.join(', ')}
                        </span>
                      </>
                    )}
                    {diagControlsEnabled && onSetDiagView && (
                      <div className="col-span-2 mt-1.5 pt-1.5 border-t border-zinc-700/80 pointer-events-auto flex flex-wrap gap-1">
                        {(['final', 'base', 'normals', 'direct', 'env', 'shadow', 'ao'] as DiagShaderView[]).map((v) => (
                          <button
                            key={v}
                            type="button"
                            onClick={() => onSetDiagView(v)}
                            className={`px-1.5 py-0.5 rounded text-[9px] uppercase font-bold tracking-wider border ${
                              (hud.perf.diag?.diagView ?? 'final') === v
                                ? 'bg-amber-400 text-zinc-950 border-amber-300'
                                : 'bg-zinc-900/90 text-zinc-200 border-zinc-700 hover:border-amber-400/60'
                            }`}
                          >
                            {v}
                          </button>
                        ))}
                        <button
                          type="button"
                          onClick={() => {
                            const safeReport = {
                              fps: hud.perf.fps,
                              frameTimeMs: hud.perf.frameTimeMs,
                              drawCalls: hud.perf.drawCalls,
                              triangles: hud.perf.triangles,
                              loadedChunks: hud.perf.loadedChunks,
                              renderScale: hud.perf.renderScale,
                              diag: hud.perf.diag,
                            };
                            void navigator.clipboard?.writeText(JSON.stringify(safeReport, null, 2)).catch(() => {});
                          }}
                          className="px-1.5 py-0.5 rounded text-[9px] uppercase font-bold tracking-wider border bg-cyan-950/90 text-cyan-200 border-cyan-600/70 hover:bg-cyan-900"
                        >
                          Copy JSON
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Center: Compact Start Countdown or Off-road Recovery Prompt */}
      <div className="flex flex-col items-center justify-center -mt-4 sm:-mt-10 [@media(max-height:540px)]:mt-1">
        {!hud.freeRoam && hud.countdownLabel && (
          <div
            data-testid="hud-countdown"
            className="font-display text-4xl sm:text-5xl md:text-6xl [@media(max-height:540px)]:text-3xl font-extrabold italic tracking-tight text-amber-300"
            style={{ textShadow: '0 3px 14px rgba(0,0,0,0.9)' }}
          >
            {hud.countdownLabel}
          </div>
        )}
        {(hud.freeRoam || !hud.countdownLabel) && hud.recoverHintVisible && (
          <div
            className="px-2 py-0.5 text-[11px] font-bold text-amber-200"
            style={{ textShadow: '0 2px 8px rgba(0, 0, 0, 0.95)' }}
          >
            {touchControlsVisible ? 'Pause -> Retry if stuck' : 'R to recover'}
          </div>
        )}
      </div>

      {/* Bottom Row: Desktop GPS Radar Minimap (right); omitted when touch controls active */}
      <div className="flex items-end justify-end gap-4">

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

