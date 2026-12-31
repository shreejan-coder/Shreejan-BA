/**
 * Pure, deterministic combat simulation & referee logic for Drift Race Nepal
 * Multiplayer Attack mode. Zero DOM, Three.js, or Firebase dependencies so
 * every rule can be verified directly with `node:test`.
 */

import {
  ATTACK_ABILITY_DEFS,
  ATTACK_CONSTANTS,
  ATTACK_DEFAULT_ABILITY,
  ATTACK_ITEM_DEFS,
  ATTACK_ITEM_IDS,
  ATTACK_ITEM_WEIGHTS,
  ATTACK_RULES_VERSION,
  getSignatureAbilityForAttackCar,
  isAttackCarAbilityPairValid,
  isValidAttackAbilityId,
  isValidAttackCarId,
  type AttackAbilityId,
  type AttackCarId,
  type AttackFormatId,
  type AttackItemId,
  type AttackWeightTier,
} from './attackConfig';
import type { EventId, TrackData, TrackSample } from './types';

export interface AttackBoxDef {
  id: string;
  groupId: string;
  groupIndex: number;
  boxIndex: number;
  s: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  lateralOffset: number;
}

export interface AttackBoxGroupDef {
  id: string;
  groupIndex: number;
  s: number;
  side: -1 | 0 | 1;
  boxes: AttackBoxDef[];
}

export interface AttackCarStateInput {
  playerId: string;
  x: number;
  y: number;
  z: number;
  prevX?: number;
  prevY?: number;
  prevZ?: number;
  yaw: number;
  vx: number;
  vz: number;
  speed: number;
  currentS: number;
  position: number;
  connected: boolean;
  finished?: boolean;
  selectedAbility?: AttackAbilityId;
  attackCarId?: AttackCarId;
  spawnProtectedUntilSec?: number;
}

export interface AttackPlayerCombatState {
  playerId: string;
  heldItem: AttackItemId | null;
  selectedAbility: AttackAbilityId;
  attackCarId: AttackCarId | null;
  abilityCooldownUntilSec: number;
  abilityActiveUntilSec: number;
  shieldUntilSec: number;
  shieldSource: 'shield' | 'blade_guard' | null;
  scramblerUntilSec: number;
  postHitProtectedUntilSec: number;
  pulseJammedUntilSec: number;
  oilSlipUntilSec: number;
  boostBonusFrac: number;
  boostUntilSec: number;
  magnetTargetId: string | null;
  magnetUntilSec: number;
  lastClaimedGroupIds: Record<string, true>;
  hitsLanded: number;
  timesHit: number;
  blocks: number;
  pickups: number;
  lastWarningAtSec: number;
  pendingSpeedLossFrac: number;
  pendingLateralPushX: number;
  pendingLateralPushZ: number;
  pendingStripBoosts: boolean;
}

export type AttackHazardKind = 'missile' | 'saw' | 'mine' | 'oil' | 'decoy';

export interface AttackHazard {
  id: string;
  kind: AttackHazardKind;
  ownerId: string;
  targetId: string | null;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  s: number;
  radiusM: number;
  createdAtSec: number;
  armedAtSec: number;
  expiresAtSec: number;
  bouncesLeft: number;
  hitPlayerIds: Record<string, true>;
  active: boolean;
}

export interface AttackPulseEvent {
  id: string;
  kind: 'pulse' | 'shockwave' | 'shatter' | 'hit' | 'pickup' | 'decoy_intercept';
  ownerId: string;
  targetId?: string;
  x: number;
  y: number;
  z: number;
  radiusM: number;
  createdAtSec: number;
}

export interface AttackBoxRuntimeState {
  boxId: string;
  groupId: string;
  availableAtSec: number;
  lastLeftAreaAtSec: number;
  occupied: boolean;
}

export interface AttackRunState {
  rulesVersion: number;
  runId: string;
  mapId: EventId;
  format: AttackFormatId;
  isLoop: boolean;
  totalLength: number;
  elapsedSec: number;
  weaponsArmed: boolean;
  nextEntitySeq: number;
  boxGroups: AttackBoxGroupDef[];
  boxes: Record<string, AttackBoxRuntimeState>;
  players: Record<string, AttackPlayerCombatState>;
  hazards: AttackHazard[];
  events: AttackPulseEvent[];
  processedActionIds: Record<string, true>;
  processedActionOrder: string[];
}

export type AttackActionKind =
  | 'use_item'
  | 'discard_item'
  | 'use_ability'
  | 'claim_box'
  | 'respawn_protect';

export interface AttackActionRequest {
  actionId: string;
  runId: string;
  playerId: string;
  kind: AttackActionKind;
  clientTimeSec?: number;
  boxId?: string;
  selectedAbility?: AttackAbilityId;
  attackCarId?: AttackCarId;
}

export interface AttackCompactSnapshot {
  v: number;
  runId: string;
  t: number;
  armed: boolean;
  players: Record<
    string,
    {
      item: AttackItemId | null;
      ab: AttackAbilityId;
      abCd: number;
      abAct: number;
      sh: number;
      shSrc: 'shield' | 'blade_guard' | null;
      scr: number;
      prot: number;
      jam: number;
      oil: number;
      bFrac: number;
      bUntil: number;
      magId: string | null;
      magUntil: number;
      hits: number;
      taken: number;
      blk: number;
      pk: number;
    }
  >;
  hazards: Array<{
    id: string;
    k: AttackHazardKind;
    o: string;
    tg: string | null;
    x: number;
    y: number;
    z: number;
    yaw: number;
    vx: number;
    vz: number;
    arm: number;
    exp: number;
    r: number;
  }>;
  boxesDown: Record<string, number>;
  events: AttackPulseEvent[];
}

export interface AttackHudWarning {
  incomingMissile: boolean;
  missileDirRad: number; // relative angle in local car frame (0 = ahead, PI = behind)
  missileDistM: number;
  missileSourceX: number;
  missileSourceZ: number;
}

const MAX_PROCESSED_ACTIONS = 256;
const MAX_RECENT_EVENTS = 24;

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function interpolateTrackSample(track: TrackData, targetS: number): TrackSample {
  const samples = track.samples;
  if (samples.length === 0) {
    throw new Error(`Track ${track.id} has no samples`);
  }
  const s = clamp(targetS, 0, track.totalLength);
  let lo = 0;
  let hi = samples.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (samples[mid].s <= s) lo = mid;
    else hi = mid;
  }
  const a = samples[lo];
  const b = samples[hi];
  const span = b.s - a.s;
  const alpha = span > 1e-5 ? (s - a.s) / span : 0;
  return {
    s: a.s + (b.s - a.s) * alpha,
    point: {
      x: a.point.x + (b.point.x - a.point.x) * alpha,
      y: a.point.y + (b.point.y - a.point.y) * alpha,
      z: a.point.z + (b.point.z - a.point.z) * alpha,
    },
    tangent: {
      x: a.tangent.x + (b.tangent.x - a.tangent.x) * alpha,
      y: a.tangent.y + (b.tangent.y - a.tangent.y) * alpha,
      z: a.tangent.z + (b.tangent.z - a.tangent.z) * alpha,
    },
    right: {
      x: a.right.x + (b.right.x - a.right.x) * alpha,
      y: 0,
      z: a.right.z + (b.right.z - a.right.z) * alpha,
    },
    width: a.width + (b.width - a.width) * alpha,
    surface: alpha < 0.5 ? a.surface : b.surface,
    shoulderSurface: alpha < 0.5 ? a.shoulderSurface : b.shoulderSurface,
    banking: a.banking + (b.banking - a.banking) * alpha,
    slope: a.slope + (b.slope - a.slope) * alpha,
    curvature: a.curvature + (b.curvature - a.curvature) * alpha,
    ditchSide: alpha < 0.5 ? a.ditchSide : b.ditchSide,
    wallSide: alpha < 0.5 ? a.wallSide : b.wallSide,
  };
}

