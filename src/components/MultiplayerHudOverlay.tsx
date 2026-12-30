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
import {
  ATTACK_ABILITY_DEFS,
  ATTACK_ITEM_DEFS,
  type AttackAbilityId,
  type AttackItemId,
} from '../game/attackConfig';
import { CAR_COLOR_OPTIONS } from '../game/career';
import { GLB_CAR_SPEC_BY_ID } from '../game/glbCarCatalog';
import type {
  ConnectionStatus,
  RaceStandingsItem,
  RoomStateSnapshot,
} from '../multiplayer/types';

export interface AttackHudDisplayState {
  heldItem: AttackItemId | null;
  selectedAbility: AttackAbilityId;
  abilityCooldownSec: number;
  abilityActiveSec: number;
  shieldSec: number;
  protectedSec: number;
  jammedSec: number;
  oilSec: number;
  weaponsArmInSec: number;
  incomingMissile: boolean;
  missileDirRad: number;
  missileDistM: number;
  noLockHint: boolean;
  discardProgress: number;
  hitsLanded: number;
  blocks: number;
}

export interface MultiplayerHudOverlayProps {
  room: RoomStateSnapshot;
  localPlayerId: string;
  connectionStatus: ConnectionStatus;
  pingMs: number;
  headlightsOn: boolean;
  standings: RaceStandingsItem[];
  touchControlsVisible?: boolean;
  attackHud?: AttackHudDisplayState | null;
  onToggleHeadlights: () => void;
  onHorn: () => void;
  onReconnect: () => void;
  onLeaveSession: () => void;
}

const TEXT_SHADOW = {
  textShadow: '0 1px 4px rgba(0, 0, 0, 0.95), 0 0 8px rgba(0, 0, 0, 0.7)',
  filter: 'drop-shadow(0 1px 2px rgba(0, 0, 0, 0.9))',
} as const;

