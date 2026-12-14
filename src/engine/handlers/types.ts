import type { ChampionStats } from '../stats.ts';
import type { Ability, AbilityKey, Champion, DamageType, Item } from '../types.ts';

export type Ranks = Record<'Q' | 'W' | 'E' | 'R', number>;

/** One damage instance on the target (one auto, one ability hit, one passive proc). */
export interface Hit {
  /** Index of the combo step that caused it. */
  step: number;
  /** 'auto', an ability key ('Q'), or 'item:<id>'. */
  source: string;
  /** Before mitigation, per damage type. A hit can mix types. */
  raw: Record<DamageType, number>;
  /** After mitigation, per damage type. */
  dealt: Record<DamageType, number>;
  /** Sum of dealt. */
  total: number;
  /** Dealt by an 'auto' step: a plain auto, or a toggled attack (Jinx rockets, source 'Q'). Not set for cast steps, Garen Q included. */
  attack?: true;
  /** For ability hits: the AbilityHit id (e.g. 'DamageFloor'). */
  hit?: string;
  /** For ability hits: which landing of that hit in this cast, from 1 (Garen E spin 3). */
  landing?: number;
  /** For ability hits: AbilityHit.verified. */
  verified?: boolean;
}

/** What a hit says about itself besides its damage. */
export type HitMeta = Pick<Hit, 'attack' | 'hit' | 'landing' | 'verified'>;

/** Mutable combo state. Durations are ignored: the whole combo is assumed to land within every buff/debuff window. */
export interface ComboState {
  targetHp: number;
  /** % armor / MR reductions by source; re-applying from the same source refreshes instead of stacking. */
  armorReductions: Map<string, number>;
  mrReductions: Map<string, number>;
  /** Handler-owned counters and flags, keyed by the handler (e.g. 'lux:illuminated'). */
  flags: Map<string, number>;
}

export interface HookContext {
  champion: Champion;
  level: number;
  stats: ChampionStats;
  state: ComboState;
  /** Set for item hooks. */
  item?: Item;
  /** Deal one hit now (raw damage per type). Not available inside onDamage (to avoid loops). */
  deal(source: string, raw: Partial<Record<DamageType, number>>, meta?: HitMeta): void;
}

/** Event hooks shared by champion and item handlers. All optional. */
export interface Hooks {
  /** After an ability step has dealt all its hits. */
  onAbility?(key: AbilityKey, ctx: HookContext): void;
  /** After a basic attack (including empowered ones like Garen Q) has dealt its damage. */
  onAttack?(ctx: HookContext): void;
  /** After any damage instance. Only mutate state here. */
  onDamage?(hit: Hit, ctx: HookContext): void;
}

export interface AbilityContext {
  ability: Ability;
  rank: number;
  stats: ChampionStats;
}

export interface ChampionHandler extends Hooks {
  /** Default number of times each of the ability's hits lands per cast (default 1); a combo step can override it. */
  /** unconfirmed: the rule is not checked in game; its assumption gets `unconfirmed: true`. */
  repeat?: Partial<Record<AbilityKey, { count: (ctx: AbilityContext) => number; label: string; unconfirmed?: boolean }>>;
  /** Multiplier on the ability's damage against a single target (default 1). */
  damageMultiplier?: Partial<Record<AbilityKey, (ctx: AbilityContext) => number>>;
  /** % armor reduction the ability applies once it has hit `afterHits` times in one cast. */
  armorReduction?: Partial<Record<AbilityKey, (ctx: AbilityContext) => { fraction: number; afterHits: number }>>;
}

export interface ItemHandler extends Hooks {
  /** Change stats once, after all item stats are added (e.g. Rabadon's AP amp). */
  modifyStats?(stats: ChampionStats, item: Item): void;
}