/**
 * Generates removable mystery box groups from any track's centerline.
 * - Keeps the final 100 m clear of boxes on circuits (and finishes).
 * - Uses 7–9 groups on ~1.6 km loops, ~11–13 groups on ~2.3 km routes.
 * - Alternates inside/outside racing lines and places 2–4 boxes per group.
 */
export function generateItemBoxGroups(
  track: TrackData,
  mapId: EventId,
  rulesVersion = ATTACK_RULES_VERSION
): AttackBoxGroupDef[] {
  const len = track.totalLength;
  const startMargin = mapId === 'katunje_ridge' ? 110 : Math.min(115, len * 0.06);
  const endClear = ATTACK_CONSTANTS.FINAL_STRETCH_CLEAR_M + (mapId === 'katunje_ridge' ? 70 : 20);
  const usableSpan = Math.max(200, len - startMargin - endClear);

  let groupCount: number;
  if (mapId === 'katunje_ridge') {
    groupCount = 8; // 110m to 1430m (~188m spacing)
  } else {
    groupCount = clamp(Math.round(usableSpan / 190) + 1, 7, 15);
  }

  const spacing = groupCount > 1 ? usableSpan / (groupCount - 1) : 0;
  const groups: AttackBoxGroupDef[] = [];

  for (let gi = 0; gi < groupCount; gi++) {
    const s =
      gi === 0
        ? startMargin
        : gi === groupCount - 1
          ? Math.min(len - ATTACK_CONSTANTS.FINAL_STRETCH_CLEAR_M - 15, startMargin + usableSpan)
          : startMargin + gi * spacing;

    const sample = interpolateTrackSample(track, s);
    const halfWidth = Math.max(4.5, sample.width * 0.5);
    const yaw = Math.atan2(-sample.tangent.x, -sample.tangent.z);

    // Alternate inside (-1), center (0), outside (+1) across groups
    const side: -1 | 0 | 1 = gi % 3 === 0 ? 0 : gi % 2 === 0 ? -1 : 1;
    const isWide = sample.width >= 16;
    const boxCount = isWide ? (gi % 2 === 0 ? 4 : 3) : gi % 3 === 0 ? 3 : 2;
    const spread = Math.min(halfWidth - 2.6, boxCount === 4 ? 5.8 : boxCount === 3 ? 4.4 : 2.8);
    const lineBias = side * Math.min(2.2, Math.max(0, halfWidth - spread - 2.0));
    const groupId = `g_${rulesVersion}_${mapId}_${gi}`;

    const boxes: AttackBoxDef[] = [];
    for (let bi = 0; bi < boxCount; bi++) {
      const frac = (bi / (boxCount - 1)) * 2 - 1;
      const lat = clamp(lineBias + frac * spread, -(halfWidth - 1.9), halfWidth - 1.9);
      const bankedLift = -lat * Math.sin(sample.banking);
      boxes.push({
        id: `${groupId}_b${bi}`,
        groupId,
        groupIndex: gi,
        boxIndex: bi,
        s,
        x: sample.point.x + sample.right.x * lat,
        y: sample.point.y + bankedLift + 1.05,
        z: sample.point.z + sample.right.z * lat,
        yaw,
        lateralOffset: lat,
      });
    }

    groups.push({
      id: groupId,
      groupIndex: gi,
      s,
      side,
      boxes,
    });
  }

  return groups;
}

export function resolveWeightTier(
  position: number,
  totalPlayers: number,
  format: AttackFormatId
): AttackWeightTier {
  if (format === 'free_roam') return 'middle';
  const safeTotal = Math.max(1, Math.floor(totalPlayers));
  const safePos = clamp(Math.floor(position), 1, safeTotal);
  if (safePos === 1) return 'leader';
  if (safeTotal >= 2 && safePos >= safeTotal - 1) return 'last_two';
  return 'middle';
}

export function rollWeightedItem(
  position: number,
  totalPlayers: number,
  format: AttackFormatId,
  rng: () => number = Math.random,
  validMask?: Partial<Record<AttackItemId, boolean>>
): AttackItemId {
  const tier = resolveWeightTier(position, totalPlayers, format);
  const table = ATTACK_ITEM_WEIGHTS[tier];
  let totalWeight = 0;
  for (const id of ATTACK_ITEM_IDS) {
    if (validMask && validMask[id] === false) continue;
    totalWeight += table[id];
  }
  if (totalWeight <= 0) return 'nitro';
  let roll = clamp(rng(), 0, 0.999999) * totalWeight;
  for (const id of ATTACK_ITEM_IDS) {
    if (validMask && validMask[id] === false) continue;
    const w = table[id];
    if (w <= 0) continue;
    roll -= w;
    if (roll <= 0) return id;
  }
  return 'shield';
}

/**
 * Caps combined positive speed bonuses at +30% (`MAX_SPEED_BONUS_FRAC`).
 */
export function computeCombinedSpeedBonusFrac(bonuses: readonly number[]): number {
  let sum = 0;
  for (const b of bonuses) {
    if (Number.isFinite(b) && b > 0) sum += b;
  }
  return Math.min(ATTACK_CONSTANTS.MAX_SPEED_BONUS_FRAC, sum);
}

/**
 * Computes post-hit speed respecting the 55% top-speed floor WITHOUT ever
 * accelerating a car that is already slower than the floor.
 */
export function applySpeedLossWithFloor(
  currentSpeedMps: number,
  lossFrac: number,
  normalTopSpeedMps: number
): number {
  const speed = Math.max(0, currentSpeedMps);
  const clampedLoss = clamp(lossFrac, 0, 0.95);
  const floorSpeed = Math.max(0, normalTopSpeedMps) * ATTACK_CONSTANTS.SLOWDOWN_SPEED_FLOOR_FRAC;
  const reduced = speed * (1 - clampedLoss);
  return Math.min(speed, Math.max(reduced, floorSpeed));
}

export function isWithinVerticalTolerance(
  yA: number,
  yB: number,
  maxDeltaM = ATTACK_CONSTANTS.MAX_VERTICAL_DELTA_M
): boolean {
  return Math.abs(yA - yB) <= maxDeltaM;
}

