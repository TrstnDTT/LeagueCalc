// Item passives, keyed by item id. Add one item at a time. Unique passives run once even if the item is bought twice.
import type { ItemHandler } from './types.ts';

const val = (values: Record<string, number>, name: string, itemId: string) => {
  const v = values[name];
  if (v === undefined) throw new Error(`item ${itemId}: data value ${name} missing`);
  return v;
};

export const ITEM_HANDLERS: Record<string, ItemHandler> = {
  // Rabadon's Deathcap: increases total AP by APAmp.
  '3089': {
    modifyStats(stats, item) {
      stats.total.ap *= 1 + val(item.values, 'APAmp', item.id);
      stats.bonus.ap = stats.total.ap - stats.base.ap;
    },
  },

  // Black Cleaver: each physical damage instance on a champion adds a stack of ShredPerStack % armor reduction, up to MaxStacks.
  // shortcut: ignores RangedMod (meaning unclear) and the 6s duration; check the ranged behaviour before optimizing ranged champions.
  '3071': {
    onDamage(hit, ctx) {
      if (hit.type !== 'physical' || !ctx.item) return;
      const key = 'item:3071:stacks';
      const stacks = Math.min(val(ctx.item.values, 'MaxStacks', '3071'), (ctx.state.flags.get(key) ?? 0) + 1);
      ctx.state.flags.set(key, stacks);
      ctx.state.armorReductions.set('item:3071', stacks * val(ctx.item.values, 'ShredPerStack', '3071'));
    },
  },
};
