// Our own source-agnostic model. The engine only ever sees these types, never raw source JSON.

export const STAT_KEYS = [
  'hp', 'armor', 'mr', 'ad', 'ap', 'attackSpeed', 'critChance', 'critDamage',
  'lethality', 'armorPenPct', 'magicPenFlat', 'magicPenPct', 'abilityHaste', 'moveSpeed',
] as const;
export type StatKey = (typeof STAT_KEYS)[number];
export type Stats = Record<StatKey, number>;

export type AbilityKey = 'P' | 'Q' | 'W' | 'E' | 'R';
export type DamageType = 'physical' | 'magic' | 'true';

/** Which part of a stat a ratio scales with. */
export type StatScope = 'total' | 'base' | 'bonus';

/** One additive term of a damage formula. Arrays are indexed by rank - 1, or by champion level - 1 for 'level'. */
export type Part =
  | { kind: 'rank'; values: number[] }
  | { kind: 'stat'; stat: StatKey; scope: StatScope; values: number[] }
  | { kind: 'level'; values: number[] }
  /** Fraction (0.25 = 25%) of the target's health. */
  | { kind: 'targetHealth'; of: 'max' | 'missing' | 'current'; values: number[] };

export interface DamageEffect {
  /** Name of the source formula or value, e.g. "TotalDamage". */
  id: string;
  damageType: DamageType;
  parts: Part[];
  /**
   * Damage grows with a 0..1 combo parameter (e.g. Jinx R travel time).
   * At 0 the effect deals minFraction of its full value. Only applies to non-targetHealth parts.
   */
  ramp?: { param: string; minFraction: number };
}

export interface Ability {
  key: AbilityKey;
  name: string;
  maxRank: number;
  /**
   * 'next': the next basic attack is replaced by this ability's damage (Garen Q).
   * 'toggle': every basic attack is replaced while toggled on (Jinx Q rockets).
   * The combo engine must never count the replaced auto as well.
   */
  empoweredAttack?: 'next' | 'toggle';
  effects: DamageEffect[];
  /** Raw per-rank values of the ability, for handlers (e.g. Garen E shred). Index = rank - 1. */
  values: Record<string, number[]>;
}

export interface GrowthStat { base: number; perLevel: number }

export interface Champion {
  id: string;
  name: string;
  hp: GrowthStat;
  armor: GrowthStat;
  mr: GrowthStat;
  ad: GrowthStat;
  moveSpeed: number;
  attackRange: number;
  /** Base attack speed at level 1. */
  attackSpeed: number;
  /** Bonus attack speed is multiplied by this, not by base attack speed. */
  attackSpeedRatio: number;
  /** Bonus attack speed gained per level, as a fraction (0.0365 = 3.65%). */
  attackSpeedPerLevel: number;
  abilities: Record<AbilityKey, Ability>;
}

export interface Item {
  id: string;
  name: string;
  cost: number;
  /** No item builds out of it. */
  completed: boolean;
  /** attackSpeed, critChance, armorPenPct, magicPenPct are fractions (0.25 = 25%). */
  stats: Partial<Stats>;
  /** Passive values by name (e.g. Rabadon's APAmp), for item handlers. */
  values: Record<string, number>;
}

export interface Manifest {
  patch: string;
  cdragonVersion: string;
  champions: { id: string; name: string }[];
}
