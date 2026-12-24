import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Cloud,
  CloudFog,
  CloudRain,
  CloudSnow,
  Clock,
  Coins,
  Gamepad2,
  Moon,
  Move,
  RotateCcw,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Sun,
  Sunrise,
  Sunset,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { EVENTS_META, TIME_OF_DAY_OPTIONS } from '../game/career';
import { GLB_CAR_SPECS } from '../game/glbCarCatalog';
import {
  getPresetSettings,
  GRAPHICS_PRESETS_META,
  probeHardwareCapabilities,
  type FpsLimitOption,
  type GraphicsPresetId,
  type GraphicsSettings,
  type QualityTier,
  type ReflectionTier,
  type ShadowQualityTier,
  type VehicleMaterialTier,
} from '../game/graphicsSettings';
import {
  cloneDefaultMobileControlsConfig,
  type MobileControlsConfig,
  type MobileInputPreference,
} from '../game/mobileControls';
import type {
  BotDifficulty,
  CameraViewId,
  CareerState,
  LocalWeatherPreview,
  TimeOfDayId,
} from '../game/types';
import { PWAInstallButton } from './PWAInstallButton';

const CAMERA_OPTIONS: { id: CameraViewId; label: string }[] = [
  { id: 'chase', label: 'Chase' },
  { id: 'bird', label: "Bird's-Eye" },
  { id: 'close', label: 'Close' },
];

const WEATHER_OPTIONS: { id: LocalWeatherPreview; label: string }[] = [
  { id: 'clear', label: 'Clear' },
  { id: 'rain', label: 'Rain' },
  { id: 'mist', label: 'Fog' },
  { id: 'snow', label: 'Snow' },
];

const FPS_OPTIONS: { value: FpsLimitOption; label: string }[] = [
  { value: 'auto', label: 'Auto' },
  { value: 30, label: '30' },
  { value: 45, label: '45' },
  { value: 60, label: '60' },
  { value: 90, label: '90' },
  { value: 120, label: '120' },
  { value: 'unlimited', label: 'Max' },
];

const SHADOW_QUALITIES: { id: ShadowQualityTier; label: string }[] = [
  { id: 'off', label: 'Off' },
  { id: 'contact', label: 'Blob' },
  { id: 'low', label: 'Low' },
  { id: 'medium', label: 'Med' },
  { id: 'high', label: 'High' },
  { id: 'ultra', label: 'Ultra' },
];

const SHADOW_RESOLUTIONS: (512 | 1024 | 2048 | 4096)[] = [512, 1024, 2048, 4096];

type SettingsTabId = 'general' | 'graphics' | 'mobile';

interface SettingsModalProps {
  career: CareerState;
  graphicsSettings: GraphicsSettings;
  mobileControlsConfig: MobileControlsConfig;
  weatherPreview: LocalWeatherPreview;
  gamepadConnected: boolean;
  initialTab?: SettingsTabId;
  onSelectDifficulty: (difficulty: BotDifficulty) => void;
  onSelectTimeOfDay: (timeOfDay: TimeOfDayId) => void;
  onSelectWeatherPreview: (weather: LocalWeatherPreview) => void;
  onSelectCameraMode: (cameraMode: CameraViewId) => void;
  onChangeGraphicsSettings: (next: GraphicsSettings) => void;
  onChangeMobileControlsConfig: (next: MobileControlsConfig) => void;
  onOpenTouchLayoutEditor: () => void;
  onToggleMute: () => void;
  onChangeVolume: (vol: number) => void;
  onResetCareer: () => void;
  onClose: () => void;
}

