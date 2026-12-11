// Raw (pre-mitigation) value of a damage effect, i.e. the number an in-game tooltip shows.
import type { ChampionStats } from './stats.ts';
import type { DamageEffect, Part } from './types.ts';

export interface EvalContext {
  rank: number;
  level: number;
  stats: ChampionStats;
  /** Needed only for targetHealth parts. */
  target?: { maxHp: number; currentHp: number };
  /** Ramp parameters (0..1), e.g. { rocketTravel: 1 }. A missing param means full value. */
  params?: Record<string, number>;
}

export function partValue(p: Part, ctx: EvalContext): number {
  switch (p.kind) {
    case 'rank': return p.values[ctx.rank - 1];
    case 'level': return p.values[ctx.level - 1];
    case 'stat': return p.values[ctx.rank - 1] * ctx.stats[p.scope][p.stat];
    case 'targetHealth': {
      if (!ctx.target) throw new Error('targetHealth part needs a target');
      const { maxHp, currentHp } = ctx.target;
      const hp = p.of === 'max' ? maxHp : p.of === 'current' ? currentHp : maxHp - currentHp;
      return p.values[ctx.rank - 1] * hp;
    }
  }
}

export function effectValue(e: DamageEffect, ctx: EvalContext): number {
  let scaled = 0, fixed = 0;
  for (const p of e.parts) {
    const v = partValue(p, ctx);
    if (Number.isNaN(v)) throw new Error(`${e.id}: NaN (rank ${ctx.rank}, level ${ctx.level} out of range?)`);
    if (p.kind === 'targetHealth') fixed += v; else scaled += v;
  }
  if (e.ramp) {
    const t = Math.min(1, Math.max(0, ctx.params?.[e.ramp.param] ?? 1));
    scaled *= e.ramp.minFraction + (1 - e.ramp.minFraction) * t;
  }
  return scaled + fixed;
}
