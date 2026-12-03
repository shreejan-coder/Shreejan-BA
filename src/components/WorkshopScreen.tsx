import { useRef, type ChangeEvent } from 'react';
import {
  AlertCircle,
  Check,
  Compass,
  Lock,
  Play,
  RotateCcw,
  RotateCw,
  Upload,
  Volume2,
  VolumeX,
  Wrench,
  X,
} from 'lucide-react';
import {
  CAR_COLOR_OPTIONS,
  CAR_MODEL_OPTIONS,
  EVENTS_META,
  formatRallyTime,
  UPGRADE_OPTIONS,
} from '../game/career';
import {
  clampCustomScale,
  clampCustomYOffset,
  rotateQuarterTurns,
} from '../game/customCarTransform';
import { DIFFICULTY_PROFILES } from '../game/raceAi';
import type {
  BotDifficulty,
  CarColorId,
  CareerState,
  CarModelId,
  CustomCarAdjustments,
  CustomCarMetadata,
  EventId,
  UpgradeId,
} from '../game/types';

interface WorkshopScreenProps {
  career: CareerState;
  customCarMeta: CustomCarMetadata | null;
  previewFileName: string | null;
  previewAdjustments: CustomCarAdjustments;
  hasPendingPreview: boolean;
  isImportingCar: boolean;
  importError: string | null;
  onSelectEvent: (eventId: EventId) => void;
  onSelectUpgrade: (upgrade: UpgradeId | null) => void;
  onSelectDifficulty: (difficulty: BotDifficulty) => void;
  onSelectCarModel: (model: CarModelId) => void;
  onSelectColor: (color: CarColorId) => void;
  onStartStage: (eventId: EventId) => void;
  onStartFreeRoam: (eventId: EventId) => void;
  onToggleMute: () => void;
  onChangeVolume: (vol: number) => void;
  onImportCarFile: (file: File) => void;
  onUpdateCustomAdjustments: (adj: CustomCarAdjustments) => void;
  onUseCustomCar: () => void;
  onResetStockCar: () => void;
  onDismissImportError: () => void;
}

const MAP_MARKERS: {
  id: EventId;
  leftPct: number;
  topPct: number;
  accent: string;
  label: string;
}[] = [
  {
    id: 'ridge_road',
    leftPct: 13,
    topPct: 78,
    accent: '#e59a24',
    label: '01',
  },
  {
    id: 'after_the_rain',
    leftPct: 68,
    topPct: 35,
    accent: '#0e9488',
    label: '02',
  },
  {
    id: 'wind_valley',
    leftPct: 10,
    topPct: 35,
    accent: '#dc2626',
    label: '03',
  },
];