export function distancePointToSegmentSq3D(
  px: number,
  py: number,
  pz: number,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number
): number {
  const abx = bx - ax;
  const aby = by - ay;
  const abz = bz - az;
  const lenSq = abx * abx + aby * aby + abz * abz;
  if (lenSq < 1e-8) {
    const dx = px - ax;
    const dy = py - ay;
    const dz = pz - az;
    return dx * dx + dy * dy + dz * dz;
  }
  const t = clamp(((px - ax) * abx + (py - ay) * aby + (pz - az) * abz) / lenSq, 0, 1);
  const cx = ax + abx * t;
  const cy = ay + aby * t;
  const cz = az + abz * t;
  const dx = px - cx;
  const dy = py - cy;
  const dz = pz - cz;
  return dx * dx + dy * dy + dz * dz;
}

export function sweptHitsSphere3D(
  prevX: number,
  prevY: number,
  prevZ: number,
  currX: number,
  currY: number,
  currZ: number,
  targetX: number,
  targetY: number,
  targetZ: number,
  radiusM: number
): boolean {
  if (!isWithinVerticalTolerance(currY, targetY) && !isWithinVerticalTolerance(prevY, targetY)) {
    return false;
  }
  const dSq = distancePointToSegmentSq3D(
    targetX,
    targetY,
    targetZ,
    prevX,
    prevY,
    prevZ,
    currX,
    currY,
    currZ
  );
  return dSq <= radiusM * radiusM;
}

export function forwardTrackDistance(
  fromS: number,
  toS: number,
  totalLength: number,
  isLoop: boolean
): number {
  if (!isLoop) return toS - fromS;
  if (totalLength <= 0) return 0;
  let d = (toS - fromS) % totalLength;
  if (d < 0) d += totalLength;
  return d;
}

function getOrCreatePlayer(
  state: AttackRunState,
  playerId: string,
  ability?: AttackAbilityId,
  attackCarId?: AttackCarId
): AttackPlayerCombatState {
  const validCarId = attackCarId && isValidAttackCarId(attackCarId) ? attackCarId : null;
  const resolvedAbility = validCarId
    ? getSignatureAbilityForAttackCar(validCarId)
    : ability && isValidAttackAbilityId(ability)
      ? ability
      : ATTACK_DEFAULT_ABILITY;
  let p = state.players[playerId];
  if (!p) {
    p = {
      playerId,
      heldItem: null,
      selectedAbility: resolvedAbility,
      attackCarId: validCarId,
      abilityCooldownUntilSec: 0,
      abilityActiveUntilSec: 0,
      shieldUntilSec: 0,
      shieldSource: null,
      scramblerUntilSec: 0,
      postHitProtectedUntilSec: 0,
      pulseJammedUntilSec: 0,
      oilSlipUntilSec: 0,
      boostBonusFrac: 0,
      boostUntilSec: 0,
      magnetTargetId: null,
      magnetUntilSec: 0,
      lastClaimedGroupIds: {},
      hitsLanded: 0,
      timesHit: 0,
      blocks: 0,
      pickups: 0,
      lastWarningAtSec: -10,
      pendingSpeedLossFrac: 0,
      pendingLateralPushX: 0,
      pendingLateralPushZ: 0,
      pendingStripBoosts: false,
    };
    state.players[playerId] = p;
  } else if (state.elapsedSec === 0) {
    if (validCarId) {
      p.attackCarId = validCarId;
      p.selectedAbility = getSignatureAbilityForAttackCar(validCarId);
    } else if (ability && isValidAttackAbilityId(ability)) {
      p.selectedAbility = ability;
    }
  }
  return p;
}

function pushEvent(state: AttackRunState, ev: Omit<AttackPulseEvent, 'id' | 'createdAtSec'>): void {
  const id = `ev_${++state.nextEntitySeq}`;
  state.events.push({ ...ev, id, createdAtSec: state.elapsedSec });
  if (state.events.length > MAX_RECENT_EVENTS) {
    state.events.splice(0, state.events.length - MAX_RECENT_EVENTS);
  }
}

export function createAttackRunState(params: {
  runId: string;
  mapId: EventId;
  format: AttackFormatId;
  track: TrackData;
  isLoop: boolean;
  playerAbilities?: Record<string, AttackAbilityId>;
}): AttackRunState {
  const boxGroups = generateItemBoxGroups(params.track, params.mapId, ATTACK_RULES_VERSION);
  const boxes: Record<string, AttackBoxRuntimeState> = {};
  for (const g of boxGroups) {
    for (const b of g.boxes) {
      boxes[b.id] = {
        boxId: b.id,
        groupId: g.id,
        availableAtSec: 0,
        lastLeftAreaAtSec: 0,
        occupied: false,
      };
    }
  }
  const state: AttackRunState = {
    rulesVersion: ATTACK_RULES_VERSION,
    runId: params.runId,
    mapId: params.mapId,
    format: params.format,
    isLoop: params.isLoop,
    totalLength: params.track.totalLength,
    elapsedSec: 0,
    weaponsArmed: false,
    nextEntitySeq: 0,
    boxGroups,
    boxes,
    players: {},
    hazards: [],
    events: [],
    processedActionIds: {},
    processedActionOrder: [],
  };
  if (params.playerAbilities) {
    for (const [uid, ab] of Object.entries(params.playerAbilities)) {
      getOrCreatePlayer(state, uid, ab);
    }
  }
  return state;
}

function recordActionProcessed(state: AttackRunState, actionId: string): boolean {
  if (state.processedActionIds[actionId]) return false;
  state.processedActionIds[actionId] = true;
  state.processedActionOrder.push(actionId);
  if (state.processedActionOrder.length > MAX_PROCESSED_ACTIONS) {
    const oldest = state.processedActionOrder.shift();
    if (oldest) delete state.processedActionIds[oldest];
  }
  return true;
}

export function findValidLockTarget(params: {
  state: AttackRunState;
  shooter: AttackCarStateInput;
  candidates: readonly AttackCarStateInput[];
  rangeM: number;
  allowDecoy?: boolean;
}): { kind: 'player' | 'decoy'; id: string; x: number; y: number; z: number; distM: number } | null {
  const { state, shooter, candidates, rangeM, allowDecoy } = params;
  const now = state.elapsedSec;
  const fwdX = -Math.sin(shooter.yaw);
  const fwdZ = -Math.cos(shooter.yaw);

  let best: { kind: 'player' | 'decoy'; id: string; x: number; y: number; z: number; distM: number } | null = null;
  let bestScore = Infinity;

  // Decoys intercept lock-on missiles ahead of the owner
  if (allowDecoy) {
    for (const h of state.hazards) {
      if (!h.active || h.kind !== 'decoy' || h.ownerId === shooter.playerId || h.expiresAtSec <= now) {
        continue;
      }
      if (!isWithinVerticalTolerance(shooter.y, h.y)) continue;
      const dx = h.x - shooter.x;
      const dz = h.z - shooter.z;
      const dist = Math.hypot(dx, dz);
      if (dist > rangeM || dist < 1.5) continue;
      const dot = (dx * fwdX + dz * fwdZ) / Math.max(dist, 0.001);
      if (dot < 0.15) continue;
      const score = dist * 0.72; // strongly prefers active decoy
      if (score < bestScore) {
        bestScore = score;
        best = { kind: 'decoy', id: h.id, x: h.x, y: h.y, z: h.z, distM: dist };
      }
    }
  }

  for (const c of candidates) {
    if (c.playerId === shooter.playerId || !c.connected || c.finished) continue;
    const combat = state.players[c.playerId];
    if (combat && combat.scramblerUntilSec > now) continue;
    if (!isWithinVerticalTolerance(shooter.y, c.y)) continue;
    const dx = c.x - shooter.x;
    const dz = c.z - shooter.z;
    const dist = Math.hypot(dx, dz);
    if (dist > rangeM || dist < 1.5) continue;
    const dot = (dx * fwdX + dz * fwdZ) / Math.max(dist, 0.001);
    const routeFwd = forwardTrackDistance(shooter.currentS, c.currentS, state.totalLength, state.isLoop);
    const isRoughlyAhead = dot >= 0.08 || (routeFwd > 0 && routeFwd <= rangeM * 1.1 && dot >= -0.2);
    if (!isRoughlyAhead) continue;
    if (dist < bestScore) {
      bestScore = dist;
      best = { kind: 'player', id: c.playerId, x: c.x, y: c.y, z: c.z, distM: dist };
    }
  }

  return best;
}

