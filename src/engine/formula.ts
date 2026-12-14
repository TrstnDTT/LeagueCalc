// Raw (pre-mitigation) value of a damage effect, i.e. the number an in-game tooltip shows.
import type { ChampionStats } from './stats.ts';
import type { DamageEffect, Part, StatRef } from './types.ts';

export interface EvalContext {
  rank: number;
  /** Needed only for effects with rankOf. */
  ranks?: Record<'Q' | 'W' | 'E' | 'R', number>;
  level: number;
  stats: ChampionStats;
  /** Needed only for targetHealth parts. */
  target?: { maxHp: number; currentHp: number };
}

/** Crit chance counts up to 100%, as for autos (combo.ts). */
const statValue = (ctx: EvalContext, r: StatRef) => (r.stat === 'critChance' ? Math.min(1, ctx.stats[r.scope][r.stat]) : ctx.stats[r.scope][r.stat]);

export function partValue(p: Part, ctx: EvalContext): number {
  if (p.kind === 'level') return byRank(p, ctx);
  let v = byRank(p, ctx) * (p.byLevel ? p.byLevel[ctx.level - 1] : 1);
  if (p.kind !== 'rank') for (const t of p.times ?? []) v *= statValue(ctx, t);
  return v;
}

function byRank(p: Part, ctx: EvalContext): number {
  switch (p.kind) {
    case 'rank': return p.values[ctx.rank - 1];
    case 'level': return p.values[ctx.level - 1];
    case 'stat': return p.values[ctx.rank - 1] * statValue(ctx, p);
    case 'targetHealth': {
      if (!ctx.target) throw new Error('targetHealth part needs a target');
      const { maxHp, currentHp } = ctx.target;
      const hp = p.of === 'max' ? maxHp : p.of === 'current' ? currentHp : maxHp - currentHp;
      return p.values[ctx.rank - 1] * hp;
    }
  }
}

export function effectValue(e: DamageEffect, ctx: EvalContext): number {
  if (e.rankOf) {
    if (e.rankOf !== 'P' && !ctx.ranks) throw new Error(`${e.id}: uses ${e.rankOf}'s rank, but no ranks were given`);
    // Arrays start at rank 0, so index = rank, which byRank reads as (rank + 1) - 1.
    ctx = { ...ctx, rank: (e.rankOf === 'P' ? 1 : ctx.ranks![e.rankOf]) + 1 };
  }
  let total = 0;
  for (const p of e.parts) {
    const v = partValue(p, ctx);
    if (Number.isNaN(v)) throw new Error(`${e.id}: NaN (rank ${ctx.rank}, level ${ctx.level} out of range?)`);
    total += v;
  }
  return total;
}
