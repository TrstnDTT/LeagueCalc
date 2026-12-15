// Full-combo damage against one target: a sequence of abilities and basic attacks, in order.
import { effectValue, type EvalContext } from './formula.ts';
import { CHAMPION_HANDLERS } from './handlers/champions.ts';
import { ITEM_HANDLERS } from './handlers/items.ts';
import type { AbilityContext, ComboState, Hit, HitMeta, HookContext, Hooks, ItemHandler, Ranks } from './handlers/types.ts';
import { effectiveResist, resistMultiplier } from './mitigation.ts';
import { statsAt, type ChampionStats } from './stats.ts';
import type { AbilityHit, AbilityKey, Champion, DamageType, HitVariant, Item } from './types.ts';

type ByType = Record<DamageType, number>;
const DAMAGE_TYPES = ['physical', 'magic', 'true'] as const;
const noDamage = (): ByType => ({ physical: 0, magic: 0, true: 0 });

/** What a combo step sets for one of the ability's hits. Anything left out uses the hit's default, listed in ComboResult.assumptions. */
export interface HitChoice {
  /** Use this version (e.g. 'base' instead of the empowered default). */
  variant?: string;
  /** 0..1 along the hit's range, for ranges set per step (charge, travel). Default 1. */
  at?: number;
  /** Times the hit lands (ticks, spins). */
  repeat?: number;
  /** Whether the hit's condition holds. */
  when?: boolean;
}

type CastKey = 'Q' | 'W' | 'E' | 'R';
/** 'Q' = cast Q with every default. The object form sets choices per hit id. */
export type ComboStep = 'auto' | CastKey | { ability: CastKey; hits?: Record<string, HitChoice> };

/** Seconds of damage over time (Tibbers, Anivia R) a combo counts unless a step sets the tick count. */
export const DEFAULT_DOT_WINDOW = 3;

/** unconfirmed: the default rests on a rule or number not checked in game (Garen E spin rule, an assumed tick rate). */
export interface Assumption { step: number; ability: AbilityKey; hit: string; text: string; unconfirmed?: boolean }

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
  /** Seconds of damage over time to count (default DEFAULT_DOT_WINDOW). */
  dotWindow?: number;
}

export interface ComboResult {
  /** Damage after mitigation, overkill included. */
  total: number;
  byType: ByType;
  /** By 'auto', ability key or 'item:<id>'. */
  bySource: Record<string, number>;
  hits: Hit[];
  stats: ChampionStats;
  /** Every default the combo used (full charge, target poisoned, 3 ticks...), in step order. */
  assumptions: Assumption[];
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
  const assumptions: Assumption[] = [];
  const dotWindow = input.dotWindow ?? DEFAULT_DOT_WINDOW;
  let step = 0;
  let inOnDamage = false;

  const ctx = (item?: Item): HookContext => ({ champion, level, stats, state, item, deal });
  const each = (fn: (h: Hooks, c: HookContext) => void) => {
    fn(champHooks, ctx());
    for (const { item, h } of itemHooks) fn(h, ctx(item));
  };

  /** One hit: every part is mitigated against the target's state before the hit, then onDamage runs once. */
  function deal(source: string, parts: Partial<ByType>, meta: HitMeta = {}) {
    if (inOnDamage) throw new Error('deal() is not allowed inside onDamage');
    const t = stats.total;
    const raw = { ...noDamage(), ...parts };
    const armor = resistMultiplier(effectiveResist(target.armor, { pctReductions: [...state.armorReductions.values()], pctPen: t.armorPenPct, flatPen: t.lethality }));
    const mr = resistMultiplier(effectiveResist(target.mr, { pctReductions: [...state.mrReductions.values()], pctPen: t.magicPenPct, flatPen: t.magicPenFlat }));
    const dealt = { physical: raw.physical * armor, magic: raw.magic * mr, true: raw.true };
    const hit: Hit = { step, source, raw, dealt, total: dealt.physical + dealt.magic + dealt.true, ...meta };
    hits.push(hit);
    state.targetHp = Math.max(0, state.targetHp - hit.total);
    inOnDamage = true;
    try { each((h, c) => h.onDamage?.(hit, c)); } finally { inOnDamage = false; }
  }

