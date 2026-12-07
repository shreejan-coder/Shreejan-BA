import { Clock, Moon, Play, RotateCcw, Sun, Sunrise, Sunset, Volume2, VolumeX } from 'lucide-react';
import { TIME_OF_DAY_OPTIONS } from '../game/career';
import type { CareerState, TimeOfDayId } from '../game/types';

interface PauseModalProps {
  eventName: string;
  freeRoam?: boolean;
  career: CareerState;
  onResume: () => void;
  onRetry: () => void;
  onReturnToWorkshop: () => void;
  onToggleMute: () => void;
  onChangeVolume: (vol: number) => void;
  onSelectTimeOfDay: (timeOfDay: TimeOfDayId) => void;
}

export function PauseModal({
  eventName,
  freeRoam = false,
  career,
  onResume,
  onRetry,
  onReturnToWorkshop,
  onToggleMute,
  onChangeVolume,
  onSelectTimeOfDay,
}: PauseModalProps) {
  return (
    <div
      className="fixed inset-0 z-20 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(12, 10, 9, 0.65)' }}
      role="dialog"
      aria-modal="true"
      aria-label={freeRoam ? 'Free Roam Paused' : 'Stage Paused'}
    >
      <div
        className="w-full max-w-md rounded-lg border border-stone-700 p-6 text-stone-100"
        style={{ backgroundColor: 'rgba(22, 20, 18, 0.96)' }}
      >
        <div className="text-xs font-semibold uppercase tracking-wider text-amber-400">
          {freeRoam ? 'Nepal Highlands · Free Roam' : eventName}
        </div>
        <h2 className="font-display text-3xl font-extrabold italic tracking-wide mt-0.5">
          {freeRoam ? 'DRIVE PAUSED' : 'STAGE PAUSED'}
        </h2>

        {/* Time of Day lighting selector */}
        <div className="mt-4 rounded-md border border-stone-800 bg-stone-900/80 px-3.5 py-2.5">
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
                  className={`flex-1 min-w-[92px] inline-flex items-center justify-center gap-1.5 rounded border py-1.5 px-2 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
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
            className="inline-flex items-center gap-2 text-xs font-medium text-stone-200 hover:text-amber-300 cursor-pointer"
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
            className="w-full inline-flex items-center justify-center gap-2 rounded-md bg-amber-400 hover:bg-amber-300 text-stone-950 font-display text-lg font-extrabold tracking-wide py-2.5 cursor-pointer"
          >
            <Play className="w-4 h-4 fill-current" />
            {freeRoam ? 'Resume Drive' : 'Resume Stage'}
          </button>
          <button
            type="button"
            onClick={onRetry}
            className="w-full inline-flex items-center justify-center gap-2 rounded-md border border-stone-600 bg-stone-800 hover:bg-stone-700 text-stone-100 font-semibold text-sm py-2.5 cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            {freeRoam ? 'Restart Free Roam' : 'Retry Stage'}
          </button>
          <button
            type="button"
            onClick={onReturnToWorkshop}
            className="w-full inline-flex items-center justify-center gap-2 rounded-md border border-stone-700 bg-stone-900 hover:bg-stone-800 text-stone-300 font-semibold text-sm py-2.5 cursor-pointer"
          >
            Main Menu
          </button>
        </div>
      </div>
    </div>
  );
}
