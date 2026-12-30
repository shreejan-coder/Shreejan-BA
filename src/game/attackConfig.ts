/**
 * Drift Race Nepal — Multiplayer Attack (MAD RUN Combat Mechanics) Configuration
 *
 * Single source of truth for item definitions, position-weighted drop tables,
 * car abilities, speed bonus cap / slowdown floor, and safety constants.
 */

export const ATTACK_RULES_VERSION = 1;

export type AttackFormatId = 'race' | 'free_roam';

export type AttackItemId =
  | 'seeker_missile'
  | 'magnet'
  | 'twin_saws'
  | 'drop_mine'
  | 'shield'
  | 'nitro'
  | 'pulse'
  | 'oil_slick'
  | 'shockwave'
  | 'scrambler';

export type AttackAbilityId =
  | 'quick_shift'
  | 'sand_skipper'
  | 'steel_skin'
  | 'afterburner'
  | 'decoy';

export const ATTACK_ITEM_IDS: readonly AttackItemId[] = [
  'seeker_missile',
  'magnet',
  'twin_saws',
  'drop_mine',
  'shield',
  'nitro',
  'pulse',
  'oil_slick',
  'shockwave',
  'scrambler',
] as const;

export const ATTACK_ABILITY_IDS: readonly AttackAbilityId[] = [
  'quick_shift',
  'sand_skipper',
  'steel_skin',
  'afterburner',
  'decoy',
] as const;

export const ATTACK_DEFAULT_ABILITY: AttackAbilityId = 'quick_shift';

export const ATTACK_CONSTANTS = {
  /** Combined positive speed boost cap (+30% max even when stacking boost + ability). */
  MAX_SPEED_BONUS_FRAC: 0.30,
  /** Speed loss floor (55% of normal top speed; never accelerates a car already below it). */
  SLOWDOWN_SPEED_FLOOR_FRAC: 0.55,
  /** Post-hit invulnerability window so players cannot be stun-locked. */
  POST_HIT_PROTECTION_SEC: 1.25,
  /** Lock-on missile warning lead time before detonation/impact. */
  MISSILE_WARNING_SEC: 0.8,
  /** Hold duration to discard an unusable targeted item (e.g. No Lock). */
  DISCARD_HOLD_SEC: 0.7,
  /** Grace window after GO before attacks/boxes can trigger weapon hits. */
  WEAPONS_ARM_AFTER_GO_SEC: 4.0,
  /** Free Roam mystery box respawn timer after pickup area is vacated. */
  FREE_ROAM_BOX_RESPAWN_SEC: 15.0,
  /** Maximum elevation separation (meters) for pickups/weapons (prevents bridge/hairpin cross-hits). */
  MAX_VERTICAL_DELTA_M: 4.5,
  /** Car collision radius used in swept sphere/capsule hit tests. */
  CAR_HIT_RADIUS_M: 1.65,
  /** Mystery box pickup radius (generous for drifting cars). */
  BOX_PICKUP_RADIUS_M: 2.35,
  /** Minimum clearance from the end of a circuit lap (no traps/boxes in final 100 m). */
  FINAL_STRETCH_CLEAR_M: 100,
  /** Pulse disables offensive items (not steering/braking/defense) for 1.2 s. */
  PULSE_JAM_SEC: 1.2,
  /** Oil slick reduces lateral grip for 0.9 s (countersteerable, no forced spin). */
  OIL_SLIP_SEC: 0.9,
  OIL_LATERAL_GRIP_MULT: 0.42,
  /** Decoy intercept gives a short mini-boost. */
  DECOY_INTERCEPT_BOOST_FRAC: 0.14,
  DECOY_INTERCEPT_BOOST_SEC: 1.1,
  /** Spawn protection window on respawn / late join. */
  SPAWN_PROTECTION_SEC: 3.0,
  /** Max box claims in Race mode per group per driver per round. */
  RACE_CLAIMS_PER_GROUP: 1,
} as const;