export function WorkshopScreen({
  career,
  customCarMeta,
  previewFileName,
  previewAdjustments,
  hasPendingPreview,
  isImportingCar,
  importError,
  onSelectEvent,
  onSelectUpgrade,
  onSelectDifficulty,
  onSelectCarModel,
  onSelectColor,
  onStartStage,
  onStartFreeRoam,
  onToggleMute,
  onChangeVolume,
  onImportCarFile,
  onUpdateCustomAdjustments,
  onUseCustomCar,
  onResetStockCar,
  onDismissImportError,
}: WorkshopScreenProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const selectedMeta =
    EVENTS_META.find((e) => e.id === career.selectedEvent) ?? EVENTS_META[0];

  const activeFileName =
    previewFileName ?? (customCarMeta?.active ? customCarMeta.fileName : null);
  const rotationDeg = ((previewAdjustments.rotationQuarterTurns % 4) + 4) % 4 * 90;

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) {
      onImportCarFile(file);
    }
  };

  return (
    <div className="fixed inset-0 z-10 pointer-events-none flex flex-col justify-between p-4 md:p-6">
      <input
        ref={fileInputRef}
        type="file"
        accept=".glb,model/gltf-binary"
        data-testid="input-import-car"
        aria-label="Choose .glb car model file"
        onChange={handleFileChange}
        className="hidden"
      />

      {/* Top row: Title emblem left + Import Car & Audio + Custom Car Controls right */}
      <div className="flex items-start justify-between gap-4">
        <div
          className="pointer-events-auto rounded-lg border border-stone-700/70 px-5 py-3 max-w-md"
          style={{ backgroundColor: 'rgba(18, 16, 14, 0.88)' }}
        >
          <div className="flex items-baseline gap-3">
            <h1 className="font-display text-4xl md:text-5xl font-extrabold italic tracking-tight text-amber-400 leading-none">
              DANDA RALLY
            </h1>
            <span className="text-sm font-semibold text-stone-300 whitespace-nowrap">
              ग्यारेज · Nepal Highlands
            </span>
          </div>
          <p className="mt-1.5 text-sm text-stone-300 leading-snug">
            {selectedMeta.mechanicNote}
          </p>
        </div>

        {/* Top-right stack: Import + Audio bar, Error notice, and Custom Car controls */}
        <div className="flex flex-col items-end gap-2.5">
          <div
            className="pointer-events-auto flex items-center gap-2.5 rounded-lg border border-stone-700/70 px-3.5 py-2.5"
            style={{ backgroundColor: 'rgba(18, 16, 14, 0.90)' }}
          >
            <button
              type="button"
              data-testid="btn-import-car"
              disabled={isImportingCar}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-md border border-amber-400/70 bg-amber-400/15 hover:bg-amber-400/25 text-amber-300 font-semibold text-xs px-3 py-1.5 transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              {isImportingCar ? 'Loading .glb...' : 'Import Car'}
            </button>

            <span className="h-5 w-px bg-stone-700/80" />

            <button
              type="button"
              onClick={onToggleMute}
              aria-label={career.muted ? 'Unmute audio' : 'Mute audio'}
              className="p-1.5 rounded bg-stone-800 hover:bg-stone-700 text-stone-100 transition-colors cursor-pointer"
            >
              {career.muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
            <label className="flex items-center gap-2 text-xs text-stone-300 whitespace-nowrap">
              <span>Effects</span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={career.muted ? 0 : career.effectsVolume}
                onChange={(e) => onChangeVolume(parseFloat(e.target.value))}
                aria-label="Effects volume"
                className="w-20 accent-amber-400 cursor-pointer"
              />
            </label>
          </div>

          {importError && (
            <div
              role="alert"
              data-testid="custom-car-error"
              className="pointer-events-auto flex items-start gap-2 rounded-lg border border-red-500/70 px-3.5 py-2.5 text-xs text-red-100 w-80 max-w-[90vw]"
              style={{ backgroundColor: 'rgba(55, 16, 16, 0.94)' }}
            >
              <AlertCircle className="w-4 h-4 text-red-300 shrink-0 mt-0.5" />
              <div className="flex-1 min-w-0 leading-snug break-words">
                <div className="font-semibold text-red-200">Import failed</div>
                <p className="mt-0.5 text-red-100/95">{importError}</p>
              </div>
              <button
                type="button"
                onClick={onDismissImportError}
                aria-label="Dismiss import error"
                className="p-0.5 rounded hover:bg-red-800/60 text-red-200 cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {activeFileName && (
            <div
              data-testid="custom-car-panel"
              className="pointer-events-auto rounded-lg border border-stone-700/80 p-3.5 w-80 max-w-[90vw] text-xs text-stone-200"
              style={{ backgroundColor: 'rgba(18, 16, 14, 0.92)' }}
            >
              <div className="flex items-center justify-between gap-2 mb-2">
                <div className="min-w-0">
                  <div className="font-display text-sm font-bold uppercase tracking-wider text-amber-400">
                    Custom Car (.glb)
                  </div>
                  <div className="text-[11px] text-stone-300 truncate" title={activeFileName}>
                    {activeFileName}
                  </div>
                </div>
                <span
                  data-testid="custom-car-status"
                  className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wide shrink-0 ${
                    hasPendingPreview
                      ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                      : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                  }`}
                >
                  {hasPendingPreview ? 'Preview' : 'Active'}
                </span>
              </div>

              {/* 90-degree rotation */}
              <div className="flex items-center justify-between gap-2 py-1.5 border-t border-stone-800">
                <span className="text-stone-300">
                  Rotation <span className="font-mono-tabular text-stone-100">({rotationDeg}°)</span>
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    data-testid="btn-rotate-left"
                    aria-label="Rotate car -90 degrees"
                    onClick={() =>
                      onUpdateCustomAdjustments({
                        ...previewAdjustments,
                        rotationQuarterTurns: rotateQuarterTurns(
                          previewAdjustments.rotationQuarterTurns,
                          -1
                        ),
                      })
                    }
                    className="inline-flex items-center gap-1 rounded border border-stone-700 bg-stone-800 hover:bg-stone-700 px-2 py-1 text-[11px] font-semibold text-stone-100 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    -90°
                  </button>
                  <button
                    type="button"
                    data-testid="btn-rotate-right"
                    aria-label="Rotate car +90 degrees"
                    onClick={() =>
                      onUpdateCustomAdjustments({
                        ...previewAdjustments,
                        rotationQuarterTurns: rotateQuarterTurns(
                          previewAdjustments.rotationQuarterTurns,
                          1
                        ),
                      })
                    }
                    className="inline-flex items-center gap-1 rounded border border-stone-700 bg-stone-800 hover:bg-stone-700 px-2 py-1 text-[11px] font-semibold text-stone-100 cursor-pointer"
                  >
                    <RotateCw className="w-3 h-3" />
                    +90°
                  </button>
                </div>
              </div>

              {/* Scale slider */}
              <div className="py-1.5 border-t border-stone-800">
                <div className="flex items-center justify-between mb-1">
                  <label htmlFor="custom-car-scale" className="text-stone-300">
                    Scale
                  </label>
                  <span className="font-mono-tabular text-stone-100">
                    {previewAdjustments.scale.toFixed(2)}x
                  </span>
                </div>
                <input
                  id="custom-car-scale"
                  data-testid="slider-car-scale"
                  aria-label="Custom car scale"
                  type="range"
                  min={0.25}
                  max={2.5}
                  step={0.05}
                  value={previewAdjustments.scale}
                  onChange={(e) =>
                    onUpdateCustomAdjustments({
                      ...previewAdjustments,
                      scale: clampCustomScale(parseFloat(e.target.value)),
                    })
                  }
                  className="w-full accent-amber-400 cursor-pointer"
                />
              </div>

              {/* Height (Raise / Lower) slider */}
              <div className="py-1.5 border-t border-stone-800">
                <div className="flex items-center justify-between mb-1">
                  <label htmlFor="custom-car-height" className="text-stone-300">
                    Ground Height
                  </label>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      data-testid="btn-height-down"
                      aria-label="Lower car"
                      onClick={() =>
                        onUpdateCustomAdjustments({
                          ...previewAdjustments,
                          yOffset: clampCustomYOffset(previewAdjustments.yOffset - 0.04),
                        })
                      }
                      className="px-1.5 py-0.5 rounded border border-stone-700 bg-stone-800 hover:bg-stone-700 text-stone-100 font-mono-tabular cursor-pointer"
                    >
                      -
                    </button>
                    <span className="font-mono-tabular text-stone-100 w-14 text-center">
                      {previewAdjustments.yOffset >= 0 ? '+' : ''}
                      {previewAdjustments.yOffset.toFixed(2)}m
                    </span>
                    <button
                      type="button"
                      data-testid="btn-height-up"
                      aria-label="Raise car"
                      onClick={() =>
                        onUpdateCustomAdjustments({
                          ...previewAdjustments,
                          yOffset: clampCustomYOffset(previewAdjustments.yOffset + 0.04),
                        })
                      }
                      className="px-1.5 py-0.5 rounded border border-stone-700 bg-stone-800 hover:bg-stone-700 text-stone-100 font-mono-tabular cursor-pointer"
                    >
                      +
                    </button>
                  </div>
                </div>
                <input
                  id="custom-car-height"
                  data-testid="slider-car-height"
                  aria-label="Custom car ground height"
                  type="range"
                  min={-1.2}
                  max={1.2}
                  step={0.02}
                  value={previewAdjustments.yOffset}
                  onChange={(e) =>
                    onUpdateCustomAdjustments({
                      ...previewAdjustments,
                      yOffset: clampCustomYOffset(parseFloat(e.target.value)),
                    })
                  }
                  className="w-full accent-amber-400 cursor-pointer"
                />
              </div>

              {/* Apply / Revert actions */}
              <div className="flex items-center gap-2 pt-2 border-t border-stone-800">
                <button
                  type="button"
                  data-testid="btn-use-custom-car"
                  onClick={onUseCustomCar}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-md bg-amber-400 hover:bg-amber-300 text-stone-950 font-bold text-xs px-3 py-2 transition-colors cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  Use This Car
                </button>
                <button
                  type="button"
                  data-testid="btn-reset-stock-car"
                  onClick={onResetStockCar}
                  className="rounded-md border border-stone-700 bg-stone-800 hover:bg-stone-700 text-stone-200 font-semibold text-xs px-2.5 py-2 transition-colors cursor-pointer whitespace-nowrap"
                >
                  Stock Car
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Bottom row: Left Highlands Map + Stage Selection & Upgrades | Right Driving Controls */}
      <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-4">
        <div
          className="pointer-events-auto rounded-lg border border-stone-700/70 p-4 w-full max-w-4xl"
          style={{ backgroundColor: 'rgba(18, 16, 14, 0.92)' }}
        >
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Interactive Nepal Highlands Map selector */}
            <div className="lg:col-span-5 flex flex-col">
              <div className="flex items-center justify-between mb-2">
                <span className="font-display text-sm font-bold uppercase tracking-wider text-amber-300">
                  Nepal Highlands · 6 × 4 km
                </span>
                <span className="text-[11px] text-stone-400">
                  Click marker to select
                </span>
              </div>
              <div className="relative rounded-md overflow-hidden border border-stone-700 bg-stone-900 aspect-[3/2]">
                <img
                  src="/assets/aistudio/map_4ee038ff.png"
                  alt="Danda Rally Nepal Highlands regional map"
                  className="w-full h-full object-cover block select-none"
                  draggable={false}
                />
                {MAP_MARKERS.map((m) => {
                  const unlocked = career.unlockedEvents.includes(m.id);
                  const selected = career.selectedEvent === m.id;
                  const evMeta = EVENTS_META.find((e) => e.id === m.id)!;
                  const best = career.bestTimes[m.id];
                  return (
                    <button
                      key={m.id}
                      type="button"
                      data-testid={`map-marker-${m.id}`}
                      disabled={!unlocked}
                      onClick={() => onSelectEvent(m.id)}
                      title={`${evMeta.name} — ${evMeta.region}${best ? ` · Best ${formatRallyTime(best)}` : ''}`}
                      style={{
                        left: `${m.leftPct}%`,
                        top: `${m.topPct}%`,
                        borderColor: selected ? '#ffffff' : m.accent,
                        backgroundColor: unlocked ? m.accent : '#57534e',
                      }}
                      className={`absolute -translate-x-1/2 -translate-y-1/2 w-7 h-7 rounded-full border-2 flex items-center justify-center text-[11px] font-extrabold text-stone-950 shadow-md transition-transform cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
                        selected ? 'scale-125 ring-2 ring-amber-300' : 'hover:scale-110'
                      }`}
                    >
                      {unlocked ? m.label : <Lock className="w-3 h-3 text-stone-100" />}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Stage Cards + Workshop Setup + Start CTAs */}
            <div className="lg:col-span-7 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between gap-4 mb-2">
                  <h2 className="font-display text-lg font-bold tracking-wide text-stone-100 uppercase">
                    Select Hill Stage
                  </h2>
                  <span className="text-xs text-stone-400 tabular-nums">
                    {career.completedEvents.length} / {EVENTS_META.length} Completed
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 mb-3">
                  {EVENTS_META.map((ev) => {
                    const unlocked = career.unlockedEvents.includes(ev.id);
                    const selected = career.selectedEvent === ev.id;
                    const best = career.bestTimes[ev.id];
                    const marker = MAP_MARKERS.find((m) => m.id === ev.id)!;
                    return (
                      <button
                        key={ev.id}
                        type="button"
                        disabled={!unlocked}
                        onClick={() => onSelectEvent(ev.id)}
                        className={`text-left rounded-md border px-2.5 py-2 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                          selected
                            ? 'border-amber-400 bg-amber-500/15 text-stone-100'
                            : 'border-stone-700/80 bg-stone-900/80 text-stone-300 hover:border-stone-500'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="inline-flex items-center gap-1.5 font-display text-sm font-bold tracking-wide truncate">
                            <span
                              className="w-2.5 h-2.5 rounded-sm shrink-0"
                              style={{ backgroundColor: marker.accent }}
                            />
                            {ev.order}. {ev.name}
                          </span>
                          {!unlocked && <Lock className="w-3.5 h-3.5 text-stone-400 shrink-0" />}
                        </div>
                        <div className="mt-1 text-[11px] text-stone-400 truncate">
                          {ev.surfaceSummary}
                        </div>
                        <div className="mt-1 flex items-center justify-between text-[11px] font-mono-tabular">
                          <span className="text-amber-300/90">
                            Target {formatRallyTime(ev.targetTimeSec).slice(0, 5)}
                          </span>
                          <span className="text-stone-300">
                            {best !== undefined
                              ? formatRallyTime(best)
                              : unlocked
                                ? 'No time'
                                : 'Locked'}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Workshop Upgrades */}
                <div className="border-t border-stone-800 pt-2.5 mb-3">
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-200 uppercase tracking-wide">
                      <Wrench className="w-3.5 h-3.5 text-amber-400" />
                      Workshop Setup
                    </span>
                    <span className="text-[11px] text-stone-400">
                      {career.unlockedUpgrades.length > 0
                        ? 'Select part to fit'
                        : 'Beat any target time to earn workshop parts'}
                    </span>
                  </div>

                  {career.unlockedUpgrades.length > 0 ? (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <button
                        type="button"
                        onClick={() => onSelectUpgrade(null)}
                        className={`text-left rounded border px-2 py-1.5 text-[11px] transition-colors cursor-pointer ${
                          career.selectedUpgrade === null
                            ? 'border-amber-400 bg-amber-500/15 text-stone-100'
                            : 'border-stone-700 bg-stone-900/70 text-stone-300 hover:border-stone-500'
                        }`}
                      >
                        <div className="font-semibold">Stock Spec</div>
                        <div className="text-stone-400 truncate">Street tires & gears</div>
                      </button>
                      {UPGRADE_OPTIONS.map((up) => {
                        const active = career.selectedUpgrade === up.id;
                        return (
                          <button
                            key={up.id}
                            type="button"
                            onClick={() => onSelectUpgrade(up.id)}
                            className={`text-left rounded border px-2 py-1.5 text-[11px] transition-colors cursor-pointer ${
                              active
                                ? 'border-amber-400 bg-amber-500/15 text-stone-100'
                                : 'border-stone-700 bg-stone-900/70 text-stone-300 hover:border-stone-500'
                            }`}
                          >
                            <div className="font-semibold truncate">{up.name}</div>
                            <div className="text-stone-400 truncate">
                              {up.oneLineDescription}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="text-xs text-stone-400">
                      Fitted: <span className="text-stone-200 font-medium">Stock Workshop Spec</span> · {selectedMeta.signatureCornerNote}
                    </div>
                  )}

                  {/* Car Model Selector (6 Models) */}
                  <div className="mt-2.5">
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="text-[11px] font-semibold text-stone-300 uppercase tracking-wide">
                        Car Model
                      </span>
                      <span className="text-[11px] text-stone-400">
                        {CAR_MODEL_OPTIONS.find((m) => m.id === career.selectedCarModel)?.tagline}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5" role="group" aria-label="Car model">
                      {CAR_MODEL_OPTIONS.map((mod) => {
                        const active = career.selectedCarModel === mod.id;
                        return (
                          <button
                            key={mod.id}
                            type="button"
                            data-testid={`btn-model-${mod.id}`}
                            aria-pressed={active}
                            title={`${mod.name} — ${mod.tagline}`}
                            onClick={() => onSelectCarModel(mod.id)}
                            className={`rounded border px-1.5 py-1 text-[11px] font-semibold truncate cursor-pointer ${
                              active
                                ? 'border-amber-400 bg-amber-400/20 text-amber-200'
                                : 'border-stone-700 bg-stone-900/75 text-stone-300 hover:border-stone-500'
                            }`}
                          >
                            {mod.name}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Car Paint Color Selector */}
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-stone-300 uppercase tracking-wide">
                      Car Color
                    </span>
                    <div className="flex items-center gap-1.5" role="group" aria-label="Car paint color">
                      {CAR_COLOR_OPTIONS.map((opt) => {
                        const active = career.selectedColor === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            data-testid={`btn-color-${opt.id}`}
                            aria-label={`${opt.name} car color`}
                            aria-pressed={active}
                            title={opt.name}
                            onClick={() => onSelectColor(opt.id)}
                            className={`w-6 h-6 rounded border-2 transition-transform cursor-pointer flex items-center justify-center ${
                              active
                                ? 'border-amber-300 scale-110 ring-1 ring-amber-300'
                                : 'border-stone-600 hover:border-stone-300'
                            }`}
                            style={{ backgroundColor: opt.swatchCss }}
                          >
                            {active && (
                              <span
                                className="w-1.5 h-1.5 rounded-full"
                                style={{
                                  backgroundColor:
                                    opt.id === 'glacier' || opt.id === 'saffron'
                                      ? '#1c1917'
                                      : '#fafaf9',
                                }}
                              />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Bot Race Difficulty (6 Rivals · Identical Car) */}
                <div className="border-t border-stone-800 pt-2.5 mb-2.5">
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <span className="text-xs font-semibold text-stone-200 uppercase tracking-wide">
                      Bot Rivals (6 Cars)
                    </span>
                    <span className="text-[11px] text-stone-400">
                      {DIFFICULTY_PROFILES[career.botDifficulty].subtitle} · Same car as yours
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2" role="group" aria-label="Bot difficulty">
                    {(['easy', 'medium', 'hard'] as BotDifficulty[]).map((diffId) => {
                      const prof = DIFFICULTY_PROFILES[diffId];
                      const active = career.botDifficulty === diffId;
                      return (
                        <button
                          key={diffId}
                          type="button"
                          data-testid={`btn-difficulty-${diffId}`}
                          aria-pressed={active}
                          onClick={() => onSelectDifficulty(diffId)}
                          className={`rounded border px-2.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                            active
                              ? 'border-amber-400 bg-amber-400/20 text-amber-200'
                              : 'border-stone-700 bg-stone-900/70 text-stone-300 hover:border-stone-500'
                          }`}
                        >
                          {prof.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Start Actions */}
              <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
                <div className="text-xs text-stone-300">
                  <span className="font-semibold text-stone-100">{selectedMeta.name}</span> ·{' '}
                  <span>{selectedMeta.lengthLabel}</span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    data-testid="btn-free-roam"
                    onClick={() => onStartFreeRoam(career.selectedEvent)}
                    className="inline-flex items-center gap-1.5 rounded-md border border-stone-600 bg-stone-800 hover:bg-stone-700 text-stone-100 font-semibold text-sm px-3.5 py-2.5 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Compass className="w-4 h-4 text-amber-300" />
                    Free Roam
                  </button>
                  <button
                    type="button"
                    data-start="true"
                    onClick={() => onStartStage(career.selectedEvent)}
                    className="inline-flex items-center gap-2 rounded-md bg-amber-400 hover:bg-amber-300 active:bg-amber-500 text-stone-950 font-display text-xl font-extrabold tracking-wide px-5 py-2 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    Drive {selectedMeta.name}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Driving controls reference card */}
        <div
          className="pointer-events-auto rounded-lg border border-stone-700/70 px-4 py-3 text-xs text-stone-200 xl:w-64 shrink-0"
          style={{ backgroundColor: 'rgba(18, 16, 14, 0.90)' }}
        >
          <div className="font-display text-sm font-bold uppercase tracking-wider text-amber-400 mb-2">
            Driving Controls
          </div>
          <dl className="space-y-1.5">
            <div className="flex justify-between gap-3">
              <dt className="text-stone-400">Accelerate</dt>
              <dd className="font-mono-tabular font-semibold text-stone-100">W / Up</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-stone-400">Brake / Reverse</dt>
              <dd className="font-mono-tabular font-semibold text-stone-100">S / Down</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-stone-400">Steer</dt>
              <dd className="font-mono-tabular font-semibold text-stone-100">A D / Arrows</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-stone-400">Handbrake</dt>
              <dd className="font-mono-tabular font-semibold text-stone-100">Space</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-stone-400">Nitro Boost</dt>
              <dd className="font-mono-tabular font-semibold text-cyan-300">Shift / B</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-stone-400">Recover to Road</dt>
              <dd className="font-mono-tabular font-semibold text-stone-100">R</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-stone-400">Perf / Pause</dt>
              <dd className="font-mono-tabular font-semibold text-stone-100">F3 / Esc</dd>
            </div>
          </dl>
        </div>
      </div>
    </div>
  );
}
