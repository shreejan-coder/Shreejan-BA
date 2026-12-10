export type InputSourceKind = 'keyboard' | 'gamepad' | 'touch';

export interface DeviceCapabilities {
  hasCoarsePointer: boolean;
  hasAnyCoarsePointer: boolean;
  hasTouch: boolean;
  maxTouchPoints: number;
  isMobileViewportOrUa: boolean;
}

export function detectDeviceCapabilities(): DeviceCapabilities {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return {
      hasCoarsePointer: false,
      hasAnyCoarsePointer: false,
      hasTouch: false,
      maxTouchPoints: 0,
      isMobileViewportOrUa: false,
    };
  }

  const hasCoarsePointer =
    typeof window.matchMedia === 'function'
      ? window.matchMedia('(pointer: coarse)').matches
      : false;
  const hasAnyCoarsePointer =
    typeof window.matchMedia === 'function'
      ? window.matchMedia('(any-pointer: coarse)').matches
      : false;
  const maxTouchPoints =
    typeof navigator.maxTouchPoints === 'number' ? navigator.maxTouchPoints : 0;
  const hasTouch = maxTouchPoints > 0 || 'ontouchstart' in window;
  const ua = typeof navigator.userAgent === 'string' ? navigator.userAgent : '';
  const isMobileViewportOrUa = /Android|iPhone|iPad|iPod|Mobile|Tablet/i.test(ua);

  return {
    hasCoarsePointer,
    hasAnyCoarsePointer,
    hasTouch,
    maxTouchPoints,
    isMobileViewportOrUa,
  };
}

export function isMobileTouchDevice(capabilities: DeviceCapabilities): boolean {
  return capabilities.hasCoarsePointer || capabilities.isMobileViewportOrUa;
}

export function shouldRequireLandscape(params: {
  capabilities: DeviceCapabilities;
  width: number;
  height: number;
}): boolean {
  const { capabilities, width, height } = params;
  if (!isMobileTouchDevice(capabilities)) {
    return false;
  }
  if (width <= 0 || height <= 0) {
    return false;
  }
  return height > width;
}

export function shouldUseCompactWorkshopLandscape(params: {
  width: number;
  height: number;
}): boolean {
  const { width, height } = params;
  if (width <= 0 || height <= 0 || width <= height) {
    return false;
  }
  // Phones and short browser-chrome landscape viewports sit below desktop `lg` width or 560px height
  return height <= 560 || width < 1024;
}

export function readViewportSize(): { width: number; height: number } {
  if (typeof window === 'undefined') {
    return { width: 1280, height: 720 };
  }
  const vv = window.visualViewport;
  const useVv = vv && Math.abs((vv.scale || 1) - 1) < 0.05;
  const width = Math.round(
    (useVv ? vv.width : 0) ||
      window.innerWidth ||
      document.documentElement.clientWidth ||
      0
  );
  const height = Math.round(
    (useVv ? vv.height : 0) ||
      window.innerHeight ||
      document.documentElement.clientHeight ||
      0
  );
  return { width, height };
}

export const TARGET_RENDER_MAX_WIDTH = 1920;
export const TARGET_RENDER_MAX_HEIGHT = 1080;

export interface RenderResolutionResult {
  pixelRatio: number;
  renderWidth: number;
  renderHeight: number;
}