export interface AttackItemDefinition {
  id: AttackItemId;
  label: string;
  shortLabel: string;
  category: 'offense' | 'defense' | 'boost' | 'utility';
  description: string;
  colorHex: string;
  requiresLock: boolean;
  rangeM?: number;
  durationSec?: number;
  speedBonusFrac?: number;
  speedLossFrac?: number;
  armDelaySec?: number;
  ttlSec?: number;
  projectileSpeedMps?: number;
  bounces?: number;
  radiusM?: number;
  lateralPushMps?: number;
  stopDistM?: number;
}

export const ATTACK_ITEM_DEFS: Record<AttackItemId, AttackItemDefinition> = {
  seeker_missile: {
    id: 'seeker_missile',
    label: 'Seeker Missile',
    shortLabel: 'MISSILE',
    category: 'offense',
    description: 'Locks rival within 120 m, follows road, -30% speed on hit.',
    colorHex: '#ef4444',
    requiresLock: true,
    rangeM: 120,
    ttlSec: 3.0,
    projectileSpeedMps: 68,
    speedLossFrac: 0.30,
  },
  magnet: {
    id: 'magnet',
    label: 'Magnet',
    shortLabel: 'MAGNET',
    category: 'boost',
    description: 'Pulls toward rival within 80 m (+18% speed, stops within 5 m).',
    colorHex: '#f59e0b',
    requiresLock: true,
    rangeM: 80,
    durationSec: 2.0,
    speedBonusFrac: 0.18,
    stopDistM: 5.0,
  },
  twin_saws: {
    id: 'twin_saws',
    label: 'Twin Saws',
    shortLabel: 'SAWS',
    category: 'offense',
    description: '2 forward discs, 1 rail bounce, -22% speed (1 hit/rival).',
    colorHex: '#f97316',
    requiresLock: false,
    ttlSec: 2.5,
    projectileSpeedMps: 56,
    bounces: 1,
    speedLossFrac: 0.22,
    radiusM: 1.35,
  },
  drop_mine: {
    id: 'drop_mine',
    label: 'Drop Mine',
    shortLabel: 'MINE',
    category: 'offense',
    description: 'Arms after 0.6 s, lasts 7 s, -28% speed (ignores owner).',
    colorHex: '#dc2626',
    requiresLock: false,
    armDelaySec: 0.6,
    ttlSec: 7.0,
    speedLossFrac: 0.28,
    radiusM: 1.75,
  },
  shield: {
    id: 'shield',
    label: 'Shield',
    shortLabel: 'SHIELD',
    category: 'defense',
    description: 'Cyan barrier absorbs 1 hit within 3 s (no stacking).',
    colorHex: '#22d3ee',
    requiresLock: false,
    durationSec: 3.0,
  },
  nitro: {
    id: 'nitro',
    label: 'Attack Nitro',
    shortLabel: 'NITRO',
    category: 'boost',
    description: 'Burst +22% speed for 1.8 s.',
    colorHex: '#fbbf24',
    requiresLock: false,
    durationSec: 1.8,
    speedBonusFrac: 0.22,
  },
  pulse: {
    id: 'pulse',
    label: 'Pulse',
    shortLabel: 'PULSE',
    category: 'utility',
    description: '15 m ring strips rival boosts & jams offense 1.2 s.',
    colorHex: '#38bdf8',
    requiresLock: false,
    radiusM: 15.0,
    durationSec: 1.2,
  },
  oil_slick: {
    id: 'oil_slick',
    label: 'Oil Slick',
    shortLabel: 'OIL',
    category: 'offense',
    description: '5 s patch lowers lateral grip 0.9 s (countersteerable).',
    colorHex: '#94a3b8',
    requiresLock: false,
    ttlSec: 5.0,
    durationSec: 0.9,
    radiusM: 2.4,
  },
  shockwave: {
    id: 'shockwave',
    label: 'Shockwave',
    shortLabel: 'WAVE',
    category: 'utility',
    description: '12 m shove sideways (clamped to road) & -12% speed.',
    colorHex: '#06b6d4',
    requiresLock: false,
    radiusM: 12.0,
    speedLossFrac: 0.12,
    lateralPushMps: 9.5,
  },
  scrambler: {
    id: 'scrambler',
    label: 'Scrambler',
    shortLabel: 'JAM',
    category: 'defense',
    description: 'Breaks missile locks & blocks new locks for 2 s.',
    colorHex: '#67e8f9',
    requiresLock: false,
    durationSec: 2.0,
  },
};

