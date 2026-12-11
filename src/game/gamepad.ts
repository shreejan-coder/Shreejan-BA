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
  navUp: boolean;
  navDown: boolean;
  navLeft: boolean;
  navRight: boolean;
  lb: boolean;
  rb: boolean;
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
 * - Left Stick / D-Pad: Steer in race; spatial navigation in menus
 * - R2 / RT (btn 7): Accelerate
 * - L2 / LT (btn 6): Brake & Reverse (and Back in menus/modals)
 * - A (btn 0): Nitro Boost (and Activate focused item in menus)
 * - X / B (btn 2 / btn 1): Handbrake (B acts as Back in menus)
 * - Y (btn 3): Cycle 3 Camera Views
 * - LB / RB (btn 4 / btn 5): Cycle Cars / Quick Switch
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
      navUp: false,
      navDown: false,
      navLeft: false,
      navRight: false,
      lb: false,
      rb: false,
    };
  }

  const btn = (idx: number) => pad.buttons[idx] ?? { pressed: false, value: 0 };
  const isPressed = (idx: number) => {
    const b = btn(idx);
    return Boolean(b.pressed || b.value > 0.5);
  };
  const axisX = pad.axes[0] ?? 0;
  const axisY = pad.axes[1] ?? 0;

  // D-Pad (standard buttons 12-15, plus POV hat axes[9] or 8-axis axes[6..7] fallback)
  let dpadUpBtn = isPressed(12);
  let dpadDownBtn = isPressed(13);
  let dpadLeft = isPressed(14);
  let dpadRight = isPressed(15);

  if (pad.axes.length > 9) {
    const hat = pad.axes[9];
    if (Number.isFinite(hat) && hat >= -1.05 && hat <= 1.05) {
      if (hat <= -0.57 || hat > 0.86) dpadUpBtn = true;
      if (hat >= -0.86 && hat <= -0.01) dpadRight = true;
      if (hat > -0.28 && hat <= 0.57) dpadDownBtn = true;
      if (hat >= 0.29) dpadLeft = true;
    }
  }
  if (pad.axes.length >= 8) {
    const dpadAxisX = pad.axes[6] ?? 0;
    const dpadAxisY = pad.axes[7] ?? 0;
    if (dpadAxisX < -0.5) dpadLeft = true;
    if (dpadAxisX > 0.5) dpadRight = true;
    if (dpadAxisY < -0.5) dpadUpBtn = true;
    if (dpadAxisY > 0.5) dpadDownBtn = true;
  }

  let steer = -applyAnalogDeadzone(axisX, 0.14);
  if (dpadLeft && !dpadRight) steer = 1;
  else if (dpadRight && !dpadLeft) steer = -1;

  // Xbox Triggers: RT/R2 (btn 7) = race/throttle, LT/L2 (btn 6) = brake/reverse & back
  const rtBtn = btn(7);
  const ltBtn = btn(6);
  const rt = rtBtn.value > 0 ? Math.min(1, rtBtn.value) : rtBtn.pressed ? 1 : 0;
  const lt = ltBtn.value > 0 ? Math.min(1, ltBtn.value) : ltBtn.pressed ? 1 : 0;
  const dpadUp = dpadUpBtn ? 1 : 0;
  const dpadDown = dpadDownBtn ? 1 : 0;

  const throttleAmount = Math.max(rt, dpadUp);
  const brakeAmount = Math.max(lt, dpadDown);

  const navUp = Boolean(dpadUpBtn || axisY < -0.55);
  const navDown = Boolean(dpadDownBtn || axisY > 0.55);
  const navLeft = Boolean(dpadLeft || axisX < -0.55);
  const navRight = Boolean(dpadRight || axisX > 0.55);
  const lb = isPressed(4);
  const rb = isPressed(5);

  return {
    connected: true,
    throttleAmount,
    brakeAmount,
    steerAmount: steer,
    handbrake: isPressed(2) || isPressed(1), // X or B
    nitro: isPressed(0), // A = Boost
    cameraToggle: isPressed(3), // Y = Change Camera
    recover: isPressed(8) || isPressed(10), // View / L3
    pause: isPressed(9), // Menu / Start
    back: Boolean(lt > 0.55 || isPressed(1)), // L2 or B = Back
    prevCar: lb,
    nextCar: rb,
    confirm: Boolean(isPressed(0) || rt > 0.55 || isPressed(9)),
    navUp,
    navDown,
    navLeft,
    navRight,
    lb,
    rb,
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