export function computeRenderResolution(params: {
  cssWidth: number;
  cssHeight: number;
  devicePixelRatio?: number;
  isSoftwareGl: boolean;
  qualityScale?: number;
}): RenderResolutionResult {
  const safeW = Math.max(1, Math.round(params.cssWidth || 0));
  const safeH = Math.max(1, Math.round(params.cssHeight || 0));

  if (params.isSoftwareGl) {
    const pixelRatio = 0.85;
    return {
      pixelRatio,
      renderWidth: Math.max(1, Math.floor(safeW * pixelRatio)),
      renderHeight: Math.max(1, Math.floor(safeH * pixelRatio)),
    };
  }

  const isPortrait = safeH > safeW;
  const targetMaxW = isPortrait ? TARGET_RENDER_MAX_HEIGHT : TARGET_RENDER_MAX_WIDTH;
  const targetMaxH = isPortrait ? TARGET_RENDER_MAX_WIDTH : TARGET_RENDER_MAX_HEIGHT;
  const rawQuality = typeof params.qualityScale === 'number' && Number.isFinite(params.qualityScale)
    ? params.qualityScale
    : 1;
  const qualityScale = Math.max(0.5, Math.min(1, rawQuality));

  const scaledW = Math.round(targetMaxW * qualityScale);
  const scaledH = Math.round(targetMaxH * qualityScale);
  const rawRatio = Math.min((scaledW + 0.01) / safeW, (scaledH + 0.01) / safeH);
  const pixelRatio = Math.max(0.5, rawRatio);

  return {
    pixelRatio,
    renderWidth: Math.max(1, Math.floor(safeW * pixelRatio)),
    renderHeight: Math.max(1, Math.floor(safeH * pixelRatio)),
  };
}

export interface AppliedRendererMetrics {
  cssWidth: number;
  cssHeight: number;
  pixelRatio: number;
}

export function hasRenderResolutionChanged(
  prev: AppliedRendererMetrics | null,
  next: AppliedRendererMetrics
): boolean {
  if (!prev) return true;
  return (
    prev.cssWidth !== next.cssWidth ||
    prev.cssHeight !== next.cssHeight ||
    Math.abs(prev.pixelRatio - next.pixelRatio) > 0.001
  );
}

type FullscreenDocument = Document & {
  webkitFullscreenElement?: Element | null;
  mozFullScreenElement?: Element | null;
  msFullscreenElement?: Element | null;
  webkitFullscreenEnabled?: boolean;
  mozFullScreenEnabled?: boolean;
  webkitExitFullscreen?: () => Promise<void> | void;
  mozCancelFullScreen?: () => Promise<void> | void;
  msExitFullscreen?: () => Promise<void> | void;
};

type FullscreenElement = HTMLElement & {
  webkitRequestFullscreen?: () => Promise<void> | void;
  mozRequestFullScreen?: () => Promise<void> | void;
  msRequestFullscreen?: () => Promise<void> | void;
};

export function isIphoneBrowser(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return /iPhone|iPod/i.test(ua);
}

export function isStandaloneAppMode(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = navigator as Navigator & { standalone?: boolean };
  if (nav.standalone === true) return true;
  if (typeof window.matchMedia === 'function') {
    if (window.matchMedia('(display-mode: standalone)').matches) {
      return true;
    }
    if (
      window.matchMedia('(display-mode: fullscreen)').matches &&
      !isFullscreenActive()
    ) {
      return true;
    }
  }
  return false;
}

export function isFullscreenActive(): boolean {
  if (typeof document === 'undefined') return false;
  const doc = document as FullscreenDocument;
  return Boolean(
    doc.fullscreenElement ||
      doc.webkitFullscreenElement ||
      doc.mozFullScreenElement ||
      doc.msFullscreenElement
  );
}

export function isFullscreenSupported(): boolean {
  if (typeof document === 'undefined') return false;
  const doc = document as FullscreenDocument;
  if (
    doc.fullscreenEnabled === false &&
    doc.webkitFullscreenEnabled !== true &&
    doc.mozFullScreenEnabled !== true
  ) {
    return false;
  }
  const candidates = [document.documentElement, document.body] as Array<
    FullscreenElement | null | undefined
  >;
  return candidates.some(
    (el) =>
      Boolean(el) &&
      (typeof el?.requestFullscreen === 'function' ||
        typeof el?.webkitRequestFullscreen === 'function' ||
        typeof el?.mozRequestFullScreen === 'function' ||
        typeof el?.msRequestFullscreen === 'function')
  );
}

export interface FullscreenAttemptResult {
  fullscreenGranted: boolean;
  orientationLocked: boolean;
  supported: boolean;
}

