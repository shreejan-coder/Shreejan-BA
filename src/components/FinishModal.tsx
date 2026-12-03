import { ArrowRight, CheckCircle2, RotateCcw, Trophy, Wrench } from 'lucide-react';
import {
  EVENTS_META,
  formatRallyTime,
  UPGRADE_OPTIONS,
} from '../game/career';
import type { CareerState, EventId, FinishSummary, UpgradeId } from '../game/types';

function formatOrdinal(n: number): string {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  const mod10 = n % 10;
  if (mod10 === 1) return `${n}st`;
  if (mod10 === 2) return `${n}nd`;
  if (mod10 === 3) return `${n}rd`;
  return `${n}th`;
}

interface FinishModalProps {
  summary: FinishSummary;
  career: CareerState;
  onRetry: () => void;
  onReturnToWorkshop: () => void;
  onSelectUpgrade: (upgrade: UpgradeId | null) => void;
  onStartNextEvent: (eventId: EventId) => void;
}

export function FinishModal({
  summary,
  career,
  onRetry,
  onReturnToWorkshop,
  onSelectUpgrade,
  onStartNextEvent,
}: FinishModalProps) {
  const newlyUnlockedMeta = summary.newlyUnlockedEvent
    ? EVENTS_META.find((e) => e.id === summary.newlyUnlockedEvent)
    : null;

  return (
    <div
      className="fixed inset-0 z-20 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(12, 10, 9, 0.72)' }}
      role="dialog"
      aria-modal="true"
      aria-label="Stage Complete"
    >
      <div
        className="w-full max-w-lg rounded-lg border border-stone-700 p-6 text-stone-100"
        style={{ backgroundColor: 'rgba(22, 20, 18, 0.97)' }}
      >
        <div className="flex items-center justify-between gap-3">
          <span className="text-xs font-semibold uppercase tracking-wider text-amber-400">
            {summary.eventName} · {summary.botDifficulty.toUpperCase()} BOTS
          </span>
          {summary.beatTarget ? (
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-400">
              <CheckCircle2 className="w-3.5 h-3.5" />
              Beat Target ({formatRallyTime(summary.targetTime).slice(0, 5)})
            </span>
          ) : (
            <span className="text-xs text-stone-400 font-mono-tabular">
              Target {formatRallyTime(summary.targetTime).slice(0, 5)}
            </span>
          )}
        </div>

        <div className="flex items-center justify-between gap-3 mt-1">
          <h2
            data-testid="finish-placement-heading"
            className="font-display text-4xl font-extrabold italic tracking-wide"
          >
            {summary.totalRacers > 1
              ? summary.wonRace
                ? '1ST PLACE VICTORY'
                : `FINISHED ${formatOrdinal(summary.racePosition).toUpperCase()} OF ${summary.totalRacers}`
              : 'STAGE COMPLETE'}
          </h2>
          {summary.totalRacers > 1 && (
            <span
              className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-bold uppercase tracking-wide shrink-0 ${
                summary.wonRace
                  ? 'bg-amber-400/20 text-amber-300 border border-amber-400/50'
                  : 'bg-stone-800 text-stone-300 border border-stone-700'
              }`}
            >
              <Trophy className="w-3.5 h-3.5" />
              #{summary.racePosition} / {summary.totalRacers}
            </span>
          )}
        </div>

        {/* Time & Personal Best */}
        <div className="mt-4 grid grid-cols-2 gap-3">
          <div className="rounded-md border border-stone-800 bg-stone-900/80 p-3.5">
            <div className="text-xs text-stone-400">Stage Time</div>
            <div
              data-testid="finish-stage-time"
              className="font-display text-3xl font-extrabold italic font-mono-tabular text-stone-50 mt-0.5"
            >
              {formatRallyTime(summary.stageTime)}
            </div>
          </div>
          <div className="rounded-md border border-stone-800 bg-stone-900/80 p-3.5">
            <div className="text-xs text-stone-400">
              {summary.isNewBest ? 'New Personal Best' : 'Personal Best'}
            </div>
            <div
              data-testid="finish-best-time"
              className="font-display text-3xl font-extrabold italic font-mono-tabular text-amber-400 mt-0.5"
            >
              {formatRallyTime(summary.newBest)}
            </div>
          </div>
        </div>

        {/* Full 7-car race standings */}
        {summary.standings.length > 1 && (
          <div
            data-testid="finish-standings"
            className="mt-3.5 rounded-md border border-stone-800 bg-stone-900/70 p-2.5"
          >
            <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-400 mb-1.5 px-1">
              Race Classification
            </div>
            <div className="space-y-1 max-h-40 overflow-y-auto">
              {summary.standings.map((entry, idx) => (
                <div
                  key={entry.id}
                  className={`flex items-center justify-between rounded px-2 py-1 text-xs font-mono-tabular ${
                    entry.isPlayer
                      ? 'bg-amber-400/15 border border-amber-400/40 text-amber-200 font-bold'
                      : 'text-stone-300'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <span className="w-5 text-stone-400">#{idx + 1}</span>
                    <span className="text-stone-500 text-[11px]">No.{entry.number}</span>
                    <span className="font-sans">{entry.name}</span>
                  </div>
                  <span>
                    {entry.finishTimeSec !== null
                      ? formatRallyTime(entry.finishTimeSec)
                      : 'Running'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {newlyUnlockedMeta && (
          <div className="mt-3 rounded-md border border-emerald-700/60 bg-emerald-950/40 px-3.5 py-2.5 text-xs text-emerald-200">
            Unlocked next event: <span className="font-bold">{newlyUnlockedMeta.name}</span> ({newlyUnlockedMeta.region}).
          </div>
        )}

        {/* Workshop Upgrade Offer when target beaten or upgrades unlocked */}
        {career.unlockedUpgrades.length > 0 && (
          <div className="mt-4 border-t border-stone-800 pt-3.5">
            <div className="flex items-center justify-between gap-2 mb-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-amber-300">
                <Wrench className="w-3.5 h-3.5" />
                {summary.beatTarget ? 'Target Beaten — Workshop Upgrade Earned' : 'Workshop Upgrade Fitted'}
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {UPGRADE_OPTIONS.map((up) => {
                const selected = career.selectedUpgrade === up.id;
                return (
                  <button
                    key={up.id}
                    type="button"
                    onClick={() => onSelectUpgrade(up.id)}
                    className={`text-left rounded-md border p-2.5 text-xs transition-colors cursor-pointer ${
                      selected
                        ? 'border-amber-400 bg-amber-500/15 text-stone-100'
                        : 'border-stone-700 bg-stone-900/70 text-stone-300 hover:border-stone-500'
                    }`}
                  >
                    <div className="font-bold text-stone-100">{up.name}</div>
                    <div className="text-stone-400 mt-0.5 leading-snug">
                      {up.oneLineDescription}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Action buttons */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              data-start="true"
              onClick={onRetry}
              className="inline-flex items-center gap-1.5 rounded-md bg-amber-400 hover:bg-amber-300 text-stone-950 font-display text-lg font-extrabold tracking-wide px-5 py-2 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              Retry
            </button>
            <button
              type="button"
              onClick={onReturnToWorkshop}
              className="inline-flex items-center gap-1.5 rounded-md border border-stone-600 bg-stone-800 hover:bg-stone-700 text-stone-100 font-semibold text-sm px-4 py-2.5 cursor-pointer"
            >
              <Wrench className="w-4 h-4" />
              Return to Workshop
            </button>
          </div>

          {newlyUnlockedMeta && (
            <button
              type="button"
              onClick={() => onStartNextEvent(newlyUnlockedMeta.id)}
              className="inline-flex items-center gap-1.5 rounded-md border border-emerald-500/70 bg-emerald-600/20 hover:bg-emerald-600/35 text-emerald-200 font-semibold text-sm px-4 py-2.5 cursor-pointer"
            >
              Next: {newlyUnlockedMeta.name}
              <ArrowRight className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
