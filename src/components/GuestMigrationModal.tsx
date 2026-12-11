import { Coins, Cloud, Merge, ShieldCheck, X } from 'lucide-react';
import type { CareerState } from '../game/types';

interface GuestMigrationModalProps {
  guestCareer: CareerState;
  cloudCareer: CareerState;
  cloudHasData: boolean;
  onImportAndMerge: () => void;
  onKeepCloudOnly: () => void;
}

export function GuestMigrationModal({
  guestCareer,
  cloudCareer,
  cloudHasData,
  onImportAndMerge,
  onKeepCloudOnly,
}: GuestMigrationModalProps) {
  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-2.5 sm:p-4 safe-pt safe-pb safe-px"
      style={{ backgroundColor: 'rgba(10, 12, 16, 0.84)' }}
      role="dialog"
      aria-modal="true"
      aria-label="Import Guest Progress"
      data-testid="guest-migration-modal"
    >
      <div
        className="w-full max-w-md sm:max-w-lg rounded-lg border border-amber-400/60 p-3.5 sm:p-5 text-zinc-100 shadow-2xl max-h-[94dvh] overflow-y-auto"
        style={{ backgroundColor: 'rgba(16, 18, 24, 0.98)' }}
      >
        <div className="flex items-start justify-between gap-3 pb-2.5 border-b border-zinc-800">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-amber-400">
              Account Sync
            </div>
            <h2 className="font-display text-xl sm:text-2xl font-extrabold italic tracking-wide text-white mt-0.5">
              IMPORT GUEST PROGRESS?
            </h2>
          </div>
          <Cloud className="w-5 h-5 sm:w-6 sm:h-6 text-amber-400 shrink-0 mt-1" />
        </div>

        <p className="mt-2.5 text-xs text-zinc-300 leading-relaxed">
          We found local Drift Race Nepal progress on this browser. Would you like to merge it into your Google account without duplicating Coins or rewards?
        </p>

        <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
          <div className="rounded-md border border-amber-400/45 bg-amber-400/10 p-2.5 sm:p-3">
            <div className="text-[10px] font-bold uppercase tracking-wider text-amber-300">
              This Device (Guest)
            </div>
            <div className="mt-1 flex items-center gap-1 font-mono-tabular text-sm sm:text-base font-extrabold text-white">
              <Coins className="w-4 h-4 text-amber-400" />
              {guestCareer.coins} Coins
            </div>
            <div className="mt-0.5 text-[11px] text-zinc-300">
              {guestCareer.ownedCars.length} Cars · {guestCareer.unlockedEvents.length} Locations
            </div>
          </div>

          <div className="rounded-md border border-zinc-700 bg-zinc-900/90 p-2.5 sm:p-3">
            <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
              Cloud Account
            </div>
            <div className="mt-1 flex items-center gap-1 font-mono-tabular text-sm sm:text-base font-extrabold text-white">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              {cloudHasData ? `${cloudCareer.coins} Coins` : 'New Profile'}
            </div>
            <div className="mt-0.5 text-[11px] text-zinc-400">
              {cloudHasData
                ? `${cloudCareer.ownedCars.length} Cars · ${cloudCareer.unlockedEvents.length} Locations`
                : 'No cloud save yet'}
            </div>
          </div>
        </div>

        <div className="mt-3.5 grid grid-cols-1 sm:grid-cols-2 gap-2">
          <button
            type="button"
            data-start="true"
            data-testid="btn-migration-merge"
            onClick={onImportAndMerge}
            className="w-full min-h-[42px] inline-flex items-center justify-center gap-2 rounded-md bg-amber-400 hover:bg-amber-300 text-zinc-950 font-display text-sm sm:text-base font-extrabold italic tracking-wide px-3.5 py-2 cursor-pointer"
          >
            <Merge className="w-4 h-4" />
            <span>Import & Merge</span>
          </button>
          <button
            type="button"
            data-testid="btn-migration-cloud-only"
            onClick={onKeepCloudOnly}
            className="w-full min-h-[42px] inline-flex items-center justify-center gap-2 rounded-md border border-zinc-600 bg-zinc-900 hover:bg-zinc-800 text-zinc-200 font-semibold text-xs px-3.5 py-2 cursor-pointer"
          >
            <X className="w-4 h-4" />
            <span>{cloudHasData ? 'Use Cloud Save Only' : 'Start Fresh Account'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
