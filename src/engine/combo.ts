// Full-combo damage against one target: a sequence of abilities and basic attacks, in order.
import { effectValue, type EvalContext } from './formula.ts';
import { CHAMPION_HANDLERS } from './handlers/champions.ts';
import { ITEM_HANDLERS } from './handlers/items.ts';
import type { ComboState, Hit, HookContext, Hooks, ItemHandler, Ranks } from './handlers/types.ts';
import { effectiveResist, resistMultiplier } from './mitigation.ts';
import { statsAt, type ChampionStats } from './stats.ts';
import type { AbilityKey, Champion, DamageType, Item } from './types.ts';

type ByType = Record<DamageType, number>;
const DAMAGE_TYPES = ['physical', 'magic', 'true'] as const;
const noDamage = (): ByType => ({ physical: 0, magic: 0, true: 0 });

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
  byType: ByType;
  /** By 'auto', ability key or 'item:<id>'. */
  bySource: Record<string, number>;
  hits: Hit[];
  stats: ChampionStats;
}

export function runCombo(input: ComboInput): ComboResult {
  const { champion, level, ranks, target, steps } = input;
  validateRanks(champion, level, ranks);

  const items = [...new Map(input.items.map((i) => [i.id, i])).values()]; // unique passives run once
  const stats = statsAt(champion, level, input.items);
  const itemHooks = items.flatMap((item) => (ITEM_HANDLERS[item.id] ? [{ item, h: ITEM_HANDLERS[item.id] as ItemHandler }] : []));
  for (const { item, h } of itemHooks) h.modifyStats?.(stats, item);
  const champHooks = CHAMPION_HANDLERS[champion.id] ?? {};

  const state: ComboState = { targetHp: target.currentHp ?? target.maxHp, armorReductions: new Map(), mrReductions: new Map(), flags: new Map() };
  const hits: Hit[] = [];
  let step = 0;
  let inOnDamage = false;

  const ctx = (item?: Item): HookContext => ({ champion, level, stats, state, item, deal });
  const each = (fn: (h: Hooks, c: HookContext) => void) => {
    fn(champHooks, ctx());
    for (const { item, h } of itemHooks) fn(h, ctx(item));
  };

  /** One hit: every part is mitigated against the target's state before the hit, then onDamage runs once. */
  function deal(source: string, parts: Partial<ByType>) {
    if (inOnDamage) throw new Error('deal() is not allowed inside onDamage');
    const t = stats.total;
    const raw = { ...noDamage(), ...parts };
    const armor = resistMultiplier(effectiveResist(target.armor, { pctReductions: [...state.armorReductions.values()], pctPen: t.armorPenPct, flatPen: t.lethality }));
    const mr = resistMultiplier(effectiveResist(target.mr, { pctReductions: [...state.mrReductions.values()], pctPen: t.magicPenPct, flatPen: t.magicPenFlat }));
    const dealt = { physical: raw.physical * armor, magic: raw.magic * mr, true: raw.true };
    const hit: Hit = { step, source, raw, dealt, total: dealt.physical + dealt.magic + dealt.true };
    hits.push(hit);
    state.targetHp = Math.max(0, state.targetHp - hit.total);
    inOnDamage = true;
    try { each((h, c) => h.onDamage?.(hit, c)); } finally { inOnDamage = false; }
  }

  /** Sum an ability's effects into one hit, all evaluated against the same target health. */
  const abilityHit = (key: AbilityKey, rank: number, scale: number) => {
    const parts = noDamage();
    for (const e of champion.abilities[key].effects) parts[e.damageType] += effectValue(e, evalCtx(rank)) * scale;
    return parts;
  };

  // Expected value of crit; shortcut: no "always crit" / "never crit" mode yet, add one if the UI needs burst ranges.
  const critFactor = 1 + Math.min(1, stats.total.critChance) * (stats.total.critDamage - 1);
  const evalCtx = (rank: number): EvalContext => ({ rank, level, stats, target: { maxHp: target.maxHp, currentHp: state.targetHp }, params: input.params });
  const toggleKey = (key: string) => `toggle:${key}`;

  for (step = 0; step < steps.length; step++) {
    const s = steps[step];

    if (s === 'auto') {
      // A toggled empowered attack (Jinx rockets) replaces the auto's damage and still crits.
      const toggled = (['Q', 'W', 'E', 'R'] as const).find((k) => state.flags.get(toggleKey(k)));
      if (toggled) deal(toggled, abilityHit(toggled, ranks[toggled], critFactor));
      else deal('auto', { physical: stats.total.ad * critFactor });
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
    // Shields and other non-damaging casts deal no hit (and trigger no onDamage hooks).
    for (let i = 0; ability.effects.length && i < n; i++) {
      deal(s, abilityHit(s, rank, mult));
      if (shred && i + 1 === shred.afterHits) state.armorReductions.set(`${champion.id}:${s}`, shred.fraction);
    }
    // 'next' empowered attacks (Garen Q) ARE the basic attack: no separate auto, and they don't crit.
    if (ability.empoweredAttack === 'next') each((h, c) => h.onAttack?.(c));
    each((h, c) => h.onAbility?.(s, c));
  }

  const byType = noDamage();
  const bySource: Record<string, number> = {};
  for (const h of hits) {
    for (const k of DAMAGE_TYPES) byType[k] += h.dealt[k];
    bySource[h.source] = (bySource[h.source] ?? 0) + h.total;
  }
  return { total: byType.physical + byType.magic + byType.true, byType, bySource, hits, stats };
}

/** Ranks a champion can actually have at this level. Throws with the first rule broken. */
export function validateRanks(champion: Champion, level: number, ranks: Ranks) {
  const fail = (msg: string) => { throw new Error(`${champion.id} level ${level}: ${msg}`); };
  for (const key of ['Q', 'W', 'E', 'R'] as const) {
    const r = ranks[key], max = champion.abilities[key].maxRank;
    if (!Number.isInteger(r) || r < 0 || r > max) fail(`${key} rank must be 0..${max}, got ${r}`);
    // Q/W/E rank n needs level 2n-1; R rank n needs level 6, 11, 16.
    const needs = key === 'R' ? [0, 6, 11, 16][r] : 2 * r - 1;
    if (r > 0 && level < needs) fail(`${key} rank ${r} needs level ${needs}`);
  }
  const sum = ranks.Q + ranks.W + ranks.E + ranks.R;
  if (sum > level) fail(`ranks add up to ${sum}, but only ${level} skill points are available`);
}
