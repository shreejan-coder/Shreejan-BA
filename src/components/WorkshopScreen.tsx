import { useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  Cog,
  Coins,
  Compass,
  Flame,
  Gauge,
  Lock,
  Play,
  Settings,
  ShoppingCart,
  Volume2,
  VolumeX,
  Wind,
  X,
} from 'lucide-react';
import {
  EVENTS_META,
  formatRallyTime,
  getBaseRewardForDifficulty,
  getCarShortfall,
  getLocationUnlockRequirement,
} from '../game/career';
import { GLB_CAR_SPEC_BY_ID, GLB_CAR_SPECS } from '../game/glbCarCatalog';
import type {
  BotDifficulty,
  CareerState,
  EventId,
  GlbCarId,
  GlbCarLoadInfo,
} from '../game/types';

interface WorkshopScreenProps {
  career: CareerState;
  focusedCarId: GlbCarId;
  glbCarStatuses: GlbCarLoadInfo[];
  carErrorDismissed: boolean;
  onSelectEvent: (eventId: EventId) => void;
  onSelectDifficulty: (difficulty: BotDifficulty) => void;
  onFocusCar: (carId: GlbCarId) => void;
  onSelectGlbCar: (carId: GlbCarId) => void;
  onBuyGlbCar: (carId: GlbCarId) => { ok: boolean; shortfall: number };
  onOpenGarage: (focusCarId?: GlbCarId) => void;
  onOpenSettings: () => void;
  onStartStage: (eventId: EventId) => void;
  onStartFreeRoam: (eventId: EventId) => void;
  onToggleMute: () => void;
  onDismissCarErrors: () => void;
}

const STAT_SLIDERS: {
  key: 'speedRating' | 'handlingRating' | 'accelRating' | 'offRoadRating';
  label: string;
  Icon: typeof Gauge;
}[] = [
  { key: 'speedRating', label: 'SPEED', Icon: Gauge },
  { key: 'handlingRating', label: 'DRIFTING', Icon: Wind },
  { key: 'accelRating', label: 'NOS', Icon: Flame },
  { key: 'offRoadRating', label: 'ENGINE', Icon: Cog },
];

const CARD_BACKDROPS = [
  'linear-gradient(160deg, rgba(16, 185, 129, 0.36) 0%, rgba(14, 116, 144, 0.48) 100%)',
  'linear-gradient(160deg, rgba(168, 85, 247, 0.34) 0%, rgba(30, 58, 138, 0.52) 100%)',
  'linear-gradient(160deg, rgba(245, 158, 11, 0.34) 0%, rgba(120, 53, 15, 0.52) 100%)',
  'linear-gradient(160deg, rgba(14, 165, 233, 0.34) 0%, rgba(30, 64, 175, 0.52) 100%)',
  'linear-gradient(160deg, rgba(236, 72, 153, 0.3) 0%, rgba(79, 70, 229, 0.5) 100%)',
  'linear-gradient(160deg, rgba(34, 197, 94, 0.3) 0%, rgba(15, 118, 110, 0.52) 100%)',
  'linear-gradient(160deg, rgba(59, 130, 246, 0.36) 0%, rgba(15, 23, 42, 0.6) 100%)',
];

