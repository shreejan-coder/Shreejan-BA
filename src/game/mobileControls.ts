export type MobileControlButtonId =
  | 'steering_left'
  | 'steering_right'
  | 'handbrake'
  | 'nitro'
  | 'brake'
  | 'accelerator'
  | 'pause'
  | 'camera';

export interface MobileButtonLayoutEntry {
  x: number; // normalized center X (0..1)
  y: number; // normalized center Y (0..1)
  scale?: number; // optional per-button multiplier (0.7..1.5)
  opacity?: number; // optional per-button opacity override (0.2..1.0)
}

export type MobileInputPreference = 'auto' | 'touch' | 'desktop';

export interface MobileControlsConfig {
  inputMode: MobileInputPreference;
  opacity: number; // 0.2 .. 1.0 (default 0.45)
  scale: number; // 0.7 .. 1.5 (default 1.0)
  steeringSensitivity: number; // 0.5 .. 1.6 (default 1.0)
  hapticsEnabled: boolean;
  buttons: Record<MobileControlButtonId, MobileButtonLayoutEntry>;
}

export interface MobileControlAssetSpec {
  id: MobileControlButtonId;
  label: string;
  src: string;
  baseWidthPx: number;
  baseHeightPx: number;
}

export const MOBILE_CONTROL_ASSETS: Record<MobileControlButtonId, MobileControlAssetSpec> = {
  steering_left: {
    id: 'steering_left',
    label: 'Left',
    src: '/assets/controls/steer_left.png',
    baseWidthPx: 74,
    baseHeightPx: 76,
  },
  steering_right: {
    id: 'steering_right',
    label: 'Right',
    src: '/assets/controls/steer_right.png',
    baseWidthPx: 74,
    baseHeightPx: 76,
  },
  handbrake: {
    id: 'handbrake',
    label: 'Drift',
    src: '/assets/controls/btn_drift.png',
    baseWidthPx: 62,
    baseHeightPx: 64,
  },
  nitro: {
    id: 'nitro',
    label: 'Nitro',
    src: '/assets/controls/nitro.png',
    baseWidthPx: 60,
    baseHeightPx: 62,
  },
  brake: {
    id: 'brake',
    label: 'Brake',
    src: '/assets/controls/pedal_brake.png',
    baseWidthPx: 74,
    baseHeightPx: 74,
  },
  accelerator: {
    id: 'accelerator',
    label: 'Gas',
    src: '/assets/controls/pedal_gas.png',
    baseWidthPx: 68,
    baseHeightPx: 95,
  },
  pause: {
    id: 'pause',
    label: 'Pause',
    src: '/assets/controls/pause.png',
    baseWidthPx: 44,
    baseHeightPx: 45,
  },
  camera: {
    id: 'camera',
    label: 'Camera',
    src: '/assets/controls/camera.png',
    baseWidthPx: 44,
    baseHeightPx: 45,
  },
};

export const MOBILE_BUTTON_IDS: MobileControlButtonId[] = [
  'steering_left',
  'steering_right',
  'handbrake',
  'nitro',
  'brake',
  'accelerator',
  'pause',
  'camera',
];

/**
 * Default normalized layout inspired directly by the reference mobile gameplay screenshot:
 * - Top-left: Pause stacked above Camera
 * - Bottom-left: Left and Right steering buttons side-by-side
 * - Bottom-right: Accelerator far right, Brake left of Gas, Handbrake & Nitro above pedals
 */
export const DEFAULT_MOBILE_CONTROLS_CONFIG: MobileControlsConfig = {
  inputMode: 'auto',
  opacity: 0.45,
  scale: 1.0,
  steeringSensitivity: 1.0,
  hapticsEnabled: true,
  buttons: {
    pause: { x: 0.045, y: 0.14 },
    camera: { x: 0.045, y: 0.28 },
    steering_left: { x: 0.085, y: 0.80 },
    steering_right: { x: 0.215, y: 0.80 },
    nitro: { x: 0.72, y: 0.56 },
    handbrake: { x: 0.81, y: 0.55 },
    brake: { x: 0.805, y: 0.81 },
    accelerator: { x: 0.925, y: 0.77 },
  },
};

export const MOBILE_CONTROLS_STORAGE_KEY = 'danda_rally_mobile_controls_v1';

export function cloneDefaultMobileControlsConfig(): MobileControlsConfig {
  return {
    inputMode: DEFAULT_MOBILE_CONTROLS_CONFIG.inputMode,
    opacity: DEFAULT_MOBILE_CONTROLS_CONFIG.opacity,
    scale: DEFAULT_MOBILE_CONTROLS_CONFIG.scale,
    steeringSensitivity: DEFAULT_MOBILE_CONTROLS_CONFIG.steeringSensitivity,
    hapticsEnabled: DEFAULT_MOBILE_CONTROLS_CONFIG.hapticsEnabled,
    buttons: { ...DEFAULT_MOBILE_CONTROLS_CONFIG.buttons },
  };
}

