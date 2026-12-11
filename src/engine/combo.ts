// Full-combo damage against one target: a sequence of abilities and basic attacks, in order.
import { effectValue, type EvalContext } from './formula.ts';
import { CHAMPION_HANDLERS } from './handlers/champions.ts';
import { ITEM_HANDLERS } from './handlers/items.ts';
import type { ComboState, Hit, HookContext, Hooks, ItemHandler, Ranks } from './handlers/types.ts';
import { effectiveResist, resistMultiplier } from './mitigation.ts';
import { statsAt, type ChampionStats } from './stats.ts';
import type { Champion, DamageType, Item } from './types.ts';

export type ComboStep = 'auto' | 'Q' | 'W' | 'E' | 'R';

export interface Target {
  maxHp: number;
  /** Defaults to maxHp. */
  currentHp?: number;
  armor: number;
  mr: number;
}

export interface ComboInput {
  champion: Champion;
  level: number;
  ranks: Ranks;
  items: Item[];
  target: Target;
  steps: ComboStep[];
  /** Ramp parameters, e.g. { rocketTravel: 0.5 } for a Jinx R that travelled half a second. Default 1. */
  params?: Record<string, number>;
}

export interface ComboResult {
  /** Damage after mitigation, overkill included. */
  total: number;
  byType: Record<DamageType, number>;
  /** By 'auto', ability key or 'item:<id>'. */
  bySource: Record<string, number>;
  hits: Hit[];
  stats: ChampionStats;
}

export function runCombo(input: ComboInput): ComboResult {
  const { champion, level, ranks, target, steps } = input;
  for (const key of ['Q', 'W', 'E', 'R'] as const) {
    const max = champion.abilities[key].maxRank;
    if (!Number.isInteger(ranks[key]) || ranks[key] < 0 || ranks[key] > max) throw new Error(`${champion.id} ${key} rank must be 0..${max}`);
  }

  const items = [...new Map(input.items.map((i) => [i.id, i])).values()]; // unique passives run once
  const stats = statsAt(champion, level, input.items);
  const itemHooks = items.flatMap((item) => (ITEM_HANDLERS[item.id] ? [{ item, h: ITEM_HANDLERS[item.id] as ItemHandler }] : []));
  for (const { item, h } of itemHooks) h.modifyStats?.(stats, item);
  const champHooks = CHAMPION_HANDLERS[champion.id] ?? {};

  const state: ComboState = { targetHp: target.currentHp ?? target.maxHp, armorReductions: new Map(), mrReductions: new Map(), flags: new Map() };
  const hits: Hit[] = [];
  let step = 0;
  let inOnDamage = false;

  const ctx = (item?: Item): HookContext => ({ champion, level, ranks, stats, state, item, deal });
  const each = (fn: (h: Hooks, c: HookContext) => void) => {
    fn(champHooks, ctx());
    for (const { item, h } of itemHooks) fn(h, ctx(item));
  };

  function deal(source: string, type: DamageType, raw: number) {
    if (inOnDamage) throw new Error('deal() is not allowed inside onDamage');
    const t = stats.total;
    const dealt =
      type === 'true' ? raw
      : type === 'physical'
        ? raw * resistMultiplier(effectiveResist(target.armor, { pctReductions: [...state.armorReductions.values()], pctPen: t.armorPenPct, flatPen: t.lethality }))
        : raw * resistMultiplier(effectiveResist(target.mr, { pctReductions: [...state.mrReductions.values()], pctPen: t.magicPenPct, flatPen: t.magicPenFlat }));
    const hit: Hit = { step, source, type, raw, dealt };
    hits.push(hit);
    state.targetHp = Math.max(0, state.targetHp - dealt);
    inOnDamage = true;
    try { each((h, c) => h.onDamage?.(hit, c)); } finally { inOnDamage = false; }
  }

  // Expected value of crit; shortcut: no "always crit" / "never crit" mode yet, add one if the UI needs burst ranges.
  const critFactor = 1 + Math.min(1, stats.total.critChance) * (stats.total.critDamage - 1);
  const evalCtx = (rank: number): EvalContext => ({ rank, level, stats, target: { maxHp: target.maxHp, currentHp: state.targetHp }, params: input.params });
  const toggleKey = (key: string) => `toggle:${key}`;

  for (step = 0; step < steps.length; step++) {
    const s = steps[step];

    if (s === 'auto') {
      // A toggled empowered attack (Jinx rockets) replaces the auto's damage and still crits.
      const toggled = (['Q', 'W', 'E', 'R'] as const).find((k) => state.flags.get(toggleKey(k)));
      if (toggled) {
        for (const e of champion.abilities[toggled].effects) deal(toggled, e.damageType, effectValue(e, evalCtx(ranks[toggled])) * critFactor);
      } else deal('auto', 'physical', stats.total.ad * critFactor);
      each((h, c) => h.onAttack?.(c));
      continue;
    }

    const ability = champion.abilities[s];
    const rank = ranks[s];
    if (rank < 1) throw new Error(`${champion.id} ${s} is used in the combo but has rank 0`);

    if (ability.empoweredAttack === 'toggle') {
      state.flags.set(toggleKey(s), state.flags.get(toggleKey(s)) ? 0 : 1);
      each((h, c) => h.onAbility?.(s, c));
      continue;
    }

    const actx = { ability, rank, stats };
    const n = champHooks.hits?.[s]?.(actx) ?? 1;
    const mult = champHooks.damageMultiplier?.[s]?.(actx) ?? 1;
    const shred = champHooks.armorReduction?.[s]?.(actx);
    for (let i = 0; i < n; i++) {
      // All effects of one hit see the same target health (Garen R's missing-health part uses HP before the hit).
      const raws = ability.effects.map((e) => [e, effectValue(e, evalCtx(rank)) * mult] as const);
      for (const [e, raw] of raws) deal(s, e.damageType, raw);
      if (shred && i + 1 === shred.afterHits) state.armorReductions.set(`${champion.id}:${s}`, shred.fraction);
    }
    // 'next' empowered attacks (Garen Q) ARE the basic attack: no separate auto, and they don't crit.
    if (ability.empoweredAttack === 'next') each((h, c) => h.onAttack?.(c));
    each((h, c) => h.onAbility?.(s, c));
  }

  const byType: Record<DamageType, number> = { physical: 0, magic: 0, true: 0 };
  const bySource: Record<string, number> = {};
  for (const h of hits) {
    byType[h.type] += h.dealt;
    bySource[h.source] = (bySource[h.source] ?? 0) + h.dealt;
  }
  return { total: byType.physical + byType.magic + byType.true, byType, bySource, hits, stats };
}
