import { useEffect, useState, type PointerEvent, type TouchEvent } from 'react';

interface OrientationOverlayProps {
  visible: boolean;
  pausedMidRace?: boolean;
}

export function OrientationOverlay({
  visible,
  pausedMidRace = false,
}: OrientationOverlayProps) {
  const [rendered, setRendered] = useState(visible);
  const [fadingIn, setFadingIn] = useState(visible);

  useEffect(() => {
    if (visible) {
      setRendered(true);
      const raf = window.requestAnimationFrame(() => setFadingIn(true));
      return () => window.cancelAnimationFrame(raf);
    }
    setFadingIn(false);
    const timer = window.setTimeout(() => setRendered(false), 220);
    return () => window.clearTimeout(timer);
  }, [visible]);

  if (!rendered) return null;

  const stopUnderlyingTap = (
    e: PointerEvent<HTMLDivElement> | TouchEvent<HTMLDivElement>
  ) => {
    e.stopPropagation();
  };

  return (
    <div
      data-testid="orientation-overlay"
      role="dialog"
      aria-modal={visible}
      aria-hidden={!visible}
      aria-label="Rotate your phone to play"
      onPointerDown={visible ? stopUnderlyingTap : undefined}
      onTouchStart={visible ? stopUnderlyingTap : undefined}
      className={`fixed inset-0 z-50 flex flex-col items-center justify-center safe-pt safe-pb safe-px transition-opacity duration-200 ${
        visible && fadingIn
          ? 'opacity-100 pointer-events-auto'
          : 'opacity-0 pointer-events-none'
      }`}
      style={{
        backgroundColor: 'rgba(8, 10, 14, 0.88)',
        touchAction: 'none',
      }}
    >
      <div className="flex flex-col items-center justify-center text-center max-w-xs px-4">
        {/* Centered Phone + Two Curved Orbiting Arrows Graphic */}
        <div className="relative w-40 h-40 sm:w-44 sm:h-44 flex items-center justify-center">
          {/* Two curved directional arrows rotating smoothly around phone */}
          <svg
            viewBox="0 0 180 180"
            className="w-full h-full orientation-arrows-anim"
            aria-hidden="true"
          >
            {/* Top-left to top-right curved arrow */}
            <path
              d="M 38 74 A 56 56 0 0 1 134 50"
              fill="none"
              stroke="#6b7280"
              strokeWidth="12"
              strokeLinecap="round"
            />
            <polygon points="146,56 122,56 135,34" fill="#6b7280" />

            {/* Bottom-right to bottom-left curved arrow */}
            <path
              d="M 142 106 A 56 56 0 0 1 46 130"
              fill="none"
              stroke="#6b7280"
              strokeWidth="12"
              strokeLinecap="round"
            />
            <polygon points="34,124 58,124 45,146" fill="#6b7280" />
          </svg>

          {/* Centered Phone Icon tilting smoothly back & forth */}
          <svg
            viewBox="0 0 80 120"
            className="absolute w-14 h-20 orientation-phone-anim drop-shadow-[0_6px_18px_rgba(0,0,0,0.65)]"
            aria-hidden="true"
          >
            <rect
              x="16"
              y="10"
              width="48"
              height="100"
              rx="9"
              fill="#f4f4f5"
            />
            <rect
              x="21"
              y="20"
              width="38"
              height="76"
              rx="4"
              fill="#111318"
            />
            <rect
              x="33"
              y="14"
              width="14"
              height="2.5"
              rx="1.25"
              fill="#52525b"
            />
            <circle cx="40" cy="102.5" r="2.8" fill="#52525b" />
          </svg>
        </div>

        <p className="mt-4 font-display text-xl sm:text-2xl font-extrabold italic tracking-wide text-zinc-100">
          Rotate your phone to play.
        </p>
        {pausedMidRace && (
          <p className="mt-1.5 text-xs font-medium text-amber-300/90">
            Race safely paused — turn horizontal to resume.
          </p>
        )}
      </div>
    </div>
  );
}
