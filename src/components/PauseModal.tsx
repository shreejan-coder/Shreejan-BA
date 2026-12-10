import { Camera, Clock, Maximize2, Minimize2, Moon, Play, RotateCcw, Sun, Sunrise, Sunset, Volume2, VolumeX } from 'lucide-react';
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
}: PauseModalProps) {
  return (
    <div
      className="fixed inset-0 z-20 flex items-center justify-center p-3 sm:p-4"
      style={{ backgroundColor: 'rgba(10, 12, 16, 0.72)' }}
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
        className="w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-lg border border-zinc-700 p-5 sm:p-6 text-zinc-100"
        style={{ backgroundColor: 'rgba(16, 18, 24, 0.96)' }}
      >
        <div className="text-xs font-semibold uppercase tracking-wider text-amber-400">
          {multiplayerActive
            ? `${eventName} · Online Multiplayer`
            : freeRoam
              ? 'Nepal Highlands · Free Roam'
              : eventName}
        </div>
        <h2 className="font-display text-2xl sm:text-3xl font-extrabold italic tracking-wide mt-0.5">
          {multiplayerActive
            ? 'ONLINE RACE PAUSED'
            : freeRoam
              ? 'DRIVE PAUSED'
              : 'STAGE PAUSED'}
        </h2>
        {orientationPaused && (
          <p
            data-testid="pause-orientation-notice"
            className="mt-1.5 rounded border border-amber-400/50 bg-amber-400/10 px-2.5 py-1.5 text-[11px] font-medium text-amber-200"
          >
            Paused automatically when phone turned portrait. Tap Resume when ready to drive.
          </p>
        )}
        {multiplayerActive && (
          <p className="mt-1 text-[11px] text-zinc-400">
            Live opponents continue racing on track while your local menu is open.
          </p>
        )}

        {/* Camera View selector */}
        <div className="mt-4 rounded-md border border-stone-800 bg-stone-900/80 px-3.5 py-2.5">
          <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-stone-400 mb-2">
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
                  className={`min-h-[38px] rounded border py-1.5 px-2 text-xs font-semibold transition-colors cursor-pointer ${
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
        <div className="mt-3 rounded-md border border-stone-800 bg-stone-900/80 px-3.5 py-2.5">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-400 mb-2">
            Time of Day
          </div>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Time of day">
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
                  className={`flex-1 min-w-[92px] min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded border py-1.5 px-2 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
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
        <div className="mt-3 flex items-center justify-between gap-3 rounded-md border border-stone-800 bg-stone-900/80 px-3.5 py-2.5">
          <button
            type="button"
            onClick={onToggleMute}
            className="min-h-[36px] inline-flex items-center gap-2 text-xs font-medium text-stone-200 hover:text-amber-300 cursor-pointer"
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
              className="w-24 accent-amber-400 cursor-pointer"
            />
          </label>
        </div>

        {/* Actions */}
        <div className="mt-5 flex flex-col gap-2.5">
          <button
            type="button"
            onClick={onResume}
            className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-md bg-amber-400 hover:bg-amber-300 text-stone-950 font-display text-lg font-extrabold tracking-wide py-2.5 cursor-pointer"
          >
            <Play className="w-4 h-4 fill-current" />
            {multiplayerActive
              ? 'Resume Race'
              : freeRoam
                ? 'Resume Drive'
                : 'Resume Stage'}
          </button>
          {!multiplayerActive && (
            <button
              type="button"
              onClick={onRetry}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-md border border-stone-600 bg-stone-800 hover:bg-stone-700 text-stone-100 font-semibold text-sm py-2.5 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              {freeRoam ? 'Restart Free Roam' : 'Retry Stage'}
            </button>
          )}
          {showFullscreenButton && onToggleFullscreen && (
            <button
              type="button"
              data-testid="pause-btn-fullscreen"
              onClick={onToggleFullscreen}
              className="w-full min-h-[42px] inline-flex items-center justify-center gap-2 rounded-md border border-stone-600 bg-stone-800 hover:bg-stone-700 text-amber-300 font-semibold text-sm py-2 cursor-pointer"
            >
              {fullscreenActive ? (
                <Minimize2 className="w-4 h-4 shrink-0" />
              ) : (
                <Maximize2 className="w-4 h-4 shrink-0" />
              )}
              <span>{fullscreenActive ? 'Exit Fullscreen' : 'Enter Fullscreen'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onReturnToWorkshop}
            className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-md border border-stone-700 bg-stone-900 hover:bg-stone-800 text-stone-300 font-semibold text-sm py-2.5 cursor-pointer"
          >
            {multiplayerActive ? 'Leave Multiplayer Race' : 'Main Menu'}
          </button>
        </div>
      </div>
    </div>
  );
}