export function MultiplayerHudOverlay({
  room,
  localPlayerId,
  connectionStatus,
  pingMs,
  headlightsOn,
  standings,
  touchControlsVisible = false,
  attackHud = null,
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
  const showKeyHints = !touchControlsVisible;
  const isAttackMode = room.settings.gameMode === 'attack';
  const isAttackFreeRoam = isAttackMode && room.settings.attackFormat === 'free_roam';
  const modeLabel = isAttackMode
    ? isAttackFreeRoam
      ? 'Attack · Free Roam'
      : 'Attack · Race'
    : room.settings.gameMode === 'stage_race'
      ? 'Stage Race'
      : 'Free Roam';

  const heldItemDef = attackHud?.heldItem ? ATTACK_ITEM_DEFS[attackHud.heldItem] : null;
  const abilityDef = attackHud ? ATTACK_ABILITY_DEFS[attackHud.selectedAbility] : null;

  return (
    <>
      {/* Unboxed minimal top-right multiplayer strip — clears top-left radar completely */}
      <div
        data-testid="mp-hud-overlay"
        className={`fixed z-10 pointer-events-none flex flex-col items-end gap-1.5 safe-pt safe-px ${
          touchControlsVisible
            ? 'top-11 right-3'
            : 'top-14 right-4 md:right-6'
        }`}
      >
        <div
          className="pointer-events-auto flex items-center gap-3 sm:gap-3.5 text-[11px] font-semibold text-zinc-100"
          style={TEXT_SHADOW}
        >
          {/* Minimal Ping Status (no box/pill) */}
          <span
            data-testid="mp-hud-connection-pill"
            title={`Room ${room.roomCode} (${room.settings.roomName})`}
            className={`inline-flex items-center gap-1 font-mono-tabular font-bold ${
              connectionStatus === 'connected'
                ? 'text-emerald-300'
                : connectionStatus === 'reconnecting' || connectionStatus === 'connecting'
                  ? 'text-amber-300'
                  : 'text-red-300'
            }`}
          >
            {connectionStatus === 'connected' ? (
              <>
                <Wifi className="w-3.5 h-3.5" />
                <span>{pingMs > 0 ? `${pingMs}ms` : 'LIVE'}</span>
              </>
            ) : connectionStatus === 'reconnecting' || connectionStatus === 'connecting' ? (
              <>
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                <span>SYNC</span>
              </>
            ) : (
              <>
                <WifiOff className="w-3.5 h-3.5" />
                <span>OFF</span>
              </>
            )}
          </span>

          <span className="hidden md:inline font-mono-tabular text-[10px] tracking-wider text-amber-300/95">
            #{room.roomCode}
          </span>

          {/* Players Roster Toggle (borderless) */}
          <button
            type="button"
            tabIndex={-1}
            data-testid="mp-hud-players-toggle"
            aria-expanded={playersOpen}
            aria-label={`Players in room (${connectedCount})`}
            onClick={(e) => {
              e.currentTarget.blur();
              setPlayersOpen((v) => !v);
            }}
            className={`inline-flex items-center gap-1 transition-opacity cursor-pointer ${
              playersOpen
                ? 'text-amber-300 opacity-100'
                : 'text-zinc-100 opacity-90 hover:opacity-100 hover:text-amber-200'
            }`}
          >
            <Users className="w-3.5 h-3.5 text-amber-300" />
            <span className="font-mono-tabular">
              {connectedCount}/{room.settings.maxPlayers}
            </span>
            {showKeyHints && (
              <span className="hidden lg:inline text-[10px] text-zinc-300/80">[Tab]</span>
            )}
          </button>

          {/* Headlights Toggle (borderless icon) */}
          <button
            type="button"
            tabIndex={-1}
            data-testid="mp-hud-btn-headlights"
            aria-pressed={headlightsOn}
            aria-label={`Toggle headlights (${headlightsOn ? 'On' : 'Off'})`}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleHeadlights();
            }}
            className={`inline-flex items-center gap-1 transition-opacity cursor-pointer ${
              headlightsOn
                ? 'text-amber-300 opacity-100'
                : 'text-zinc-100 opacity-85 hover:opacity-100 hover:text-amber-200'
            }`}
          >
            <Lightbulb className={`w-4 h-4 ${headlightsOn ? 'fill-amber-300/35' : ''}`} />
            {showKeyHints && (
              <span className="hidden lg:inline text-[10px] text-zinc-300/80">[H]</span>
            )}
          </button>

          {/* Horn Trigger (borderless icon) */}
          <button
            type="button"
            tabIndex={-1}
            data-testid="mp-hud-btn-horn"
            aria-label="Honk horn"
            onClick={(e) => {
              e.currentTarget.blur();
              onHorn();
            }}
            className="inline-flex items-center gap-1 text-zinc-100 opacity-90 hover:opacity-100 hover:text-amber-300 active:scale-90 transition-all cursor-pointer"
          >
            <Megaphone className="w-4 h-4 text-amber-300" />
            {showKeyHints && (
              <span className="hidden lg:inline text-[10px] text-zinc-300/80">[G]</span>
            )}
          </button>

          {/* Leave Room Trigger (borderless icon) */}
          <button
            type="button"
            tabIndex={-1}
            data-testid="mp-hud-btn-leave"
            aria-label="Leave multiplayer room"
            onClick={(e) => {
              e.currentTarget.blur();
              setLeaveConfirmOpen(true);
            }}
            className="inline-flex items-center gap-1 text-rose-300 opacity-90 hover:opacity-100 hover:text-rose-200 transition-opacity cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span className="hidden lg:inline text-[10px] uppercase tracking-wider">Leave</span>
          </button>
        </div>

        {/* Reconnecting Alert (only visible when disconnected) */}
        {connectionStatus !== 'connected' && (
          <div
            data-testid="mp-hud-reconnecting-banner"
            role="status"
            className="pointer-events-auto flex items-center gap-2 rounded bg-amber-950/90 border border-amber-500/60 px-2.5 py-1 text-[11px] font-semibold text-amber-100 shadow-lg"
          >
            <AlertTriangle className="w-3.5 h-3.5 text-amber-300 shrink-0" />
            <span>
              {connectionStatus === 'reconnecting' || connectionStatus === 'connecting'
                ? 'Reconnecting...'
                : 'Offline'}
            </span>
            <button
              type="button"
              onClick={onReconnect}
              className="rounded border border-amber-300/60 bg-amber-400/20 hover:bg-amber-400/35 px-1.5 py-0.5 text-[10px] font-bold text-amber-100 cursor-pointer"
            >
              Retry
            </button>
          </div>
        )}

        {/* Collapsible Live Player Roster */}
        {playersOpen && (
          <div
            data-testid="mp-hud-player-list"
            className="pointer-events-auto w-64 sm:w-72 rounded-md border border-zinc-700/80 p-2.5 text-xs text-zinc-100 shadow-2xl"
            style={{ backgroundColor: 'rgba(14, 16, 22, 0.94)' }}
          >
            <div className="flex items-center justify-between pb-1.5 mb-1.5 border-b border-zinc-800">
              <div className="min-w-0">
                <div className="font-display text-sm font-extrabold italic tracking-wide text-amber-400 truncate">
                  {room.settings.roomName}
                </div>
                <div className="text-[10px] text-zinc-400">
                  #{room.roomCode} · {modeLabel}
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

            <div className="space-y-1 max-h-48 overflow-y-auto pr-0.5">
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
                    className={`flex items-center justify-between gap-2 rounded px-2 py-1 ${
                      isSelf ? 'bg-amber-400/12' : 'bg-zinc-900/60'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-full border border-white/40 shrink-0"
                        style={{ backgroundColor: colorOpt?.swatchCss ?? '#a61f24' }}
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1 font-semibold text-zinc-100 truncate">
                          {(room.settings.gameMode === 'stage_race' || (isAttackMode && !isAttackFreeRoam)) && st && (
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
                        <span className="text-[10px] font-bold text-red-400">OFF</span>
                      ) : st ? (
                        <div className="text-[10px] font-bold text-zinc-200">
                          {st.finished ? 'DONE' : `${st.speedKmh} km/h`}
                        </div>
                      ) : null}
                      {isAttackMode && st ? (
                        <div className="text-[9px] text-cyan-300">
                          {st.hitsLanded ?? 0}H · {st.blocks ?? 0}B
                        </div>
                      ) : (
                        <div className="text-[9px] text-zinc-500">
                          {p.pingMs > 0 ? `${p.pingMs} ms` : '—'}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Attack Combat HUD (ONLY rendered in Attack mode) */}
      {isAttackMode && attackHud && (
        <>
          {/* Incoming Missile Directional Warning (works even when audio is muted) */}
          {attackHud.incomingMissile && (
            <div
              data-testid="attack-missile-warning"
              className="fixed left-1/2 -translate-x-1/2 top-24 z-20 pointer-events-none flex items-center gap-2 rounded-md border border-red-400/90 bg-red-950/90 px-3 py-1.5 text-red-100 shadow-lg animate-pulse"
            >
              <span
                className="inline-block text-lg font-black leading-none text-red-400"
                style={{ transform: `rotate(${attackHud.missileDirRad}rad)` }}
                aria-hidden="true"
              >
                ▲
              </span>
              <div className="text-[11px] font-bold tracking-wider uppercase font-mono-tabular">
                MISSILE {Math.round(attackHud.missileDistM)}m
              </div>
            </div>
          )}

          {/* Compact Combat Status Bar */}
          <div
            data-testid="attack-hud"
            className={`fixed left-1/2 -translate-x-1/2 z-10 pointer-events-none flex flex-col items-center gap-1 ${
              touchControlsVisible ? 'top-12' : 'bottom-5'
            }`}
          >
            {/* Active status flags */}
            <div className="flex items-center gap-2 text-[10px] font-bold tracking-wider uppercase" style={TEXT_SHADOW}>
              {attackHud.weaponsArmInSec > 0.05 && (
                <span className="text-amber-300">ARMING {attackHud.weaponsArmInSec.toFixed(1)}s</span>
              )}
              {attackHud.shieldSec > 0.05 && (
                <span className="text-cyan-300">SHIELD {attackHud.shieldSec.toFixed(1)}s</span>
              )}
              {attackHud.protectedSec > 0.05 && (
                <span className="text-sky-200">SAFE {attackHud.protectedSec.toFixed(1)}s</span>
              )}
              {attackHud.jammedSec > 0.05 && (
                <span className="text-red-300">JAMMED {attackHud.jammedSec.toFixed(1)}s</span>
              )}
              {attackHud.oilSec > 0.05 && (
                <span className="text-amber-200">SLIP {attackHud.oilSec.toFixed(1)}s</span>
              )}
            </div>

            {/* Item & Ability slots (desktop compact bar; mobile also has right-thumb buttons) */}
            {!touchControlsVisible && (
              <div className="flex items-center gap-2">
                <div
                  className="relative min-w-[118px] rounded border px-2.5 py-1.5 text-center shadow-lg"
                  style={{
                    backgroundColor: 'rgba(12, 16, 22, 0.88)',
                    borderColor: heldItemDef ? heldItemDef.colorHex : 'rgba(63, 63, 70, 0.85)',
                  }}
                >
                  <div className="flex items-center justify-between gap-2 text-[9px] font-bold uppercase text-zinc-400">
                    <span>ITEM</span>
                    <span className="font-mono-tabular text-zinc-200">[E]</span>
                  </div>
                  <div
                    className="text-xs font-extrabold tracking-wide"
                    style={{ color: heldItemDef ? heldItemDef.colorHex : '#71717a' }}
                  >
                    {heldItemDef ? heldItemDef.shortLabel : 'EMPTY'}
                  </div>
                  {attackHud.noLockHint && heldItemDef && (
                    <div className="text-[9px] text-amber-300 font-semibold">
                      Hold E: Drop
                    </div>
                  )}
                  {attackHud.discardProgress > 0.02 && (
                    <div className="mt-0.5 h-1 w-full bg-zinc-800 rounded overflow-hidden">
                      <div
                        className="h-full bg-amber-400"
                        style={{ width: `${Math.min(100, Math.round(attackHud.discardProgress * 100))}%` }}
                      />
                    </div>
                  )}
                </div>

                <div
                  className="min-w-[118px] rounded border px-2.5 py-1.5 text-center shadow-lg"
                  style={{
                    backgroundColor: 'rgba(12, 16, 22, 0.88)',
                    borderColor:
                      attackHud.abilityCooldownSec <= 0.05 && abilityDef
                        ? abilityDef.colorHex
                        : 'rgba(63, 63, 70, 0.85)',
                  }}
                >
                  <div className="flex items-center justify-between gap-2 text-[9px] font-bold uppercase text-zinc-400">
                    <span>ABILITY</span>
                    <span className="font-mono-tabular text-zinc-200">[Q]</span>
                  </div>
                  <div
                    className="text-xs font-extrabold tracking-wide font-mono-tabular"
                    style={{
                      color:
                        attackHud.abilityCooldownSec <= 0.05 && abilityDef
                          ? abilityDef.colorHex
                          : '#a1a1aa',
                    }}
                  >
                    {attackHud.abilityCooldownSec > 0.05
                      ? `${Math.ceil(attackHud.abilityCooldownSec)}s`
                      : abilityDef?.shortLabel ?? 'READY'}
                  </div>
                </div>

                <div
                  className="rounded border border-zinc-700/80 px-2.5 py-1.5 text-center font-mono-tabular shadow-lg"
                  style={{ backgroundColor: 'rgba(12, 16, 22, 0.84)' }}
                >
                  <div className="text-[9px] font-bold uppercase text-zinc-400">
                    {isAttackFreeRoam ? 'FREE ROAM' : 'COMBAT'}
                  </div>
                  <div className="text-xs font-extrabold text-cyan-300">
                    {attackHud.hitsLanded}H · {attackHud.blocks}B
                  </div>
                </div>
              </div>
            )}
          </div>
        </>
      )}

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
              and return to the garage.
            </p>
            <div className="mt-4 flex items-center justify-end gap-2">
              <button
                type="button"
                data-testid="mp-btn-cancel-leave"
                onClick={() => setLeaveConfirmOpen(false)}
                className="min-h-[38px] rounded-md border border-zinc-600 bg-zinc-900 hover:bg-zinc-800 px-3 py-1.5 text-xs font-semibold text-zinc-100 cursor-pointer"
              >
                Stay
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
                Leave
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
