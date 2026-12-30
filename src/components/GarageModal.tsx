import { useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  Coins,
  Gauge,
  Lock,
  ShoppingCart,
  X,
} from 'lucide-react';
import { CAR_COLOR_OPTIONS, getCarShortfall } from '../game/career';
import { GLB_CAR_SPEC_BY_ID, GLB_CAR_SPECS } from '../game/glbCarCatalog';
import type { CarColorId, CareerState, GlbCarId, GlbCarLoadInfo } from '../game/types';

interface GarageModalProps {
  career: CareerState;
  initialFocusCarId?: GlbCarId | null;
  glbCarStatuses: GlbCarLoadInfo[];
  onPreviewCar: (carId: GlbCarId | null) => void;
  onSelectOwnedCar: (carId: GlbCarId) => void;
  onSelectColor: (colorId: CarColorId) => void;
  onBuyCar: (
    carId: GlbCarId
  ) =>
    | { ok: boolean; shortfall: number; message?: string }
    | Promise<{ ok: boolean; shortfall: number; message?: string }>;
  onClose: () => void;
  hideColorCustomization?: boolean;
}

const STAT_METRICS: {
  key: 'speedRating' | 'accelRating' | 'handlingRating' | 'offRoadRating';
  label: string;
}[] = [
  { key: 'speedRating', label: 'Speed' },
  { key: 'accelRating', label: 'Accel' },
  { key: 'handlingRating', label: 'Handling' },
  { key: 'offRoadRating', label: 'Off-Road' },
];

