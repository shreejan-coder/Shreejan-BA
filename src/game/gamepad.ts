export interface GamepadSample {
  connected: boolean;
  axes: readonly number[];
  buttons: readonly { pressed: boolean; value: number }[];
}

export interface GamepadControlsSnapshot {
  connected: boolean;
  throttleAmount: number;
  brakeAmount: number;
  steerAmount: number; // +1 left, -1 right (matches physics convention)
  handbrake: boolean;
  nitro: boolean;
  cameraToggle: boolean;
  recover: boolean;
  pause: boolean;
  back: boolean;
  prevCar: boolean;
  nextCar: boolean;
  confirm: boolean;
}

export function applyAnalogDeadzone(value: number, deadzone = 0.14): number {
  const abs = Math.abs(value);
  if (abs <= deadzone) return 0;
  const normalized = Math.min(1, (abs - deadzone) / (1 - deadzone));
  // Subtle quadratic curve near center for smooth precision
  const curved = normalized * (0.65 + 0.35 * normalized);
  return Math.sign(value) * curved;
}

/**
 * Standard Xbox controller layout:
 * - Left Stick X / D-pad Left-Right: Steer (also cycles cars in menu)
 * - R2 / RT (btn 7): Accelerate (and Confirm in menu)
 * - L2 / LT (btn 6): Brake & Reverse (and Back in menus/modals)
 * - A (btn 0): Nitro Boost (and Confirm in menu)
 * - X / B (btn 2 / btn 1): Handbrake (B also acts as Back in menus)
 * - Y (btn 3): Cycle 3 Camera Views
 * - View (btn 8): Recover car to safe road
 * - Menu / Start (btn 9): Pause / Resume
 */
export function sampleStandardGamepad(
  pad: GamepadSample | null | undefined
): GamepadControlsSnapshot {
  if (!pad || !pad.connected) {
    return {
      connected: false,
      throttleAmount: 0,
      brakeAmount: 0,
      steerAmount: 0,
      handbrake: false,
      nitro: false,
      cameraToggle: false,
      recover: false,
      pause: false,
      back: false,
      prevCar: false,
      nextCar: false,
      confirm: false,
    };
  }

  const btn = (idx: number) => pad.buttons[idx] ?? { pressed: false, value: 0 };
  const axisX = pad.axes[0] ?? 0;

  // D-Pad left/right (buttons 14/15 on standard mapping)
  const dpadLeft = btn(14).pressed;
  const dpadRight = btn(15).pressed;
  let steer = -applyAnalogDeadzone(axisX, 0.14);
  if (dpadLeft && !dpadRight) steer = 1;
  else if (dpadRight && !dpadLeft) steer = -1;

  // Xbox Triggers: RT/R2 (btn 7) = race/throttle, LT/L2 (btn 6) = brake/reverse & back
  const rtBtn = btn(7);
  const ltBtn = btn(6);
  const rt = rtBtn.value > 0 ? Math.min(1, rtBtn.value) : rtBtn.pressed ? 1 : 0;
  const lt = ltBtn.value > 0 ? Math.min(1, ltBtn.value) : ltBtn.pressed ? 1 : 0;
  const dpadUp = btn(12).pressed ? 1 : 0;
  const dpadDown = btn(13).pressed ? 1 : 0;

  const throttleAmount = Math.max(rt, dpadUp);
  const brakeAmount = Math.max(lt, dpadDown);

  return {
    connected: true,
    throttleAmount,
    brakeAmount,
    steerAmount: steer,
    handbrake: Boolean(btn(2).pressed || btn(1).pressed), // X or B
    nitro: Boolean(btn(0).pressed), // A = Boost
    cameraToggle: Boolean(btn(3).pressed), // Y = Change Camera
    recover: Boolean(btn(8).pressed || btn(10).pressed), // View / L3
    pause: Boolean(btn(9).pressed), // Menu / Start
    back: Boolean(lt > 0.55 || btn(1).pressed), // L2 or B = Back
    prevCar: Boolean(btn(4).pressed || dpadLeft || axisX < -0.55),
    nextCar: Boolean(btn(5).pressed || dpadRight || axisX > 0.55),
    confirm: Boolean(btn(0).pressed || rt > 0.55 || btn(9).pressed),
  };
}

export function triggerGamepadRumble(
  weakMagnitude: number,
  strongMagnitude: number,
  durationMs: number
): void {
  if (typeof navigator === 'undefined' || !navigator.getGamepads) return;
  const pads = navigator.getGamepads();
  if (!pads) return;

  const weak = Math.max(0, Math.min(1, weakMagnitude));
  const strong = Math.max(0, Math.min(1, strongMagnitude));
  const duration = Math.max(16, Math.min(1000, Math.round(durationMs)));

  for (const pad of pads) {
    if (!pad || !pad.connected) continue;
    const actuator = (
      pad as Gamepad & {
        vibrationActuator?: {
          playEffect?: (
            type: string,
            params: {
              startDelay: number;
              duration: number;
              weakMagnitude: number;
              strongMagnitude: number;
            }
          ) => Promise<unknown>;
        };
      }
    ).vibrationActuator;
    if (actuator?.playEffect) {
      Promise.resolve(
        actuator.playEffect('dual-rumble', {
          startDelay: 0,
          duration,
          weakMagnitude: weak,
          strongMagnitude: strong,
        })
      ).catch(() => {});
      break;
    }
  }
}
