import { Camera, Clock, Maximize2, Minimize2, Moon, Play, RotateCcw, Settings, Sun, Sunrise, Sunset, Volume2, VolumeX } from 'lucide-react';
import { TIME_OF_DAY_OPTIONS } from '../game/career';
import type { CameraViewId, CareerState, TimeOfDayId } from '../game/types';

const CAMERA_OPTIONS: { id: CameraViewId; label: string }[] = [
  { id: 'chase', label: 'Chase' },
  { id: 'bird', label: "Bird's-Eye" },
  { id: 'close', label: 'Close' },
];

interface PauseModalProps {
  eventName: string;
  freeRoam?: boolean;
  multiplayerActive?: boolean;
  orientationPaused?: boolean;
  showFullscreenButton?: boolean;
  fullscreenActive?: boolean;
  onToggleFullscreen?: () => void;
  career: CareerState;
  onResume: () => void;
  onRetry: () => void;
  onReturnToWorkshop: () => void;
  onToggleMute: () => void;
  onChangeVolume: (vol: number) => void;
  onSelectTimeOfDay: (timeOfDay: TimeOfDayId) => void;
  onSelectCameraMode: (cameraMode: CameraViewId) => void;
  onOpenSettings?: () => void;
}

export function PauseModal({
  eventName,
  freeRoam = false,
  multiplayerActive = false,
  orientationPaused = false,
  showFullscreenButton = false,
  fullscreenActive = false,
  onToggleFullscreen,
  career,
  onResume,
  onRetry,
  onReturnToWorkshop,
  onToggleMute,
  onChangeVolume,
  onSelectTimeOfDay,
  onSelectCameraMode,
  onOpenSettings,
}: PauseModalProps) {
  return (
    <div
      data-testid="pause-modal"
      data-modal="pause"
      className="fixed inset-0 z-50 pointer-events-auto flex items-center justify-center p-2.5 sm:p-4 [@media(max-height:540px)]:p-1.5 safe-pt safe-pb safe-px"
      style={{ backgroundColor: 'rgba(10, 12, 16, 0.76)' }}
      role="dialog"
      aria-modal="true"
      aria-label={
        multiplayerActive
          ? 'Multiplayer Race Paused'
          : freeRoam
            ? 'Free Roam Paused'
            : 'Stage Paused'
      }
    >
      <div
        className="w-full max-w-md sm:max-w-xl max-h-[94dvh] overflow-y-auto rounded-2xl border border-white/10 p-4 sm:p-6 [@media(max-height:540px)]:p-3 text-zinc-100 shadow-2xl"
        style={{ backgroundColor: 'rgba(11, 14, 20, 0.95)' }}
      >
        <div className="text-[11px] [@media(max-height:540px)]:text-[10px] font-medium text-amber-300">
          {multiplayerActive
            ? `${eventName} · Online Multiplayer`
            : freeRoam
              ? 'Nepal Highlands · Free Roam'
              : eventName}
        </div>
        <h2 className="font-display text-xl sm:text-2xl [@media(max-height:540px)]:text-lg font-bold italic tracking-wide text-white mt-0.5">
          {multiplayerActive
            ? 'Online Race Paused'
            : freeRoam
              ? 'Drive Paused'
              : 'Stage Paused'}
        </h2>
        {orientationPaused && (
          <p
            data-testid="pause-orientation-notice"
            className="mt-1.5 [@media(max-height:540px)]:mt-1 rounded border border-amber-400/50 bg-amber-400/10 px-2.5 py-1 text-[11px] font-medium text-amber-200"
          >
            Auto-paused in portrait.
          </p>
        )}

        <div className="mt-3 [@media(max-height:540px)]:mt-2 grid grid-cols-1 sm:grid-cols-[1.2fr_0.85fr] gap-2.5 sm:gap-3 [@media(max-height:540px)]:gap-2 items-start">
          {/* Left Column: Camera, Lighting & Audio */}
          <div className="space-y-2.5 [@media(max-height:540px)]:space-y-1.5">
            {/* Camera View selector */}
            <div className="rounded-md border border-stone-800 bg-stone-900/80 px-3 py-2 [@media(max-height:540px)]:px-2.5 [@media(max-height:540px)]:py-1.5">
              <div className="flex items-center justify-between text-[11px] [@media(max-height:540px)]:text-[10px] font-semibold uppercase tracking-wider text-stone-400 mb-1.5 [@media(max-height:540px)]:mb-1">
                <span className="inline-flex items-center gap-1.5">
                  <Camera className="w-3.5 h-3.5 text-amber-300" />
                  <span>Camera View</span>
                </span>
                <span className="text-[10px] text-stone-500">C / Xbox Y</span>
              </div>
              <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="Camera View">
                {CAMERA_OPTIONS.map((cam) => {
                  const active = career.cameraMode === cam.id;
                  return (
                    <button
                      key={cam.id}
                      type="button"
                      data-testid={`pause-btn-camera-${cam.id}`}
                      aria-pressed={active}
                      onClick={() => onSelectCameraMode(cam.id)}
                      className={`min-h-[36px] [@media(max-height:540px)]:min-h-[30px] rounded border py-1 px-2 text-xs [@media(max-height:540px)]:text-[11px] font-semibold transition-colors cursor-pointer ${
                        active
                          ? 'border-amber-400 bg-amber-400/20 text-amber-200'
                          : 'border-stone-700 bg-stone-900 text-stone-300 hover:border-stone-500'
                      }`}
                    >
                      {cam.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Time of Day lighting selector */}
            <div className="rounded-md border border-stone-800 bg-stone-900/80 px-3 py-2 [@media(max-height:540px)]:px-2.5 [@media(max-height:540px)]:py-1.5">
              <div className="text-[11px] [@media(max-height:540px)]:text-[10px] font-semibold uppercase tracking-wider text-stone-400 mb-1.5 [@media(max-height:540px)]:mb-1">
                Time of Day
              </div>
              <div className="flex flex-wrap gap-1.5 [@media(max-height:540px)]:gap-1" role="group" aria-label="Time of day">
                {TIME_OF_DAY_OPTIONS.map((tod) => {
                  const active = career.timeOfDay === tod.id;
                  const Icon =
                    tod.id === 'auto'
                      ? Clock
                      : tod.id === 'morning'
                        ? Sunrise
                        : tod.id === 'afternoon'
                          ? Sun
                          : tod.id === 'golden_hour'
                            ? Sunset
                            : Moon;
                  return (
                    <button
                      key={tod.id}
                      type="button"
                      data-testid={`pause-btn-time-${tod.id}`}
                      aria-pressed={active}
                      onClick={() => onSelectTimeOfDay(tod.id)}
                      className={`grow shrink-0 basis-auto min-h-[34px] [@media(max-height:540px)]:min-h-[30px] inline-flex items-center justify-center gap-1 rounded border py-1 px-2 text-[11px] [@media(max-height:540px)]:text-[10px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                        active
                          ? tod.id === 'auto'
                            ? 'border-emerald-400 bg-emerald-500/20 text-emerald-100'
                            : tod.id === 'night'
                              ? 'border-indigo-400 bg-indigo-500/25 text-indigo-100'
                              : 'border-amber-400 bg-amber-400/20 text-amber-200'
                          : 'border-stone-700 bg-stone-900 text-stone-300 hover:border-stone-500'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5 shrink-0" />
                      <span>{tod.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Audio adjustments */}
            <div className="flex items-center justify-between gap-2 rounded-md border border-stone-800 bg-stone-900/80 px-3 py-2 [@media(max-height:540px)]:px-2.5 [@media(max-height:540px)]:py-1.5">
              <button
                type="button"
                onClick={onToggleMute}
                className="min-h-[34px] [@media(max-height:540px)]:min-h-[28px] inline-flex items-center gap-1.5 text-xs font-medium text-stone-200 hover:text-amber-300 cursor-pointer"
              >
                {career.muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                <span>{career.muted ? 'Muted' : 'Sound On'}</span>
              </button>
              <label className="flex items-center gap-2 text-xs text-stone-300">
                <span>Effects</span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={career.muted ? 0 : career.effectsVolume}
                  onChange={(e) => onChangeVolume(parseFloat(e.target.value))}
                  aria-label="Effects volume"
                  className="w-20 sm:w-24 accent-amber-400 cursor-pointer"
                />
              </label>
            </div>
          </div>

          {/* Right Column: Actions */}
          <div className="flex flex-col gap-2 [@media(max-height:540px)]:gap-1.5">
            <button
              type="button"
              data-allow-longpress="true"
              data-start="true"
              onClick={onResume}
              className="w-full min-h-[44px] [@media(max-height:540px)]:min-h-[36px] inline-flex items-center justify-center gap-2 rounded-md bg-amber-400 hover:bg-amber-300 text-stone-950 font-display text-base sm:text-lg [@media(max-height:540px)]:text-sm font-extrabold tracking-wide py-2 [@media(max-height:540px)]:py-1.5 cursor-pointer"
            >
              <Play className="w-4 h-4 fill-current" />
              Resume
            </button>
            {!multiplayerActive && (
              <button
                type="button"
                data-allow-longpress="true"
                onClick={onRetry}
                className="w-full min-h-[42px] [@media(max-height:540px)]:min-h-[34px] inline-flex items-center justify-center gap-2 rounded-md border border-stone-600 bg-stone-800 hover:bg-stone-700 text-stone-100 font-semibold text-xs sm:text-sm [@media(max-height:540px)]:text-xs py-2 [@media(max-height:540px)]:py-1.5 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                Retry
              </button>
            )}
            {showFullscreenButton && onToggleFullscreen && (
              <button
                type="button"
                data-allow-longpress="true"
                data-testid="pause-btn-fullscreen"
                onClick={onToggleFullscreen}
                className="w-full min-h-[42px] [@media(max-height:540px)]:min-h-[34px] inline-flex items-center justify-center gap-2 rounded-md border border-stone-600 bg-stone-800 hover:bg-stone-700 text-amber-300 font-semibold text-xs sm:text-sm [@media(max-height:540px)]:text-xs py-2 [@media(max-height:540px)]:py-1.5 cursor-pointer"
              >
                {fullscreenActive ? (
                  <Minimize2 className="w-4 h-4 shrink-0" />
                ) : (
                  <Maximize2 className="w-4 h-4 shrink-0" />
                )}
                <span>{fullscreenActive ? 'Exit Fullscreen' : 'Fullscreen'}</span>
              </button>
            )}
            {onOpenSettings && (
              <button
                type="button"
                data-allow-longpress="true"
                data-testid="pause-btn-settings"
                onClick={onOpenSettings}
                className="w-full min-h-[42px] [@media(max-height:540px)]:min-h-[34px] inline-flex items-center justify-center gap-2 rounded-md border border-stone-600 bg-stone-800 hover:bg-stone-700 text-stone-100 font-semibold text-xs sm:text-sm [@media(max-height:540px)]:text-xs py-2 [@media(max-height:540px)]:py-1.5 cursor-pointer"
              >
                <Settings className="w-4 h-4 text-amber-300" />
                Graphics & Controls
              </button>
            )}
            <button
              type="button"
              data-allow-longpress="true"
              onClick={onReturnToWorkshop}
              className="w-full min-h-[42px] [@media(max-height:540px)]:min-h-[34px] inline-flex items-center justify-center gap-2 rounded-md border border-stone-700 bg-stone-900 hover:bg-stone-800 text-stone-300 font-semibold text-xs sm:text-sm [@media(max-height:540px)]:text-xs py-2 [@media(max-height:540px)]:py-1.5 cursor-pointer"
            >
              Main Menu
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
