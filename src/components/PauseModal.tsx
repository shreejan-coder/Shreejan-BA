import { Play, RotateCcw, Volume2, VolumeX, Wrench } from 'lucide-react';
import type { CareerState } from '../game/types';

interface PauseModalProps {
  eventName: string;
  freeRoam?: boolean;
  career: CareerState;
  onResume: () => void;
  onRetry: () => void;
  onReturnToWorkshop: () => void;
  onToggleMute: () => void;
  onChangeVolume: (vol: number) => void;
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

        {/* Audio adjustments */}
        <div className="mt-4 flex items-center justify-between gap-3 rounded-md border border-stone-800 bg-stone-900/80 px-3.5 py-2.5">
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
            <Wrench className="w-4 h-4" />
            Return to Workshop
          </button>
        </div>
      </div>
    </div>
  );
}
