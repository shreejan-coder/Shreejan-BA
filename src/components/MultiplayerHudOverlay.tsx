import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Crown,
  Lightbulb,
  LogOut,
  Megaphone,
  RefreshCw,
  Users,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { CAR_COLOR_OPTIONS } from '../game/career';
import { GLB_CAR_SPEC_BY_ID } from '../game/glbCarCatalog';
import type {
  ConnectionStatus,
  RaceStandingsItem,
  RoomStateSnapshot,
} from '../multiplayer/types';

export interface MultiplayerHudOverlayProps {
  room: RoomStateSnapshot;
  localPlayerId: string;
  connectionStatus: ConnectionStatus;
  pingMs: number;
  headlightsOn: boolean;
  standings: RaceStandingsItem[];
  onToggleHeadlights: () => void;
  onHorn: () => void;
  onReconnect: () => void;
  onLeaveSession: () => void;
}

export function MultiplayerHudOverlay({
  room,
  localPlayerId,
  connectionStatus,
  pingMs,
  headlightsOn,
  standings,
  onToggleHeadlights,
  onHorn,
  onReconnect,
  onLeaveSession,
}: MultiplayerHudOverlayProps) {
  const [playersOpen, setPlayersOpen] = useState(false);
  const [leaveConfirmOpen, setLeaveConfirmOpen] = useState(false);

  // [Tab] toggles live player roster cleanly without tab-focus escaping the canvas
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'Tab') return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT')
      ) {
        return;
      }
      e.preventDefault();
      setPlayersOpen((prev) => !prev);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const standingsMap = useMemo(() => {
    const map = new Map<string, RaceStandingsItem>();
    for (const s of standings) {
      map.set(s.playerId, s);
    }
    return map;
  }, [standings]);

  const sortedPlayers = useMemo(() => {
    return [...room.players].sort((a, b) => {
      const sa = standingsMap.get(a.playerId);
      const sb = standingsMap.get(b.playerId);
      if (sa && sb) return sa.position - sb.position;
      return a.slotIndex - b.slotIndex;
    });
  }, [room.players, standingsMap]);

  const connectedCount = room.players.filter((p) => p.connected).length;

  return (
    <>
      <div
        data-testid="mp-hud-overlay"
        className="fixed top-14 right-2 md:right-auto md:left-4 md:top-12 z-10 pointer-events-none flex flex-col items-end md:items-start gap-2 safe-pt safe-px"
      >
        {/* Compact Multiplayer Action & Status Bar */}
        <div
          className="pointer-events-auto flex flex-wrap items-center gap-1.5 rounded-md border border-zinc-700/85 px-2 py-1 text-xs text-zinc-100 shadow-lg"
          style={{ backgroundColor: 'rgba(14, 16, 22, 0.88)' }}
        >
          {/* Connection & Ping Pill */}
          <div
            data-testid="mp-hud-connection-pill"
            className={`inline-flex items-center gap-1.5 rounded px-1.5 py-0.5 text-[11px] font-bold font-mono-tabular ${
              connectionStatus === 'connected'
                ? 'text-emerald-300 bg-emerald-500/15'
                : connectionStatus === 'reconnecting' || connectionStatus === 'connecting'
                  ? 'text-amber-300 bg-amber-500/15'
                  : 'text-red-300 bg-red-500/15'
            }`}
            title={`Room ${room.roomCode} (${room.settings.roomName})`}
          >
            {connectionStatus === 'connected' ? (
              <>
                <Wifi className="w-3 h-3" />
                <span>{pingMs > 0 ? `${pingMs}ms` : 'LIVE'}</span>
              </>
            ) : connectionStatus === 'reconnecting' || connectionStatus === 'connecting' ? (
              <>
                <RefreshCw className="w-3 h-3 animate-spin" />
                <span>SYNC</span>
              </>
            ) : (
              <>
                <WifiOff className="w-3 h-3" />
                <span>OFFLINE</span>
              </>
            )}
          </div>

          <span className="hidden sm:inline text-[10px] font-mono-tabular font-bold text-amber-300/95 tracking-wider px-1">
            #{room.roomCode}
          </span>

          {/* [Tab] Player List Toggle */}
          <button
            type="button"
            tabIndex={-1}
            data-testid="mp-hud-players-toggle"
            aria-expanded={playersOpen}
            aria-label={`Players in room (${connectedCount}) [Tab]`}
            onClick={(e) => {
              e.currentTarget.blur();
              setPlayersOpen((v) => !v);
            }}
            className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
              playersOpen
                ? 'border-amber-400 bg-amber-400/20 text-amber-200'
                : 'border-zinc-700 bg-zinc-900/90 hover:border-zinc-500 text-zinc-200'
            }`}
          >
            <Users className="w-3.5 h-3.5 text-amber-300" />
            <span>
              {connectedCount}/{room.settings.maxPlayers}
            </span>
            <span className="hidden sm:inline text-[10px] text-zinc-400">[Tab]</span>
          </button>

          {/* [H] Headlights Toggle */}
          <button
            type="button"
            tabIndex={-1}
            data-testid="mp-hud-btn-headlights"
            aria-pressed={headlightsOn}
            aria-label={`Toggle headlights [H] (${headlightsOn ? 'On' : 'Off'})`}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleHeadlights();
            }}
            className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
              headlightsOn
                ? 'border-amber-300 bg-amber-400/25 text-amber-200'
                : 'border-zinc-700 bg-zinc-900/90 hover:border-zinc-500 text-zinc-300'
            }`}
          >
            <Lightbulb className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">[H]</span>
          </button>

          {/* [G] Dual-Tone Horn */}
          <button
            type="button"
            tabIndex={-1}
            data-testid="mp-hud-btn-horn"
            aria-label="Honk horn [G]"
            onClick={(e) => {
              e.currentTarget.blur();
              onHorn();
            }}
            className="inline-flex items-center gap-1 rounded border border-zinc-700 bg-zinc-900/90 hover:border-amber-400/70 hover:text-amber-200 px-2 py-1 text-[11px] font-semibold text-zinc-200 transition-colors cursor-pointer"
          >
            <Megaphone className="w-3.5 h-3.5 text-amber-300" />
            <span className="hidden sm:inline">[G]</span>
          </button>

          {/* Leave Room Button */}
          <button
            type="button"
            tabIndex={-1}
            data-testid="mp-hud-btn-leave"
            aria-label="Leave multiplayer room"
            onClick={(e) => {
              e.currentTarget.blur();
              setLeaveConfirmOpen(true);
            }}
            className="inline-flex items-center gap-1 rounded border border-red-500/50 bg-red-950/70 hover:bg-red-900/80 px-2 py-1 text-[11px] font-semibold text-red-100 transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Leave</span>
          </button>
        </div>

        {/* Reconnecting Banner */}
        {connectionStatus !== 'connected' && (
          <div
            data-testid="mp-hud-reconnecting-banner"
            role="status"
            className="pointer-events-auto flex items-center gap-2 rounded-md border border-amber-500/70 bg-amber-950/90 px-3 py-1.5 text-xs font-semibold text-amber-100 shadow-lg"
          >
            <AlertTriangle className="w-3.5 h-3.5 text-amber-300 shrink-0" />
            <span>
              {connectionStatus === 'reconnecting' || connectionStatus === 'connecting'
                ? 'Connection interrupted — attempting to rejoin...'
                : 'Disconnected from multiplayer server.'}
            </span>
            <button
              type="button"
              onClick={onReconnect}
              className="rounded border border-amber-300/60 bg-amber-400/20 hover:bg-amber-400/35 px-2 py-0.5 text-[11px] font-bold text-amber-100 cursor-pointer"
            >
              Retry
            </button>
          </div>
        )}

        {/* Collapsible Live Player Roster [Tab] */}
        {playersOpen && (
          <div
            data-testid="mp-hud-player-list"
            className="pointer-events-auto w-72 sm:w-80 rounded-lg border border-zinc-700 p-2.5 text-xs text-zinc-100 shadow-2xl"
            style={{ backgroundColor: 'rgba(14, 16, 22, 0.94)' }}
          >
            <div className="flex items-center justify-between pb-1.5 mb-1.5 border-b border-zinc-800">
              <div className="min-w-0">
                <div className="font-display text-sm font-extrabold italic tracking-wide text-amber-400 truncate">
                  {room.settings.roomName}
                </div>
                <div className="text-[10px] text-zinc-400">
                  {room.settings.gameMode === 'stage_race' ? 'Stage Race' : 'Free Roam'} ·{' '}
                  {room.settings.collisionsEnabled ? 'Collisions On' : 'Ghost Cars'}
                </div>
              </div>
              <button
                type="button"
                aria-label="Close player list"
                onClick={() => setPlayersOpen(false)}
                className="p-1 text-zinc-400 hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="space-y-1 max-h-56 overflow-y-auto pr-0.5">
              {sortedPlayers.map((p) => {
                const isSelf = p.playerId === localPlayerId;
                const carSpec = GLB_CAR_SPEC_BY_ID[p.customization.carId];
                const colorOpt = CAR_COLOR_OPTIONS.find(
                  (c) => c.id === p.customization.colorId
                );
                const st = standingsMap.get(p.playerId);

                return (
                  <div
                    key={p.playerId}
                    className={`flex items-center justify-between gap-2 rounded border px-2 py-1.5 ${
                      isSelf
                        ? 'border-amber-400/60 bg-amber-400/10'
                        : 'border-zinc-800 bg-zinc-900/75'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-full border border-white/40 shrink-0"
                        style={{ backgroundColor: colorOpt?.swatchCss ?? '#a61f24' }}
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1 font-semibold text-zinc-100 truncate">
                          {room.settings.gameMode === 'stage_race' && st && (
                            <span className="font-mono-tabular text-[10px] text-amber-300">
                              #{st.position}
                            </span>
                          )}
                          <span className="truncate">{p.displayName}</span>
                          {p.isHost && (
                            <Crown
                              className="w-3 h-3 text-amber-400 shrink-0"
                              aria-label="Host"
                            />
                          )}
                          {isSelf && (
                            <span className="text-[10px] text-amber-300">(You)</span>
                          )}
                        </div>
                        <div className="text-[10px] text-zinc-400 truncate">
                          {carSpec?.label ?? p.customization.carId}
                        </div>
                      </div>
                    </div>

                    <div className="text-right font-mono-tabular shrink-0">
                      {!p.connected ? (
                        <span className="text-[10px] font-bold text-red-400">
                          OFFLINE
                        </span>
                      ) : st ? (
                        <div className="text-[11px] font-bold text-zinc-200">
                          {st.finished ? 'DONE' : `${st.speedKmh} km/h`}
                        </div>
                      ) : null}
                      <div className="text-[10px] text-zinc-500">
                        {p.pingMs > 0 ? `${p.pingMs} ms` : '—'}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Leave Room Confirmation Modal */}
      {leaveConfirmOpen && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center p-4"
          style={{ backgroundColor: 'rgba(10, 12, 16, 0.78)' }}
          role="dialog"
          aria-modal="true"
          aria-label="Leave Multiplayer Room"
          data-testid="mp-leave-confirm-dialog"
        >
          <div
            className="w-full max-w-sm rounded-lg border border-zinc-700 p-4 text-zinc-100 shadow-2xl"
            style={{ backgroundColor: 'rgba(16, 18, 24, 0.98)' }}
          >
            <h3 className="font-display text-lg font-extrabold italic tracking-wide text-amber-400">
              LEAVE ONLINE SESSION?
            </h3>
            <p className="mt-1.5 text-xs text-zinc-300 leading-relaxed">
              You will leave room{' '}
              <span className="font-mono-tabular font-bold text-white">
                {room.roomCode}
              </span>{' '}
              and return to the Workshop garage.
            </p>
            <div className="mt-4 flex items-center justify-end gap-2">
              <button
                type="button"
                data-testid="mp-btn-cancel-leave"
                onClick={() => setLeaveConfirmOpen(false)}
                className="min-h-[38px] rounded-md border border-zinc-600 bg-zinc-900 hover:bg-zinc-800 px-3 py-1.5 text-xs font-semibold text-zinc-100 cursor-pointer"
              >
                Stay in Session
              </button>
              <button
                type="button"
                data-testid="mp-btn-confirm-leave"
                onClick={() => {
                  setLeaveConfirmOpen(false);
                  onLeaveSession();
                }}
                className="min-h-[38px] rounded-md border border-red-400 bg-red-600 hover:bg-red-500 px-3.5 py-1.5 text-xs font-bold text-white cursor-pointer"
              >
                Leave Room
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