/**
 * Resolves a hit against a target player's defenses.
 * Exact tie on timestamp favors a valid active Shield or Blade Guard!
 */
export function resolveAttackHit(
  state: AttackRunState,
  target: AttackPlayerCombatState,
  attackerId: string,
  carPos: { x: number; y: number; z: number },
  lossFrac: number,
  options?: { isOil?: boolean; pushX?: number; pushZ?: number; stripBoosts?: boolean; jamOffense?: boolean }
): 'blocked' | 'protected' | 'hit' {
  const now = state.elapsedSec;
  if (target.postHitProtectedUntilSec > now) {
    return 'protected';
  }
  // Tie-break rule: shieldUntilSec >= now strictly favors valid active defense on exact tie!
  if (target.shieldUntilSec >= now && target.shieldSource) {
    target.shieldUntilSec = 0;
    target.shieldSource = null;
    target.blocks += 1;
    pushEvent(state, {
      kind: 'shatter',
      ownerId: attackerId,
      targetId: target.playerId,
      x: carPos.x,
      y: carPos.y + 1.1,
      z: carPos.z,
      radiusM: 2.8,
    });
    return 'blocked';
  }

  const attacker = state.players[attackerId];
  if (attacker && attackerId !== target.playerId) {
    attacker.hitsLanded += 1;
  }
  target.timesHit += 1;
  target.postHitProtectedUntilSec = now + ATTACK_CONSTANTS.POST_HIT_PROTECTION_SEC;

  if (options?.isOil) {
    target.oilSlipUntilSec = Math.max(
      target.oilSlipUntilSec,
      now + ATTACK_ITEM_DEFS.oil_slick.durationSec!
    );
  } else if (lossFrac > 0) {
    target.pendingSpeedLossFrac = Math.max(target.pendingSpeedLossFrac, lossFrac);
  }
  if (options?.pushX || options?.pushZ) {
    target.pendingLateralPushX += options.pushX ?? 0;
    target.pendingLateralPushZ += options.pushZ ?? 0;
  }
  if (options?.stripBoosts) {
    target.boostBonusFrac = 0;
    target.boostUntilSec = 0;
    target.magnetTargetId = null;
    target.magnetUntilSec = 0;
    target.pendingStripBoosts = true;
  }
  if (options?.jamOffense) {
    target.pulseJammedUntilSec = Math.max(
      target.pulseJammedUntilSec,
      now + ATTACK_CONSTANTS.PULSE_JAM_SEC
    );
  }

  pushEvent(state, {
    kind: 'hit',
    ownerId: attackerId,
    targetId: target.playerId,
    x: carPos.x,
    y: carPos.y + 1.0,
    z: carPos.z,
    radiusM: 2.4,
  });
  return 'hit';
}

export interface AttackActionResult {
  ok: boolean;
  reason?: string;
  itemGranted?: AttackItemId;
  itemUsed?: AttackItemId;
  abilityUsed?: AttackAbilityId;
}

