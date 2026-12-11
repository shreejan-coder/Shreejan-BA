import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { Flame } from 'lucide-react';
import {
  MultiTouchInputState,
  type MergedTouchInputs,
  type TouchActionType,
} from '../game/inputMode';

interface TouchControlsOverlayProps {
  visible: boolean;
  nitroPct: number;
  nitroActive: boolean;
  onChangeInputs: (inputs: MergedTouchInputs) => void;
}

const CONTROL_BUTTON_STYLE: CSSProperties = {
  touchAction: 'none',
  WebkitTouchCallout: 'none',
  WebkitUserSelect: 'none',
  userSelect: 'none',
  WebkitTapHighlightColor: 'transparent',
};

export function TouchControlsOverlay({
  visible,
  nitroPct,
  nitroActive,
  onChangeInputs,
}: TouchControlsOverlayProps) {
  const trackerRef = useRef<MultiTouchInputState>(new MultiTouchInputState());
  const [activeButtons, setActiveButtons] = useState({
    left: false,
    right: false,
    throttle: false,
    brake: false,
    handbrake: false,
    nitro: false,
  });

  const flushInputs = useCallback(() => {
    const merged = trackerRef.current.toInputs();
    onChangeInputs(merged);
    setActiveButtons({
      left: merged.left,
      right: merged.right,
      throttle: merged.throttle,
      brake: merged.brake,
      handbrake: merged.handbrake,
      nitro: merged.nitro,
    });
  }, [onChangeInputs]);

  const releaseAll = useCallback((forceFlush = false) => {
    const hadActive = trackerRef.current.getActiveCount() > 0;
    trackerRef.current.releaseAll();
    if (hadActive || forceFlush) {
      flushInputs();
    }
  }, [flushInputs]);

  useEffect(() => {
    if (!visible) {
      releaseAll(true);
    }
  }, [visible, releaseAll]);

  useEffect(() => {
    const onBlur = () => releaseAll(true);
    const onVis = () => {
      if (document.hidden) releaseAll(true);
    };
    const onWindowPointerEnd = (e: PointerEvent) => {
      if (trackerRef.current.releasePointer(e.pointerId)) {
        flushInputs();
      }
    };
    const onDocumentTouchSync = (e: TouchEvent) => {
      if (e.touches.length === 0 && trackerRef.current.getActiveCount() > 0) {
        releaseAll(true);
      }
    };
    window.addEventListener('blur', onBlur);
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('pointerup', onWindowPointerEnd, true);
    window.addEventListener('pointercancel', onWindowPointerEnd, true);
    document.addEventListener('touchend', onDocumentTouchSync, true);
    document.addEventListener('touchcancel', onDocumentTouchSync, true);
    return () => {
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('pointerup', onWindowPointerEnd, true);
      window.removeEventListener('pointercancel', onWindowPointerEnd, true);
      document.removeEventListener('touchend', onDocumentTouchSync, true);
      document.removeEventListener('touchcancel', onDocumentTouchSync, true);
      releaseAll(true);
    };
  }, [releaseAll, flushInputs]);

  if (!visible) return null;

  const handlePointerRelease = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (trackerRef.current.releasePointer(e.pointerId)) {
      flushInputs();
    }
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore capture unavailability
    }
    e.currentTarget.blur();
  };

  const handleActionDown = (action: Exclude<TouchActionType, 'steer'>) => (
    e: ReactPointerEvent<HTMLButtonElement>
  ) => {
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore capture unavailability
    }
    trackerRef.current.setPointer(e.pointerId, action);
    flushInputs();
  };

  const nitroReady = nitroPct > 0.08;

  return (
    <div
      data-testid="touch-controls-overlay"
      className="fixed inset-0 z-10 pointer-events-none select-none"
      style={{
        WebkitUserSelect: 'none',
        userSelect: 'none',
        WebkitTouchCallout: 'none',
      }}
    >
      {/* Lower-Left Steering: Left & Right Arrow Buttons Only */}
      <div
        className="pointer-events-auto fixed flex items-center gap-3 sm:gap-4"
        style={{
          touchAction: 'none',
          left: 'max(0.85rem, env(safe-area-inset-left))',
          bottom: 'max(0.85rem, env(safe-area-inset-bottom))',
        }}
      >
        <button
          type="button"
          tabIndex={-1}
          data-allow-longpress="true"
          data-testid="touch-btn-steer-left"
          aria-label="Steer Left"
          onPointerDown={handleActionDown('steer_left')}
          onPointerUp={handlePointerRelease}
          onPointerCancel={handlePointerRelease}
          onLostPointerCapture={handlePointerRelease}
          onDragStart={(e) => e.preventDefault()}
          onContextMenu={(e) => e.preventDefault()}
          className={`bg-transparent border-0 p-0 m-0 cursor-pointer transition-transform duration-75 focus:outline-none ${
            activeButtons.left ? 'scale-90 brightness-90' : 'scale-100'
          }`}
          style={CONTROL_BUTTON_STYLE}
        >
          <img
            src="/assets/controls/steer_left.png"
            alt=""
            draggable={false}
            className="w-[68px] h-[68px] sm:w-[78px] sm:h-[78px] object-contain pointer-events-none select-none drop-shadow-[0_4px_10px_rgba(0,0,0,0.5)]"
          />
        </button>

        <button
          type="button"
          tabIndex={-1}
          data-allow-longpress="true"
          data-testid="touch-btn-steer-right"
          aria-label="Steer Right"
          onPointerDown={handleActionDown('steer_right')}
          onPointerUp={handlePointerRelease}
          onPointerCancel={handlePointerRelease}
          onLostPointerCapture={handlePointerRelease}
          onDragStart={(e) => e.preventDefault()}
          onContextMenu={(e) => e.preventDefault()}
          className={`bg-transparent border-0 p-0 m-0 cursor-pointer transition-transform duration-75 focus:outline-none ${
            activeButtons.right ? 'scale-90 brightness-90' : 'scale-100'
          }`}
          style={CONTROL_BUTTON_STYLE}
        >
          <img
            src="/assets/controls/steer_right.png"
            alt=""
            draggable={false}
            className="w-[68px] h-[68px] sm:w-[78px] sm:h-[78px] object-contain pointer-events-none select-none drop-shadow-[0_4px_10px_rgba(0,0,0,0.5)]"
          />
        </button>
      </div>

      {/* Lower-Right Thumb Cluster: Drift + Nitro above Transparent Brake & Gas Pedals */}
      <div
        className="pointer-events-auto fixed flex flex-col items-end gap-2.5 sm:gap-3"
        style={{
          touchAction: 'none',
          right: 'max(0.85rem, env(safe-area-inset-right))',
          bottom: 'max(0.75rem, env(safe-area-inset-bottom))',
        }}
      >
        {/* Secondary Action Row: Nitro Boost (left) + Drift (right) */}
        <div className="flex items-center justify-end gap-4 sm:gap-5">
          <button
            type="button"
            tabIndex={-1}
            data-allow-longpress="true"
            data-testid="touch-btn-nitro"
            aria-label="Activate Nitro Boost"
            onPointerDown={handleActionDown('nitro')}
            onPointerUp={handlePointerRelease}
            onPointerCancel={handlePointerRelease}
            onLostPointerCapture={handlePointerRelease}
            onDragStart={(e) => e.preventDefault()}
            onContextMenu={(e) => e.preventDefault()}
            className={`w-[56px] h-[56px] sm:w-[64px] sm:h-[64px] rounded-full border-[3px] flex flex-col items-center justify-center font-display text-[10px] font-extrabold italic tracking-wider uppercase shadow-xl transition-transform duration-75 cursor-pointer focus:outline-none ${
              nitroActive || activeButtons.nitro
                ? 'scale-90 border-cyan-200 bg-cyan-400 text-zinc-950'
                : nitroReady
                  ? 'border-[#b4c2ae] text-cyan-200'
                  : 'border-[#96a392]/70 text-zinc-400'
            }`}
            style={{
              ...CONTROL_BUTTON_STYLE,
              backgroundColor:
                nitroActive || activeButtons.nitro
                  ? undefined
                  : 'rgba(54, 57, 61, 0.92)',
            }}
          >
            <Flame className="w-4 h-4 shrink-0" />
            <span className="leading-none mt-0.5">NITRO</span>
          </button>

          <button
            type="button"
            tabIndex={-1}
            data-allow-longpress="true"
            data-testid="touch-btn-handbrake"
            aria-label="Handbrake Drift"
            onPointerDown={handleActionDown('handbrake')}
            onPointerUp={handlePointerRelease}
            onPointerCancel={handlePointerRelease}
            onLostPointerCapture={handlePointerRelease}
            onDragStart={(e) => e.preventDefault()}
            onContextMenu={(e) => e.preventDefault()}
            className={`bg-transparent border-0 p-0 m-0 cursor-pointer transition-transform duration-75 focus:outline-none ${
              activeButtons.handbrake ? 'scale-90 brightness-90' : 'scale-100'
            }`}
            style={CONTROL_BUTTON_STYLE}
          >
            <img
              src="/assets/controls/btn_drift.png"
              alt=""
              draggable={false}
              className="w-[56px] h-[56px] sm:w-[64px] sm:h-[64px] object-contain pointer-events-none select-none drop-shadow-[0_4px_10px_rgba(0,0,0,0.55)]"
            />
          </button>
        </div>

        {/* Primary Pedal Row: Transparent Brake (left of Gas) & Transparent Gas (right) with generous thumb gap */}
        <div className="flex items-end justify-end gap-6 sm:gap-8">
          <button
            type="button"
            tabIndex={-1}
            data-allow-longpress="true"
            data-testid="touch-btn-brake"
            aria-label="Brake or Reverse"
            onPointerDown={handleActionDown('brake')}
            onPointerUp={handlePointerRelease}
            onPointerCancel={handlePointerRelease}
            onLostPointerCapture={handlePointerRelease}
            onDragStart={(e) => e.preventDefault()}
            onContextMenu={(e) => e.preventDefault()}
            className={`bg-transparent border-0 p-0 m-0 cursor-pointer transition-transform duration-75 focus:outline-none ${
              activeButtons.brake ? 'scale-95 brightness-90 opacity-90' : 'scale-100'
            }`}
            style={CONTROL_BUTTON_STYLE}
          >
            <img
              src="/assets/controls/pedal_brake.png"
              alt=""
              draggable={false}
              className="h-[74px] sm:h-[88px] w-auto object-contain pointer-events-none select-none drop-shadow-[0_3px_8px_rgba(0,0,0,0.55)]"
            />
          </button>

          <button
            type="button"
            tabIndex={-1}
            data-allow-longpress="true"
            data-testid="touch-btn-throttle"
            aria-label="Accelerate Gas"
            onPointerDown={handleActionDown('throttle')}
            onPointerUp={handlePointerRelease}
            onPointerCancel={handlePointerRelease}
            onLostPointerCapture={handlePointerRelease}
            onDragStart={(e) => e.preventDefault()}
            onContextMenu={(e) => e.preventDefault()}
            className={`bg-transparent border-0 p-0 m-0 cursor-pointer transition-transform duration-75 focus:outline-none ${
              activeButtons.throttle ? 'scale-95 brightness-90 opacity-90' : 'scale-100'
            }`}
            style={CONTROL_BUTTON_STYLE}
          >
            <img
              src="/assets/controls/pedal_gas.png"
              alt=""
              draggable={false}
              className="h-[84px] sm:h-[98px] w-auto object-contain pointer-events-none select-none drop-shadow-[0_3px_8px_rgba(0,0,0,0.55)]"
            />
          </button>
        </div>
      </div>
    </div>
  );
}