  // Expected value of crit; shortcut: no "always crit" / "never crit" mode yet, add one if the UI needs burst ranges.
  const critFactor = 1 + Math.min(1, stats.total.critChance) * (stats.total.critDamage - 1);
  const evalCtx = (rank: number): EvalContext => ({ rank, ranks, level, stats, target: { maxHp: target.maxHp, currentHp: state.targetHp } });
  const toggleKey = (key: string) => `toggle:${key}`;
  const assume = (ability: AbilityKey, hit: string, text: string, unconfirmed = false) =>
    assumptions.push({ step, ability, hit, text, ...(unconfirmed && { unconfirmed }) });

  /** One version's raw damage, evaluated against the target as it is now. */
  const versionDamage = (v: HitVariant, rank: number, scale: number) => {
    const parts = noDamage();
    for (const e of v.effects) parts[e.damageType] += effectValue(e, evalCtx(rank)) * scale;
    return parts;
  };

  /**
   * Cast an ability: each hit (in order) checks its condition, picks a version or a point on its range, and lands
   * its repeat count of times. Each landing is one damage instance; onLanding sees how often the current hit has landed.
   * A handler's repeat count (Garen E spins) applies to the first hit only, and not to toggled attacks (attack true).
   */
  function cast(key: AbilityKey, rank: number, choices: Record<string, HitChoice>, scale: number, onLanding?: (landed: number) => void, attack = false) {
    const ability = champion.abilities[key];
    const where = `${champion.id} ${key}`;
    for (const id of Object.keys(choices))
      if (!ability.hits.some((h) => h.id === id)) throw new Error(`${where}: no hit ${id} (hits: ${ability.hits.map((h) => h.id).join(', ') || 'none'})`);
    const handlerRepeat = attack ? undefined : champHooks.repeat?.[key];

    for (const [i, hit] of ability.hits.entries()) {
      const c = choices[hit.id] ?? {};
      if (hit.condition) {
        // A condition on another ability's value (Rammus R "used during Powerball") cannot hold while that ability is unlearned.
        const unlearned = hit.variants.flatMap((v) => v.effects).find((e) => e.rankOf && e.rankOf !== 'P' && ranks[e.rankOf] === 0)?.rankOf;
        const when = c.when ?? (unlearned ? false : hit.condition.default);
        if (c.when === undefined) assume(key, hit.id, `${when ? 'assumed' : 'assumed not'}: ${hit.condition.label}${unlearned ? ` (${unlearned} not learned)` : ''}`);
        if (!when) continue;
      }
      const damage = pickVersion(key, rank, hit, c, scale / (hit.repeat?.ticksPerSecond ?? 1));
      const n = repeatCount(key, rank, hit, c, i === 0 ? handlerRepeat : undefined);
      for (let landed = 1; landed <= n; landed++) {
        deal(key, damage(), { ...(attack ? { attack: true as const } : {}), hit: hit.id, landing: landed, verified: hit.verified });
        onLanding?.(landed);
      }
    }
  }

  function pickVersion(key: AbilityKey, rank: number, hit: AbilityHit, c: HitChoice, scale: number): () => ByType {
    const where = `${champion.id} ${key} ${hit.id}`;
    const version = (id: string) => {
      const v = hit.variants.find((x) => x.id === id);
      if (!v) throw new Error(`${where}: no version ${id} (versions: ${hit.variants.map((x) => x.id).join(', ')})`);
      return v;
    };
    const p = hit.range?.param;
    if (c.at !== undefined && !(p && 'input' in p)) throw new Error(`${where}: 'at' only applies to a charge or travel range`);
    if (c.at !== undefined && c.variant !== undefined) throw new Error(`${where}: set either 'variant' or 'at', not both`);
    if (c.variant !== undefined) { const v = version(c.variant); return () => versionDamage(v, rank, scale); }
    if (hit.range && p) {
      const from = version(hit.range.from), to = version(hit.range.to);
      let t: () => number;
      if ('input' in p) {
        const at = c.at ?? 1;
        if (!(at >= 0 && at <= 1)) throw new Error(`${where}: 'at' must be 0..1, got ${at}`);
        if (c.at === undefined) assume(key, hit.id, p.input === 'charge' ? 'full charge' : 'max travel');
        t = () => at;
      } else {
        // Missing health before this landing, as a share of the point where damage is maxed.
        t = () => Math.min(1, (target.maxHp - state.targetHp) / target.maxHp / p.fullAt);
      }
      return () => {
        const a = versionDamage(from, rank, scale), b = versionDamage(to, rank, scale), k = t();
        return { physical: a.physical + (b.physical - a.physical) * k, magic: a.magic + (b.magic - a.magic) * k, true: a.true + (b.true - a.true) * k };
      };
    }
    const id = hit.defaultVariant ?? hit.variants[0].id;
    if (hit.variants.length > 1) assume(key, hit.id, `${id} version`);
    const v = version(id);
    return () => versionDamage(v, rank, scale);
  }

