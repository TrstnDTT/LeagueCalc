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

/**
 * One additive term of a damage formula. Arrays are indexed by rank - 1, or by champion level - 1 for 'level'.
 * byLevel: an extra factor per champion level (e.g. AD x a level-based ratio).
 * times: more stat factors (e.g. bonus AD x crit chance x crit damage).
 */
export type Part =
  | { kind: 'rank'; values: number[]; byLevel?: number[] }
  | { kind: 'stat'; stat: StatKey; scope: StatScope; values: number[]; byLevel?: number[]; times?: StatRef[] }
  | { kind: 'level'; values: number[] }
  /** Fraction (0.25 = 25%) of the target's health. */
  | { kind: 'targetHealth'; of: 'max' | 'missing' | 'current'; values: number[]; byLevel?: number[]; times?: StatRef[] };

export interface StatRef { stat: StatKey; scope: StatScope }

export interface DamageEffect {
  /** Name of the source formula or value, e.g. "TotalDamage". */
  id: string;
  damageType: DamageType;
  parts: Part[];
  /**
   * A value of another ability of the champion (Pantheon R's Q spear): its rank arrays follow that ability's rank and start at
   * rank 0 (index = rank), since that ability can be unleveled. 'P' counts as rank 1.
   */
  rankOf?: AbilityKey;
}

/**
 * What moves a hit between two of its versions, 0..1.
 * input: set per combo step (default 1 = full charge / max travel). target: read from the target's health before the hit.
 */
export type RangeParam = { input: 'charge' | 'travel' } | { target: 'missingHealth'; fullAt: number };

/** One version of a hit. Its effects are summed: they are parts of the same damage instance. */
export interface HitVariant { id: string; effects: DamageEffect[] }

/** One thing an ability does to the target: a damage instance, possibly repeated, in one of several versions. */
export interface AbilityHit {
  id: string;
  /** The first is the base version. */
  variants: HitVariant[];
  /** Damage moves in a straight line from one version to another (Vi Q charge, Veigar R missing health). */
  range?: { from: string; to: string; param: RangeParam };
  /** Version the combo uses when the step does not choose one. Default rule: the max / empowered version. */
  defaultVariant?: string;
  /**
   * The effects are damage per second, dealt in ticks. Default count: the combo's damage-over-time window
   * (ComboInput.dotWindow) times ticksPerSecond, capped by the data value durationValue (seconds) when there is one.
   */
  repeat?: { ticksPerSecond: number; tickRateFromData: boolean; durationValue?: string };
  /** Lands this many times per cast unless the step sets a count (Graves P bullets, Gangplank R waves). Not with repeat. */
  count?: { default: number; label: string };
  /** Lands only if this holds (e.g. "the enemy is Poisoned"). */
  condition?: { label: string; default: boolean };
  /** True once the hit's numbers are checked in game (practice tool). Absent = unverified. */
  verified?: boolean;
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
  /** In order. Empty for abilities that deal no damage (shields). */
  hits: AbilityHit[];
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
  /** Shop limits: group -> how many items of that group one build may hold (e.g. { LastWhisper: 1 }). Missing = no limit. */
  groups?: Record<string, number>;
}

export interface Manifest {
  patch: string;
  cdragonVersion: string;
  champions: { id: string; name: string }[];
}
