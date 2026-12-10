import { ArrowRight, CheckCircle2, Coins, Lock, RotateCcw, Trophy } from 'lucide-react';
import { EVENTS_META, formatRallyTime } from '../game/career';
import type { EventId, FinishSummary } from '../game/types';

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
  onRetry: () => void;
  onReturnToWorkshop: () => void;
  onStartNextEvent: (eventId: EventId) => void;
}

export function FinishModal({
  summary,
  onRetry,
  onReturnToWorkshop,
  onStartNextEvent,
}: FinishModalProps) {
  const newlyUnlockedMeta = summary.newlyUnlockedEvent
    ? EVENTS_META.find((e) => e.id === summary.newlyUnlockedEvent)
    : null;

  return (
    <div
      className="fixed inset-0 z-20 flex items-center justify-center p-3 sm:p-4"
      style={{ backgroundColor: 'rgba(10, 12, 16, 0.78)' }}
      role="dialog"
      aria-modal="true"
      aria-label="Race Results"
      data-testid="finish-modal"
    >
      <div
        className="w-full max-w-lg max-h-[92dvh] overflow-y-auto rounded-lg border border-zinc-700 p-5 sm:p-6 text-zinc-100"
        style={{ backgroundColor: 'rgba(16, 18, 24, 0.97)' }}
      >
        {/* Top Meta + Coin Balance */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-amber-400">
            {summary.eventName} · {summary.playerCarName} · {summary.botDifficulty.toUpperCase()}
          </span>
          <span
            data-testid="finish-coin-balance"
            className="inline-flex items-center gap-1 rounded border border-amber-400/50 bg-amber-400/15 px-2.5 py-0.5 text-xs font-bold text-amber-300 font-mono-tabular"
          >
            <Coins className="w-3.5 h-3.5 text-amber-400" />
            {summary.totalCoinsAfter} Coins
          </span>
        </div>

        {/* Win / Loss Headline */}
        <div className="flex items-center justify-between gap-3 mt-1.5">
          <div>
            <h2
              data-testid="finish-placement-heading"
              className="font-display text-3xl sm:text-4xl font-extrabold italic tracking-wide"
            >
              {summary.totalRacers > 1
                ? summary.wonRace
                  ? 'RACE WON · 1ST PLACE'
                  : `FINISHED ${formatOrdinal(summary.racePosition).toUpperCase()} OF ${summary.totalRacers}`
                : summary.wonRace
                  ? 'STAGE WON'
                  : 'STAGE COMPLETE'}
            </h2>
            {!summary.wonRace && summary.totalRacers > 1 && (
              <div className="text-xs text-stone-400 mt-0.5">
                Finish 1st for 100% Coins and to unlock the next location.
              </div>
            )}
          </div>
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

        {/* Coins Earned Banner & Formula Breakdown */}
        <div
          data-testid="finish-coins-earned"
          className={`mt-3.5 rounded-md border px-3.5 py-2.5 ${
            summary.coinsEarned > 0
              ? 'border-amber-400/60 bg-amber-400/15 text-amber-100'
              : 'border-stone-700 bg-stone-900/80 text-stone-300'
          }`}
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs font-semibold">
              <Coins
                className={`w-4 h-4 shrink-0 ${
                  summary.coinsEarned > 0 ? 'text-amber-400' : 'text-stone-400'
                }`}
              />
              <span>
                {summary.alreadyAwarded
                  ? 'Reward already claimed for this race'
                  : summary.coinsEarned > 0
                    ? summary.reductionPercent === 0
                      ? `${formatOrdinal(summary.racePosition)} place · 100% reward · +${summary.coinsEarned} Coins`
                      : `${formatOrdinal(summary.racePosition)} place · ${summary.reductionPercent}% reduction · +${summary.coinsEarned} Coins`
                    : 'No Coins earned for this placement'}
              </span>
            </div>
            <span className="font-mono-tabular text-sm font-extrabold text-amber-300 shrink-0">
              +{summary.coinsEarned} Coins
            </span>
          </div>
          <div
            data-testid="finish-reward-breakdown"
            className="mt-1 text-[11px] font-mono-tabular text-stone-300/90"
          >
            {summary.alreadyAwarded
              ? `Balance unchanged (${summary.totalCoinsAfter} Coins)`
              : summary.coinsEarned > 0
                ? summary.reductionPercent === 0
                  ? `${summary.botDifficulty[0].toUpperCase()}${summary.botDifficulty.slice(1)} · ${formatOrdinal(summary.racePosition)} Place · ${summary.baseRewardCoins} base · 100% · +${summary.coinsEarned} Coins`
                  : `${summary.botDifficulty[0].toUpperCase()}${summary.botDifficulty.slice(1)} · ${formatOrdinal(summary.racePosition)} Place · ${summary.baseRewardCoins} base − ${summary.reductionPercent}% · +${summary.coinsEarned} Coins`
                : `${summary.botDifficulty[0].toUpperCase()}${summary.botDifficulty.slice(1)} · ${formatOrdinal(summary.racePosition)} Place · ${summary.baseRewardCoins} base · 0% · +0 Coins`}
          </div>
        </div>

        {/* Time & Personal Best */}
        <div className="mt-3 grid grid-cols-2 gap-3">
          <div className="rounded-md border border-stone-800 bg-stone-900/80 p-3">
            <div className="flex items-center justify-between text-xs text-stone-400">
              <span>Stage Time</span>
              {summary.beatTarget && (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-400">
                  <CheckCircle2 className="w-3 h-3" />
                  Target
                </span>
              )}
            </div>
            <div
              data-testid="finish-stage-time"
              className="font-display text-3xl font-extrabold italic font-mono-tabular text-stone-50 mt-0.5"
            >
              {formatRallyTime(summary.stageTime)}
            </div>
          </div>
          <div className="rounded-md border border-stone-800 bg-stone-900/80 p-3">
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

        {/* Full Race Standings with Display Car Names */}
        {summary.standings.length > 1 && (
          <div
            data-testid="finish-standings"
            className="mt-3 rounded-md border border-stone-800 bg-stone-900/70 p-2.5"
          >
            <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-400 mb-1.5 px-1">
              Race Classification
            </div>
            <div className="space-y-1 max-h-40 overflow-y-auto">
              {summary.standings.map((entry, idx) => (
                <div
                  key={entry.id}
                  className={`flex items-center justify-between gap-2 rounded px-2 py-1 text-xs font-mono-tabular ${
                    entry.isPlayer
                      ? 'bg-amber-400/15 border border-amber-400/40 text-amber-200 font-bold'
                      : 'text-stone-300'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-5 text-stone-400 shrink-0">#{idx + 1}</span>
                    <span className="font-sans truncate">{entry.name}</span>
                    {entry.carName && (
                      <span className="font-sans text-[11px] text-stone-400 truncate">
                        · {entry.carName}
                      </span>
                    )}
                  </div>
                  <span className="shrink-0">
                    {entry.finishTimeSec !== null
                      ? formatRallyTime(entry.finishTimeSec)
                      : 'Running'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {newlyUnlockedMeta ? (
          <div
            data-testid="finish-location-unlocked"
            className="mt-3 rounded-md border border-emerald-500/70 bg-emerald-950/45 px-3.5 py-2.5 text-xs text-emerald-200"
          >
            <span className="font-bold">{newlyUnlockedMeta.name}</span> unlocked!
          </div>
        ) : (
          !summary.wonRace && (
            <div className="mt-3 flex items-center gap-2 rounded-md border border-stone-800 bg-stone-900/70 px-3.5 py-2 text-xs text-stone-400">
              <Lock className="w-3.5 h-3.5 shrink-0" />
              <span>Win 1st place on {summary.eventName} to unlock the next location.</span>
            </div>
          )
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
              data-testid="finish-btn-menu"
              onClick={onReturnToWorkshop}
              className="inline-flex items-center gap-1.5 rounded-md border border-stone-600 bg-stone-800 hover:bg-stone-700 text-stone-100 font-semibold text-sm px-4 py-2.5 cursor-pointer"
            >
              Main Menu
            </button>
          </div>

          {newlyUnlockedMeta && (
            <button
              type="button"
              data-testid="finish-btn-next-event"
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