export function GarageModal({
  career,
  initialFocusCarId,
  glbCarStatuses,
  onPreviewCar,
  onSelectOwnedCar,
  onSelectColor,
  onBuyCar,
  onClose,
  hideColorCustomization = false,
}: GarageModalProps) {
  const [focusedCarId, setFocusedCarId] = useState<GlbCarId>(
    initialFocusCarId ?? career.selectedGlbCar
  );
  const [confirmingPurchase, setConfirmingPurchase] = useState(false);
  const [buying, setBuying] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  useEffect(() => {
    onPreviewCar(focusedCarId);
    return () => {
      onPreviewCar(null);
    };
  }, [focusedCarId, onPreviewCar]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        e.preventDefault();
        if (confirmingPurchase) {
          setConfirmingPurchase(false);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [confirmingPurchase, onClose]);

  const focusedSpec = GLB_CAR_SPEC_BY_ID[focusedCarId] ?? GLB_CAR_SPECS[0];
  const isOwned = career.ownedCars.includes(focusedSpec.id);
  const isSelected = career.selectedGlbCar === focusedSpec.id;
  const shortfall = getCarShortfall(career, focusedSpec.id);
  const canAfford = shortfall === 0;
  const loadInfo = glbCarStatuses.find((s) => s.id === focusedSpec.id);

  const handleInspectCar = (carId: GlbCarId) => {
    setFocusedCarId(carId);
    setConfirmingPurchase(false);
    setFeedbackMsg(null);
  };

  const handleConfirmPurchase = async () => {
    if (buying) return;
    setBuying(true);
    setFeedbackMsg(null);
    try {
      const res = await onBuyCar(focusedSpec.id);
      setConfirmingPurchase(false);
      if (res.ok) {
        setFeedbackMsg(
          res.message ?? `${focusedSpec.label} purchased and selected!`
        );
      } else {
        setFeedbackMsg(
          res.message ??
            `Need ${res.shortfall} more Coins to unlock ${focusedSpec.label}.`
        );
      }
    } finally {
      setBuying(false);
    }
  };

  const handleSelectClick = () => {
    if (!isOwned) return;
    onSelectOwnedCar(focusedSpec.id);
    setFeedbackMsg(`${focusedSpec.label} selected for racing.`);
  };

  return (
    <div
      className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-2 sm:p-4 md:p-6 safe-pt safe-pb safe-px overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-label="Garage"
      data-testid="garage-modal"
    >
      {/* Top Bar: Garage Header + Coin Balance + Close */}
      <div
        className="pointer-events-auto flex flex-wrap items-center justify-between gap-2 rounded-lg border border-zinc-700/90 px-3 py-2 sm:px-4 sm:py-2.5 shrink-0"
        style={{ backgroundColor: 'rgba(16, 18, 24, 0.94)' }}
      >
        <div className="flex items-center gap-2 sm:gap-3">
          <h2 className="font-display text-lg sm:text-2xl md:text-3xl font-extrabold italic tracking-wide text-amber-400 leading-none">
            GARAGE
          </h2>
          <span className="rounded border border-stone-700 bg-stone-900 px-1.5 sm:px-2 py-0.5 text-[10px] sm:text-xs font-semibold text-stone-300 tabular-nums">
            {career.ownedCars.length} / {GLB_CAR_SPECS.length} Owned
          </span>
        </div>

        <div className="flex items-center gap-2 sm:gap-3">
          <div
            data-testid="garage-coin-balance"
            className="inline-flex items-center gap-1.5 rounded-md border border-amber-400/60 bg-amber-400/15 px-2.5 py-1 sm:px-3 sm:py-1.5 text-xs sm:text-sm font-bold text-amber-300 font-mono-tabular"
          >
            <Coins className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-amber-400 shrink-0" />
            <span>{career.coins} Coins</span>
          </div>
          <button
            type="button"
            data-testid="garage-btn-close"
            onClick={onClose}
            className="min-h-[36px] sm:min-h-[42px] inline-flex items-center gap-1 rounded-md border border-stone-600 bg-stone-800 hover:bg-stone-700 text-stone-100 text-xs font-semibold px-2.5 sm:px-3 py-1 cursor-pointer"
          >
            <X className="w-4 h-4" />
            <span>Back</span>
          </button>
        </div>
      </div>

      {/* Main Split Layout: Car Catalog List (Left) | Open 3D Car Showcase Center | Focused Car Details & Purchase (Right) */}
      <div className="flex-1 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 sm:gap-3 my-2 min-h-0 overflow-y-auto sm:overflow-hidden">
        {/* Left List: All 7 Cars */}
        <div
          className="pointer-events-auto w-full sm:w-[205px] md:w-[252px] lg:w-[310px] rounded-lg border border-zinc-700/90 p-2 sm:p-3 text-zinc-100 max-h-[38dvh] sm:max-h-full overflow-y-auto shrink-0"
          style={{ backgroundColor: 'rgba(16, 18, 24, 0.92)' }}
        >
          <div className="text-[10px] sm:text-[11px] font-semibold uppercase tracking-wider text-stone-400 mb-1.5 px-1">
            All Rally Vehicles
          </div>
          <div className="space-y-1 sm:space-y-1.5">
            {GLB_CAR_SPECS.map((spec) => {
              const owned = career.ownedCars.includes(spec.id);
              const equipped = career.selectedGlbCar === spec.id;
              const focused = focusedCarId === spec.id;
              const affordable = career.coins >= spec.price;
              const st = glbCarStatuses.find((s) => s.id === spec.id);
              const isErr = st?.status === 'error';

              return (
                <button
                  key={spec.id}
                  type="button"
                  data-start={equipped ? 'true' : undefined}
                  data-testid={`garage-car-${spec.id}`}
                  aria-pressed={focused}
                  onClick={() => handleInspectCar(spec.id)}
                  className={`w-full rounded-md border px-2 py-1.5 sm:px-3 sm:py-2 text-left transition-colors cursor-pointer ${
                    focused
                      ? 'border-amber-400 bg-amber-400/15 text-stone-50'
                      : 'border-stone-800 bg-stone-900/80 text-stone-200 hover:border-stone-600'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <div className="flex items-center gap-1.5 min-w-0">
                      {!owned && (
                        <span
                          aria-hidden="true"
                          className="inline-flex items-center justify-center rounded border border-amber-400/50 bg-stone-800 p-0.5 text-amber-300 shrink-0"
                        >
                          <Lock className="w-2.5 h-2.5 sm:w-3 sm:h-3" />
                        </span>
                      )}
                      {equipped && <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />}
                      <span className="font-display text-sm sm:text-base font-bold tracking-wide truncate">
                        {spec.label}
                      </span>
                    </div>
                    <span className="font-mono-tabular text-[11px] sm:text-xs font-bold text-amber-300 shrink-0">
                      {spec.performance.topSpeedKmh} km/h
                    </span>
                  </div>
                  <div className="mt-0.5 flex items-center justify-between gap-2 text-[10px] sm:text-[11px]">
                    <span className="text-stone-400 truncate">
                      {spec.performance.classLabel}
                      {isErr ? ' · Fallback' : ''}
                    </span>
                    {equipped ? (
                      <span className="font-semibold text-emerald-400">Selected</span>
                    ) : owned ? (
                      <span className="font-semibold text-stone-300">Owned</span>
                    ) : (
                      <span
                        className={`font-mono-tabular font-semibold ${
                          affordable ? 'text-amber-300' : 'text-stone-400'
                        }`}
                      >
                        {spec.price === 0 ? 'Free' : `${spec.price} Coins`}
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right Panel: Selected Car Specs & Ownership / Purchase Flow */}
        <div
          className="pointer-events-auto w-full sm:w-[224px] md:w-[272px] lg:w-[330px] rounded-lg border border-zinc-700/90 p-2.5 sm:p-4 text-zinc-100 max-h-full overflow-y-auto shrink-0"
          style={{ backgroundColor: 'rgba(16, 18, 24, 0.94)' }}
        >
          <div className="pb-2 sm:pb-3 border-b border-stone-800">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                {!isOwned && (
                  <span
                    data-testid="garage-detail-lock"
                    aria-label="Locked vehicle"
                    className="inline-flex items-center justify-center rounded border border-amber-400/60 bg-amber-400/15 p-1 text-amber-300 shrink-0"
                  >
                    <Lock className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                  </span>
                )}
                <h3
                  data-testid="garage-focused-car-name"
                  className="font-display text-lg md:text-xl lg:text-2xl font-extrabold italic tracking-wide text-stone-50 truncate"
                >
                  {focusedSpec.label}
                </h3>
              </div>
              <div className="inline-flex items-center gap-1 font-mono-tabular text-[11px] sm:text-xs lg:text-sm font-bold text-amber-400 shrink-0 whitespace-nowrap">
                <Gauge className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                {focusedSpec.performance.topSpeedKmh} km/h
              </div>
            </div>
            <div className="mt-0.5 flex items-center justify-between gap-2 text-[11px] sm:text-xs">
              <span className="text-stone-400 truncate">
                {focusedSpec.performance.classLabel}
              </span>
              <span className="font-mono-tabular text-[10px] sm:text-[11px] font-semibold shrink-0">
                {isSelected ? (
                  <span className="text-emerald-400">Equipped</span>
                ) : isOwned ? (
                  <span className="text-stone-300">Owned</span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-amber-300">
                    <Lock className="w-3 h-3" />
                    {focusedSpec.price === 0 ? 'Free' : `Locked · ${focusedSpec.price} Coins`}
                  </span>
                )}
              </span>
            </div>
          </div>

          {loadInfo?.status === 'error' && (
            <div className="mt-2 flex items-start gap-2 rounded border border-red-500/60 bg-red-950/50 px-2.5 py-1.5 text-[11px] text-red-200">
              <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-red-300" />
              <span>
                {loadInfo.fileName} failed to load. Showing fallback car without affecting ownership or Coins.
              </span>
            </div>
          )}

          {/* Performance Metrics */}
          <div className="mt-2 sm:mt-3 space-y-1.5 sm:space-y-2 pb-2 sm:pb-3 border-b border-stone-800">
            {STAT_METRICS.map((metric) => {
              const value = focusedSpec.performance[metric.key];
              return (
                <div
                  key={metric.key}
                  className="grid grid-cols-[54px_1fr_24px] sm:grid-cols-[62px_1fr_28px] items-center gap-1.5 sm:gap-2 text-[11px] sm:text-xs"
                >
                  <span className="text-stone-400 font-medium">{metric.label}</span>
                  <div className="h-1.5 sm:h-2 rounded-sm bg-stone-800 overflow-hidden">
                    <div
                      className="h-full rounded-sm transition-all duration-200"
                      style={{
                        width: `${value}%`,
                        backgroundColor:
                          value >= 90 ? '#fbbf24' : value >= 75 ? '#f59e0b' : '#a8a29e',
                      }}
                    />
                  </div>
                  <span className="text-right font-mono-tabular text-stone-200">
                    {value}
                  </span>
                </div>
              );
            })}
          </div>

          {/* Car Paint Color Picker (desktop only when mobile customization is disabled) */}
          {!hideColorCustomization && (
            <div className="mt-2 sm:mt-3 pb-2 border-b border-stone-800 flex items-center justify-between gap-2">
              <span className="text-[10px] sm:text-xs font-semibold uppercase tracking-wider text-stone-400">
                Paint
              </span>
              <div className="flex items-center gap-1.5" role="group" aria-label="Car paint color">
                {CAR_COLOR_OPTIONS.map((opt) => {
                  const active = career.selectedColor === opt.id;
                  const label = opt.id === 'crimson' ? 'Original Paint' : opt.name;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      data-testid={`garage-color-${opt.id}`}
                      aria-label={label}
                      aria-pressed={active}
                      title={label}
                      onClick={() => onSelectColor(opt.id)}
                      className={`w-5 h-5 sm:w-6 sm:h-6 rounded-full border-2 transition-transform cursor-pointer ${
                        active
                          ? 'border-amber-300 scale-110 ring-1 ring-amber-300/60'
                          : 'border-white/30 hover:border-white/80'
                      }`}
                      style={{ backgroundColor: opt.swatchCss }}
                    />
                  );
                })}
              </div>
            </div>
          )}

          {feedbackMsg && (
            <div
              data-testid="garage-feedback"
              className="mt-2 rounded border border-emerald-500/60 bg-emerald-950/40 px-2.5 py-1.5 text-[11px] font-medium text-emerald-200"
            >
              {feedbackMsg}
            </div>
          )}

          {/* Purchase / Select Actions */}
          <div className="mt-2.5 sm:mt-3">
            {isOwned ? (
              isSelected ? (
                <button
                  type="button"
                  disabled
                  data-testid="garage-btn-selected"
                  className="w-full min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-md border border-emerald-500/60 bg-emerald-500/15 text-emerald-300 font-display text-base sm:text-lg font-extrabold tracking-wide py-1.5 sm:py-2 cursor-default"
                >
                  <Check className="w-4 h-4" />
                  <span>Selected</span>
                </button>
              ) : (
                <button
                  type="button"
                  data-testid="garage-btn-select"
                  onClick={handleSelectClick}
                  className="w-full min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-md bg-amber-400 hover:bg-amber-300 text-stone-950 font-display text-base sm:text-lg font-extrabold tracking-wide py-1.5 sm:py-2 cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  <span>Select {focusedSpec.label}</span>
                </button>
              )
            ) : confirmingPurchase ? (
              <div
                data-testid="garage-buy-confirm"
                className="rounded-md border border-amber-400/70 bg-stone-900 p-2.5 space-y-2"
              >
                <div className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
                  Confirm Purchase
                </div>
                <p className="text-[11px] text-stone-200 leading-relaxed">
                  Buy <span className="font-bold text-stone-50">{focusedSpec.label}</span> for{' '}
                  <span className="font-mono-tabular font-bold text-amber-300">
                    {focusedSpec.price} Coins
                  </span>
                  ?
                </p>
                <div className="flex items-center justify-between text-[10px] font-mono-tabular text-stone-400 border-t border-stone-800 pt-1.5">
                  <span>Current: {career.coins} C</span>
                  <span>Left: {career.coins - focusedSpec.price} C</span>
                </div>
                <div className="grid grid-cols-2 gap-1.5 pt-0.5">
                  <button
                    type="button"
                    data-testid="garage-btn-confirm-buy"
                    disabled={buying}
                    onClick={() => void handleConfirmPurchase()}
                    className="min-h-[36px] rounded bg-amber-400 hover:bg-amber-300 disabled:opacity-60 text-stone-950 font-bold text-xs py-1.5 cursor-pointer"
                  >
                    {buying ? 'Saving...' : 'Confirm Buy'}
                  </button>
                  <button
                    type="button"
                    data-testid="garage-btn-cancel-buy"
                    disabled={buying}
                    onClick={() => setConfirmingPurchase(false)}
                    className="min-h-[36px] rounded border border-stone-600 bg-stone-800 hover:bg-stone-700 disabled:opacity-60 text-stone-200 font-semibold text-xs py-1.5 cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : canAfford ? (
              <button
                type="button"
                data-testid="garage-btn-buy"
                onClick={() => setConfirmingPurchase(true)}
                className="w-full min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-md bg-amber-400 hover:bg-amber-300 text-stone-950 font-display text-base sm:text-lg font-extrabold tracking-wide py-1.5 sm:py-2 cursor-pointer"
              >
                <ShoppingCart className="w-4 h-4" />
                <span>Buy · {focusedSpec.price} Coins</span>
              </button>
            ) : (
              <div className="space-y-1.5">
                <div
                  data-testid="garage-shortfall"
                  className="rounded-md border border-stone-700 bg-stone-900/90 px-2.5 py-1.5 text-[11px] text-stone-300"
                >
                  <div className="flex items-center justify-between font-mono-tabular">
                    <span>Price:</span>
                    <span className="font-bold text-stone-100">{focusedSpec.price} Coins</span>
                  </div>
                  <div className="flex items-center justify-between font-mono-tabular mt-0.5">
                    <span>Balance:</span>
                    <span className="font-bold text-amber-300">{career.coins} Coins</span>
                  </div>
                  <div className="mt-1 pt-1 border-t border-stone-800 font-semibold text-red-300">
                    Need {shortfall} more Coins
                  </div>
                </div>
                <button
                  type="button"
                  disabled
                  data-testid="garage-btn-buy-disabled"
                  className="w-full min-h-[36px] inline-flex items-center justify-center gap-1.5 rounded-md border border-stone-700 bg-stone-800/70 text-stone-400 font-display text-sm sm:text-base font-bold tracking-wide py-1.5 cursor-not-allowed"
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>Locked · {focusedSpec.price} Coins</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {!isOwned && (
        <div className="flex flex-col items-center shrink-0">
          <div
            data-testid="garage-preview-lock-badge"
            className="pointer-events-auto inline-flex items-center gap-1.5 rounded-md border border-amber-400/60 px-2.5 py-1 text-[11px] font-bold text-amber-300"
            style={{ backgroundColor: 'rgba(16, 18, 24, 0.92)' }}
          >
            <Lock className="w-3 h-3 text-amber-400 shrink-0" />
            <span>Locked · {focusedSpec.price} Coins</span>
          </div>
        </div>
      )}
    </div>
  );
}
