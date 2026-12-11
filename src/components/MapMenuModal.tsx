import { useEffect } from 'react';
import { Check, Compass, Lock, MapPin, Play, Trophy, X } from 'lucide-react';
import {
  EVENTS_META,
  formatRallyTime,
  getLocationUnlockRequirement,
} from '../game/career';
import { STAGE_THUMBNAIL_BY_EVENT } from '../game/mapThumbnails';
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
      className="fixed inset-0 z-30 flex items-center justify-center p-1.5 sm:p-4 safe-pt safe-pb safe-px"
      style={{ backgroundColor: 'rgba(10, 12, 16, 0.8)' }}
      role="dialog"
      aria-modal="true"
      aria-label="Map Selection"
      data-testid="map-modal"
    >
      <div
        className="w-full max-w-lg sm:max-w-3xl rounded-lg border border-zinc-700 p-2.5 sm:p-5 [@media(max-height:540px)]:p-2.5 text-zinc-100 max-h-[94dvh] overflow-y-auto shadow-2xl"
        style={{ backgroundColor: 'rgba(16, 18, 24, 0.97)' }}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 pb-1.5 sm:pb-2.5 [@media(max-height:540px)]:pb-1.5 border-b border-stone-800">
          <div className="flex items-center gap-2 min-w-0">
            <MapPin className="w-5 h-5 text-amber-400 shrink-0" />
            <h2 className="font-display text-lg sm:text-2xl [@media(max-height:540px)]:text-lg font-extrabold italic tracking-wide text-amber-400 leading-none">
              STAGES
            </h2>
            <span className="text-[11px] font-mono-tabular text-stone-400">
              {career.wonEvents.length}/{EVENTS_META.length}
            </span>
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
        <div className="mt-2 sm:mt-3 [@media(max-height:540px)]:mt-2 grid grid-cols-1 sm:grid-cols-3 gap-2 sm:gap-2.5">
          {EVENTS_META.map((ev) => {
            const unlocked = career.unlockedEvents.includes(ev.id);
            const selected = unlocked && career.selectedEvent === ev.id;
            const won = career.wonEvents.includes(ev.id);
            const best = career.bestTimes[ev.id];
            const unlockReq = getLocationUnlockRequirement(ev.id);
            const thumbSrc = STAGE_THUMBNAIL_BY_EVENT[ev.id];

            return (
              <div
                key={ev.id}
                className={`flex flex-col justify-between rounded-md border overflow-hidden transition-colors ${
                  selected
                    ? 'border-amber-400 bg-amber-400/12 shadow-lg'
                    : unlocked
                      ? 'border-zinc-700/80 bg-zinc-900/75 hover:border-zinc-500'
                      : 'border-zinc-800 bg-zinc-950/75 opacity-80'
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
                  <div className="relative aspect-video [@media(max-height:540px)]:aspect-auto [@media(max-height:540px)]:h-20 w-full overflow-hidden bg-zinc-950">
                    <img
                      src={thumbSrc}
                      alt={ev.name}
                      data-testid={`map-preview-${ev.id}`}
                      draggable={false}
                      className={`w-full h-full object-cover transition-transform duration-300 ${
                        unlocked ? '' : 'grayscale opacity-45'
                      }`}
                    />
                    <div
                      className="absolute inset-0"
                      style={{
                        background:
                          'linear-gradient(180deg, rgba(10,12,16,0.12) 0%, rgba(10,12,16,0.84) 100%)',
                      }}
                    />
                    <div className="absolute top-1.5 sm:top-2 left-2 right-2 flex items-center justify-between gap-1.5">
                      <span className="rounded bg-zinc-950/80 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-300">
                        {ev.order} · {ev.lengthLabel}
                      </span>
                      {!unlocked ? (
                        <span className="inline-flex items-center gap-1 rounded border border-amber-500/50 bg-zinc-950/85 px-1.5 py-0.5 text-[9px] font-bold uppercase text-amber-300 shrink-0">
                          <Lock className="w-2.5 h-2.5" />
                          Locked
                        </span>
                      ) : won ? (
                        <span className="inline-flex items-center gap-1 rounded border border-emerald-400/60 bg-zinc-950/85 px-1.5 py-0.5 text-[9px] font-bold uppercase text-emerald-300 shrink-0">
                          <Trophy className="w-2.5 h-2.5" />
                          Won
                        </span>
                      ) : selected ? (
                        <span className="inline-flex items-center gap-1 rounded border border-amber-400/70 bg-zinc-950/85 px-1.5 py-0.5 text-[9px] font-bold uppercase text-amber-300 shrink-0">
                          <Check className="w-2.5 h-2.5" />
                          Active
                        </span>
                      ) : null}
                    </div>
                    <h3 className="absolute bottom-1.5 sm:bottom-2 left-2.5 right-2.5 font-display text-base sm:text-lg font-extrabold italic tracking-wide text-white leading-tight drop-shadow">
                      {ev.name}
                    </h3>
                  </div>

                  <div className="px-2.5 py-1.5 sm:py-2 [@media(max-height:540px)]:py-1 flex items-center justify-between text-[11px]">
                    <span className="text-zinc-400">Best</span>
                    <span className="font-mono-tabular font-bold text-amber-300">
                      {best !== undefined ? formatRallyTime(best) : '—'}
                    </span>
                  </div>
                </button>

                <div className="px-2 sm:px-2.5 pb-2 sm:pb-2.5 [@media(max-height:540px)]:pb-1.5 pt-1.5 [@media(max-height:540px)]:pt-1 border-t border-zinc-800/90">
                  {unlocked ? (
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        data-testid={`map-select-${ev.id}`}
                        onClick={() => {
                          onSelectEvent(ev.id);
                          onClose();
                        }}
                        className={`min-h-[38px] sm:min-h-[40px] [@media(max-height:540px)]:min-h-[36px] rounded border px-2 py-1 text-[11px] font-bold uppercase tracking-wider transition-colors cursor-pointer ${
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
                        className="min-h-[38px] sm:min-h-[40px] [@media(max-height:540px)]:min-h-[36px] inline-flex items-center justify-center gap-1 rounded bg-amber-400 hover:bg-amber-300 text-zinc-950 font-extrabold text-[11px] uppercase tracking-wider px-2 py-1 cursor-pointer"
                      >
                        <Play className="w-3 h-3 fill-current shrink-0" />
                        <span>Race</span>
                      </button>
                    </div>
                  ) : (
                    <div className="min-h-[38px] sm:min-h-[40px] [@media(max-height:540px)]:min-h-[36px] flex items-center justify-center gap-1.5 rounded border border-zinc-800 bg-zinc-950/80 px-2 py-1 text-[10px] font-semibold text-amber-300/90 text-center">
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
        <div className="mt-2 sm:mt-3 [@media(max-height:540px)]:mt-2 pt-2 sm:pt-3 [@media(max-height:540px)]:pt-2 border-t border-stone-800 flex flex-wrap items-center justify-between gap-2">
          <div className="font-display text-sm font-bold text-amber-300">
            {activeMeta.order}. {activeMeta.name}
          </div>
          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              data-testid="map-btn-freeroam"
              onClick={() => onStartFreeRoam(activeMeta.id)}
              className="min-h-[40px] sm:min-h-[44px] inline-flex items-center gap-2 rounded-md border border-amber-400/60 bg-zinc-900 hover:border-amber-400 hover:bg-zinc-800 text-white px-3.5 sm:px-4 py-1.5 sm:py-2 text-xs sm:text-sm font-bold cursor-pointer"
            >
              <Compass className="w-4 h-4 text-amber-400" />
              <span>Free Roam</span>
            </button>
            <button
              type="button"
              data-start="true"
              data-testid="map-btn-race"
              onClick={() => onStartStage(activeMeta.id)}
              className="min-h-[44px] inline-flex items-center gap-1.5 rounded-md bg-amber-400 hover:bg-amber-300 text-zinc-950 px-5 py-2 font-display text-sm font-extrabold italic tracking-wider cursor-pointer"
            >
              <span>RACE</span>
              <Play className="w-4 h-4 fill-current" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