export function applyAttackAction(
  state: AttackRunState,
  action: AttackActionRequest,
  cars: readonly AttackCarStateInput[],
  rng: () => number = Math.random
): AttackActionResult {
  if (action.runId !== state.runId) {
    return { ok: false, reason: 'stale_run' };
  }
  if (!recordActionProcessed(state, action.actionId)) {
    return { ok: false, reason: 'duplicate_action' };
  }
  const car = cars.find((c) => c.playerId === action.playerId);
  if (!car || !car.connected) {
    return { ok: false, reason: 'unknown_player' };
  }
  const player = getOrCreatePlayer(
    state,
    action.playerId,
    action.selectedAbility,
    action.attackCarId ?? car.attackCarId
  );
  const now = state.elapsedSec;
  const fwdX = -Math.sin(car.yaw);
  const fwdZ = -Math.cos(car.yaw);

  if (action.kind === 'respawn_protect') {
    player.postHitProtectedUntilSec = Math.max(
      player.postHitProtectedUntilSec,
      now + ATTACK_CONSTANTS.SPAWN_PROTECTION_SEC
    );
    return { ok: true };
  }

  if (action.kind === 'discard_item') {
    if (!player.heldItem) return { ok: false, reason: 'empty_slot' };
    player.heldItem = null;
    return { ok: true };
  }

  if (action.kind === 'claim_box') {
    if (player.heldItem !== null) {
      return { ok: false, reason: 'slot_full' };
    }
    const boxId = action.boxId;
    if (!boxId) return { ok: false, reason: 'missing_box' };
    const boxRt = state.boxes[boxId];
    if (!boxRt) return { ok: false, reason: 'unknown_box' };

    let boxDef: AttackBoxDef | null = null;
    for (const g of state.boxGroups) {
      const found = g.boxes.find((b) => b.id === boxId);
      if (found) {
        boxDef = found;
        break;
      }
    }
    if (!boxDef) return { ok: false, reason: 'unknown_box' };
    if (state.format === 'race' && player.lastClaimedGroupIds[boxDef.groupId]) {
      return { ok: false, reason: 'group_already_claimed' };
    }
    if (state.format === 'free_roam' && boxRt.availableAtSec > now) {
      return { ok: false, reason: 'box_respawning' };
    }
    if (
      !isWithinVerticalTolerance(car.y, boxDef.y) ||
      Math.hypot(car.x - boxDef.x, car.z - boxDef.z) > ATTACK_CONSTANTS.BOX_PICKUP_RADIUS_M + 3.5
    ) {
      return { ok: false, reason: 'too_far' };
    }

    const totalConnected = cars.filter((c) => c.connected).length;
    const item = rollWeightedItem(car.position, totalConnected, state.format, rng);
    player.heldItem = item;
    player.pickups += 1;
    if (state.format === 'race') {
      player.lastClaimedGroupIds[boxDef.groupId] = true;
    } else {
      boxRt.availableAtSec = now + ATTACK_CONSTANTS.FREE_ROAM_BOX_RESPAWN_SEC;
      boxRt.occupied = true;
    }
    pushEvent(state, {
      kind: 'pickup',
      ownerId: car.playerId,
      x: boxDef.x,
      y: boxDef.y,
      z: boxDef.z,
      radiusM: 1.5,
    });
    return { ok: true, itemGranted: item };
  }

  if (action.kind === 'use_ability') {
    if (!state.weaponsArmed) return { ok: false, reason: 'weapons_not_armed' };
    if (player.abilityCooldownUntilSec > now) return { ok: false, reason: 'ability_cooldown' };
    if (action.selectedAbility && !isValidAttackAbilityId(action.selectedAbility)) {
      return { ok: false, reason: 'invalid_ability' };
    }
    const effectiveCarId = action.attackCarId ?? car.attackCarId ?? player.attackCarId;
    if (
      effectiveCarId &&
      action.selectedAbility &&
      !isAttackCarAbilityPairValid(effectiveCarId, action.selectedAbility)
    ) {
      return { ok: false, reason: 'ability_vehicle_mismatch' };
    }
    const abilityId = effectiveCarId
      ? getSignatureAbilityForAttackCar(effectiveCarId)
      : player.selectedAbility;
    if (action.selectedAbility && action.selectedAbility !== abilityId) {
      return { ok: false, reason: 'ability_mismatch' };
    }
    const def = ATTACK_ABILITY_DEFS[abilityId];

    // Defense rule: Blade Guard cannot stack with active Shield
    if (def.blocksOneHit && player.shieldUntilSec > now) {
      return { ok: false, reason: 'shield_active' };
    }

    player.abilityActiveUntilSec = now + def.durationSec;
    player.abilityCooldownUntilSec = now + def.cooldownSec;

    if (def.speedBonusFrac) {
      player.boostBonusFrac = computeCombinedSpeedBonusFrac([
        player.boostUntilSec > now ? player.boostBonusFrac : 0,
        def.speedBonusFrac,
      ]);
      player.boostUntilSec = Math.max(player.boostUntilSec, now + def.durationSec);
    }
    if (def.blocksOneHit) {
      player.shieldUntilSec = now + def.durationSec;
      player.shieldSource = 'blade_guard';
    }
    if (def.spawnsDecoy) {
      state.hazards.push({
        id: `hz_${++state.nextEntitySeq}`,
        kind: 'decoy',
        ownerId: car.playerId,
        targetId: null,
        x: car.x + fwdX * 6.5,
        y: car.y + 0.2,
        z: car.z + fwdZ * 6.5,
        vx: car.vx * 0.9,
        vy: 0,
        vz: car.vz * 0.9,
        yaw: car.yaw,
        s: car.currentS + 6.5,
        radiusM: 2.3,
        createdAtSec: now,
        armedAtSec: now,
        expiresAtSec: now + def.durationSec,
        bouncesLeft: 0,
        hitPlayerIds: {},
        active: true,
      });
    }
    if (def.firesFrostPulse) {
      const rangeM = 28.0;
      pushEvent(state, {
        kind: 'pulse',
        ownerId: car.playerId,
        x: car.x + fwdX * 8.0,
        y: car.y + 0.7,
        z: car.z + fwdZ * 8.0,
        radiusM: 12.0,
      });
      for (const other of cars) {
        if (other.playerId === car.playerId || !other.connected || other.finished) continue;
        if (!isWithinVerticalTolerance(car.y, other.y)) continue;
        const dx = other.x - car.x;
        const dz = other.z - car.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.1 && dist <= rangeM) {
          const forwardDot = (dx * fwdX + dz * fwdZ) / dist;
          if (forwardDot >= 0.45) {
            const target = getOrCreatePlayer(state, other.playerId);
            const outcome = resolveAttackHit(state, target, car.playerId, other, 0.2, { isOil: false });
            if (outcome === 'hit') {
              target.oilSlipUntilSec = Math.max(target.oilSlipUntilSec, now + def.durationSec * 0.65);
            }
          }
        }
      }
    }
    if (def.clearsDebuffsAndProtects) {
      player.pulseJammedUntilSec = 0;
      player.oilSlipUntilSec = 0;
      player.pendingSpeedLossFrac = 0;
      player.pendingLateralPushX = 0;
      player.pendingLateralPushZ = 0;
      player.postHitProtectedUntilSec = Math.max(
        player.postHitProtectedUntilSec,
        now + def.durationSec
      );
    }
    if (def.firesArcPulse) {
      const r = 16.0;
      pushEvent(state, {
        kind: 'pulse',
        ownerId: car.playerId,
        x: car.x,
        y: car.y + 0.8,
        z: car.z,
        radiusM: r,
      });
      for (const other of cars) {
        if (other.playerId === car.playerId || !other.connected || other.finished) continue;
        if (!isWithinVerticalTolerance(car.y, other.y)) continue;
        if (Math.hypot(other.x - car.x, other.z - car.z) <= r) {
          const target = getOrCreatePlayer(state, other.playerId);
          resolveAttackHit(state, target, car.playerId, other, 0, {
            stripBoosts: true,
            jamOffense: true,
          });
        }
      }
    }
    return { ok: true, abilityUsed: abilityId };
  }

  if (action.kind === 'use_item') {
    const item = player.heldItem;
    if (!item) return { ok: false, reason: 'empty_slot' };
    const def = ATTACK_ITEM_DEFS[item];

    // Pulse jams offensive items ONLY; defense/boost/utility still work!
    if (def.category === 'offense' && player.pulseJammedUntilSec > now) {
      return { ok: false, reason: 'jammed' };
    }
    if (def.category === 'offense' && !state.weaponsArmed) {
      return { ok: false, reason: 'weapons_not_armed' };
    }

    if (item === 'shield') {
      if (player.shieldUntilSec > now) {
        return { ok: false, reason: 'shield_active' };
      }
      player.shieldUntilSec = now + def.durationSec!;
      player.shieldSource = 'shield';
      player.heldItem = null;
      return { ok: true, itemUsed: item };
    }

    if (item === 'scrambler') {
      player.scramblerUntilSec = now + def.durationSec!;
      // Break existing missile locks on this player
      for (const h of state.hazards) {
        if (h.active && h.kind === 'missile' && h.targetId === car.playerId) {
          h.targetId = null;
        }
      }
      player.heldItem = null;
      return { ok: true, itemUsed: item };
    }

    if (item === 'nitro') {
      player.boostBonusFrac = computeCombinedSpeedBonusFrac([
        player.boostUntilSec > now ? player.boostBonusFrac : 0,
        def.speedBonusFrac!,
      ]);
      player.boostUntilSec = Math.max(player.boostUntilSec, now + def.durationSec!);
      player.heldItem = null;
      return { ok: true, itemUsed: item };
    }

    if (item === 'seeker_missile') {
      const target = findValidLockTarget({
        state,
        shooter: car,
        candidates: cars,
        rangeM: def.rangeM!,
        allowDecoy: true,
      });
      if (!target) {
        // Explicit spec rule: "No lock" retains item in slot
        return { ok: false, reason: 'no_lock' };
      }
      const speed = def.projectileSpeedMps!;
      state.hazards.push({
        id: `hz_${++state.nextEntitySeq}`,
        kind: 'missile',
        ownerId: car.playerId,
        targetId: target.id,
        x: car.x + fwdX * 3.0,
        y: car.y + 0.9,
        z: car.z + fwdZ * 3.0,
        vx: fwdX * speed,
        vy: 0,
        vz: fwdZ * speed,
        yaw: car.yaw,
        s: car.currentS + 3.0,
        radiusM: 1.8,
        createdAtSec: now,
        armedAtSec: now + 0.15,
        expiresAtSec: now + def.ttlSec!,
        bouncesLeft: 0,
        hitPlayerIds: {},
        active: true,
      });
      player.heldItem = null;
      return { ok: true, itemUsed: item };
    }

    if (item === 'magnet') {
      const target = findValidLockTarget({
        state,
        shooter: car,
        candidates: cars,
        rangeM: def.rangeM!,
        allowDecoy: false,
      });
      if (!target) {
        return { ok: false, reason: 'no_lock' };
      }
      player.magnetTargetId = target.id;
      player.magnetUntilSec = now + def.durationSec!;
      player.boostBonusFrac = computeCombinedSpeedBonusFrac([
        player.boostUntilSec > now ? player.boostBonusFrac : 0,
        def.speedBonusFrac!,
      ]);
      player.boostUntilSec = Math.max(player.boostUntilSec, now + def.durationSec!);
      player.heldItem = null;
      return { ok: true, itemUsed: item };
    }

    if (item === 'twin_saws') {
      const rightX = -fwdZ;
      const rightZ = fwdX;
      const speed = def.projectileSpeedMps!;
      for (const side of [-1, 1] as const) {
        const spreadYaw = car.yaw + side * 0.11;
        const sx = -Math.sin(spreadYaw);
        const sz = -Math.cos(spreadYaw);
        state.hazards.push({
          id: `hz_${++state.nextEntitySeq}`,
          kind: 'saw',
          ownerId: car.playerId,
          targetId: null,
          x: car.x + fwdX * 2.8 + rightX * side * 0.9,
          y: car.y + 0.65,
          z: car.z + fwdZ * 2.8 + rightZ * side * 0.9,
          vx: sx * speed,
          vy: 0,
          vz: sz * speed,
          yaw: spreadYaw,
          s: car.currentS + 2.8,
          radiusM: def.radiusM!,
          createdAtSec: now,
          armedAtSec: now + 0.08,
          expiresAtSec: now + def.ttlSec!,
          bouncesLeft: def.bounces!,
          hitPlayerIds: {},
          active: true,
        });
      }
      player.heldItem = null;
      return { ok: true, itemUsed: item };
    }

    if (item === 'drop_mine') {
      state.hazards.push({
        id: `hz_${++state.nextEntitySeq}`,
        kind: 'mine',
        ownerId: car.playerId,
        targetId: null,
        x: car.x - fwdX * 3.1,
        y: car.y + 0.28,
        z: car.z - fwdZ * 3.1,
        vx: 0,
        vy: 0,
        vz: 0,
        yaw: car.yaw,
        s: car.currentS - 3.1,
        radiusM: def.radiusM!,
        createdAtSec: now,
        armedAtSec: now + def.armDelaySec!,
        expiresAtSec: now + def.ttlSec!,
        bouncesLeft: 0,
        hitPlayerIds: {},
        active: true,
      });
      player.heldItem = null;
      return { ok: true, itemUsed: item };
    }

    if (item === 'oil_slick') {
      state.hazards.push({
        id: `hz_${++state.nextEntitySeq}`,
        kind: 'oil',
        ownerId: car.playerId,
        targetId: null,
        x: car.x - fwdX * 3.4,
        y: car.y + 0.06,
        z: car.z - fwdZ * 3.4,
        vx: 0,
        vy: 0,
        vz: 0,
        yaw: car.yaw,
        s: car.currentS - 3.4,
        radiusM: def.radiusM!,
        createdAtSec: now,
        armedAtSec: now + 0.25,
        expiresAtSec: now + def.ttlSec!,
        bouncesLeft: 0,
        hitPlayerIds: {},
        active: true,
      });
      player.heldItem = null;
      return { ok: true, itemUsed: item };
    }

    if (item === 'pulse') {
      const r = def.radiusM!;
      pushEvent(state, {
        kind: 'pulse',
        ownerId: car.playerId,
        x: car.x,
        y: car.y + 0.8,
        z: car.z,
        radiusM: r,
      });
      for (const other of cars) {
        if (other.playerId === car.playerId || !other.connected || other.finished) continue;
        if (!isWithinVerticalTolerance(car.y, other.y)) continue;
        if (Math.hypot(other.x - car.x, other.z - car.z) <= r) {
          const target = getOrCreatePlayer(state, other.playerId);
          resolveAttackHit(state, target, car.playerId, other, 0, {
            stripBoosts: true,
            jamOffense: true,
          });
        }
      }
      player.heldItem = null;
      return { ok: true, itemUsed: item };
    }

    if (item === 'shockwave') {
      const r = def.radiusM!;
      pushEvent(state, {
        kind: 'shockwave',
        ownerId: car.playerId,
        x: car.x,
        y: car.y + 0.7,
        z: car.z,
        radiusM: r,
      });
      for (const other of cars) {
        if (other.playerId === car.playerId || !other.connected || other.finished) continue;
        if (!isWithinVerticalTolerance(car.y, other.y)) continue;
        const dx = other.x - car.x;
        const dz = other.z - car.z;
        const d = Math.hypot(dx, dz);
        if (d <= r) {
          const nx = d > 0.05 ? dx / d : -fwdZ;
          const nz = d > 0.05 ? dz / d : fwdX;
          const target = getOrCreatePlayer(state, other.playerId);
          resolveAttackHit(state, target, car.playerId, other, def.speedLossFrac!, {
            pushX: nx * def.lateralPushMps!,
            pushZ: nz * def.lateralPushMps!,
          });
        }
      }
      player.heldItem = null;
      return { ok: true, itemUsed: item };
    }
  }

  return { ok: false, reason: 'unsupported_action' };
}

