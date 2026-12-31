import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { AlertTriangle, Check, RotateCcw, X } from 'lucide-react';
import {
  MultiTouchInputState,
  type MergedTouchInputs,
  type TouchActionType,
} from '../game/inputMode';
import {
  clampNormalizedCoord,
  cloneDefaultMobileControlsConfig,
  findOverlappingButtons,
  MOBILE_BUTTON_IDS,
  MOBILE_CONTROL_ASSETS,
  preloadMobileControlAssets,
  type MobileControlButtonId,
  type MobileControlsConfig,
} from '../game/mobileControls';

export interface AttackTouchControlsProps {
  enabled: boolean;
  heldItemLabel: string | null;
  heldItemColor?: string;
  abilityLabel: string;
  abilityColor?: string;
  abilityCooldownSec: number;
  discardProgress?: number;
  onItemDown: () => void;
  onItemUp: () => void;
  onAbilityTap: () => void;
}

interface TouchControlsOverlayProps {
  visible: boolean;
  editMode?: boolean;
  config: MobileControlsConfig;
  nitroPct: number;
  nitroActive: boolean;
  attackControls?: AttackTouchControlsProps | null;
  onChangeInputs: (inputs: MergedTouchInputs) => void;
  onPause?: () => void;
  onCycleCamera?: () => void;
  onSaveConfig?: (next: MobileControlsConfig) => void;
  onCancelEdit?: () => void;
}

const CONTROL_BUTTON_STYLE: CSSProperties = {
  touchAction: 'none',
  WebkitTouchCallout: 'none',
  WebkitUserSelect: 'none',
  userSelect: 'none',
  WebkitTapHighlightColor: 'transparent',
};

const DRIVING_ACTION_MAP: Partial<
  Record<MobileControlButtonId, Exclude<TouchActionType, 'steer'>>
> = {
  steering_left: 'steer_left',
  steering_right: 'steer_right',
  handbrake: 'handbrake',
  nitro: 'nitro',
  brake: 'brake',
  accelerator: 'throttle',
};

const TEST_ID_MAP: Record<MobileControlButtonId, string> = {
  steering_left: 'touch-btn-steer-left',
  steering_right: 'touch-btn-steer-right',
  handbrake: 'touch-btn-handbrake',
  nitro: 'touch-btn-nitro',
  brake: 'touch-btn-brake',
  accelerator: 'touch-btn-throttle',
  pause: 'touch-btn-pause',
  camera: 'touch-btn-camera',
};

