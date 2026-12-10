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

export function readViewportSize(): { width: number; height: number } {
  if (typeof window === 'undefined') {
    return { width: 1280, height: 720 };
  }
  const vv = window.visualViewport;
  const width = Math.round(vv?.width || window.innerWidth || document.documentElement.clientWidth || 0);
  const height = Math.round(vv?.height || window.innerHeight || document.documentElement.clientHeight || 0);
  return { width, height };
}

export interface FullscreenAttemptResult {
  fullscreenGranted: boolean;
  orientationLocked: boolean;
}

export async function tryEnterLandscapeFullscreen(): Promise<FullscreenAttemptResult> {
  let fullscreenGranted = false;
  let orientationLocked = false;

  if (typeof document !== 'undefined') {
    const rootEl = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
    };
    const isAlreadyFullscreen = Boolean(
      document.fullscreenElement ||
        (document as Document & { webkitFullscreenElement?: Element | null })
          .webkitFullscreenElement
    );

    if (isAlreadyFullscreen) {
      fullscreenGranted = true;
    } else if (typeof rootEl?.requestFullscreen === 'function') {
      try {
        await rootEl.requestFullscreen();
        fullscreenGranted = true;
      } catch {
        fullscreenGranted = false;
      }
    } else if (typeof rootEl?.webkitRequestFullscreen === 'function') {
      try {
        await Promise.resolve(rootEl.webkitRequestFullscreen());
        fullscreenGranted = true;
      } catch {
        fullscreenGranted = false;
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

  return { fullscreenGranted, orientationLocked };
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