export function stepAttackState(
  state: AttackRunState,
  dtSec: number,
  cars: readonly AttackCarStateInput[],
  rng: () => number = Math.random,
  getRoadHalfWidth?: (x: number, z: number, hintS: number) => { halfWidth: number; centerX: number; centerZ: number; rightX: number; rightZ: number; y: number } | null
): void {
  const dt = Math.max(0, Math.min(0.1, dtSec));
  state.elapsedSec += dt;
  const now = state.elapsedSec;
  if (!state.weaponsArmed && now >= ATTACK_CONSTANTS.WEAPONS_ARM_AFTER_GO_SEC) {
    state.weaponsArmed = true;
  }

  for (const c of cars) {
    getOrCreatePlayer(state, c.playerId, c.selectedAbility, c.attackCarId);
  }

  // Expire finished boosts/shields cleanly
  for (const p of Object.values(state.players)) {
    if (p.shieldUntilSec > 0 && p.shieldUntilSec < now) {
      p.shieldUntilSec = 0;
      p.shieldSource = null;
    }
    if (p.boostUntilSec > 0 && p.boostUntilSec < now) {
      p.boostBonusFrac = 0;
      p.boostUntilSec = 0;
    }
    if (p.magnetUntilSec > 0 && p.magnetUntilSec < now) {
      p.magnetTargetId = null;
      p.magnetUntilSec = 0;
    }
  }

  // Free Roam mystery box area occupancy tracking (15s respawn after leaving pickup area)
  if (state.format === 'free_roam') {
    for (const g of state.boxGroups) {
      for (const b of g.boxes) {
        const rt = state.boxes[b.id];
        if (!rt) continue;
        const someoneInside = cars.some(
          (c) =>
            c.connected &&
            isWithinVerticalTolerance(c.y, b.y) &&
            Math.hypot(c.x - b.x, c.z - b.z) <= ATTACK_CONSTANTS.BOX_PICKUP_RADIUS_M + 1.8
        );
        if (rt.occupied && !someoneInside && rt.availableAtSec <= now) {
          rt.occupied = false;
        }
        if (rt.availableAtSec > now && someoneInside) {
          // Hold respawn timer until pickup area clears
          rt.availableAtSec = Math.max(
            rt.availableAtSec,
            now + ATTACK_CONSTANTS.FREE_ROAM_BOX_RESPAWN_SEC
          );
        }
      }
    }
  }

  // Swept mystery box pickups (per-driver consumption)
  for (const c of cars) {
    if (!c.connected || c.finished) continue;
    const player = state.players[c.playerId];
    if (!player || player.heldItem !== null) continue;
    const prevX = c.prevX ?? c.x;
    const prevY = c.prevY ?? c.y;
    const prevZ = c.prevZ ?? c.z;
    for (const g of state.boxGroups) {
      if (state.format === 'race' && player.lastClaimedGroupIds[g.id]) continue;
      for (const b of g.boxes) {
        const rt = state.boxes[b.id];
        if (!rt) continue;
        if (state.format === 'free_roam' && rt.availableAtSec > now) continue;
        if (
          sweptHitsSphere3D(
            prevX,
            prevY,
            prevZ,
            c.x,
            c.y,
            c.z,
            b.x,
            b.y,
            b.z,
            ATTACK_CONSTANTS.BOX_PICKUP_RADIUS_M
          )
        ) {
          const totalConnected = cars.filter((x) => x.connected).length;
          const granted = rollWeightedItem(c.position, totalConnected, state.format, rng);
          player.heldItem = granted;
          player.pickups += 1;
          if (state.format === 'race') {
            player.lastClaimedGroupIds[g.id] = true;
          } else {
            rt.availableAtSec = now + ATTACK_CONSTANTS.FREE_ROAM_BOX_RESPAWN_SEC;
            rt.occupied = true;
          }
          pushEvent(state, {
            kind: 'pickup',
            ownerId: c.playerId,
            x: b.x,
            y: b.y,
            z: b.z,
            radiusM: 1.5,
          });
          break;
        }
      }
      if (player.heldItem !== null) break;
    }
  }

  // Step hazards & projectiles
  for (const h of state.hazards) {
    if (!h.active) continue;
    if (h.expiresAtSec <= now) {
      h.active = false;
      continue;
    }
    const prevX = h.x;
    const prevY = h.y;
    const prevZ = h.z;

    if (h.kind === 'missile') {
      const speed = ATTACK_ITEM_DEFS.seeker_missile.projectileSpeedMps!;
      let targetPos: { x: number; y: number; z: number; isDecoy: boolean; ownerId?: string } | null = null;
      if (h.targetId) {
        const decoy = state.hazards.find(
          (x) => x.active && x.kind === 'decoy' && x.id === h.targetId
        );
        if (decoy) {
          targetPos = { x: decoy.x, y: decoy.y, z: decoy.z, isDecoy: true, ownerId: decoy.ownerId };
        } else {
          const carT = cars.find((c) => c.playerId === h.targetId && c.connected && !c.finished);
          const combatT = carT ? state.players[carT.playerId] : undefined;
          if (carT && (!combatT || combatT.scramblerUntilSec <= now)) {
            targetPos = { x: carT.x, y: carT.y, z: carT.z, isDecoy: false };
          } else {
            h.targetId = null;
          }
        }
      }
      if (targetPos) {
        const dx = targetPos.x - h.x;
        const dy = targetPos.y + 0.7 - h.y;
        const dz = targetPos.z - h.z;
        const d = Math.hypot(dx, dy, dz) || 1;
        const desiredVx = (dx / d) * speed;
        const desiredVz = (dz / d) * speed;
        const turnAlpha = Math.min(1, dt * 6.5);
        h.vx += (desiredVx - h.vx) * turnAlpha;
        h.vz += (desiredVz - h.vz) * turnAlpha;
        h.vy = clamp((dy / d) * speed * 0.5, -14, 14);
        const hLen = Math.hypot(h.vx, h.vz) || 1;
        h.vx = (h.vx / hLen) * speed;
        h.vz = (h.vz / hLen) * speed;
        h.yaw = Math.atan2(-h.vx, -h.vz);
      }
      h.x += h.vx * dt;
      h.y += h.vy * dt;
      h.z += h.vz * dt;
      if (getRoadHalfWidth) {
        const road = getRoadHalfWidth(h.x, h.z, h.s);
        if (road) h.y = road.y + 0.9;
      }

      // Check decoy intercept first
      for (const decoy of state.hazards) {
        if (!decoy.active || decoy.kind !== 'decoy' || decoy.ownerId === h.ownerId) continue;
        if (
          sweptHitsSphere3D(prevX, prevY, prevZ, h.x, h.y, h.z, decoy.x, decoy.y + 0.7, decoy.z, 2.7)
        ) {
          decoy.active = false;
          h.active = false;
          const decoyOwner = state.players[decoy.ownerId];
          if (decoyOwner) {
            decoyOwner.blocks += 1;
            decoyOwner.boostBonusFrac = computeCombinedSpeedBonusFrac([
              decoyOwner.boostUntilSec > now ? decoyOwner.boostBonusFrac : 0,
              ATTACK_CONSTANTS.DECOY_INTERCEPT_BOOST_FRAC,
            ]);
            decoyOwner.boostUntilSec = Math.max(
              decoyOwner.boostUntilSec,
              now + ATTACK_CONSTANTS.DECOY_INTERCEPT_BOOST_SEC
            );
          }
          pushEvent(state, {
            kind: 'decoy_intercept',
            ownerId: h.ownerId,
            targetId: decoy.ownerId,
            x: decoy.x,
            y: decoy.y + 1.0,
            z: decoy.z,
            radiusM: 3.0,
          });
          break;
        }
      }
      if (!h.active) continue;
    } else if (h.kind === 'saw') {
      h.x += h.vx * dt;
      h.z += h.vz * dt;
      if (getRoadHalfWidth) {
        const road = getRoadHalfWidth(h.x, h.z, h.s);
        if (road) {
          h.y = road.y + 0.65;
          const rx = h.x - road.centerX;
          const rz = h.z - road.centerZ;
          const lat = rx * road.rightX + rz * road.rightZ;
          if (Math.abs(lat) > road.halfWidth - 0.8) {
            if (h.bouncesLeft > 0) {
              h.bouncesLeft -= 1;
              const vDotR = h.vx * road.rightX + h.vz * road.rightZ;
              h.vx -= 2 * vDotR * road.rightX;
              h.vz -= 2 * vDotR * road.rightZ;
              const sign = Math.sign(lat) || 1;
              const clampLat = sign * (road.halfWidth - 0.95);
              h.x = road.centerX + road.rightX * clampLat;
              h.z = road.centerZ + road.rightZ * clampLat;
              h.yaw = Math.atan2(-h.vx, -h.vz);
            } else {
              h.active = false;
              continue;
            }
          }
        }
      }
    } else if (h.kind === 'decoy') {
      h.x += h.vx * dt;
      h.z += h.vz * dt;
      if (getRoadHalfWidth) {
        const road = getRoadHalfWidth(h.x, h.z, h.s);
        if (road) h.y = road.y + 0.2;
      }
      continue;
    }

    // Check armed hazard collisions with cars
    if (h.armedAtSec > now) continue;
    const lockedDecoyOwnerId =
      h.kind === 'missile' && h.targetId
        ? state.hazards.find((d) => d.active && d.kind === 'decoy' && d.id === h.targetId)
            ?.ownerId ?? null
        : null;
    for (const c of cars) {
      if (!c.connected || c.finished) continue;
      if (c.playerId === h.ownerId) continue; // owner immune to own mine/saw/oil/missile
      if (lockedDecoyOwnerId && c.playerId === lockedDecoyOwnerId) continue; // decoy intercepts missile for its owner
      if (h.hitPlayerIds[c.playerId]) continue; // max 1 hit per rival (Twin Saws, oil, mine)
      const hitRadius = h.radiusM + ATTACK_CONSTANTS.CAR_HIT_RADIUS_M * 0.65;
      if (
        sweptHitsSphere3D(
          c.prevX ?? c.x,
          c.prevY ?? c.y,
          c.prevZ ?? c.z,
          c.x,
          c.y,
          c.z,
          h.x,
          h.y,
          h.z,
          hitRadius
        ) ||
        sweptHitsSphere3D(prevX, prevY, prevZ, h.x, h.y, h.z, c.x, c.y + 0.6, c.z, hitRadius)
      ) {
        const target = getOrCreatePlayer(state, c.playerId);
        h.hitPlayerIds[c.playerId] = true;
        if (h.kind === 'missile') {
          resolveAttackHit(state, target, h.ownerId, c, ATTACK_ITEM_DEFS.seeker_missile.speedLossFrac!);
          h.active = false;
          break;
        } else if (h.kind === 'saw') {
          resolveAttackHit(state, target, h.ownerId, c, ATTACK_ITEM_DEFS.twin_saws.speedLossFrac!);
          // Saw continues flying so the other disc/bounce can threaten other cars, max 1 hit/rival
        } else if (h.kind === 'mine') {
          resolveAttackHit(state, target, h.ownerId, c, ATTACK_ITEM_DEFS.drop_mine.speedLossFrac!);
          h.active = false;
          break;
        } else if (h.kind === 'oil') {
          resolveAttackHit(state, target, h.ownerId, c, 0, { isOil: true });
        }
      }
    }
  }

  // Prune expired hazards
  if (state.hazards.length > 0) {
    state.hazards = state.hazards.filter((h) => h.active);
  }
}

