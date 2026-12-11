// Per-champion mechanics the data can't express. Add one champion at a time.
import { effectValue } from '../formula.ts';
import type { AbilityContext, ChampionHandler, HookContext } from './types.ts';

const v = (ctx: AbilityContext, name: string) => {
  const arr = ctx.ability.values[name];
  if (!arr) throw new Error(`${ctx.ability.name}: data value ${name} missing`);
  return arr[ctx.rank - 1];
};

const LUX_MARK = 'lux:illuminated';

export const CHAMPION_HANDLERS: Record<string, ChampionHandler> = {
  Garen: {
    // Unconfirmed: 7 spins (NumTicks) + 1 per 25% bonus attack speed. Check in the practice tool (tooltip "@f1@ times").
    hits: { E: (ctx) => v(ctx, 'NumTicks') + Math.floor(ctx.stats.bonus.attackSpeed / 0.25 + 1e-9) },
    // A lone target is always the nearest enemy.
    damageMultiplier: { E: (ctx) => 1 + v(ctx, 'NearestEnemyBonus') },
    armorReduction: { E: (ctx) => ({ fraction: v(ctx, 'ShredAmount'), afterHits: v(ctx, 'StacksToShred'), duration: v(ctx, 'ShredDuration') }) },
  },

  Lux: {
    // Illumination: damaging abilities mark the target; Lux's next attack or Final Spark detonates the mark.
    // Final Spark detonates an existing mark, then applies a new one.
    onAbility(key, ctx) {
      if (!ctx.champion.abilities[key].effects.length) return;
      if (key === 'R' && ctx.state.flags.get(LUX_MARK)) detonate(ctx);
      ctx.state.flags.set(LUX_MARK, 1);
    },
    onAttack(ctx) {
      if (ctx.state.flags.get(LUX_MARK)) detonate(ctx);
    },
  },
};

function detonate(ctx: HookContext) {
  ctx.state.flags.delete(LUX_MARK);
  const p = ctx.champion.abilities.P.effects[0];
  ctx.deal('P', p.damageType, effectValue(p, { rank: 1, level: ctx.level, stats: ctx.stats }));
}