export function clampNormalizedCoord(val: number, min = 0.04, max = 0.96): number {
  if (!Number.isFinite(val)) return 0.5;
  return Math.max(min, Math.min(max, Math.round(val * 1000) / 1000));
}

export function clampMobileControlsConfig(
  raw: Partial<MobileControlsConfig>
): MobileControlsConfig {
  const base = cloneDefaultMobileControlsConfig();
  const validInputModes: MobileInputPreference[] = ['auto', 'touch', 'desktop'];
  const inputMode = validInputModes.includes(raw.inputMode as MobileInputPreference)
    ? (raw.inputMode as MobileInputPreference)
    : base.inputMode;
  const opacity =
    typeof raw.opacity === 'number' && Number.isFinite(raw.opacity)
      ? Math.max(0.2, Math.min(1.0, raw.opacity))
      : base.opacity;
  const scale =
    typeof raw.scale === 'number' && Number.isFinite(raw.scale)
      ? Math.max(0.7, Math.min(1.5, raw.scale))
      : base.scale;
  const steeringSensitivity =
    typeof raw.steeringSensitivity === 'number' && Number.isFinite(raw.steeringSensitivity)
      ? Math.max(0.5, Math.min(1.6, raw.steeringSensitivity))
      : base.steeringSensitivity;
  const hapticsEnabled =
    typeof raw.hapticsEnabled === 'boolean' ? raw.hapticsEnabled : base.hapticsEnabled;

  const buttons = { ...base.buttons };
  if (raw.buttons && typeof raw.buttons === 'object') {
    for (const id of MOBILE_BUTTON_IDS) {
      const entry = raw.buttons[id];
      if (!entry || typeof entry !== 'object') continue;
      buttons[id] = {
        x: clampNormalizedCoord(entry.x),
        y: clampNormalizedCoord(entry.y),
        scale:
          typeof entry.scale === 'number' && Number.isFinite(entry.scale)
            ? Math.max(0.7, Math.min(1.5, entry.scale))
            : undefined,
        opacity:
          typeof entry.opacity === 'number' && Number.isFinite(entry.opacity)
            ? Math.max(0.2, Math.min(1.0, entry.opacity))
            : undefined,
      };
    }
  }

  return { inputMode, opacity, scale, steeringSensitivity, hapticsEnabled, buttons };
}

export function loadMobileControlsConfig(): MobileControlsConfig {
  if (typeof window === 'undefined') return cloneDefaultMobileControlsConfig();
  try {
    const raw = window.localStorage.getItem(MOBILE_CONTROLS_STORAGE_KEY);
    if (!raw) return cloneDefaultMobileControlsConfig();
    return clampMobileControlsConfig(JSON.parse(raw));
  } catch {
    return cloneDefaultMobileControlsConfig();
  }
}

export function saveMobileControlsConfig(config: MobileControlsConfig): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(MOBILE_CONTROLS_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage errors
  }
}

/**
 * Returns button pairs that visually overlap at the given viewport size.
 */
export function findOverlappingButtons(
  config: MobileControlsConfig,
  viewportW: number,
  viewportH: number
): [MobileControlButtonId, MobileControlButtonId][] {
  const safeW = Math.max(320, viewportW);
  const safeH = Math.max(240, viewportH);
  const overlaps: [MobileControlButtonId, MobileControlButtonId][] = [];
  const boxes = MOBILE_BUTTON_IDS.map((id) => {
    const spec = MOBILE_CONTROL_ASSETS[id];
    const b = config.buttons[id];
    const s = config.scale * (b.scale ?? 1);
    const hw = (spec.baseWidthPx * s) * 0.44;
    const hh = (spec.baseHeightPx * s) * 0.44;
    const cx = b.x * safeW;
    const cy = b.y * safeH;
    return { id, left: cx - hw, right: cx + hw, top: cy - hh, bottom: cy + hh };
  });

  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i];
      const b = boxes[j];
      if (a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top) {
        overlaps.push([a.id, b.id]);
      }
    }
  }
  return overlaps;
}

export function preloadMobileControlAssets(): void {
  if (typeof Image === 'undefined') return;
  for (const id of MOBILE_BUTTON_IDS) {
    const img = new Image();
    img.src = `${MOBILE_CONTROL_ASSETS[id].src}?v=2`;
  }
}