export function TouchControlsOverlay({
  visible,
  editMode = false,
  config,
  nitroPct,
  nitroActive,
  attackControls = null,
  onChangeInputs,
  onPause,
  onCycleCamera,
  onSaveConfig,
  onCancelEdit,
}: TouchControlsOverlayProps) {
  const trackerRef = useRef<MultiTouchInputState>(new MultiTouchInputState());
  const itemPointerRef = useRef<number | null>(null);
  const [itemPressed, setItemPressed] = useState(false);
  const [abilityPressed, setAbilityPressed] = useState(false);
  const [activeButtons, setActiveButtons] = useState({
    left: false,
    right: false,
    throttle: false,
    brake: false,
    handbrake: false,
    nitro: false,
    pause: false,
    camera: false,
  });

  // Edit mode draft state
  const [draftConfig, setDraftConfig] = useState<MobileControlsConfig>(config);
  const [selectedId, setSelectedId] = useState<MobileControlButtonId>('accelerator');
  const dragStateRef = useRef<{
    id: MobileControlButtonId;
    pointerId: number;
  } | null>(null);
  const [viewport, setViewport] = useState({
    w: typeof window !== 'undefined' ? window.innerWidth : 844,
    h: typeof window !== 'undefined' ? window.innerHeight : 390,
  });

  useEffect(() => {
    preloadMobileControlAssets();
  }, []);

  useEffect(() => {
    if (editMode) {
      setDraftConfig({
        ...config,
        buttons: { ...config.buttons },
      });
    }
  }, [editMode, config]);

  useEffect(() => {
    const onResize = () => {
      setViewport({ w: window.innerWidth || 844, h: window.innerHeight || 390 });
    };
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
    };
  }, []);

  const triggerHaptic = useCallback(() => {
    if (!config.hapticsEnabled) return;
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(12);
      }
    } catch {
      // Ignore unsupported vibrate errors
    }
  }, [config.hapticsEnabled]);

  const onChangeInputsRef = useRef(onChangeInputs);
  onChangeInputsRef.current = onChangeInputs;
  const attackControlsRef = useRef(attackControls);
  attackControlsRef.current = attackControls;

  const flushInputs = useCallback(() => {
    const merged = trackerRef.current.toInputs();
    onChangeInputsRef.current(merged);
    setActiveButtons((prev) => {
      if (
        prev.left === merged.left &&
        prev.right === merged.right &&
        prev.throttle === merged.throttle &&
        prev.brake === merged.brake &&
        prev.handbrake === merged.handbrake &&
        prev.nitro === merged.nitro
      ) {
        return prev;
      }
      return {
        ...prev,
        left: merged.left,
        right: merged.right,
        throttle: merged.throttle,
        brake: merged.brake,
        handbrake: merged.handbrake,
        nitro: merged.nitro,
      };
    });
  }, []);

  const releaseAll = useCallback(
    (forceFlush = false) => {
      if (itemPointerRef.current !== null) {
        itemPointerRef.current = null;
        setItemPressed(false);
        attackControlsRef.current?.onItemUp();
      }
      const hadActive = trackerRef.current.getActiveCount() > 0;
      trackerRef.current.releaseAll();
      if (hadActive || forceFlush) {
        flushInputs();
      }
    },
    [flushInputs]
  );

  useEffect(() => {
    if (!visible || editMode) {
      releaseAll(true);
    }
  }, [visible, editMode, releaseAll]);

  useEffect(() => {
    const onBlur = () => releaseAll(true);
    const onVis = () => {
      if (document.hidden) releaseAll(true);
    };
    const onOrient = () => releaseAll(true);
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
    window.addEventListener('orientationchange', onOrient);
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('pointerup', onWindowPointerEnd, true);
    window.addEventListener('pointercancel', onWindowPointerEnd, true);
    document.addEventListener('touchend', onDocumentTouchSync, true);
    document.addEventListener('touchcancel', onDocumentTouchSync, true);
    return () => {
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('orientationchange', onOrient);
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('pointerup', onWindowPointerEnd, true);
      window.removeEventListener('pointercancel', onWindowPointerEnd, true);
      document.removeEventListener('touchend', onDocumentTouchSync, true);
      document.removeEventListener('touchcancel', onDocumentTouchSync, true);
      releaseAll(true);
    };
  }, [releaseAll, flushInputs]);

  const activeConfig = editMode ? draftConfig : config;

  const overlaps = useMemo(
    () => (editMode ? findOverlappingButtons(draftConfig, viewport.w, viewport.h) : []),
    [editMode, draftConfig, viewport.w, viewport.h]
  );
  const overlappingSet = useMemo(() => {
    const s = new Set<MobileControlButtonId>();
    for (const [a, b] of overlaps) {
      s.add(a);
      s.add(b);
    }
    return s;
  }, [overlaps]);

  if (!visible && !editMode) return null;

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

  const handleActionDown =
    (id: MobileControlButtonId) => (e: ReactPointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      if (editMode) {
        setSelectedId(id);
        dragStateRef.current = { id, pointerId: e.pointerId };
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // Ignore
        }
        return;
      }

      if (id === 'pause') {
        setActiveButtons((prev) => ({ ...prev, pause: true }));
        triggerHaptic();
        window.setTimeout(() => setActiveButtons((prev) => ({ ...prev, pause: false })), 120);
        onPause?.();
        return;
      }
      if (id === 'camera') {
        setActiveButtons((prev) => ({ ...prev, camera: true }));
        triggerHaptic();
        window.setTimeout(() => setActiveButtons((prev) => ({ ...prev, camera: false })), 120);
        onCycleCamera?.();
        return;
      }

      const action = DRIVING_ACTION_MAP[id];
      if (!action) return;
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore capture unavailability
      }
      triggerHaptic();
      trackerRef.current.setPointer(e.pointerId, action);
      flushInputs();
    };

  const handleDragMove =
    (id: MobileControlButtonId) => (e: ReactPointerEvent<HTMLButtonElement>) => {
      if (!editMode) return;
      const drag = dragStateRef.current;
      if (!drag || drag.id !== id || drag.pointerId !== e.pointerId) return;
      e.preventDefault();
      const nx = clampNormalizedCoord(e.clientX / Math.max(1, viewport.w));
      const ny = clampNormalizedCoord(e.clientY / Math.max(1, viewport.h));
      setDraftConfig((prev) => ({
        ...prev,
        buttons: {
          ...prev.buttons,
          [id]: {
            ...prev.buttons[id],
            x: nx,
            y: ny,
          },
        },
      }));
    };

  const handleDragEnd = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (!editMode) {
      handlePointerRelease(e);
      return;
    }
    dragStateRef.current = null;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore
    }
  };

  const isButtonPressed = (id: MobileControlButtonId): boolean => {
    if (editMode) return false;
    switch (id) {
      case 'steering_left':
        return activeButtons.left;
      case 'steering_right':
        return activeButtons.right;
      case 'accelerator':
        return activeButtons.throttle;
      case 'brake':
        return activeButtons.brake;
      case 'handbrake':
        return activeButtons.handbrake;
      case 'nitro':
        return activeButtons.nitro || nitroActive;
      case 'pause':
        return activeButtons.pause;
      case 'camera':
        return activeButtons.camera;
    }
  };

  // Scale down gently on ultra-short landscape phones so buttons stay proportional
  const viewportScale = Math.max(0.76, Math.min(1.12, Math.min(viewport.w / 844, viewport.h / 390)));
  const selectedBtn = draftConfig.buttons[selectedId];
  const selectedAsset = MOBILE_CONTROL_ASSETS[selectedId];
  const nitroReady = nitroPct > 0.08;

  return (
    <div
      data-testid={editMode ? 'touch-controls-editor' : 'touch-controls-overlay'}
      onContextMenu={(e) => e.preventDefault()}
      onDragStart={(e) => e.preventDefault()}
      className={`mobile-controls fixed inset-0 select-none ${
        editMode ? 'z-40 pointer-events-auto bg-black/55' : 'z-10 pointer-events-none'
      }`}
      style={{
        WebkitUserSelect: 'none',
        userSelect: 'none',
        WebkitTouchCallout: 'none',
      }}
    >
      {/* Top Edit Control Layout Toolbar */}
      {editMode && (
        <div
          className="fixed top-2 left-1/2 -translate-x-1/2 z-50 w-[min(96vw,560px)] rounded-lg border border-amber-400/60 px-3 py-2 text-zinc-100 shadow-2xl"
          style={{ backgroundColor: 'rgba(14, 16, 22, 0.94)' }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-display font-extrabold italic tracking-wide text-amber-300 uppercase">
              Edit Controls · <span className="text-white not-italic">{selectedAsset.label}</span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                data-testid="btn-touch-reset"
                onClick={() => setDraftConfig(cloneDefaultMobileControlsConfig())}
                className="min-h-[30px] inline-flex items-center gap-1 rounded border border-stone-600 bg-stone-800 hover:bg-stone-700 px-2 text-[11px] font-semibold cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                Reset
              </button>
              <button
                type="button"
                data-testid="btn-touch-cancel"
                onClick={() => onCancelEdit?.()}
                className="min-h-[30px] inline-flex items-center gap-1 rounded border border-stone-600 bg-stone-900 hover:bg-stone-800 px-2 text-[11px] font-semibold cursor-pointer"
              >
                <X className="w-3 h-3" />
                Cancel
              </button>
              <button
                type="button"
                data-testid="btn-touch-save"
                onClick={() => onSaveConfig?.(draftConfig)}
                className="min-h-[30px] inline-flex items-center gap-1 rounded bg-amber-400 hover:bg-amber-300 text-stone-950 px-2.5 text-[11px] font-bold cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                Save
              </button>
            </div>
          </div>

          <div className="mt-2 grid grid-cols-2 gap-3 text-[11px] text-zinc-300">
            <label className="flex items-center gap-2">
              <span className="shrink-0">Size</span>
              <input
                type="range"
                min={0.7}
                max={1.5}
                step={0.05}
                value={selectedBtn.scale ?? 1}
                onChange={(e) => {
                  const val = parseFloat(e.target.value);
                  setDraftConfig((prev) => ({
                    ...prev,
                    buttons: {
                      ...prev.buttons,
                      [selectedId]: { ...prev.buttons[selectedId], scale: val },
                    },
                  }));
                }}
                className="w-full accent-amber-400 cursor-pointer"
              />
              <span className="font-mono-tabular w-9 text-right">
                {Math.round((selectedBtn.scale ?? 1) * 100)}%
              </span>
            </label>
            <label className="flex items-center gap-2">
              <span className="shrink-0">Alpha</span>
              <input
                type="range"
                min={0.2}
                max={1.0}
                step={0.05}
                value={selectedBtn.opacity ?? draftConfig.opacity}
                onChange={(e) => {
                  const val = parseFloat(e.target.value);
                  setDraftConfig((prev) => ({
                    ...prev,
                    buttons: {
                      ...prev.buttons,
                      [selectedId]: { ...prev.buttons[selectedId], opacity: val },
                    },
                  }));
                }}
                className="w-full accent-amber-400 cursor-pointer"
              />
              <span className="font-mono-tabular w-9 text-right">
                {Math.round((selectedBtn.opacity ?? draftConfig.opacity) * 100)}%
              </span>
            </label>
          </div>

          {overlaps.length > 0 && (
            <div className="mt-1.5 flex items-center gap-1.5 text-[10px] font-semibold text-amber-300">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>
                Overlap detected:{' '}
                {overlaps
                  .slice(0, 2)
                  .map(([a, b]) => `${MOBILE_CONTROL_ASSETS[a].label} & ${MOBILE_CONTROL_ASSETS[b].label}`)
                  .join(', ')}
              </span>
            </div>
          )}
        </div>
      )}

      {/* Render all 8 extracted PNG control buttons cleanly using normalized coords */}
      {MOBILE_BUTTON_IDS.map((id) => {
        const asset = MOBILE_CONTROL_ASSETS[id];
        const layout = activeConfig.buttons[id];
        const totalScale = activeConfig.scale * (layout.scale ?? 1) * viewportScale;
        const w = Math.round(asset.baseWidthPx * totalScale);
        const h = Math.round(asset.baseHeightPx * totalScale);
        const pressed = isButtonPressed(id);
        const baseOpacity = layout.opacity ?? activeConfig.opacity;
        const restingOpacity = Math.max(0.45, Math.min(0.92, baseOpacity + 0.14));
        const effectiveOpacity = editMode
          ? Math.max(0.7, baseOpacity)
          : pressed
            ? 0.96
            : id === 'nitro' && !nitroReady
              ? Math.max(0.24, restingOpacity * 0.56)
              : restingOpacity;

        const isSelected = editMode && selectedId === id;
        const isOverlapping = editMode && overlappingSet.has(id);

        return (
          <button
            key={id}
            type="button"
            tabIndex={-1}
            data-allow-longpress="true"
            data-testid={TEST_ID_MAP[id]}
            aria-label={asset.label}
            onPointerDown={handleActionDown(id)}
            onPointerMove={handleDragMove(id)}
            onPointerUp={handleDragEnd}
            onPointerCancel={handleDragEnd}
            onLostPointerCapture={handleDragEnd}
            onDragStart={(e) => e.preventDefault()}
            onContextMenu={(e) => e.preventDefault()}
            className={`pointer-events-auto fixed bg-transparent border-0 p-0 m-0 flex items-center justify-center focus:outline-none ${
              editMode ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'
            } ${isSelected ? 'ring-2 ring-amber-400 rounded-lg' : ''} ${
              isOverlapping && !isSelected ? 'ring-2 ring-red-400 rounded-lg' : ''
            }`}
            style={{
              ...CONTROL_BUTTON_STYLE,
              left: `clamp(calc(env(safe-area-inset-left) + ${Math.ceil(w * 0.5 + 8)}px), ${layout.x * 100}%, calc(100% - env(safe-area-inset-right) - ${Math.ceil(w * 0.5 + 8)}px))`,
              top: `clamp(calc(env(safe-area-inset-top) + ${Math.ceil(h * 0.5 + 8)}px), ${layout.y * 100}%, calc(100% - env(safe-area-inset-bottom) - ${Math.ceil(h * 0.5 + 8)}px))`,
              width: `${w}px`,
              height: `${h}px`,
              opacity: effectiveOpacity,
              transform: `translate(-50%, -50%) scale(${pressed ? 0.93 : 1})`,
              transition: editMode ? 'none' : 'transform 70ms ease-out, opacity 85ms ease-out',
            }}
          >
            <img
              src={`${asset.src}?v=2`}
              alt=""
              draggable={false}
              onContextMenu={(e) => e.preventDefault()}
              onDragStart={(e) => e.preventDefault()}
              className="w-full h-full object-contain pointer-events-none select-none"
              style={{
                WebkitTouchCallout: 'none',
                WebkitUserSelect: 'none',
                userSelect: 'none',
              }}
            />
          </button>
        );
      })}

      {/* Attack-only right-thumb Item & Ability controls (never shown outside Attack mode) */}
      {!editMode && attackControls?.enabled && (
        <div
          data-testid="attack-touch-controls"
          className="fixed z-20 pointer-events-none flex items-center gap-2.5"
          style={{
            right: 'calc(env(safe-area-inset-right) + 18px)',
            bottom: 'calc(env(safe-area-inset-bottom) + 178px)',
          }}
        >
          <button
            type="button"
            tabIndex={-1}
            data-testid="touch-btn-attack-ability"
            aria-label={`Use ability ${attackControls.abilityLabel}`}
            onPointerDown={(e) => {
              e.preventDefault();
              triggerHaptic();
              setAbilityPressed(true);
              attackControls.onAbilityTap();
              window.setTimeout(() => setAbilityPressed(false), 120);
            }}
            onPointerCancel={() => setAbilityPressed(false)}
            onContextMenu={(e) => e.preventDefault()}
            className="pointer-events-auto flex flex-col items-center justify-center rounded-xl border-2 px-2 py-1 text-center font-bold shadow-lg cursor-pointer"
            style={{
              ...CONTROL_BUTTON_STYLE,
              width: 62,
              height: 54,
              backgroundColor: 'rgba(12, 18, 26, 0.84)',
              borderColor:
                attackControls.abilityCooldownSec <= 0.05
                  ? attackControls.abilityColor ?? '#f59e0b'
                  : 'rgba(100, 116, 139, 0.6)',
              color:
                attackControls.abilityCooldownSec <= 0.05
                  ? attackControls.abilityColor ?? '#fbbf24'
                  : '#94a3b8',
              transform: `scale(${abilityPressed ? 0.92 : 1})`,
              transition: 'transform 70ms ease-out',
            }}
          >
            <span className="text-[8px] uppercase tracking-wider text-zinc-400">ABIL</span>
            <span className="text-[10px] leading-tight font-extrabold font-mono-tabular">
              {attackControls.abilityCooldownSec > 0.05
                ? `${Math.ceil(attackControls.abilityCooldownSec)}s`
                : attackControls.abilityLabel}
            </span>
          </button>

          <button
            type="button"
            tabIndex={-1}
            data-testid="touch-btn-attack-item"
            aria-label={`Use item ${attackControls.heldItemLabel ?? 'Empty'}`}
            onPointerDown={(e) => {
              e.preventDefault();
              if (itemPointerRef.current !== null) return;
              itemPointerRef.current = e.pointerId;
              try {
                e.currentTarget.setPointerCapture(e.pointerId);
              } catch {
                // Ignore
              }
              triggerHaptic();
              setItemPressed(true);
              attackControls.onItemDown();
            }}
            onPointerUp={(e) => {
              if (itemPointerRef.current === e.pointerId) {
                itemPointerRef.current = null;
                setItemPressed(false);
                attackControls.onItemUp();
              }
            }}
            onPointerCancel={(e) => {
              if (itemPointerRef.current === e.pointerId) {
                itemPointerRef.current = null;
                setItemPressed(false);
                attackControls.onItemUp();
              }
            }}
            onLostPointerCapture={(e) => {
              if (itemPointerRef.current === e.pointerId) {
                itemPointerRef.current = null;
                setItemPressed(false);
                attackControls.onItemUp();
              }
            }}
            onContextMenu={(e) => e.preventDefault()}
            className="pointer-events-auto relative overflow-hidden flex flex-col items-center justify-center rounded-xl border-2 px-2 py-1 text-center font-bold shadow-lg cursor-pointer"
            style={{
              ...CONTROL_BUTTON_STYLE,
              width: 68,
              height: 58,
              backgroundColor: 'rgba(12, 18, 26, 0.86)',
              borderColor: attackControls.heldItemLabel
                ? attackControls.heldItemColor ?? '#22d3ee'
                : 'rgba(100, 116, 139, 0.6)',
              color: attackControls.heldItemLabel
                ? attackControls.heldItemColor ?? '#67e8f9'
                : '#71717a',
              transform: `scale(${itemPressed ? 0.92 : 1})`,
              transition: 'transform 70ms ease-out',
            }}
          >
            <span className="text-[8px] uppercase tracking-wider text-zinc-400">ITEM</span>
            <span className="text-[10px] leading-tight font-extrabold">
              {attackControls.heldItemLabel ?? '—'}
            </span>
            {(attackControls.discardProgress ?? 0) > 0.02 && (
              <div
                className="absolute bottom-0 left-0 h-1 bg-amber-400"
                style={{ width: `${Math.min(100, Math.round((attackControls.discardProgress ?? 0) * 100))}%` }}
              />
            )}
          </button>
        </div>
      )}
    </div>
  );
}