export function WorkshopScreen({
  career,
  focusedCarId,
  glbCarStatuses,
  carErrorDismissed,
  onSelectEvent,
  onSelectDifficulty,
  onFocusCar,
  onSelectGlbCar,
  onBuyGlbCar,
  onOpenGarage,
  onOpenSettings,
  onStartStage,
  onStartFreeRoam,
  onToggleMute,
  onDismissCarErrors,
}: WorkshopScreenProps) {
  const [confirmingPurchase, setConfirmingPurchase] = useState(false);
  const [purchaseNotice, setPurchaseNotice] = useState<string | null>(null);

  useEffect(() => {
    setConfirmingPurchase(false);
    setPurchaseNotice(null);
  }, [focusedCarId]);

  const selectedMeta =
    EVENTS_META.find((e) => e.id === career.selectedEvent) ?? EVENTS_META[0];
  const focusedSpec = GLB_CAR_SPEC_BY_ID[focusedCarId] ?? GLB_CAR_SPECS[0];
  const equippedSpec =
    GLB_CAR_SPEC_BY_ID[career.selectedGlbCar] ?? GLB_CAR_SPECS[0];
  const focusedOwned = career.ownedCars.includes(focusedSpec.id);
  const focusedSelected = focusedOwned && career.selectedGlbCar === focusedSpec.id;
  const focusedShortfall = getCarShortfall(career, focusedSpec.id);
  const canAffordFocused = !focusedOwned && focusedShortfall === 0;
  const focusedStatus = glbCarStatuses.find((s) => s.id === focusedSpec.id);
  const carLoadErrors = glbCarStatuses.filter((s) => s.status === 'error');
  const activeBaseReward = getBaseRewardForDifficulty(career.botDifficulty);

  const handleConfirmPurchase = () => {
    const res = onBuyGlbCar(focusedSpec.id);
    setConfirmingPurchase(false);
    if (res.ok) {
      setPurchaseNotice(`${focusedSpec.label} unlocked & selected!`);
    } else {
      setPurchaseNotice(`Need ${res.shortfall} more Coins.`);
    }
  };

  return (
    <div className="fixed inset-0 z-10 pointer-events-none flex flex-col justify-between p-2.5 sm:p-4 md:p-5 overflow-y-auto lg:overflow-hidden">
      {/* Top Arcade Bar: Left Controls + Title, Right Coin Counter */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="pointer-events-auto flex items-center gap-2">
          <div
            className="flex items-center gap-1.5 rounded border border-sky-400/50 px-2 py-1 shadow-lg"
            style={{
              background:
                'linear-gradient(180deg, rgba(22, 55, 96, 0.92) 0%, rgba(10, 25, 48, 0.95) 100%)',
            }}
          >
            <button
              type="button"
              data-testid="btn-open-settings"
              onClick={onOpenSettings}
              aria-label="Settings"
              title="Settings, Time of Day & Career Reset"
              className="p-1.5 rounded bg-sky-950/80 hover:bg-sky-800/80 border border-sky-400/40 text-sky-100 transition-colors cursor-pointer"
            >
              <Settings className="w-4 h-4" />
            </button>
            <button
              type="button"
              data-testid="btn-open-garage"
              onClick={() => onOpenGarage(focusedSpec.id)}
              aria-label="Garage Overview"
              title={`Full Garage (${career.ownedCars.length}/${GLB_CAR_SPECS.length} owned)`}
              className="p-1.5 rounded bg-sky-950/80 hover:bg-sky-800/80 border border-sky-400/40 text-sky-100 transition-colors cursor-pointer"
            >
              <ShoppingCart className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onToggleMute}
              aria-label={career.muted ? 'Unmute audio' : 'Mute audio'}
              title={career.muted ? 'Unmute audio' : 'Mute audio'}
              className="p-1.5 rounded bg-sky-950/80 hover:bg-sky-800/80 border border-sky-400/40 text-sky-100 transition-colors cursor-pointer"
            >
              {career.muted ? (
                <VolumeX className="w-4 h-4 text-rose-300" />
              ) : (
                <Volume2 className="w-4 h-4 text-sky-200" />
              )}
            </button>
          </div>

          <h1
            className="font-display text-3xl sm:text-4xl md:text-5xl font-extrabold italic tracking-tight text-amber-300 leading-none pl-1"
            style={{ textShadow: '0 3px 14px rgba(0, 0, 0, 0.85)' }}
          >
            DANDA RALLY
          </h1>
        </div>

        <div className="flex flex-col items-end gap-1.5">
          <div
            data-testid="workshop-coin-balance"
            className="pointer-events-auto inline-flex items-center gap-2 rounded border border-sky-400/60 px-3.5 py-1.5 text-sm font-extrabold text-amber-300 font-mono-tabular shadow-lg whitespace-nowrap"
            style={{
              background:
                'linear-gradient(180deg, rgba(19, 46, 82, 0.94) 0%, rgba(9, 23, 45, 0.96) 100%)',
            }}
          >
            <Coins className="w-4 h-4 text-amber-400 shrink-0" />
            <span>{career.coins} Coins</span>
          </div>

          {carLoadErrors.length > 0 && !carErrorDismissed && (
            <div
              role="alert"
              data-testid="car-model-error"
              className="pointer-events-auto flex items-start gap-2 rounded border border-red-500/70 px-3 py-2 text-xs text-red-100 w-72 max-w-[90vw]"
              style={{ backgroundColor: 'rgba(55, 16, 16, 0.94)' }}
            >
              <AlertCircle className="w-4 h-4 text-red-300 shrink-0 mt-0.5" />
              <div className="flex-1 min-w-0 leading-snug break-words">
                <div className="font-semibold text-red-200">
                  Fallback car active
                </div>
                <p className="mt-0.5 text-red-100/95">
                  {carLoadErrors.map((e) => e.error ?? e.fileName).join(' · ')}
                </p>
              </div>
              <button
                type="button"
                onClick={onDismissCarErrors}
                aria-label="Dismiss car model error"
                className="p-0.5 rounded hover:bg-red-800/60 text-red-200 cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Middle Showcase Row: Compact Stage Selector Left, Open 3D Car + Garage Backdrop Center, Arcade Car Stats & Play Right */}
      <div className="flex-1 flex flex-col md:flex-row md:items-center md:justify-between gap-3 my-1.5 min-h-0">
        {/* Left: Simple Locations Menu */}
        <div
          data-testid="panel-stage-left"
          className="pointer-events-auto w-full md:w-[228px] rounded border border-sky-400/50 p-2.5 text-slate-100 shadow-xl self-center md:self-auto"
          style={{
            background:
              'linear-gradient(180deg, rgba(16, 42, 74, 0.88) 0%, rgba(9, 24, 46, 0.92) 100%)',
          }}
        >
          <div className="flex items-center justify-between mb-2 px-0.5 border-b border-sky-400/25 pb-1">
            <span className="text-[11px] font-bold uppercase tracking-wider text-sky-200">
              Locations
            </span>
            <span className="text-[11px] text-sky-300/80 font-mono-tabular">
              {career.wonEvents.length}/{EVENTS_META.length} Won
            </span>
          </div>
          <div className="space-y-1.5">
            {EVENTS_META.map((ev) => {
              const unlocked = career.unlockedEvents.includes(ev.id);
              const selected = unlocked && career.selectedEvent === ev.id;
              const best = career.bestTimes[ev.id];
              const won = career.wonEvents.includes(ev.id);
              const unlockReq = getLocationUnlockRequirement(ev.id);
              return (
                <button
                  key={ev.id}
                  type="button"
                  data-testid={`btn-location-${ev.id}`}
                  disabled={!unlocked}
                  aria-pressed={selected}
                  onClick={() => onSelectEvent(ev.id)}
                  className={`w-full rounded border px-2.5 py-2 text-left transition-colors ${
                    unlocked ? 'cursor-pointer' : 'opacity-55 cursor-not-allowed'
                  } ${
                    selected
                      ? 'border-sky-300 bg-sky-500/25 text-white shadow-inner'
                      : 'border-sky-800/70 bg-slate-950/55 text-slate-300 hover:border-sky-500/60'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0 flex items-center gap-1.5">
                      {!unlocked && <Lock className="w-3 h-3 text-amber-300 shrink-0" />}
                      {won && unlocked && (
                        <Check className="w-3.5 h-3.5 text-lime-400 shrink-0" />
                      )}
                      <span className="font-display text-sm font-bold tracking-wide truncate">
                        {ev.order}. {ev.name}
                      </span>
                    </div>
                    <span className="font-mono-tabular text-[11px] text-sky-200/85 shrink-0">
                      {best !== undefined
                        ? formatRallyTime(best).slice(0, 5)
                        : unlocked
                          ? ev.lengthLabel
                          : 'Locked'}
                    </span>
                  </div>
                  {!unlocked && unlockReq && (
                    <div className="mt-1 text-[10px] font-medium text-amber-300/95 truncate">
                      {unlockReq}
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Right: Focused Car Sliders + Select/Buy + Difficulty & Base Reward + PLAY */}
        <div className="pointer-events-auto w-full md:w-[278px] flex flex-col gap-2 self-center md:self-auto">
          <div
            data-testid="panel-car-right"
            className="rounded border border-sky-400/55 p-3 text-slate-100 shadow-xl"
            style={{
              background:
                'linear-gradient(180deg, rgba(16, 46, 82, 0.9) 0%, rgba(8, 22, 44, 0.94) 100%)',
            }}
          >
            {/* Car Title & Top Speed */}
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-sky-400/25">
              <div className="min-w-0">
                <h2
                  data-testid="workshop-active-car-name"
                  className="font-display text-xl font-extrabold italic tracking-wide text-white leading-none truncate"
                >
                  {focusedSpec.label}
                </h2>
                <div className="mt-1 text-[11px] text-sky-200/80 flex items-center gap-1.5">
                  <span>{focusedSpec.performance.classLabel}</span>
                  <span>·</span>
                  <span className="font-mono-tabular font-bold text-amber-300">
                    {focusedSpec.performance.topSpeedKmh} km/h
                  </span>
                </div>
              </div>
              {!focusedOwned ? (
                <span
                  data-testid="workshop-focused-locked-badge"
                  className="inline-flex items-center gap-1 rounded border border-amber-400/70 bg-amber-500/20 px-2 py-0.5 text-[10px] font-bold uppercase text-amber-200 shrink-0"
                >
                  <Lock className="w-3 h-3" />
                  Locked
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded border border-lime-400/60 bg-lime-500/15 px-2 py-0.5 text-[10px] font-bold uppercase text-lime-300 shrink-0">
                  <Check className="w-3 h-3" />
                  {focusedSelected ? 'Active' : 'Owned'}
                </span>
              )}
            </div>

            {focusedStatus?.status === 'error' && (
              <div className="mt-1.5 text-[11px] font-medium text-red-300">
                Fallback car active
              </div>
            )}

            {/* 4 Arcade Slider Stat Bars matching Reference */}
            <div className="mt-2.5 space-y-2">
              {STAT_SLIDERS.map(({ key, label, Icon }) => {
                const value = focusedSpec.performance[key];
                return (
                  <div key={key} className="flex items-center gap-2.5">
                    <div className="w-7 h-7 rounded bg-sky-950/85 border border-sky-400/35 flex items-center justify-center shrink-0">
                      <Icon className="w-4 h-4 text-sky-200" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between text-[10px] font-bold tracking-wider text-sky-100 leading-none mb-1">
                        <span>{label}</span>
                        <span className="font-mono-tabular text-sky-200">{value}</span>
                      </div>
                      <div className="relative h-2 rounded-full bg-slate-900/90 border border-sky-900/80">
                        <div
                          className="h-full rounded-full transition-all duration-200"
                          style={{
                            width: `${value}%`,
                            background:
                              'linear-gradient(90deg, #38bdf8 0%, #a5f3fc 100%)',
                          }}
                        />
                        <span
                          aria-hidden="true"
                          className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3 h-3 rounded-full bg-white border-2 border-sky-400 shadow"
                          style={{ left: `${value}%` }}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Inline SELECT / BUY Controls directly in Front Menu */}
            <div className="mt-3 pt-2.5 border-t border-sky-400/25">
              {purchaseNotice && (
                <div
                  data-testid="workshop-purchase-notice"
                  className="mb-2 rounded border border-lime-400/50 bg-lime-950/50 px-2.5 py-1 text-[11px] font-semibold text-lime-200 text-center"
                >
                  {purchaseNotice}
                </div>
              )}

              {focusedOwned ? (
                <button
                  type="button"
                  data-testid="workshop-btn-select-focused"
                  disabled={focusedSelected}
                  onClick={() => onSelectGlbCar(focusedSpec.id)}
                  className={`w-full inline-flex items-center justify-center gap-1.5 rounded border py-1.5 text-xs font-extrabold uppercase tracking-wider transition-colors ${
                    focusedSelected
                      ? 'border-sky-400/80 bg-sky-500/25 text-sky-100 cursor-default'
                      : 'border-sky-300 bg-sky-500 hover:bg-sky-400 text-slate-950 cursor-pointer'
                  }`}
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>{focusedSelected ? 'Selected' : 'Select Car'}</span>
                </button>
              ) : confirmingPurchase ? (
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    data-testid="workshop-btn-confirm-buy"
                    onClick={handleConfirmPurchase}
                    className="rounded bg-lime-400 hover:bg-lime-300 text-slate-950 font-extrabold text-xs py-1.5 cursor-pointer"
                  >
                    Buy · {focusedSpec.price} C
                  </button>
                  <button
                    type="button"
                    data-testid="workshop-btn-cancel-buy"
                    onClick={() => setConfirmingPurchase(false)}
                    className="rounded border border-sky-600 bg-slate-900 hover:bg-slate-800 text-slate-200 font-semibold text-xs py-1.5 cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  data-testid="workshop-btn-buy-focused"
                  disabled={!canAffordFocused}
                  onClick={() => {
                    if (canAffordFocused) setConfirmingPurchase(true);
                  }}
                  className={`w-full inline-flex items-center justify-center gap-1.5 rounded border py-1.5 px-2.5 text-xs font-extrabold uppercase tracking-wider transition-colors ${
                    canAffordFocused
                      ? 'border-lime-300 bg-lime-400 hover:bg-lime-300 text-slate-950 cursor-pointer'
                      : 'border-amber-500/50 bg-slate-900/90 text-amber-300/90 cursor-not-allowed'
                  }`}
                >
                  {canAffordFocused ? (
                    <>
                      <ShoppingCart className="w-3.5 h-3.5 shrink-0" />
                      <span>BUY · {focusedSpec.price} Coins</span>
                    </>
                  ) : (
                    <>
                      <Lock className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        BUY {focusedSpec.price} C (Need {focusedShortfall} more)
                      </span>
                    </>
                  )}
                </button>
              )}
            </div>

            {/* Difficulty & Base Reward Readout before race starts */}
            <div className="mt-2.5 pt-2.5 border-t border-sky-400/25">
              <div className="flex items-center justify-between mb-1.5 text-[10px]">
                <span className="font-bold uppercase tracking-wider text-sky-200">
                  Difficulty
                </span>
                <span
                  data-testid="workshop-base-reward"
                  className="font-mono-tabular font-bold text-amber-300"
                >
                  Base: {activeBaseReward} Coins
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1" role="group" aria-label="Bot difficulty">
                {(['easy', 'medium', 'hard'] as BotDifficulty[]).map((diffId) => {
                  const active = career.botDifficulty === diffId;
                  const baseCoins = getBaseRewardForDifficulty(diffId);
                  const label =
                    diffId === 'easy' ? 'Easy' : diffId === 'medium' ? 'Med' : 'Hard';
                  return (
                    <button
                      key={diffId}
                      type="button"
                      data-testid={`btn-difficulty-${diffId}`}
                      aria-pressed={active}
                      onClick={() => onSelectDifficulty(diffId)}
                      className={`rounded border py-1 px-1 text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                        active
                          ? diffId === 'hard'
                            ? 'border-rose-400 bg-rose-500/30 text-rose-100'
                            : 'border-sky-300 bg-sky-500/30 text-white'
                          : 'border-sky-900/80 bg-slate-950/60 text-slate-300 hover:border-sky-500/60'
                      }`}
                    >
                      {label} · {baseCoins}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Lime-Green Arcade PLAY CTA matching Reference */}
          <button
            type="button"
            data-start="true"
            onClick={() => onStartStage(career.selectedEvent)}
            className="w-full inline-flex items-center justify-center gap-2 rounded border-2 border-lime-200/80 text-slate-950 font-display text-2xl font-extrabold italic tracking-wide px-4 py-2 shadow-lg transition-transform hover:brightness-105 active:scale-[0.99] cursor-pointer"
            style={{
              background: 'linear-gradient(180deg, #bef264 0%, #65a30d 100%)',
            }}
          >
            <span>PLAY</span>
            <Play className="w-5 h-5 fill-current shrink-0" />
          </button>

          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              data-testid="btn-free-roam"
              onClick={() => onStartFreeRoam(career.selectedEvent)}
              className="flex-1 inline-flex items-center justify-center gap-1.5 rounded border border-sky-400/45 bg-slate-950/80 hover:bg-sky-950/80 text-sky-100 font-semibold text-xs px-3 py-1.5 transition-colors cursor-pointer"
            >
              <Compass className="w-3.5 h-3.5 text-amber-300 shrink-0" />
              <span>Free Roam · {selectedMeta.name}</span>
            </button>
          </div>

          {!focusedOwned && (
            <div className="text-center text-[10px] font-medium text-amber-200/90 bg-slate-950/75 rounded px-2 py-0.5 border border-amber-400/30">
              Previewing locked car · Race uses {equippedSpec.label}
            </div>
          )}
        </div>
      </div>

      {/* Bottom Car Card Strip with Real Car Thumbnails & Lock Icons */}
      <div className="flex flex-col gap-1">
        <div
          className="pointer-events-auto max-w-6xl w-full mx-auto rounded border border-sky-400/50 p-1.5 shadow-2xl overflow-x-hidden"
          style={{
            background:
              'linear-gradient(180deg, rgba(14, 34, 62, 0.9) 0%, rgba(7, 17, 34, 0.94) 100%)',
          }}
        >
          <div
            className="flex lg:grid lg:grid-cols-7 gap-1.5 overflow-x-auto pb-0.5 lg:pb-0"
            role="group"
            aria-label="Player car selection"
          >
            {GLB_CAR_SPECS.map((spec, idx) => {
              const st = glbCarStatuses.find((s) => s.id === spec.id);
              const owned = career.ownedCars.includes(spec.id);
              const focused = focusedSpec.id === spec.id;
              const equipped = owned && career.selectedGlbCar === spec.id;
              const affordable = !owned && career.coins >= spec.price;
              const isErr = st?.status === 'error';

              return (
                <button
                  key={spec.id}
                  type="button"
                  data-testid={`btn-select-${spec.id}`}
                  aria-pressed={focused}
                  title={
                    owned
                      ? `${spec.label} (${spec.performance.topSpeedKmh} km/h)`
                      : `${spec.label} · ${spec.price} Coins`
                  }
                  onClick={() => {
                    onFocusCar(spec.id);
                    if (owned) {
                      onSelectGlbCar(spec.id);
                    }
                  }}
                  className={`relative min-w-[120px] lg:min-w-0 shrink-0 lg:shrink text-left rounded border transition-all cursor-pointer overflow-hidden ${
                    focused
                      ? isErr
                        ? 'border-red-400 ring-2 ring-red-400/70'
                        : 'border-sky-300 ring-2 ring-sky-300/80'
                      : equipped
                        ? 'border-lime-400/80'
                        : affordable
                          ? 'border-emerald-400/70 hover:border-emerald-300'
                          : 'border-sky-800/80 hover:border-sky-400/70'
                  }`}
                  style={{ background: CARD_BACKDROPS[idx % CARD_BACKDROPS.length] }}
                >
                  {/* Car Image */}
                  <div className="relative h-14 flex items-center justify-center px-1.5 pt-1">
                    <img
                      src={spec.thumbnailUrl}
                      alt={spec.label}
                      className={`h-full w-full object-contain drop-shadow-[0_4px_6px_rgba(0,0,0,0.75)] ${
                        !owned ? 'opacity-85' : ''
                      }`}
                    />
                    {!owned ? (
                      <span
                        data-testid={`workshop-lock-${spec.id}`}
                        aria-label="Locked"
                        className="absolute top-1 right-1 inline-flex items-center justify-center rounded bg-slate-950/90 border border-amber-400/75 p-0.5 text-amber-300 shadow"
                      >
                        <Lock className="w-3 h-3" />
                      </span>
                    ) : (
                      equipped && (
                        <span className="absolute top-1 right-1 inline-flex items-center justify-center rounded bg-lime-400 px-1 py-0.5 text-[9px] font-extrabold uppercase text-slate-950 shadow">
                          <Check className="w-2.5 h-2.5" />
                        </span>
                      )
                    )}
                  </div>

                  {/* Bottom Name & Price / Speed Bar */}
                  <div className="bg-slate-950/90 px-2 py-1 border-t border-white/10">
                    <div className="font-display text-xs font-extrabold italic tracking-wide text-white truncate leading-tight">
                      {spec.label}
                    </div>
                    <div className="flex items-center justify-between gap-1 text-[10px] leading-tight mt-0.5">
                      <span className="font-mono-tabular font-semibold text-sky-300">
                        {spec.performance.topSpeedKmh} km/h
                      </span>
                      {owned ? (
                        <span
                          className={`font-bold ${
                            equipped ? 'text-lime-400' : 'text-emerald-300'
                          }`}
                        >
                          {equipped ? 'Active' : 'Owned'}
                        </span>
                      ) : (
                        <span
                          className={`font-mono-tabular font-bold ${
                            affordable ? 'text-lime-300' : 'text-amber-300'
                          }`}
                        >
                          {spec.price} C
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div
          className="text-center text-[11px] text-slate-200/90 tracking-wide"
          style={{ textShadow: '0 1px 6px rgba(0,0,0,0.9)' }}
        >
          WASD / Arrows Drive · Space Drift · Shift Nitro · R Recover · Esc Pause
        </div>
      </div>
    </div>
  );
}