export function computeIncomingMissileWarning(
  state: AttackRunState,
  localCar: AttackCarStateInput
): AttackHudWarning {
  const now = state.elapsedSec;
  let closestDist = Infinity;
  let bestSourceX = 0;
  let bestSourceZ = 0;
  for (const h of state.hazards) {
    if (!h.active || h.kind !== 'missile') continue;
    if (h.targetId !== localCar.playerId) continue;
    if (h.ownerId === localCar.playerId) continue;
    const dist = Math.hypot(h.x - localCar.x, h.z - localCar.z);
    const speed = Math.max(10, Math.hypot(h.vx, h.vz));
    const etaSec = dist / speed;
    if (etaSec <= ATTACK_CONSTANTS.MISSILE_WARNING_SEC + 1.4 && dist < closestDist) {
      closestDist = dist;
      bestSourceX = h.x;
      bestSourceZ = h.z;
    }
  }
  if (!Number.isFinite(closestDist)) {
    return {
      incomingMissile: false,
      missileDirRad: 0,
      missileDistM: 0,
      missileSourceX: 0,
      missileSourceZ: 0,
    };
  }
  const worldAngle = Math.atan2(-(bestSourceX - localCar.x), -(bestSourceZ - localCar.z));
  let rel = worldAngle - localCar.yaw;
  while (rel > Math.PI) rel -= Math.PI * 2;
  while (rel < -Math.PI) rel += Math.PI * 2;
  return {
    incomingMissile: true,
    missileDirRad: rel,
    missileDistM: closestDist,
    missileSourceX: bestSourceX,
    missileSourceZ: bestSourceZ,
  };
}

