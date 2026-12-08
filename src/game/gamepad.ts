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
  recover: boolean;
  pause: boolean;
  prevCar: boolean;
  nextCar: boolean;
  confirm: boolean;
}

export function applyAnalogDeadzone(value: number, deadzone = 0.14): number {
  const abs = Math.abs(value);
  if (abs <= deadzone) return 0;
  const normalized = Math.min(1, (abs - deadzone) / (1 - deadzone));
  // Subtle quadratic curve near center for smooth highway precision
  const curved = normalized * (0.65 + 0.35 * normalized);
  return Math.sign(value) * curved;
}

export function sampleStandardGamepad(pad: GamepadSample | null | undefined): GamepadControlsSnapshot {
  if (!pad || !pad.connected) {
    return {
      connected: false,
      throttleAmount: 0,
      brakeAmount: 0,
      steerAmount: 0,
      handbrake: false,
      nitro: false,
      recover: false,
      pause: false,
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

  // Right Trigger (btn 7) = throttle, Left Trigger (btn 6) = brake/reverse, plus face button fallbacks
  const rtBtn = btn(7);
  const ltBtn = btn(6);
  const rt = rtBtn.value > 0 ? Math.min(1, rtBtn.value) : rtBtn.pressed ? 1 : 0;
  const lt = ltBtn.value > 0 ? Math.min(1, ltBtn.value) : ltBtn.pressed ? 1 : 0;
  const dpadUp = btn(12).pressed ? 1 : 0;
  const dpadDown = btn(13).pressed ? 1 : 0;

  const throttleAmount = Math.max(rt, dpadUp);
  const brakeAmount = Math.max(lt, dpadDown);
  const handbrake = Boolean(btn(0).pressed || btn(2).pressed); // A/Cross or X/Square
  const nitro = Boolean(btn(1).pressed || btn(5).pressed); // B/Circle or RB/R1
  const recover = Boolean(btn(3).pressed); // Y/Triangle
  const pause = Boolean(btn(9).pressed); // Start / Options

  return {
    connected: true,
    throttleAmount,
    brakeAmount,
    steerAmount: steer,
    handbrake,
    nitro,
    recover,
    pause,
    prevCar: Boolean(btn(4).pressed || dpadLeft),
    nextCar: Boolean(btn(5).pressed || dpadRight),
    confirm: Boolean(btn(0).pressed || btn(9).pressed),
  };
}