export async function tryEnterLandscapeFullscreen(
  preferredElement?: HTMLElement | null
): Promise<FullscreenAttemptResult> {
  let fullscreenGranted = isFullscreenActive();
  let orientationLocked = false;
  const supported = isFullscreenSupported();

  if (!fullscreenGranted && typeof document !== 'undefined') {
    const seen = new Set<HTMLElement>();
    const targets: FullscreenElement[] = [];
    for (const candidate of [
      preferredElement,
      document.documentElement,
      document.body,
    ]) {
      if (candidate && !seen.has(candidate)) {
        seen.add(candidate);
        targets.push(candidate as FullscreenElement);
      }
    }

    for (const target of targets) {
      try {
        if (typeof target.requestFullscreen === 'function') {
          await target.requestFullscreen({ navigationUI: 'hide' } as FullscreenOptions);
          fullscreenGranted = isFullscreenActive();
          if (fullscreenGranted) break;
        }
        if (typeof target.webkitRequestFullscreen === 'function') {
          await Promise.resolve(target.webkitRequestFullscreen());
          if (!isFullscreenActive()) {
            await new Promise((r) => setTimeout(r, 120));
          }
          fullscreenGranted = isFullscreenActive();
          if (fullscreenGranted) break;
        }
        if (typeof target.mozRequestFullScreen === 'function') {
          await Promise.resolve(target.mozRequestFullScreen());
          if (!isFullscreenActive()) {
            await new Promise((r) => setTimeout(r, 120));
          }
          fullscreenGranted = isFullscreenActive();
          if (fullscreenGranted) break;
        }
        if (typeof target.msRequestFullscreen === 'function') {
          await Promise.resolve(target.msRequestFullscreen());
          if (!isFullscreenActive()) {
            await new Promise((r) => setTimeout(r, 120));
          }
          fullscreenGranted = isFullscreenActive();
          if (fullscreenGranted) break;
        }
      } catch {
        fullscreenGranted = isFullscreenActive();
      }
    }
  }

  if (typeof screen !== 'undefined') {
    const orientation = screen.orientation as ScreenOrientation & {
      lock?: (orientation: string) => Promise<void>;
    };
    if (orientation && typeof orientation.lock === 'function') {
      try {
        await orientation.lock('landscape');
        orientationLocked = true;
      } catch {
        orientationLocked = false;
      }
    }
  }

  return { fullscreenGranted, orientationLocked, supported };
}

export async function exitLandscapeFullscreen(): Promise<void> {
  if (typeof document !== 'undefined') {
    const doc = document as FullscreenDocument;
    try {
      if (doc.fullscreenElement && typeof doc.exitFullscreen === 'function') {
        await doc.exitFullscreen();
      } else if (
        doc.webkitFullscreenElement &&
        typeof doc.webkitExitFullscreen === 'function'
      ) {
        await Promise.resolve(doc.webkitExitFullscreen());
      } else if (
        doc.mozFullScreenElement &&
        typeof doc.mozCancelFullScreen === 'function'
      ) {
        await Promise.resolve(doc.mozCancelFullScreen());
      } else if (
        doc.msFullscreenElement &&
        typeof doc.msExitFullscreen === 'function'
      ) {
        await Promise.resolve(doc.msExitFullscreen());
      }
    } catch {
      // Ignore exit errors
    }
  }

  if (typeof screen !== 'undefined') {
    const orientation = screen.orientation as ScreenOrientation & {
      unlock?: () => void;
    };
    try {
      orientation?.unlock?.();
    } catch {
      // Ignore unlock errors
    }
  }
}

export function shouldShowTouchControls(params: {
  capabilities: DeviceCapabilities;
  gamepadConnected: boolean;
  lastInputSource: InputSourceKind;
}): boolean {
  const { capabilities, gamepadConnected, lastInputSource } = params;
  // Hide touch overlay whenever a physical controller is actively connected (unless user explicitly switched to touch)
  if (gamepadConnected && lastInputSource !== 'touch') {
    return false;
  }
  // Primary touch devices (phones, tablets, coarse-pointer browsers)
  if (isMobileTouchDevice(capabilities)) {
    return true;
  }
  // Touch laptops / hybrid 2-in-1s: show if touch was actively used or primary pointer is coarse
  if (capabilities.hasTouch && capabilities.hasAnyCoarsePointer) {
    return lastInputSource === 'touch';
  }
  return lastInputSource === 'touch' && capabilities.hasTouch;
}

