import { useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export function PWAInstallButton() {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        data-testid="btn-pwa-install"
        onClick={() => void install()}
        className="w-full min-h-[38px] inline-flex items-center justify-center gap-2 rounded-md border border-amber-400/70 bg-amber-400/15 hover:bg-amber-400/25 text-amber-200 font-semibold text-xs py-2 cursor-pointer"
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span>Install App / Add Home Screen Icon</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          data-testid="btn-pwa-ios-guide"
          onClick={() => setShowIOSGuide(true)}
          className="w-full min-h-[38px] inline-flex items-center justify-center gap-2 rounded-md border border-amber-400/60 bg-amber-400/12 hover:bg-amber-400/20 text-amber-200 font-semibold text-xs py-2 cursor-pointer"
        >
          <Smartphone className="w-3.5 h-3.5 shrink-0" />
          <span>Add Home Screen Icon (iOS)</span>
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 safe-pt safe-pb safe-px"
            style={{ backgroundColor: 'rgba(8, 10, 14, 0.84)' }}
            role="dialog"
            aria-modal="true"
            aria-label="Add to Home Screen on iOS"
          >
            <div
              className="w-full max-w-sm rounded-lg border border-zinc-700 p-4 text-zinc-100 shadow-2xl"
              style={{ backgroundColor: 'rgba(16, 18, 24, 0.98)' }}
            >
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-stone-800">
                <h3 className="font-display text-base font-extrabold italic tracking-wide text-amber-400">
                  ADD TO HOME SCREEN
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Close guide"
                  className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded border border-stone-700 bg-stone-900 text-stone-200 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="mt-2.5 text-xs leading-relaxed text-stone-300">
                1. Tap the <strong className="text-white">Share</strong> button in Safari&apos;s toolbar.
                <br />
                2. Scroll down and tap <strong className="text-amber-300">Add to Home Screen</strong>.
                <br />
                3. Launch from your Home Screen with the full Drift Race Nepal app icon.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-3.5 w-full min-h-[38px] rounded border border-stone-600 bg-stone-800 hover:bg-stone-700 text-stone-100 text-xs font-semibold cursor-pointer"
              >
                Got it
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}
