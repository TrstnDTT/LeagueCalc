// Per-champion mechanics the data can't express. Add one champion at a time.
// The combo engine (Phase 2) asks these hooks; a missing hook means "no special behaviour".
import type { Ability, AbilityKey } from '../types.ts';
import type { ChampionStats } from '../stats.ts';

export interface HandlerContext {
  ability: Ability;
  rank: number;
  stats: ChampionStats;
}

export interface ChampionHandler {
  /** How many times the ability's effects hit one target per cast (default 1). */
  hits?: Partial<Record<AbilityKey, (ctx: HandlerContext) => number>>;
  /** Multiplier on the ability's damage against a single target (default 1). */
  damageMultiplier?: Partial<Record<AbilityKey, (ctx: HandlerContext) => number>>;
  /** Armor reduction the ability applies once it has hit `afterHits` times. */
  armorReduction?: Partial<Record<AbilityKey, (ctx: HandlerContext) => { fraction: number; afterHits: number; duration: number }>>;
}

const v = (ctx: HandlerContext, name: string) => {
  const arr = ctx.ability.values[name];
  if (!arr) throw new Error(`${ctx.ability.name}: data value ${name} missing`);
  return arr[ctx.rank - 1];
};

export const CHAMPION_HANDLERS: Record<string, ChampionHandler> = {
  Garen: {
    // Unconfirmed: 7 spins (NumTicks) + 1 per 25% bonus attack speed. Check in the practice tool (tooltip "@f1@ times").
    hits: { E: (ctx) => v(ctx, 'NumTicks') + Math.floor(ctx.stats.bonus.attackSpeed / 0.25 + 1e-9) },
    // A lone target is always the nearest enemy.
    damageMultiplier: { E: (ctx) => 1 + v(ctx, 'NearestEnemyBonus') },
    armorReduction: { E: (ctx) => ({ fraction: v(ctx, 'ShredAmount'), afterHits: v(ctx, 'StacksToShred'), duration: v(ctx, 'ShredDuration') }) },
  },
};
