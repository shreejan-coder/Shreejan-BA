import { ArrowRight, CheckCircle2, Coins, Lock, RotateCcw, Trophy } from 'lucide-react';
import { EVENTS_META, formatRallyTime, getNextEventId } from '../game/career';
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
  const upgrade = summary.difficultyUpgrade ?? null;
  const continueEventId = upgrade?.unlockedDifficulty
    ? EVENTS_META[0].id
    : summary.wonRace
      ? getNextEventId(summary.eventId) ?? EVENTS_META[0].id
      : null;
  const continueEventMeta = continueEventId
    ? EVENTS_META.find((e) => e.id === continueEventId) ?? EVENTS_META[0]
    : null;

  return (
    <div
      className="fixed inset-0 z-50 pointer-events-auto flex items-center justify-center p-2.5 sm:p-4 [@media(max-height:540px)]:p-1.5 safe-pt safe-pb safe-px"
      style={{ backgroundColor: 'rgba(10, 12, 16, 0.80)' }}
      role="dialog"
      aria-modal="true"
      aria-label="Race Results"
      data-testid="finish-modal"
    >
      <div
        className="w-full max-w-lg sm:max-w-2xl max-h-[94dvh] overflow-y-auto rounded-2xl border border-white/10 p-4 sm:p-6 [@media(max-height:540px)]:p-3 text-zinc-100 shadow-2xl pointer-events-auto"
        style={{ backgroundColor: 'rgba(11, 14, 20, 0.97)' }}
      >
        {/* Top Meta + Coin Balance */}
        <div className="flex flex-wrap items-center justify-between gap-2 [@media(max-height:540px)]:gap-1.5">
          <span className="text-xs [@media(max-height:540px)]:text-[10px] font-medium text-zinc-400">
            {summary.eventName} · {summary.playerCarName}
          </span>
          <span
            data-testid="finish-coin-balance"
            className="inline-flex items-center gap-1.5 text-xs [@media(max-height:540px)]:text-[11px] font-semibold text-amber-300 font-mono-tabular"
          >
            <Coins className="w-3.5 h-3.5 text-amber-400" />
            {summary.totalCoinsAfter} Coins
          </span>
        </div>

        {/* Win / Loss Headline */}
        <div className="flex items-center justify-between gap-3 mt-1 [@media(max-height:540px)]:mt-0.5">
          <h2
            data-testid="finish-placement-heading"
            className="font-display text-2xl sm:text-3xl [@media(max-height:540px)]:text-lg font-extrabold italic tracking-wide"
          >
            {summary.totalRacers > 1
              ? summary.wonRace
                ? 'RACE WON · 1ST'
                : `${formatOrdinal(summary.racePosition).toUpperCase()} / ${summary.totalRacers}`
              : summary.wonRace
                ? 'STAGE WON'
                : 'COMPLETE'}
          </h2>
          {summary.totalRacers > 1 && (
            <span
              className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 [@media(max-height:540px)]:px-2 [@media(max-height:540px)]:py-0.5 text-xs [@media(max-height:540px)]:text-[11px] font-bold uppercase tracking-wide shrink-0 ${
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

        {upgrade && (
          <div
            data-testid="finish-difficulty-upgrade"
            className="mt-2.5 rounded-xl border border-amber-400/70 bg-gradient-to-r from-amber-500/20 via-yellow-400/15 to-amber-500/20 px-3.5 py-2.5 text-center shadow-lg animate-pulse"
          >
            <div className="font-display text-sm sm:text-base font-extrabold italic tracking-wider text-amber-300 uppercase">
              CHAMPIONSHIP COMPLETE
            </div>
            <div className="text-[11px] sm:text-xs font-semibold text-zinc-100 mt-0.5">
              All 3 Maps Completed — 1st Position ({upgrade.completedDifficulty.toUpperCase()})
            </div>
            <div className="text-xs font-extrabold uppercase tracking-wider text-emerald-300 mt-0.5">
              {upgrade.unlockedDifficulty
                ? `${upgrade.unlockedDifficulty.toUpperCase()} DIFFICULTY UNLOCKED`
                : 'ALL DIFFICULTIES MASTERED'}
            </div>
          </div>
        )}

        {/* Responsive 2-column grid */}
        <div
          className={`mt-2.5 [@media(max-height:540px)]:mt-1.5 grid gap-2.5 sm:gap-3 [@media(max-height:540px)]:gap-2 ${
            summary.standings.length > 1 ? 'grid-cols-1 sm:grid-cols-2 items-start' : 'grid-cols-1'
          }`}
        >
          <div className="space-y-2.5 [@media(max-height:540px)]:space-y-1.5">
            {/* Coins Earned */}
            <div
              data-testid="finish-coins-earned"
              className={`rounded-md border px-3 py-2 [@media(max-height:540px)]:px-2.5 [@media(max-height:540px)]:py-1.5 ${
                summary.coinsEarned > 0
                  ? 'border-amber-400/60 bg-amber-400/15 text-amber-100'
                  : 'border-stone-700 bg-stone-900/80 text-stone-300'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs [@media(max-height:540px)]:text-[11px] font-semibold">
                  <Coins
                    className={`w-4 h-4 shrink-0 ${
                      summary.coinsEarned > 0 ? 'text-amber-400' : 'text-stone-400'
                    }`}
                  />
                  <span>{summary.alreadyAwarded ? 'Claimed' : 'Reward'}</span>
                </div>
                <span className="font-mono-tabular text-sm [@media(max-height:540px)]:text-xs font-extrabold text-amber-300 shrink-0">
                  +{summary.coinsEarned} Coins
                </span>
              </div>
            </div>

            {/* Time & Personal Best */}
            <div className="grid grid-cols-2 gap-2 [@media(max-height:540px)]:gap-1.5">
              <div className="rounded-md border border-stone-800 bg-stone-900/80 p-2.5 [@media(max-height:540px)]:p-2">
                <div className="flex items-center justify-between text-[11px] [@media(max-height:540px)]:text-[10px] text-stone-400">
                  <span>Time</span>
                  {summary.beatTarget && (
                    <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-emerald-400">
                      <CheckCircle2 className="w-3 h-3" />
                    </span>
                  )}
                </div>
                <div
                  data-testid="finish-stage-time"
                  className="font-display text-xl sm:text-2xl [@media(max-height:540px)]:text-lg font-extrabold italic font-mono-tabular text-stone-50 mt-0.5 leading-tight"
                >
                  {formatRallyTime(summary.stageTime)}
                </div>
              </div>
              <div className="rounded-md border border-stone-800 bg-stone-900/80 p-2.5 [@media(max-height:540px)]:p-2">
                <div className="text-[11px] [@media(max-height:540px)]:text-[10px] text-stone-400">
                  {summary.isNewBest ? 'New Best' : 'Best'}
                </div>
                <div
                  data-testid="finish-best-time"
                  className="font-display text-xl sm:text-2xl [@media(max-height:540px)]:text-lg font-extrabold italic font-mono-tabular text-amber-400 mt-0.5 leading-tight"
                >
                  {formatRallyTime(summary.newBest)}
                </div>
              </div>
            </div>

            {newlyUnlockedMeta ? (
              <div
                data-testid="finish-location-unlocked"
                className="rounded-md border border-emerald-500/70 bg-emerald-950/45 px-3 py-2 [@media(max-height:540px)]:px-2.5 [@media(max-height:540px)]:py-1 text-xs [@media(max-height:540px)]:text-[11px] text-emerald-200"
              >
                <span className="font-bold">{newlyUnlockedMeta.name}</span> unlocked!
              </div>
            ) : (
              !summary.wonRace && (
                <div className="flex items-center gap-2 rounded-md border border-stone-800 bg-stone-900/70 px-3 py-1.5 [@media(max-height:540px)]:px-2.5 [@media(max-height:540px)]:py-1 text-[11px] [@media(max-height:540px)]:text-[10px] text-stone-400">
                  <Lock className="w-3.5 h-3.5 shrink-0" />
                  <span>Finish 1st to unlock the next map.</span>
                </div>
              )
            )}
          </div>

          {/* Full Race Standings */}
          {summary.standings.length > 1 && (
            <div
              data-testid="finish-standings"
              className="rounded-md border border-stone-800 bg-stone-900/70 p-2.5 [@media(max-height:540px)]:p-2"
            >
              <div className="text-[11px] [@media(max-height:540px)]:text-[10px] font-semibold uppercase tracking-wider text-stone-400 mb-1.5 [@media(max-height:540px)]:mb-1 px-1">
                Standings
              </div>
              <div className="space-y-1 [@media(max-height:540px)]:space-y-0.5 max-h-32 sm:max-h-44 [@media(max-height:540px)]:max-h-[104px] overflow-y-auto">
                {summary.standings.map((entry, idx) => (
                  <div
                    key={entry.id}
                    className={`flex items-center justify-between gap-2 rounded px-2 py-1 [@media(max-height:540px)]:py-0.5 text-xs [@media(max-height:540px)]:text-[11px] font-mono-tabular ${
                      entry.isPlayer
                        ? 'bg-amber-400/15 border border-amber-400/40 text-amber-200 font-bold'
                        : 'text-stone-300'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-5 text-stone-400 shrink-0">#{idx + 1}</span>
                      <span className="font-sans truncate">{entry.name}</span>
                      {entry.carName && (
                        <span className="font-sans text-[11px] [@media(max-height:540px)]:text-[10px] text-stone-400 truncate">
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
        </div>

        {/* Action buttons: Continue automatically switches map on win */}
        <div className="mt-3.5 sm:mt-4 [@media(max-height:540px)]:mt-2 flex flex-wrap items-center justify-between gap-2 [@media(max-height:540px)]:gap-1.5">
          <div className="flex items-center gap-2 [@media(max-height:540px)]:gap-1.5">
            <button
              type="button"
              data-allow-longpress="true"
              data-start={!continueEventMeta ? 'true' : undefined}
              data-testid="finish-btn-retry"
              onClick={onRetry}
              className={`min-h-[44px] [@media(max-height:540px)]:min-h-[38px] inline-flex items-center gap-1.5 rounded-md font-display text-base sm:text-lg [@media(max-height:540px)]:text-sm font-extrabold tracking-wide px-4 sm:px-5 [@media(max-height:540px)]:px-3.5 py-2 [@media(max-height:540px)]:py-1.5 cursor-pointer ${
                continueEventMeta
                  ? 'border border-stone-600 bg-stone-800 hover:bg-stone-700 text-stone-100'
                  : 'bg-amber-400 hover:bg-amber-300 text-stone-950'
              }`}
            >
              <RotateCcw className="w-4 h-4 [@media(max-height:540px)]:w-3.5 [@media(max-height:540px)]:h-3.5" />
              Retry
            </button>
            <button
              type="button"
              data-allow-longpress="true"
              data-testid="finish-btn-menu"
              onClick={onReturnToWorkshop}
              className="min-h-[44px] [@media(max-height:540px)]:min-h-[38px] inline-flex items-center gap-1.5 rounded-md border border-stone-600 bg-stone-800 hover:bg-stone-700 text-stone-100 font-semibold text-xs sm:text-sm [@media(max-height:540px)]:text-xs px-4 [@media(max-height:540px)]:px-3.5 py-2 [@media(max-height:540px)]:py-1.5 cursor-pointer"
            >
              Menu
            </button>
          </div>

          {continueEventMeta && (
            <button
              type="button"
              data-allow-longpress="true"
              data-start="true"
              data-testid="finish-btn-next-event"
              onClick={() => onStartNextEvent(continueEventMeta.id)}
              className="min-h-[44px] [@media(max-height:540px)]:min-h-[38px] inline-flex items-center gap-2 [@media(max-height:540px)]:gap-1.5 rounded-md bg-amber-400 hover:bg-amber-300 text-stone-950 font-display text-base sm:text-lg [@media(max-height:540px)]:text-sm font-extrabold italic tracking-wide px-5 [@media(max-height:540px)]:px-3.5 py-2 [@media(max-height:540px)]:py-1.5 cursor-pointer shadow-lg whitespace-nowrap"
            >
              <span>
                {upgrade?.unlockedDifficulty
                  ? `Start ${upgrade.unlockedDifficulty.toUpperCase()} · ${continueEventMeta.name}`
                  : `Continue · ${continueEventMeta.name}`}
              </span>
              <ArrowRight className="w-4 h-4 [@media(max-height:540px)]:w-3.5 [@media(max-height:540px)]:h-3.5 shrink-0" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