export interface AttackAbilityDefinition {
  id: AttackAbilityId;
  label: string;
  shortLabel: string;
  description: string;
  durationSec: number;
  cooldownSec: number;
  colorHex: string;
  speedBonusFrac?: number;
  accelBonusFrac?: number;
  gripBonusFrac?: number;
  steerMult?: number;
  blocksOneHit?: boolean;
  ignoresLooseSurface?: boolean;
  spawnsDecoy?: boolean;
}

export const ATTACK_ABILITY_DEFS: Record<AttackAbilityId, AttackAbilityDefinition> = {
  quick_shift: {
    id: 'quick_shift',
    label: 'Quick Shift',
    shortLabel: 'SHIFT',
    description: '+15% speed & tighter grip for 1.4 s.',
    durationSec: 1.4,
    cooldownSec: 12.0,
    colorHex: '#f59e0b',
    speedBonusFrac: 0.15,
    gripBonusFrac: 0.18,
  },
  sand_skipper: {
    id: 'sand_skipper',
    label: 'Sand Skipper',
    shortLabel: 'SKIPPER',
    description: 'No gravel/mud slowdown +10% accel for 3 s.',
    durationSec: 3.0,
    cooldownSec: 11.0,
    colorHex: '#eab308',
    accelBonusFrac: 0.10,
    ignoresLooseSurface: true,
  },
  steel_skin: {
    id: 'steel_skin',
    label: 'Steel Skin',
    shortLabel: 'ARMOR',
    description: 'Blocks 1 hit within 2.5 s (no Shield stack).',
    durationSec: 2.5,
    cooldownSec: 14.0,
    colorHex: '#22d3ee',
    blocksOneHit: true,
  },
  afterburner: {
    id: 'afterburner',
    label: 'Afterburner',
    shortLabel: 'BURN',
    description: '+18% speed for 1.6 s with heavier steering.',
    durationSec: 1.6,
    cooldownSec: 15.0,
    colorHex: '#fb923c',
    speedBonusFrac: 0.18,
    steerMult: 0.84,
  },
  decoy: {
    id: 'decoy',
    label: 'Decoy',
    shortLabel: 'DECOY',
    description: 'Hologram ahead 2.5 s attracts missiles; mini-boost on intercept.',
    durationSec: 2.5,
    cooldownSec: 13.0,
    colorHex: '#38bdf8',
    spawnsDecoy: true,
  },
};

export type AttackWeightTier = 'leader' | 'middle' | 'last_two';

/**
 * Exact MAD RUN item drop weights ordered by `ATTACK_ITEM_IDS`:
 * missile, magnet, saws, mine, shield, nitro, pulse, oil, shockwave, scrambler
 */
export const ATTACK_ITEM_WEIGHTS: Record<AttackWeightTier, Record<AttackItemId, number>> = {
  leader: {
    seeker_missile: 0,
    magnet: 0,
    twin_saws: 5,
    drop_mine: 25,
    shield: 25,
    nitro: 5,
    pulse: 5,
    oil_slick: 15,
    shockwave: 5,
    scrambler: 15,
  },
  middle: {
    seeker_missile: 18,
    magnet: 10,
    twin_saws: 12,
    drop_mine: 10,
    shield: 12,
    nitro: 10,
    pulse: 8,
    oil_slick: 7,
    shockwave: 7,
    scrambler: 6,
  },
  last_two: {
    seeker_missile: 22,
    magnet: 22,
    twin_saws: 10,
    drop_mine: 2,
    shield: 8,
    nitro: 22,
    pulse: 5,
    oil_slick: 1,
    shockwave: 5,
    scrambler: 3,
  },
};

export function isValidAttackFormat(value: unknown): value is AttackFormatId {
  return value === 'race' || value === 'free_roam';
}

export function isValidAttackItemId(value: unknown): value is AttackItemId {
  return typeof value === 'string' && value in ATTACK_ITEM_DEFS;
}

export function isValidAttackAbilityId(value: unknown): value is AttackAbilityId {
  return typeof value === 'string' && value in ATTACK_ABILITY_DEFS;
}