export function toCompactAttackSnapshot(state: AttackRunState): AttackCompactSnapshot {
  const players: AttackCompactSnapshot['players'] = {};
  for (const [id, p] of Object.entries(state.players)) {
    players[id] = {
      item: p.heldItem,
      ab: p.selectedAbility,
      abCd: Math.round(p.abilityCooldownUntilSec * 100) / 100,
      abAct: Math.round(p.abilityActiveUntilSec * 100) / 100,
      sh: Math.round(p.shieldUntilSec * 100) / 100,
      shSrc: p.shieldSource,
      scr: Math.round(p.scramblerUntilSec * 100) / 100,
      prot: Math.round(p.postHitProtectedUntilSec * 100) / 100,
      jam: Math.round(p.pulseJammedUntilSec * 100) / 100,
      oil: Math.round(p.oilSlipUntilSec * 100) / 100,
      bFrac: Math.round(p.boostBonusFrac * 1000) / 1000,
      bUntil: Math.round(p.boostUntilSec * 100) / 100,
      magId: p.magnetTargetId,
      magUntil: Math.round(p.magnetUntilSec * 100) / 100,
      hits: p.hitsLanded,
      taken: p.timesHit,
      blk: p.blocks,
      pk: p.pickups,
    };
  }
  const boxesDown: Record<string, number> = {};
  if (state.format === 'free_roam') {
    for (const [id, b] of Object.entries(state.boxes)) {
      if (b.availableAtSec > state.elapsedSec) {
        boxesDown[id] = Math.round(b.availableAtSec * 10) / 10;
      }
    }
  }
  return {
    v: state.rulesVersion,
    runId: state.runId,
    t: Math.round(state.elapsedSec * 100) / 100,
    armed: state.weaponsArmed,
    players,
    hazards: state.hazards
      .filter((h) => h.active)
      .slice(0, 32)
      .map((h) => ({
        id: h.id,
        k: h.kind,
        o: h.ownerId,
        tg: h.targetId,
        x: Math.round(h.x * 100) / 100,
        y: Math.round(h.y * 100) / 100,
        z: Math.round(h.z * 100) / 100,
        yaw: Math.round(h.yaw * 1000) / 1000,
        vx: Math.round(h.vx * 100) / 100,
        vz: Math.round(h.vz * 100) / 100,
        arm: Math.round(h.armedAtSec * 100) / 100,
        exp: Math.round(h.expiresAtSec * 100) / 100,
        r: h.radiusM,
      })),
    boxesDown,
    events: state.events.slice(-8),
  };
}