export function shouldUseMobilePerformanceProfile(
  capabilities: DeviceCapabilities
): boolean {
  if (isMobileTouchDevice(capabilities)) {
    return true;
  }
  if (typeof navigator !== 'undefined') {
    const devMem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
    if (typeof devMem === 'number' && devMem > 0 && devMem <= 4) {
      return true;
    }
  }
  return false;
}

export type TouchActionType =
  | 'steer'
  | 'steer_left'
  | 'steer_right'
  | 'throttle'
  | 'brake'
  | 'handbrake'
  | 'nitro';

export interface ActiveTouchPointer {
  pointerId: number;
  action: TouchActionType;
  steerAmount: number; // -1 (right) .. +1 (left) matching physics engine convention
}

export interface MergedTouchInputs {
  throttle: boolean;
  brake: boolean;
  left: boolean;
  right: boolean;
  handbrake: boolean;
  nitro: boolean;
  steerAmount: number | undefined;
}

export function computeSteerAmountFromPad(
  clientX: number,
  rectLeft: number,
  rectWidth: number,
  deadzone = 0.08
): number {
  if (rectWidth <= 0) return 0;
  const rel = ((clientX - rectLeft) / rectWidth) * 2 - 1; // -1 (left edge) .. +1 (right edge)
  const clamped = Math.max(-1, Math.min(1, rel));
  // Physics engine uses positive steerAmount = left, negative steerAmount = right
  const signed = -clamped;
  if (Math.abs(signed) < deadzone) return 0;
  return Math.max(-1, Math.min(1, signed));
}

export class MultiTouchInputState {
  private pointers = new Map<number, ActiveTouchPointer>();

  public setPointer(
    pointerId: number,
    action: TouchActionType,
    steerAmount = 0
  ): void {
    this.pointers.set(pointerId, {
      pointerId,
      action,
      steerAmount: Math.max(-1, Math.min(1, steerAmount)),
    });
  }

  public releasePointer(pointerId: number): boolean {
    return this.pointers.delete(pointerId);
  }

  public releaseAll(): void {
    this.pointers.clear();
  }

  public getActiveCount(): number {
    return this.pointers.size;
  }

  public toInputs(): MergedTouchInputs {
    let throttle = false;
    let brake = false;
    let handbrake = false;
    let nitro = false;
    let steerLeftHeld = false;
    let steerRightHeld = false;
    let hasAnalogSteer = false;
    let analogSteerAmount = 0;

    for (const p of this.pointers.values()) {
      if (p.action === 'throttle') throttle = true;
      else if (p.action === 'brake') brake = true;
      else if (p.action === 'handbrake') handbrake = true;
      else if (p.action === 'nitro') nitro = true;
      else if (p.action === 'steer_left') steerLeftHeld = true;
      else if (p.action === 'steer_right') steerRightHeld = true;
      else if (p.action === 'steer') {
        hasAnalogSteer = true;
        analogSteerAmount = p.steerAmount;
      }
    }

    if (steerLeftHeld || steerRightHeld) {
      const net = (steerLeftHeld ? 1 : 0) - (steerRightHeld ? 1 : 0);
      return {
        throttle,
        brake,
        left: net > 0,
        right: net < 0,
        handbrake,
        nitro,
        steerAmount: net,
      };
    }

    return {
      throttle,
      brake,
      left: hasAnalogSteer && analogSteerAmount > 0.14,
      right: hasAnalogSteer && analogSteerAmount < -0.14,
      handbrake,
      nitro,
      steerAmount: hasAnalogSteer ? analogSteerAmount : undefined,
    };
  }
}
