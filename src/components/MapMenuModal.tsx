import { useEffect } from 'react';
import { Check, Compass, Lock, MapPin, Play, Trophy, X } from 'lucide-react';
import {
  EVENTS_META,
  formatRallyTime,
  getLocationUnlockRequirement,
} from '../game/career';
import type { CareerState, EventId } from '../game/types';

interface MapMenuModalProps {
  career: CareerState;
  onSelectEvent: (eventId: EventId) => void;
  onStartStage: (eventId: EventId) => void;
  onStartFreeRoam: (eventId: EventId) => void;
  onClose: () => void;
}

export function MapMenuModal({
  career,
  onSelectEvent,
  onStartStage,
  onStartFreeRoam,
  onClose,
}: MapMenuModalProps) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const activeMeta =
    EVENTS_META.find((e) => e.id === career.selectedEvent) ?? EVENTS_META[0];

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-2.5 sm:p-4 safe-pt safe-pb safe-px"
      style={{ backgroundColor: 'rgba(10, 12, 16, 0.8)' }}
      role="dialog"
      aria-modal="true"
      aria-label="Map Selection"
      data-testid="map-menu-modal"
    >
      <div
        className="w-full max-w-lg sm:max-w-3xl rounded-lg border border-zinc-700 p-3 sm:p-5 text-zinc-100 max-h-[94dvh] overflow-y-auto shadow-2xl"
        style={{ backgroundColor: 'rgba(16, 18, 24, 0.97)' }}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 pb-2.5 border-b border-stone-800">
          <div className="flex items-center gap-2.5 min-w-0">
            <MapPin className="w-5 h-5 text-amber-400 shrink-0" />
            <div>
              <h2 className="font-display text-lg sm:text-2xl font-extrabold italic tracking-wide text-amber-400 leading-none">
                NEPAL STAGE MAP
              </h2>
              <p className="text-[11px] sm:text-xs text-stone-400 mt-0.5">
                {career.wonEvents.length}/{EVENTS_META.length} Stages Won · Active:{' '}
                <span className="text-amber-300 font-semibold">{activeMeta.name}</span>
              </p>
            </div>
          </div>

          <button
            type="button"
            data-testid="map-btn-close"
            onClick={onClose}
            aria-label="Close map menu"
            className="min-w-[40px] min-h-[40px] sm:min-w-[44px] sm:min-h-[44px] inline-flex items-center justify-center rounded border border-stone-700 bg-stone-900 hover:bg-stone-800 text-stone-200 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Interactive Stage Cards */}
        <div className="mt-3 grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          {EVENTS_META.map((ev) => {
            const unlocked = career.unlockedEvents.includes(ev.id);
            const selected = unlocked && career.selectedEvent === ev.id;
            const won = career.wonEvents.includes(ev.id);
            const best = career.bestTimes[ev.id];
            const unlockReq = getLocationUnlockRequirement(ev.id);

            return (
              <div
                key={ev.id}
                className={`flex flex-col justify-between rounded-md border p-2.5 sm:p-3 transition-colors ${
                  selected
                    ? 'border-amber-400 bg-amber-400/12 shadow-lg'
                    : unlocked
                      ? 'border-zinc-700/80 bg-zinc-900/75 hover:border-zinc-500'
                      : 'border-zinc-800 bg-zinc-950/70 opacity-75'
                }`}
              >
                <button
                  type="button"
                  data-testid={`btn-location-${ev.id}`}
                  disabled={!unlocked}
                  aria-pressed={selected}
                  onClick={() => {
                    onSelectEvent(ev.id);
                  }}
                  className={`w-full text-left flex-1 ${
                    unlocked ? 'cursor-pointer' : 'cursor-not-allowed'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-[10px] font-bold uppercase tracking-wider text-amber-300/90">
                        Stage {ev.order} · {ev.lengthLabel}
                      </div>
                      <h3 className="font-display text-base sm:text-lg font-extrabold italic tracking-wide text-white leading-tight mt-0.5">
                        {ev.name}
                      </h3>
                    </div>
                    {!unlocked ? (
                      <span className="inline-flex items-center gap-1 rounded border border-amber-500/50 bg-amber-500/15 px-1.5 py-0.5 text-[9px] font-bold uppercase text-amber-300 shrink-0">
                        <Lock className="w-2.5 h-2.5" />
                        Locked
                      </span>
                    ) : won ? (
                      <span className="inline-flex items-center gap-1 rounded border border-emerald-400/60 bg-emerald-500/20 px-1.5 py-0.5 text-[9px] font-bold uppercase text-emerald-300 shrink-0">
                        <Trophy className="w-2.5 h-2.5" />
                        Won
                      </span>
                    ) : selected ? (
                      <span className="inline-flex items-center gap-1 rounded border border-amber-400/70 bg-amber-400/20 px-1.5 py-0.5 text-[9px] font-bold uppercase text-amber-300 shrink-0">
                        <Check className="w-2.5 h-2.5" />
                        Active
                      </span>
                    ) : null}
                  </div>

                  <p className="mt-1.5 text-[11px] font-medium text-zinc-300 leading-snug">
                    {ev.region}
                  </p>
                  <p className="mt-1 text-[10px] uppercase tracking-wider text-zinc-400">
                    {ev.surfaceSummary}
                  </p>

                  <div className="mt-2.5 pt-2 border-t border-zinc-800/90 flex items-center justify-between text-[11px]">
                    <span className="text-zinc-400">Best Time</span>
                    <span className="font-mono-tabular font-bold text-amber-300">
                      {best !== undefined
                        ? formatRallyTime(best)
                        : unlocked
                          ? `Target ${formatRallyTime(ev.targetTimeSec).slice(0, 5)}`
                          : '—'}
                    </span>
                  </div>
                </button>

                <div className="mt-2.5 pt-2 border-t border-zinc-800/90">
                  {unlocked ? (
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        data-testid={`map-select-${ev.id}`}
                        onClick={() => {
                          onSelectEvent(ev.id);
                          onClose();
                        }}
                        className={`min-h-[34px] rounded border px-2 py-1 text-[11px] font-bold uppercase tracking-wider transition-colors cursor-pointer ${
                          selected
                            ? 'border-amber-400 bg-amber-400/20 text-amber-200'
                            : 'border-zinc-600 bg-zinc-800 hover:bg-zinc-700 text-zinc-100'
                        }`}
                      >
                        {selected ? 'Selected' : 'Select'}
                      </button>
                      <button
                        type="button"
                        data-testid={`map-race-${ev.id}`}
                        onClick={() => onStartStage(ev.id)}
                        className="min-h-[34px] inline-flex items-center justify-center gap-1 rounded bg-amber-400 hover:bg-amber-300 text-zinc-950 font-extrabold text-[11px] uppercase tracking-wider px-2 py-1 cursor-pointer"
                      >
                        <Play className="w-3 h-3 fill-current shrink-0" />
                        <span>Race</span>
                      </button>
                    </div>
                  ) : (
                    <div className="min-h-[34px] flex items-center justify-center gap-1.5 rounded border border-zinc-800 bg-zinc-950/80 px-2 py-1 text-[10px] font-semibold text-amber-300/90 text-center">
                      <Lock className="w-3 h-3 shrink-0" />
                      <span>{unlockReq ?? 'Locked'}</span>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Footer Quick Actions for Selected Stage */}
        <div className="mt-3 pt-3 border-t border-stone-800 flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs text-stone-300">
            Active Stage:{' '}
            <span className="font-display font-bold text-amber-300">
              {activeMeta.order}. {activeMeta.name}
            </span>{' '}
            <span className="text-stone-400">({activeMeta.lengthLabel})</span>
          </div>
          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              data-testid="map-btn-freeroam"
              onClick={() => onStartFreeRoam(activeMeta.id)}
              className="min-h-[38px] inline-flex items-center gap-1.5 rounded border border-zinc-600 bg-zinc-900 hover:border-amber-400 hover:text-white text-zinc-200 px-3 py-1.5 text-xs font-semibold cursor-pointer"
            >
              <Compass className="w-3.5 h-3.5 text-amber-400" />
              <span>Free Roam</span>
            </button>
            <button
              type="button"
              data-testid="map-btn-race"
              onClick={() => onStartStage(activeMeta.id)}
              className="min-h-[38px] inline-flex items-center gap-1.5 rounded bg-amber-400 hover:bg-amber-300 text-zinc-950 px-4 py-1.5 font-display text-sm font-extrabold italic tracking-wider cursor-pointer"
            >
              <span>RACE STAGE</span>
              <Play className="w-3.5 h-3.5 fill-current" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
