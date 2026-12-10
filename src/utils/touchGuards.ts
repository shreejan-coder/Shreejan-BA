export const LONG_PRESS_CANCEL_MS = 450;
export const TOUCH_MOVE_CANCEL_PX = 14;
export const SUPPRESS_CLICK_WINDOW_MS = 650;

export interface ActiveTouchPress {
  pointerId: number;
  startX: number;
  startY: number;
  startTimeMs: number;
  movedBeyondThreshold: boolean;
  allowLongPress: boolean;
  targetControlKey: string | null;
}

export interface SuppressedTouchClick {
  x: number;
  y: number;
  expiresAtMs: number;
  targetControlKey: string | null;
}

/**
 * Pure state machine preventing unintended clicks, frozen active highlights,
 * and phantom synthetic clicks when a mobile user long-presses or drags across
 * UI buttons. Driving controls marked with `data-allow-longpress="true"` are
 * intentionally excluded so holding Gas/Brake/Steer works continuously.
 */
export class TouchClickGuard {
  private activePresses = new Map<number, ActiveTouchPress>();
  private suppressedClicks: SuppressedTouchClick[] = [];

  public onPointerDown(params: {
    pointerId: number;
    pointerType: string;
    x: number;
    y: number;
    nowMs: number;
    allowLongPress: boolean;
    targetControlKey: string | null;
  }): void {
    if (params.pointerType !== 'touch' && params.pointerType !== 'pen') {
      return;
    }
    this.activePresses.set(params.pointerId, {
      pointerId: params.pointerId,
      startX: params.x,
      startY: params.y,
      startTimeMs: params.nowMs,
      movedBeyondThreshold: false,
      allowLongPress: params.allowLongPress,
      targetControlKey: params.targetControlKey,
    });
  }

  public onPointerMove(params: {
    pointerId: number;
    pointerType: string;
    x: number;
    y: number;
  }): boolean {
    if (params.pointerType !== 'touch' && params.pointerType !== 'pen') {
      return false;
    }
    const entry = this.activePresses.get(params.pointerId);
    if (!entry) return false;
    const dist = Math.hypot(params.x - entry.startX, params.y - entry.startY);
    if (dist > TOUCH_MOVE_CANCEL_PX) {
      entry.movedBeyondThreshold = true;
      return true;
    }
    return false;
  }

  public onPointerEnd(params: {
    pointerId: number;
    pointerType: string;
    x: number;
    y: number;
    nowMs: number;
    canceled?: boolean;
  }): boolean {
    if (params.pointerType !== 'touch' && params.pointerType !== 'pen') {
      return false;
    }
    const entry = this.activePresses.get(params.pointerId);
    this.activePresses.delete(params.pointerId);
    if (!entry || entry.allowLongPress) {
      return false;
    }

    const heldMs = params.nowMs - entry.startTimeMs;
    const shouldSuppress =
      Boolean(params.canceled) ||
      entry.movedBeyondThreshold ||
      heldMs >= LONG_PRESS_CANCEL_MS;

    if (shouldSuppress) {
      this.pruneExpired(params.nowMs);
      this.suppressedClicks.push({
        x: params.x,
        y: params.y,
        expiresAtMs: params.nowMs + SUPPRESS_CLICK_WINDOW_MS,
        targetControlKey: entry.targetControlKey,
      });
      return true;
    }
    return false;
  }

  public shouldSuppressClick(params: {
    x: number;
    y: number;
    nowMs: number;
    targetControlKey: string | null;
  }): boolean {
    this.pruneExpired(params.nowMs);
    for (let i = 0; i < this.suppressedClicks.length; i++) {
      const s = this.suppressedClicks[i];
      const keyMatch =
        s.targetControlKey !== null &&
        params.targetControlKey !== null &&
        s.targetControlKey === params.targetControlKey;
      const coordMatch =
        Math.hypot(params.x - s.x, params.y - s.y) <= 44 ||
        (params.x === 0 && params.y === 0);
      if (keyMatch || coordMatch) {
        this.suppressedClicks.splice(i, 1);
        return true;
      }
    }
    return false;
  }

  public clearAll(): void {
    this.activePresses.clear();
    this.suppressedClicks = [];
  }

  private pruneExpired(nowMs: number): void {
    this.suppressedClicks = this.suppressedClicks.filter(
      (s) => s.expiresAtMs > nowMs
    );
  }
}