export function SettingsModal({
  career,
  graphicsSettings,
  mobileControlsConfig,
  weatherPreview,
  gamepadConnected,
  initialTab = 'general',
  onSelectDifficulty,
  onSelectTimeOfDay,
  onSelectWeatherPreview,
  onSelectCameraMode,
  onChangeGraphicsSettings,
  onChangeMobileControlsConfig,
  onOpenTouchLayoutEditor,
  onToggleMute,
  onChangeVolume,
  onResetCareer,
  onClose,
}: SettingsModalProps) {
  const [activeTab, setActiveTab] = useState<SettingsTabId>(initialTab);
  const [confirmReset, setConfirmReset] = useState(false);
  const [resetMessage, setResetMessage] = useState<string | null>(null);
  const [statusNote, setStatusNote] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        e.preventDefault();
        if (confirmReset) {
          setConfirmReset(false);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [confirmReset, onClose]);

  const handleConfirmReset = () => {
    onResetCareer();
    setConfirmReset(false);
    setResetMessage('Career reset to Gold Mustang, Bhaktapur unlocked, and 300 Coins.');
  };

  const patchGraphics = (partial: Partial<GraphicsSettings>) => {
    onChangeGraphicsSettings({
      ...graphicsSettings,
      ...partial,
      preset: partial.preset ?? 'custom',
    });
  };

  const handleSelectPreset = (preset: GraphicsPresetId) => {
    if (preset === 'custom') {
      onChangeGraphicsSettings({ ...graphicsSettings, preset: 'custom' });
      return;
    }
    const next = getPresetSettings(preset);
    onChangeGraphicsSettings({
      ...next,
      showPerfOverlay: graphicsSettings.showPerfOverlay,
    });
    setStatusNote(`Applied ${GRAPHICS_PRESETS_META.find((p) => p.id === preset)?.label ?? preset} preset`);
  };

  const handleAutoDetect = () => {
    const hw = probeHardwareCapabilities();
    const next = getPresetSettings(hw.recommendedPreset);
    onChangeGraphicsSettings({
      ...next,
      showPerfOverlay: graphicsSettings.showPerfOverlay,
    });
    setStatusNote(
      `Auto-detected ${hw.recommendedPreset.toUpperCase().replace('_', ' ')}${
        hw.isSoftwareGl ? ' (Software GL safe mode)' : ''
      }`
    );
  };

  const activePresetLabel =
    GRAPHICS_PRESETS_META.find((p) => p.id === graphicsSettings.preset)?.label ?? 'Custom';

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-2 sm:p-4 safe-pt safe-pb safe-px"
      style={{ backgroundColor: 'rgba(10, 12, 16, 0.8)' }}
      role="dialog"
      aria-modal="true"
      aria-label="Settings"
      data-testid="settings-modal"
    >
      <div
        className="w-full max-w-md sm:max-w-3xl rounded-lg border border-zinc-700 p-3 sm:p-4 text-zinc-100 max-h-[94dvh] flex flex-col"
        style={{ backgroundColor: 'rgba(16, 18, 24, 0.97)' }}
      >
        {/* Header + Tabs */}
        <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-stone-800 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <h2 className="font-display text-lg sm:text-2xl font-extrabold italic tracking-wide text-amber-400 shrink-0">
              SETTINGS
            </h2>
            <div
              className="flex items-center gap-1 rounded-md border border-stone-800 bg-stone-950/70 p-0.5"
              role="tablist"
              aria-label="Settings Sections"
            >
              {(
                [
                  { id: 'general', label: 'General', Icon: SlidersHorizontal },
                  { id: 'graphics', label: 'Graphics', Icon: Sparkles },
                  { id: 'mobile', label: 'Mobile', Icon: Smartphone },
                ] as const
              ).map(({ id, label, Icon }) => {
                const selected = activeTab === id;
                return (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    data-testid={`settings-tab-${id}`}
                    onClick={() => {
                      setActiveTab(id);
                      setStatusNote(null);
                    }}
                    className={`min-h-[30px] inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-[11px] sm:text-xs font-semibold cursor-pointer transition-colors ${
                      selected
                        ? 'bg-amber-400 text-stone-950 font-bold'
                        : 'text-stone-300 hover:text-white'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="button"
            data-testid="settings-btn-close"
            onClick={onClose}
            aria-label="Close settings"
            className="min-w-[36px] min-h-[36px] sm:min-w-[40px] sm:min-h-[40px] inline-flex items-center justify-center rounded border border-stone-700 bg-stone-900 hover:bg-stone-800 text-stone-200 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="mt-3 overflow-y-auto pr-1 flex-1 min-h-0">
          {activeTab === 'general' && (
            <div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3 items-start">
                {/* Left Column */}
                <div className="space-y-2.5">
                  {/* Career Summary */}
                  <div className="rounded-md border border-stone-800 bg-stone-900/80 p-2.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold uppercase tracking-wider text-stone-400">
                        Career Summary
                      </span>
                      <span className="inline-flex items-center gap-1 font-mono-tabular font-bold text-amber-300">
                        <Coins className="w-3.5 h-3.5" />
                        {career.coins} Coins
                      </span>
                    </div>
                    <div className="mt-2 grid grid-cols-3 gap-1.5 text-center text-xs">
                      <div className="rounded bg-stone-950/70 px-1.5 py-1 border border-stone-800/80">
                        <div className="text-stone-400 text-[10px]">Cars</div>
                        <div className="font-mono-tabular font-bold text-stone-100 mt-0.5">
                          {career.ownedCars.length}/{GLB_CAR_SPECS.length}
                        </div>
                      </div>
                      <div className="rounded bg-stone-950/70 px-1.5 py-1 border border-stone-800/80">
                        <div className="text-stone-400 text-[10px]">Locations</div>
                        <div className="font-mono-tabular font-bold text-stone-100 mt-0.5">
                          {career.unlockedEvents.length}/{EVENTS_META.length}
                        </div>
                      </div>
                      <div className="rounded bg-stone-950/70 px-1.5 py-1 border border-stone-800/80">
                        <div className="text-stone-400 text-[10px]">Wins</div>
                        <div className="font-mono-tabular font-bold text-emerald-300 mt-0.5">
                          {career.wonEvents.length}/{EVENTS_META.length}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Time of Day */}
                  <div className="rounded-md border border-stone-800 bg-stone-900/80 p-2.5">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-400 mb-1.5">
                      Time of Day
                    </div>
                    <div className="flex flex-wrap gap-1.5" role="group" aria-label="Time of Day">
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
                            data-start={tod.id === 'auto' ? 'true' : undefined}
                            data-testid={`btn-time-${tod.id}`}
                            aria-pressed={active}
                            onClick={() => onSelectTimeOfDay(tod.id)}
                            className={`flex-1 min-w-[82px] min-h-[34px] inline-flex items-center justify-center gap-1.5 rounded border py-1 px-2 text-xs font-semibold cursor-pointer ${
                              active
                                ? 'border-amber-400 bg-amber-400/20 text-amber-200'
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

                  {/* Weather Preview (Single-Player / Free Roam) */}
                  <div className="rounded-md border border-stone-800 bg-stone-900/80 p-2.5">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-400 mb-1.5">
                      Weather (Solo / Free Roam)
                    </div>
                    <div className="grid grid-cols-4 gap-1.5" role="group" aria-label="Weather">
                      {WEATHER_OPTIONS.map((w) => {
                        const active = weatherPreview === w.id;
                        const Icon =
                          w.id === 'rain'
                            ? CloudRain
                            : w.id === 'mist'
                              ? CloudFog
                              : w.id === 'snow'
                                ? CloudSnow
                                : Cloud;
                        return (
                          <button
                            key={w.id}
                            type="button"
                            data-testid={`btn-weather-${w.id}`}
                            aria-pressed={active}
                            onClick={() => onSelectWeatherPreview(w.id)}
                            className={`min-h-[34px] inline-flex items-center justify-center gap-1 rounded border py-1 px-1.5 text-xs font-semibold cursor-pointer ${
                              active
                                ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                                : 'border-stone-700 bg-stone-900 text-stone-300 hover:border-stone-500'
                            }`}
                          >
                            <Icon className="w-3.5 h-3.5 shrink-0" />
                            <span>{w.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Audio */}
                  <div className="flex items-center justify-between gap-2 rounded-md border border-stone-800 bg-stone-900/80 px-2.5 py-2">
                    <button
                      type="button"
                      onClick={onToggleMute}
                      className="min-h-[32px] inline-flex items-center gap-2 text-xs font-medium text-stone-200 hover:text-amber-300 cursor-pointer"
                    >
                      {career.muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                      <span>{career.muted ? 'Muted' : 'Sound On'}</span>
                    </button>
                    <label className="flex items-center gap-2 text-xs text-stone-300">
                      <span>Vol</span>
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
                </div>

                {/* Right Column */}
                <div className="space-y-2.5">
                  <div className="rounded-md border border-stone-800 bg-stone-900/80 p-2.5">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-400 mb-1.5">
                      Bot Difficulty
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(['easy', 'medium', 'hard'] as BotDifficulty[]).map((diff) => {
                        const active = career.botDifficulty === diff;
                        return (
                          <button
                            key={diff}
                            type="button"
                            onClick={() => onSelectDifficulty(diff)}
                            className={`min-h-[34px] rounded border py-1 text-xs font-semibold capitalize cursor-pointer ${
                              active
                                ? 'border-amber-400 bg-amber-400/20 text-amber-200'
                                : 'border-stone-700 bg-stone-900 text-stone-300 hover:border-stone-500'
                            }`}
                          >
                            {diff}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="rounded-md border border-stone-800 bg-stone-900/80 p-2.5">
                    <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-stone-400 mb-1.5">
                      <span className="inline-flex items-center gap-1.5">
                        <Camera className="w-3.5 h-3.5 text-amber-300" />
                        <span>Camera View</span>
                      </span>
                      <span className="text-[10px] text-stone-500">C / Xbox Y</span>
                    </div>
                    <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="Camera View">
                      {CAMERA_OPTIONS.map((cam) => {
                        const active = career.cameraMode === cam.id;
                        return (
                          <button
                            key={cam.id}
                            type="button"
                            data-testid={`btn-camera-${cam.id}`}
                            aria-pressed={active}
                            onClick={() => onSelectCameraMode(cam.id)}
                            className={`min-h-[34px] rounded border py-1 text-xs font-semibold cursor-pointer ${
                              active
                                ? 'border-amber-400 bg-amber-400/20 text-amber-200'
                                : 'border-stone-700 bg-stone-900 text-stone-300 hover:border-stone-500'
                            }`}
                          >
                            {cam.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="rounded-md border border-stone-800 bg-stone-900/80 p-2.5 text-[11px] leading-relaxed text-stone-300 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold uppercase tracking-wider text-stone-400">
                        Controls
                      </span>
                      <span
                        data-testid="settings-gamepad-status"
                        className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider border ${
                          gamepadConnected
                            ? 'border-emerald-400/70 bg-emerald-500/20 text-emerald-200'
                            : 'border-stone-700 bg-stone-950/60 text-stone-400'
                        }`}
                      >
                        <Gamepad2 className="w-3 h-3" />
                        <span>{gamepadConnected ? 'Connected' : 'Ready'}</span>
                      </span>
                    </div>
                    <div>
                      <span className="text-amber-300 font-semibold">Keys:</span> WASD · Space Drift · Shift Nitro · H Lights · C Cam
                    </div>
                    <div>
                      <span className="text-amber-300 font-semibold">Xbox:</span> D-Pad Nav · A Select · Y Cam · RT/LT Drive
                    </div>
                  </div>
                </div>
              </div>

              <div className="mt-3 pt-3 border-t border-stone-800 space-y-2">
                <PWAInstallButton />
                {resetMessage && (
                  <div
                    data-testid="settings-reset-done"
                    className="rounded border border-emerald-500/60 bg-emerald-950/40 px-3 py-2 text-xs text-emerald-200"
                  >
                    {resetMessage}
                  </div>
                )}

                {confirmReset ? (
                  <div
                    data-testid="reset-career-confirm"
                    className="rounded-md border border-red-500/70 bg-red-950/40 p-2.5 space-y-2"
                  >
                    <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-red-300">
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      <span>Confirm Career Reset</span>
                    </div>
                    <p className="text-xs text-red-100/90">
                      Reset all Coins, cars, wins, and stage records?
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        data-testid="btn-confirm-reset-career"
                        onClick={handleConfirmReset}
                        className="min-h-[38px] rounded bg-red-600 hover:bg-red-500 text-white font-bold text-xs py-2 cursor-pointer"
                      >
                        Confirm Reset
                      </button>
                      <button
                        type="button"
                        data-testid="btn-cancel-reset-career"
                        onClick={() => setConfirmReset(false)}
                        className="min-h-[38px] rounded border border-stone-600 bg-stone-800 hover:bg-stone-700 text-stone-200 font-semibold text-xs py-2 cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    data-testid="btn-reset-career"
                    onClick={() => {
                      setResetMessage(null);
                      setConfirmReset(true);
                    }}
                    className="w-full min-h-[38px] inline-flex items-center justify-center gap-2 rounded-md border border-red-700/80 bg-red-950/40 hover:bg-red-900/60 text-red-200 font-semibold text-xs py-2 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset Career Progress</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {activeTab === 'graphics' && (
            <div className="space-y-3">
              {/* Preset Strip + Auto Detect */}
              <div className="rounded-md border border-stone-800 bg-stone-900/80 p-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                    Quality Preset ·{' '}
                    <span className="text-amber-300">{activePresetLabel}</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      data-testid="gfx-btn-auto"
                      onClick={handleAutoDetect}
                      className="rounded border border-emerald-500/60 bg-emerald-500/15 hover:bg-emerald-500/25 px-2.5 py-1 text-[11px] font-semibold text-emerald-200 cursor-pointer"
                    >
                      Auto Detect
                    </button>
                    <button
                      type="button"
                      data-testid="gfx-btn-reset"
                      onClick={() => handleSelectPreset('medium')}
                      className="rounded border border-stone-700 bg-stone-800 hover:bg-stone-700 px-2.5 py-1 text-[11px] font-semibold text-stone-200 cursor-pointer"
                    >
                      Reset Default
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-3 sm:grid-cols-7 gap-1.5">
                  {GRAPHICS_PRESETS_META.map((p) => {
                    const active = graphicsSettings.preset === p.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        data-testid={`gfx-preset-${p.id}`}
                        onClick={() => handleSelectPreset(p.id)}
                        title={p.shortDesc}
                        className={`min-h-[34px] rounded border px-1.5 py-1 text-[11px] font-semibold cursor-pointer ${
                          active
                            ? 'border-amber-400 bg-amber-400/20 text-amber-200'
                            : 'border-stone-700 bg-stone-950/70 text-stone-300 hover:border-stone-500'
                        }`}
                      >
                        {p.label}
                      </button>
                    );
                  })}
                </div>
                {statusNote && (
                  <div className="mt-1.5 text-[11px] text-emerald-300 font-medium">
                    {statusNote}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {/* Display & Performance */}
                <div className="rounded-md border border-stone-800 bg-stone-900/80 p-2.5 space-y-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                    Display & Performance
                  </div>
                  <label className="flex items-center justify-between gap-2 text-xs text-stone-200">
                    <span>Resolution Scale</span>
                    <div className="flex items-center gap-2">
                      <input
                        type="range"
                        min={0.5}
                        max={1.25}
                        step={0.05}
                        value={graphicsSettings.resolutionScale}
                        onChange={(e) => patchGraphics({ resolutionScale: parseFloat(e.target.value) })}
                        className="w-24 accent-amber-400 cursor-pointer"
                      />
                      <span className="font-mono-tabular w-9 text-right text-[11px]">
                        {Math.round(graphicsSettings.resolutionScale * 100)}%
                      </span>
                    </div>
                  </label>
                  <div className="space-y-1">
                    <div className="text-xs text-stone-300">FPS Limit</div>
                    <div className="grid grid-cols-7 gap-1">
                      {FPS_OPTIONS.map((opt) => (
                        <button
                          key={String(opt.value)}
                          type="button"
                          onClick={() => patchGraphics({ fpsLimit: opt.value })}
                          className={`py-1 rounded border text-[10px] font-semibold cursor-pointer ${
                            graphicsSettings.fpsLimit === opt.value
                              ? 'border-amber-400 bg-amber-400/20 text-amber-200'
                              : 'border-stone-700 bg-stone-950/70 text-stone-300'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                    <label className="flex items-center gap-2 cursor-pointer text-stone-200">
                      <input
                        type="checkbox"
                        checked={graphicsSettings.autoOptimize}
                        onChange={(e) => patchGraphics({ autoOptimize: e.target.checked })}
                        className="accent-amber-400"
                      />
                      <span>Auto-Optimize</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer text-stone-200">
                      <input
                        type="checkbox"
                        checked={graphicsSettings.batterySaver}
                        onChange={(e) => patchGraphics({ batterySaver: e.target.checked })}
                        className="accent-amber-400"
                      />
                      <span>Battery Saver</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer text-stone-200 col-span-2">
                      <input
                        type="checkbox"
                        checked={graphicsSettings.showPerfOverlay}
                        onChange={(e) =>
                          onChangeGraphicsSettings({
                            ...graphicsSettings,
                            showPerfOverlay: e.target.checked,
                          })
                        }
                        className="accent-amber-400"
                      />
                      <span>Show FPS / Performance Overlay</span>
                    </label>
                  </div>
                </div>

                {/* Environment */}
                <div className="rounded-md border border-stone-800 bg-stone-900/80 p-2.5 space-y-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                    Environment & Foliage
                  </div>
                  <label className="flex items-center justify-between gap-2 text-xs text-stone-200">
                    <span>Grass & Wildflowers</span>
                    <div className="flex items-center gap-2">
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        value={graphicsSettings.grassDensity}
                        onChange={(e) => patchGraphics({ grassDensity: parseFloat(e.target.value) })}
                        className="w-24 accent-amber-400 cursor-pointer"
                      />
                      <span className="font-mono-tabular w-9 text-right text-[11px]">
                        {Math.round(graphicsSettings.grassDensity * 100)}%
                      </span>
                    </div>
                  </label>
                  <label className="flex items-center justify-between gap-2 text-xs text-stone-200">
                    <span>Render Distance</span>
                    <div className="flex items-center gap-2">
                      <input
                        type="range"
                        min={0.5}
                        max={1.4}
                        step={0.05}
                        value={graphicsSettings.renderDistanceScale}
                        onChange={(e) =>
                          patchGraphics({ renderDistanceScale: parseFloat(e.target.value) })
                        }
                        className="w-24 accent-amber-400 cursor-pointer"
                      />
                      <span className="font-mono-tabular w-9 text-right text-[11px]">
                        {Math.round(graphicsSettings.renderDistanceScale * 100)}%
                      </span>
                    </div>
                  </label>
                  <div className="flex items-center justify-between text-xs text-stone-200">
                    <span>Tree Quality</span>
                    <div className="flex gap-1">
                      {(['low', 'medium', 'high'] as QualityTier[]).map((t) => (
                        <button
                          key={t}
                          type="button"
                          onClick={() => patchGraphics({ treeQuality: t })}
                          className={`px-2 py-0.5 rounded border text-[10px] font-semibold capitalize cursor-pointer ${
                            graphicsSettings.treeQuality === t
                              ? 'border-amber-400 bg-amber-400/20 text-amber-200'
                              : 'border-stone-700 bg-stone-950/70 text-stone-300'
                          }`}
                        >
                          {t}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="flex items-center justify-between text-xs text-stone-200">
                    <span>Fog Quality</span>
                    <div className="flex gap-1">
                      {(['low', 'high'] as const).map((t) => (
                        <button
                          key={t}
                          type="button"
                          onClick={() => patchGraphics({ fogQuality: t })}
                          className={`px-2.5 py-0.5 rounded border text-[10px] font-semibold capitalize cursor-pointer ${
                            graphicsSettings.fogQuality === t
                              ? 'border-amber-400 bg-amber-400/20 text-amber-200'
                              : 'border-stone-700 bg-stone-950/70 text-stone-300'
                          }`}
                        >
                          {t}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Shadows & Reflections */}
                <div className="rounded-md border border-stone-800 bg-stone-900/80 p-2.5 space-y-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                    Lighting & Reflections
                  </div>
                  <div className="space-y-1">
                    <div className="text-xs text-stone-300">Shadow Quality</div>
                    <div className="grid grid-cols-6 gap-1">
                      {SHADOW_QUALITIES.map((sq) => (
                        <button
                          key={sq.id}
                          type="button"
                          onClick={() => patchGraphics({ shadowQuality: sq.id })}
                          className={`py-1 rounded border text-[10px] font-semibold cursor-pointer ${
                            graphicsSettings.shadowQuality === sq.id
                              ? 'border-amber-400 bg-amber-400/20 text-amber-200'
                              : 'border-stone-700 bg-stone-950/70 text-stone-300'
                          }`}
                        >
                          {sq.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="flex items-center justify-between text-xs text-stone-200">
                    <span>Shadow Map</span>
                    <div className="flex gap-1">
                      {SHADOW_RESOLUTIONS.map((sr) => (
                        <button
                          key={sr}
                          type="button"
                          onClick={() => patchGraphics({ shadowResolution: sr })}
                          className={`px-1.5 py-0.5 rounded border text-[10px] font-mono-tabular font-semibold cursor-pointer ${
                            graphicsSettings.shadowResolution === sr
                              ? 'border-amber-400 bg-amber-400/20 text-amber-200'
                              : 'border-stone-700 bg-stone-950/70 text-stone-300'
                          }`}
                        >
                          {sr}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="flex items-center justify-between text-xs text-stone-200">
                    <span>Reflections</span>
                    <div className="flex gap-1">
                      {(['off', 'low', 'medium', 'high'] as ReflectionTier[]).map((r) => (
                        <button
                          key={r}
                          type="button"
                          onClick={() => patchGraphics({ reflectionQuality: r })}
                          className={`px-2 py-0.5 rounded border text-[10px] font-semibold capitalize cursor-pointer ${
                            graphicsSettings.reflectionQuality === r
                              ? 'border-amber-400 bg-amber-400/20 text-amber-200'
                              : 'border-stone-700 bg-stone-950/70 text-stone-300'
                          }`}
                        >
                          {r}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="flex items-center justify-between text-xs text-stone-200">
                    <span>Vehicle Finish</span>
                    <div className="flex gap-1">
                      {(['standard', 'pbr', 'clearcoat'] as VehicleMaterialTier[]).map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => patchGraphics({ vehicleMaterialQuality: m })}
                          className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold capitalize cursor-pointer ${
                            graphicsSettings.vehicleMaterialQuality === m
                              ? 'border-amber-400 bg-amber-400/20 text-amber-200'
                              : 'border-stone-700 bg-stone-950/70 text-stone-300'
                          }`}
                        >
                          {m}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Effects & Post-Processing */}
                <div className="rounded-md border border-stone-800 bg-stone-900/80 p-2.5 space-y-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                    Effects & Post-Processing
                  </div>
                  <div className="flex items-center justify-between text-xs text-stone-200">
                    <span>Smoke / Dust</span>
                    <div className="flex gap-1">
                      {(['low', 'medium', 'high'] as QualityTier[]).map((q) => (
                        <button
                          key={q}
                          type="button"
                          onClick={() => patchGraphics({ smokeQuality: q, particleQuality: q })}
                          className={`px-2 py-0.5 rounded border text-[10px] font-semibold capitalize cursor-pointer ${
                            graphicsSettings.smokeQuality === q
                              ? 'border-amber-400 bg-amber-400/20 text-amber-200'
                              : 'border-stone-700 bg-stone-950/70 text-stone-300'
                          }`}
                        >
                          {q}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="flex items-center justify-between text-xs text-stone-200">
                    <span>Weather Density</span>
                    <div className="flex gap-1">
                      {(['low', 'medium', 'high'] as QualityTier[]).map((q) => (
                        <button
                          key={q}
                          type="button"
                          onClick={() => patchGraphics({ weatherQuality: q })}
                          className={`px-2 py-0.5 rounded border text-[10px] font-semibold capitalize cursor-pointer ${
                            graphicsSettings.weatherQuality === q
                              ? 'border-amber-400 bg-amber-400/20 text-amber-200'
                              : 'border-stone-700 bg-stone-950/70 text-stone-300'
                          }`}
                        >
                          {q}
                        </button>
                      ))}
                    </div>
                  </div>
                  <label className="flex items-center justify-between gap-2 text-xs text-stone-200">
                    <span>Tire Marks</span>
                    <div className="flex items-center gap-2">
                      <input
                        type="range"
                        min={40}
                        max={480}
                        step={20}
                        value={graphicsSettings.tireMarkLimit}
                        onChange={(e) =>
                          patchGraphics({ tireMarkLimit: parseInt(e.target.value, 10) })
                        }
                        className="w-24 accent-amber-400 cursor-pointer"
                      />
                      <span className="font-mono-tabular w-9 text-right text-[11px]">
                        {graphicsSettings.tireMarkLimit}
                      </span>
                    </div>
                  </label>
                  <div className="grid grid-cols-2 gap-1.5 text-[11px] pt-0.5">
                    <label className="flex items-center gap-2 cursor-pointer text-stone-200">
                      <input
                        type="checkbox"
                        checked={graphicsSettings.bloom}
                        onChange={(e) => patchGraphics({ bloom: e.target.checked })}
                        className="accent-amber-400"
                      />
                      <span>Bloom</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer text-stone-200">
                      <input
                        type="checkbox"
                        checked={graphicsSettings.colorGrading}
                        onChange={(e) => patchGraphics({ colorGrading: e.target.checked })}
                        className="accent-amber-400"
                      />
                      <span>Color Grading</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer text-stone-200">
                      <input
                        type="checkbox"
                        checked={graphicsSettings.vignette}
                        onChange={(e) => patchGraphics({ vignette: e.target.checked })}
                        className="accent-amber-400"
                      />
                      <span>Vignette</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer text-stone-200">
                      <input
                        type="checkbox"
                        checked={graphicsSettings.motionBlur}
                        onChange={(e) => patchGraphics({ motionBlur: e.target.checked })}
                        className="accent-amber-400"
                      />
                      <span>Speed Blur</span>
                    </label>
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'mobile' && (
            <div className="space-y-2.5">
              <div className="rounded-md border border-stone-800 bg-stone-900/80 p-3 space-y-2.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                  Input Mode
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'auto', label: 'Auto Detect' },
                      { id: 'touch', label: 'Always Touch' },
                      { id: 'desktop', label: 'Keyboard / Pad' },
                    ] as { id: MobileInputPreference; label: string }[]
                  ).map((mode) => {
                    const active = mobileControlsConfig.inputMode === mode.id;
                    return (
                      <button
                        key={mode.id}
                        type="button"
                        data-testid={`mobile-mode-${mode.id}`}
                        onClick={() =>
                          onChangeMobileControlsConfig({
                            ...mobileControlsConfig,
                            inputMode: mode.id,
                          })
                        }
                        className={`min-h-[36px] rounded border text-xs font-semibold cursor-pointer ${
                          active
                            ? 'border-amber-400 bg-amber-400/20 text-amber-200'
                            : 'border-stone-700 bg-stone-950/70 text-stone-300'
                        }`}
                      >
                        {mode.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="rounded-md border border-stone-800 bg-stone-900/80 p-3 space-y-2.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                  Button Appearance
                </div>
                <label className="flex items-center justify-between gap-3 text-xs text-stone-200">
                  <span>Button Opacity</span>
                  <div className="flex items-center gap-2">
                    <input
                      type="range"
                      min={0.2}
                      max={1.0}
                      step={0.05}
                      value={mobileControlsConfig.opacity}
                      onChange={(e) =>
                        onChangeMobileControlsConfig({
                          ...mobileControlsConfig,
                          opacity: parseFloat(e.target.value),
                        })
                      }
                      className="w-32 sm:w-44 accent-amber-400 cursor-pointer"
                    />
                    <span className="font-mono-tabular w-10 text-right">
                      {Math.round(mobileControlsConfig.opacity * 100)}%
                    </span>
                  </div>
                </label>

                <label className="flex items-center justify-between gap-3 text-xs text-stone-200">
                  <span>Button Size</span>
                  <div className="flex items-center gap-2">
                    <input
                      type="range"
                      min={0.7}
                      max={1.5}
                      step={0.05}
                      value={mobileControlsConfig.scale}
                      onChange={(e) =>
                        onChangeMobileControlsConfig({
                          ...mobileControlsConfig,
                          scale: parseFloat(e.target.value),
                        })
                      }
                      className="w-32 sm:w-44 accent-amber-400 cursor-pointer"
                    />
                    <span className="font-mono-tabular w-10 text-right">
                      {Math.round(mobileControlsConfig.scale * 100)}%
                    </span>
                  </div>
                </label>

                <label className="flex items-center justify-between gap-3 text-xs text-stone-200">
                  <span>Steering Sensitivity</span>
                  <div className="flex items-center gap-2">
                    <input
                      type="range"
                      min={0.5}
                      max={1.6}
                      step={0.05}
                      data-testid="mobile-steering-sensitivity"
                      value={mobileControlsConfig.steeringSensitivity}
                      onChange={(e) =>
                        onChangeMobileControlsConfig({
                          ...mobileControlsConfig,
                          steeringSensitivity: parseFloat(e.target.value),
                        })
                      }
                      className="w-32 sm:w-44 accent-amber-400 cursor-pointer"
                    />
                    <span className="font-mono-tabular w-10 text-right">
                      {Math.round(mobileControlsConfig.steeringSensitivity * 100)}%
                    </span>
                  </div>
                </label>

                <label className="flex items-center gap-2 text-xs text-stone-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={mobileControlsConfig.hapticsEnabled}
                    onChange={(e) =>
                      onChangeMobileControlsConfig({
                        ...mobileControlsConfig,
                        hapticsEnabled: e.target.checked,
                      })
                    }
                    className="accent-amber-400"
                  />
                  <span>Vibration / Haptic Touch Feedback</span>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  data-testid="btn-edit-touch-layout"
                  onClick={onOpenTouchLayoutEditor}
                  className="min-h-[42px] inline-flex items-center justify-center gap-2 rounded-md bg-amber-400 hover:bg-amber-300 text-stone-950 font-display text-sm font-extrabold tracking-wide cursor-pointer"
                >
                  <Move className="w-4 h-4" />
                  <span>Edit Control Layout</span>
                </button>
                <button
                  type="button"
                  data-testid="btn-reset-touch-layout"
                  onClick={() => {
                    onChangeMobileControlsConfig(cloneDefaultMobileControlsConfig());
                    setStatusNote('Mobile control layout reset to default.');
                  }}
                  className="min-h-[42px] inline-flex items-center justify-center gap-2 rounded-md border border-stone-600 bg-stone-800 hover:bg-stone-700 text-stone-100 font-semibold text-xs cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset Default Layout</span>
                </button>
              </div>
              {statusNote && (
                <div className="text-xs text-emerald-300 font-medium">{statusNote}</div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