  function repeatCount(key: AbilityKey, rank: number, hit: AbilityHit, c: HitChoice, handlerRepeat?: { count: (ctx: AbilityContext) => number; label: string; unconfirmed?: boolean }) {
    if (hit.count && handlerRepeat) throw new Error(`${champion.id} ${key} ${hit.id}: a handler repeat and a landing count on one hit`);
    let n = 1;
    if (c.repeat !== undefined) n = c.repeat;
    else if (hit.repeat) {
      const r = hit.repeat;
      const duration = r.durationValue ? champion.abilities[key].values[r.durationValue]?.[rank - 1] : Infinity;
      if (duration === undefined) throw new Error(`${champion.id} ${key} ${hit.id}: duration value ${r.durationValue} missing`);
      const seconds = Math.min(dotWindow, duration);
      n = Math.floor(seconds * r.ticksPerSecond + 1e-9); // whole ticks inside the window or duration (2.5 s at 1/s = 2)
      assume(key, hit.id, `${n} ticks: ${seconds} s ${seconds < dotWindow ? '(full duration)' : 'damage-over-time window'} at ${r.ticksPerSecond}/s${r.tickRateFromData ? '' : ' (tick rate assumed)'}`, !r.tickRateFromData);
    } else if (hit.count) {
      n = hit.count.default;
      assume(key, hit.id, `${n} ${hit.count.label}`);
    } else if (handlerRepeat) {
      n = handlerRepeat.count({ ability: champion.abilities[key], rank, stats });
      assume(key, hit.id, `${n} ${handlerRepeat.label}`, handlerRepeat.unconfirmed);
    }
    if (!Number.isInteger(n) || n < 0) throw new Error(`${champion.id} ${key} ${hit.id}: repeat must be a whole number >= 0, got ${n}`);
    return n;
  }

  for (step = 0; step < steps.length; step++) {
    const raw = steps[step];

    if (raw === 'auto') {
      // A toggled empowered attack (Jinx rockets) replaces the auto's damage and still crits.
      const toggled = (['Q', 'W', 'E', 'R'] as const).find((k) => state.flags.get(toggleKey(k)));
      if (toggled) cast(toggled, ranks[toggled], {}, critFactor, undefined, true);
      else deal('auto', { physical: stats.total.ad * critFactor }, { attack: true });
      each((h, c) => h.onAttack?.(c));
      continue;
    }

    const { ability: s, hits: choices = {} } = typeof raw === 'string' ? { ability: raw } : raw;
    const ability = champion.abilities[s];
    const rank = ranks[s];
    if (rank < 1) throw new Error(`${champion.id} ${s} is used in the combo but has rank 0`);

    if (ability.empoweredAttack === 'toggle') {
      state.flags.set(toggleKey(s), state.flags.get(toggleKey(s)) ? 0 : 1);
      each((h, c) => h.onAbility?.(s, c));
      continue;
    }

    const actx = { ability, rank, stats };
    const mult = champHooks.damageMultiplier?.[s]?.(actx) ?? 1;
    const shred = champHooks.armorReduction?.[s]?.(actx);
    // Shields and other non-damaging casts have no hits (and trigger no onDamage hooks).
    cast(s, rank, choices, mult, (landed) => {
      if (shred && landed === shred.afterHits) state.armorReductions.set(`${champion.id}:${s}`, shred.fraction);
    });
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
  return { total: byType.physical + byType.magic + byType.true, byType, bySource, hits, stats, assumptions };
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
