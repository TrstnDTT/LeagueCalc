// CommunityDragon (+ Data Dragon for item names/costs) -> our model.
// Runs at build time only (scripts/data-update.ts). Every surprise throws with a message naming the champion and formula.
import { z } from 'zod';
import type { Ability, AbilityHit, AbilityKey, Champion, DamageEffect, DamageType, Item, Part, StatKey } from '../../engine/types.ts';
import { STAT_CODES, STAT_SCOPES } from './statCodes.ts';
import { TOKEN_RE, hitShapes } from './structure.ts';

export { TOKEN_RE };

// ---------- raw shapes (validated at the trust boundary) ----------

const modFloat = z.object({ baseValue: z.number().default(0) }).optional().transform((m) => m?.baseValue ?? 0);
const requiredModFloat = z.object({ baseValue: z.number() }).transform((m) => m.baseValue);

const RootRecord = z.looseObject({
  __type: z.literal('CharacterRecord'),
  mCharacterName: z.string(),
  baseHPModifiable: requiredModFloat, hpPerLevelModifiable: modFloat,
  baseDamageModifiable: requiredModFloat, damagePerLevelModifiable: modFloat,
  baseArmorModifiable: requiredModFloat, armorPerLevelModifiable: modFloat,
  baseMR: requiredModFloat, mrPerLevel: modFloat,
  baseMoveSpeedModifiable: requiredModFloat,
  attackRangeModifiable: requiredModFloat,
  attackSpeedModifiable: requiredModFloat,
  attackSpeedRatioModifiable: requiredModFloat,
  attackSpeedPerLevelModifiable: modFloat,
  spellNames: z.array(z.string()).length(4),
  mCharacterPassiveSpell: z.string(),
});

const SpellRecord = z.looseObject({
  mSpell: z.looseObject({
    DataValues: z.array(z.looseObject({ name: z.string(), values: z.array(z.number()).optional() })).default([]),
    mSpellCalculations: z.record(z.string(), z.unknown()).default({}),
    mSpellTags: z.array(z.string()).default([]),
    mEffectAmount: z.array(z.looseObject({ value: z.array(z.number()).optional() })).default([]),
    mClientData: z.looseObject({ mTooltipData: z.looseObject({ mLocKeys: z.looseObject({ keyTooltip: z.string().optional() }).optional() }).optional() }).optional(),
  }),
});

const RcpChampion = z.looseObject({
  id: z.number(),
  name: z.string(),
  spells: z.array(z.looseObject({
    spellKey: z.enum(['q', 'w', 'e', 'r']),
    name: z.string(),
    dynamicDescription: z.string(),
  })).length(4),
  passive: z.looseObject({ name: z.string() }),
});

export interface RawChampion {
  /** DDragon id, e.g. "Jinx". */
  id: string;
  /** characters/{alias}/{alias}.bin.json */
  bin: Record<string, unknown>;
  /** plugins/rcp-be-lol-game-data/.../champions/{key}.json (tooltips with damage-type tags) */
  rcp: unknown;
  /** Entries of game/en_us/data/menu/en_us/lol.stringtable.json this champion needs (lowercase keys, see stringKeys): the passive tooltip. */
  strings?: Record<string, string>;
}

// ---------- formula resolution ----------

const num = z.number();
const statPart = z.looseObject({ mStat: z.number().optional(), mStatFormula: z.number().optional() });

export class AdapterError extends Error {}

/** Everything the adapter (and overrides) need to resolve one ability's formulas. */
export interface SpellContext {
  where: string;
  maxRank: number;
  /** DataValues by name, already sliced to ranks (index = rank - 1, or = rank with fromRank0). */
  values: Record<string, number[]>;
  calcs: Record<string, unknown>;
  tags: string[];
  /** Legacy per-rank effect amounts (mEffectAmount), sliced like values; EffectValueCalculationPart's mEffectIndex counts from 1. */
  effectAmounts?: (number[] | undefined)[];
  /** String table key of the spell's tooltip (lowercase). */
  tooltipKey?: string;
  /** Spell name, the last part of the record path (KhazixQ); tooltips refer to its values as "@spell.KhazixQ:BaseDamage@". */
  spell?: string;
  /** The champion's other spells by lowercase spell name, for "@spell.PantheonQ:X@" (see spellRefs). */
  refs?: Record<string, SpellRef>;
  /** Arrays start at rank 0 (a referenced spell, see spellRefs). */
  fromRank0?: boolean;
}

/** Length of a per-rank array in this context. */
const rankCount = (ctx: SpellContext) => ctx.maxRank + (ctx.fromRank0 ? 1 : 0);

/** Another spell of the same champion. Its context keeps rank 0 (values index = rank), since the referring ability can be leveled first. */
export interface SpellRef { key: AbilityKey; ctx: SpellContext }

/** The tooltip with "@spell.<own spell>:X@" written as "@X@". References to another spell stay and block as unknown tokens. */
export function ownTooltip(tooltip: string, ctx: SpellContext): string {
  if (!ctx.spell) return tooltip;
  const own = `@spell.${ctx.spell.toLowerCase()}:`;
  return tooltip.replace(/@spell\.[\w.]+:/gi, (m) => (m.toLowerCase() === own ? '@' : m));
}

// shortcut: rcp maxLevel is always 0, so assume the standard 5/5/5/3; champions with other rank counts (Udyr, Jayce...) need an override.
const MAX_RANK = { Q: 5, W: 5, E: 5, R: 3 } as const;

const fill = (n: number, v: number) => Array.from({ length: n }, () => v);

function statRef(raw: unknown, where: string): { stat: StatKey; scope: 'total' | 'base' | 'bonus' } {
  const p = statPart.parse(raw);
  const code = STAT_CODES[p.mStat ?? 0];
  if (!code) throw new AdapterError(`${where}: unknown stat code ${p.mStat}. Add it to src/data/cdragon/statCodes.ts with a test.`);
  if (!code.confirmed) throw new AdapterError(`${where}: stat code ${p.mStat} (${code.stat}?) is unconfirmed. Pin it with a test before using it.`);
  const scope = STAT_SCOPES[p.mStatFormula ?? 0];
  if (!scope) throw new AdapterError(`${where}: unknown stat formula ${p.mStatFormula}`);
  return { stat: code.stat, scope };
}

/** A data value by name, in any case: formulas and tooltips often spell it differently from the data (BaseApRatio vs BaseAPRatio). */
function valueNamed(ctx: SpellContext, name: string): number[] | undefined {
  if (ctx.values[name]) return ctx.values[name];
  const matches = Object.keys(ctx.values).filter((k) => k.toLowerCase() === name.toLowerCase());
  if (matches.length > 1) throw new AdapterError(`${ctx.where}: data value ${name} matches ${matches.join(' and ')}, which differ only in case`);
  return matches.length ? ctx.values[matches[0]] : undefined;
}

function dataValue(ctx: SpellContext, name: unknown, where: string): number[] {
  const v = typeof name === 'string' ? valueNamed(ctx, name) : undefined;
  if (!v) throw new AdapterError(`${where}: data value ${String(name)} not found`);
  return v;
}

/** Level-based value for champion levels 1..18. */
function breakpoints(raw: Record<string, unknown>, where: string): number[] {
  const p = z.looseObject({
    mLevel1Value: num.default(0),
    mInitialBonusPerLevel: num.default(0),
    mBreakpoints: z.array(z.looseObject({ mLevel: num, mBonusPerLevelAtAndAfter: num.optional(), mAdditionalBonusAtThisLevel: num.default(0) })).default([]),
  }).safeParse(raw);
  if (!p.success) throw new AdapterError(`${where}: bad breakpoints: ${z.prettifyError(p.error)}`);
  const out = [p.data.mLevel1Value];
  let perLevel = p.data.mInitialBonusPerLevel;
  for (let lvl = 2; lvl <= 18; lvl++) {
    const bp = p.data.mBreakpoints.find((b) => b.mLevel === lvl);
    if (bp?.mBonusPerLevelAtAndAfter !== undefined) perLevel = bp.mBonusPerLevelAtAndAfter;
    out.push(out[lvl - 2] + perLevel + (bp?.mAdditionalBonusAtThisLevel ?? 0));
  }
  return out;
}

/** Formula building blocks resolvePart understands (keep in sync with its switch; used by the coverage report). */
export const SUPPORTED_PART_TYPES = [
  'NamedDataValueCalculationPart', 'NumberCalculationPart', 'StatByNamedDataValueCalculationPart', 'StatByCoefficientCalculationPart',
  'ByCharLevelFormulaCalculationPart', 'ByCharLevelBreakpointsCalculationPart', 'ByCharLevelInterpolationCalculationPart',
  'SumOfSubPartsCalculationPart', 'ProductOfSubPartsCalculationPart', 'StatBySubPartCalculationPart', 'EffectValueCalculationPart',
  'GameCalculationModified', // a whole formula, handled in resolveCalc
];

/** One part times another: per-rank values, per-level factors and stat factors multiply. */
function times(x: Part, y: Part, where: string): Part {
  const mul = (u?: number[], v?: number[]) => (u && v ? u.map((n, i) => n * v[i]) : u ?? v);
  const values = mul(x.kind === 'level' ? undefined : x.values, y.kind === 'level' ? undefined : y.values);
  const byLevel = mul(x.kind === 'level' ? x.values : x.byLevel, y.kind === 'level' ? y.values : y.byLevel);
  if (!values) return { kind: 'level', values: byLevel! };
  // Formula data never yields target-health parts (only overrides add them), so products need not handle them.
  if (x.kind === 'targetHealth' || y.kind === 'targetHealth') throw new AdapterError(`${where}: product with a target-health part is not supported`);
  // Every stat factor of both sides, in order: a stat part's own stat first, then its times.
  const stats = [x, y].flatMap((p) => (p.kind === 'stat' ? [{ stat: p.stat, scope: p.scope }, ...(p.times ?? [])] : []));
  let base: Exclude<Part, { kind: 'level' }>;
  if (stats.length) {
    const [first, ...rest] = stats;
    base = { kind: 'stat', ...first, values, ...(rest.length && { times: rest }) };
  } else if (byLevel && values.every((v) => v === values[0])) return { kind: 'level', values: byLevel.map((v) => v * values[0]) };
  else base = { kind: 'rank', values };
  return byLevel ? { ...base, byLevel } : base;
}

/** (a1 + a2 + …) x (b1 + b2 + …), multiplied out. */
const product = (a: Part[], b: Part[], where: string) => a.flatMap((x) => b.map((y) => times(x, y, where)));

function resolvePart(raw: unknown, ctx: SpellContext, where: string): Part[] {
  const part = z.looseObject({ __type: z.string() }).parse(raw);
  const r = part as Record<string, unknown>;
  const w = `${where} (${part.__type})`;
  const sub = (key: string) => {
    if (r[key] === undefined) throw new AdapterError(`${w}: ${key} missing`);
    return resolvePart(r[key], ctx, w);
  };
  switch (part.__type) {
    case 'SumOfSubPartsCalculationPart': {
      const subs = z.array(z.unknown()).min(1).safeParse(r.mSubparts);
      if (!subs.success) throw new AdapterError(`${w}: mSubparts missing or empty`);
      return subs.data.flatMap((p) => resolvePart(p, ctx, w));
    }
    case 'ProductOfSubPartsCalculationPart':
      return product(sub('mPart1'), sub('mPart2'), w);
    case 'StatBySubPartCalculationPart':
      return product(sub('mSubpart'), [{ kind: 'stat', ...statRef(raw, w), values: fill(rankCount(ctx), 1) }], w);
    case 'EffectValueCalculationPart': {
      const i = num.parse(r.mEffectIndex);
      const values = ctx.effectAmounts?.[i - 1];
      if (!values) throw new AdapterError(`${w}: effect amount ${i} not found`);
      return [{ kind: 'rank', values }];
    }
    default:
      return [resolveSimplePart(raw, ctx, where)];
  }
}

function resolveSimplePart(raw: unknown, ctx: SpellContext, where: string): Part {
  const part = z.looseObject({ __type: z.string() }).parse(raw);
  const r = part as Record<string, unknown>;
  const w = `${where} (${part.__type})`;
  switch (part.__type) {
    case 'NamedDataValueCalculationPart':
      return { kind: 'rank', values: dataValue(ctx, r.mDataValue, w) };
    case 'NumberCalculationPart':
      return { kind: 'rank', values: fill(rankCount(ctx), num.parse(r.mNumber)) };
    case 'StatByNamedDataValueCalculationPart':
      return { kind: 'stat', ...statRef(raw, w), values: dataValue(ctx, r.mDataValue, w) };
    case 'StatByCoefficientCalculationPart':
      return { kind: 'stat', ...statRef(raw, w), values: fill(rankCount(ctx), num.parse(r.mCoefficient)) };
    case 'ByCharLevelFormulaCalculationPart': {
      const values = z.array(num).min(18).parse(r.values).slice(0, 18); // index 0 = level 1
      return { kind: 'level', values };
    }
    case 'ByCharLevelBreakpointsCalculationPart':
      return { kind: 'level', values: breakpoints(r, w) };
    case 'ByCharLevelInterpolationCalculationPart': {
      const a = num.default(0).parse(r.mStartValue), b = num.default(0).parse(r.mEndValue);
      return { kind: 'level', values: Array.from({ length: 18 }, (_, i) => a + ((b - a) * i) / 17) };
    }
    default:
      throw new AdapterError(`${w}: unsupported formula part. Handle it in the adapter or add an override.`);
  }
}

/** Resolve a named spell calculation into additive parts. */
export function resolveCalc(ctx: SpellContext, name: string, seen: string[] = []): Part[] {
  const where = `${ctx.where} ${name}`;
  if (!(name in ctx.calcs)) throw new AdapterError(`${where}: formula not found`);
  if (seen.includes(name)) throw new AdapterError(`${where}: formula refers to itself (${[...seen, name].join(' -> ')})`);
  const calc = z.looseObject({
    __type: z.string(), mFormulaParts: z.array(z.unknown()).default([]), mMultiplier: z.unknown().optional(), mModifiedGameCalculation: z.string().optional(),
  }).parse(ctx.calcs[name]);
  let parts: Part[];
  if (calc.__type === 'GameCalculation') parts = calc.mFormulaParts.flatMap((p) => resolvePart(p, ctx, where));
  // Another formula of the same spell times mMultiplier, e.g. Veigar R MaxDamage = 2 x MinDamage.
  else if (calc.__type === 'GameCalculationModified' && calc.mModifiedGameCalculation && calc.mMultiplier !== undefined)
    parts = resolveCalc(ctx, calc.mModifiedGameCalculation, [...seen, name]);
  else throw new AdapterError(`${where}: ${calc.__type} is not supported. Add an override.`);
  if (calc.mMultiplier === undefined) return parts;
  return product(parts, resolvePart(calc.mMultiplier, ctx, `${where} multiplier`), `${where} multiplier`);
}

// ---------- tooltip damage tags ----------

const DAMAGE_TAGS: Record<string, DamageType> = { physicalDamage: 'physical', magicDamage: 'magic', trueDamage: 'true' };

/** Effect the adapter could not resolve on its own; an override must replace or remove it. */
export type DraftEffect = DamageEffect & { unresolved?: string };

/** <physicalDamage>…</physicalDamage> etc.; group 1 = tag, group 2 = inner text. */
export const DAMAGE_TAG_RE = /<(physicalDamage|magicDamage|trueDamage)>(.*?)<\/\1>/g;

/** A formula part as a share of the target's health: its value becomes the fraction, its stats extra factors. */
function ofHealth(p: Part, of: 'max' | 'missing' | 'current', ctx: SpellContext, name: string): Part {
  switch (p.kind) {
    case 'rank': return { kind: 'targetHealth', of, values: p.values, ...(p.byLevel && { byLevel: p.byLevel }) };
    case 'level': return { kind: 'targetHealth', of, values: fill(rankCount(ctx), 1), byLevel: p.values };
    case 'stat': return { kind: 'targetHealth', of, values: p.values, ...(p.byLevel && { byLevel: p.byLevel }), times: [{ stat: p.stat, scope: p.scope }, ...(p.times ?? [])] };
    case 'targetHealth': throw new AdapterError(`${ctx.where} ${name}: a health share of a health share`);
  }
}

/**
 * A health-share token as fractions of the target's health. Which number is the fraction:
 * "@X*k@%" shows X x k as a percent, so the share is X x k / 100 (Garen R "*100", Ornn "*50"); "@X@%" without a multiplier the same with k = 1 (Jinx R 25 = 25%);
 * "@X@" with no % sign only when the formula has mDisplayAsPercent (Vi W, Malzahar R). Anything else, or a share above 100%, stays unresolved.
 */
function healthShare(ctx: SpellContext, t: { id: string; damageType: DamageType; text: string; calcName?: string; scale: number; pct: boolean; words: string }): DraftEffect {
  const { id, damageType, text, calcName } = t;
  const displayAsPercent = !!calcName && shownAsPercent(ctx, calcName);
  const unresolved = (why: string): DraftEffect => ({ id, damageType, parts: [], unresolved: `health share ${text} ${t.words} Health: ${why}` });
  // A percent sign on a formula the game already shows as a percent: unclear which scale is meant.
  if (t.pct === displayAsPercent) return unresolved(t.pct ? 'a % sign on a percent formula' : 'no % sign and not a percent formula');
  if (!t.pct && t.scale !== 1) return unresolved('a multiplier without a % sign');
  const named = valueNamed(ctx, id);
  const source = calcName ? resolveCalc(ctx, calcName) : named ? [{ kind: 'rank', values: named } as Part] : undefined;
  if (!source) throw new AdapterError(`${ctx.where}: tooltip token ${text} is neither a formula nor a data value`);
  // x k / 100 rather than x (k / 100), so 35% stays 0.35 exactly. A part's values are its only per-rank (or, for a level part, per-level) factor.
  const scaled = t.pct ? source.map((p) => ({ ...p, values: p.values.map((v) => (v * t.scale) / 100) }) as Part) : source;
  // Largest share without stats: per part the top rank value x the top level factor, summed (stat parts depend on the build, so they are left out).
  const peak = (p: Part) => (p.kind === 'stat' ? 0 : Math.max(...p.values) * (p.kind !== 'level' && p.byLevel ? Math.max(...p.byLevel) : 1));
  const too = scaled.reduce((sum, p) => sum + peak(p), 0);
  if (too > 1) return unresolved(`a share of ${too} is above 100%`);
  const of = t.words.toLowerCase().startsWith('max') ? 'max' : (t.words.toLowerCase() as 'missing' | 'current');
  return { id, damageType, parts: scaled.map((p) => ofHealth(p, of, ctx, calcName ?? id)) };
}

/**
 * mDisplayAsPercent of a formula; a GameCalculationModified (formula x multiplier) takes it from the formula it modifies (Fiddlesticks Q feared x2, Gwen P x0.01),
 * unless the multiplier is a number of 100 or more: that converts a fraction for display (Galio's MagicDamageReduction x 100).
 */
function shownAsPercent(ctx: SpellContext, name: string, depth = 0): boolean {
  const c = ctx.calcs[name] as { mDisplayAsPercent?: boolean; mModifiedGameCalculation?: string; mMultiplier?: { mNumber?: number } } | undefined;
  if (!c || depth > 5) return false;
  if (c.mDisplayAsPercent) return true;
  if (!c.mModifiedGameCalculation || (c.mMultiplier?.mNumber ?? 0) >= 100) return false;
  return shownAsPercent(ctx, c.mModifiedGameCalculation, depth + 1);
}

/** "@BonusAD@ Attack Damage" inside a damage tag is an Attack Damage gain (Gnar P, Riven R, Vayne R), not a hit. */
export const AD_STAT_RE = /^\s*(?:bonus\s+)?(?:Attack Damage|AD)\b/i;

const HEALTH_SHARE_RE = /^\s*(?:of\s+(?:the\s+)?(?:target's\s+|their\s+)?)?(max(?:imum)?|missing|current)[\s-]+Health/i; // "missing-Health": Bel'Veth R

/** One effect per @token@ inside <physicalDamage>/<magicDamage>/<trueDamage> tags. */
export function effectsFromTooltip(text: string, ctx: SpellContext): DraftEffect[] {
  const tooltip = ownTooltip(text, ctx);
  const out = new Map<string, DraftEffect>();
  for (const tag of tooltip.matchAll(DAMAGE_TAG_RE)) {
    const damageType = DAMAGE_TAGS[tag[1]];
    for (const tok of tag[2].matchAll(TOKEN_RE)) {
      const [text, id, mult, pct] = tok;
      if (out.has(id)) continue;
      // "@spell.PantheonQ:HoldDamageCalc@" in Pantheon R: a value of another spell of the champion, at that spell's rank (rankOf).
      const ref = id.match(/^spell\.([\w.]+):(\w+)$/i);
      const other = ref ? ctx.refs?.[ref[1].toLowerCase()] : undefined;
      if (ref && !other) { out.set(id, { id, damageType, parts: [], unresolved: `another spell's value ${text}` }); continue; }
      const [c, name] = other && ref ? [other.ctx, ref[2]] : [ctx, id];
      const rankOf = other && { rankOf: other.key };
      const calcName = Object.keys(c.calcs).find((k) => k.toLowerCase() === name.toLowerCase());
      // "@X@ max Health" / "@X@ of the target's missing Health": a share of the target's health, not flat damage.
      const after = tag[2].slice(tok.index + text.length);
      // "@X@ AD" and "@X*-1@ AD" (Trundle Q) are stat gains; "@Ratio*100@% bonus AD" is a scaling and must stay unresolved.
      if (!pct && AD_STAT_RE.test(after)) continue;
      const health = after.match(HEALTH_SHARE_RE);
      if (health) out.set(id, { ...healthShare(c, { id, damageType, text, calcName, scale: mult ? Number(mult.slice(1)) : 1, pct: !!pct, words: health[1] }), ...rankOf });
      else if (mult || pct) out.set(id, { id, damageType, parts: [], unresolved: `percentage token ${text}` });
      else if (calcName) out.set(id, { id, damageType, parts: resolveCalc(c, calcName), ...rankOf });
      else {
        const named = valueNamed(c, name);
        if (!named) throw new AdapterError(`${ctx.where}: tooltip token ${text} is neither a formula nor a data value`);
        out.set(id, { id, damageType, parts: [{ kind: 'rank', values: named }], ...rankOf });
      }
    }
  }
  return [...out.values()];
}

/** Hit the adapter could not classify; an override must remove or restructure it. */
export type DraftHit = Omit<AbilityHit, 'variants'> & { variants: { id: string; effects: DraftEffect[] }[]; unclear?: string };

// Data values that give seconds per tick for damage-per-second effects.
const TICK_SECONDS_RE = /^(?:TickRate|TickInterval|TickTime|TimeBetweenTicks|DamageTickRate)$/i;

/** Group an ability's tooltip effects into hits (see structure.ts). Every default the combo may use is written down here. */
export function hitsFromTooltip(text: string, ctx: SpellContext, effects: DraftEffect[]): DraftHit[] {
  const tooltip = ownTooltip(text, ctx);
  const byId = new Map(effects.map((e) => [e.id, e]));
  const get = (id: string) => byId.get(id)!;
  return hitShapes(tooltip, effects.map((e) => e.id)).map((s) => {
    const base = { id: s.range ? 'min' : 'base', effects: s.effects.map(get) };
    const hit: DraftHit = { id: s.id, variants: [base, ...s.variants.map((v) => ({ id: v.id, effects: v.effects.map(get) }))] };
    if (s.range) hit.range = { from: base.id, to: s.range.to, param: s.range.param };
    else if (hit.variants.length > 1) hit.defaultVariant = hit.variants.at(-1)!.id; // default rule: max / empowered version
    if (s.perSecond) {
      const tick = Object.keys(ctx.values).find((n) => TICK_SECONDS_RE.test(n));
      const seconds = tick ? ctx.values[tick][0] : 1;
      if (!(seconds > 0)) throw new AdapterError(`${ctx.where}: tick value ${tick} is not positive`);
      hit.repeat = { ticksPerSecond: 1 / seconds, tickRateFromData: !!tick, ...(s.perSecond.durationValue && { durationValue: s.perSecond.durationValue }) };
    }
    if (s.condition) hit.condition = { label: s.condition, default: true }; // default rule: conditions are met
    if (s.unclear) hit.unclear = `${s.effects.join(' + ')} is a separate hit, but the tooltip says neither a condition nor "per second"`;
    return hit;
  });
}

// ---------- champion ----------

export interface AdaptedChampion {
  champion: Omit<Champion, 'abilities'> & { abilities: Record<AbilityKey, Omit<Ability, 'hits'> & { hits: DraftHit[] }> };
  /** Spell contexts by ability key, for overrides and post-checks. */
  spells: Record<AbilityKey, SpellContext>;
}

export function spellContext(bin: Record<string, unknown>, path: string, maxRank: number, where: string, fromRank0 = false): SpellContext {
  const rec = SpellRecord.safeParse(bin[path]);
  if (!rec.success) throw new AdapterError(`${where}: spell record ${path} missing or malformed: ${z.prettifyError(rec.error)}`);
  const s = rec.data.mSpell;
  // DataValues: index 0 is rank 0, then ranks 1..maxRank.
  const first = fromRank0 ? 0 : 1;
  const values = Object.fromEntries(s.DataValues.filter((d) => d.values).map((d) => [d.name, d.values!.slice(first, maxRank + 1)]));
  const effectAmounts = s.mEffectAmount.map((e) => e.value?.slice(first, maxRank + 1));
  const tooltipKey = s.mClientData?.mTooltipData?.mLocKeys?.keyTooltip?.toLowerCase();
  return { where, maxRank, values, calcs: s.mSpellCalculations, tags: s.mSpellTags, effectAmounts, spell: path.split('/').at(-1), ...(tooltipKey && { tooltipKey }), ...(fromRank0 && { fromRank0 }) };
}

/** Passive spell record path of a raw champion, or undefined if the character record is missing. */
function passivePath(bin: Record<string, unknown>): string | undefined {
  const root = Object.values(bin).find((v) => (v as { __type?: string })?.__type === 'CharacterRecord') as { mCharacterPassiveSpell?: string } | undefined;
  return root?.mCharacterPassiveSpell;
}

// "{{ Spell_GangplankQWrapper_Tooltip_@GameModeInteger@ }}": text kept in the string table. Game mode 1 is Summoner's Rift.
const INCLUDE_RE = /\{\{\s*([\w@.]+)\s*\}\}/g;
const includeKey = (k: string) => k.replace(/@GameModeInteger@/gi, '1').toLowerCase();

/** The text with {{includes}} replaced from the string table; an include it cannot find (a runtime one such as Kayn's "@f1@") stays. */
export function expandIncludes(text: string, strings: Record<string, string> = {}, depth = 0): string {
  if (depth > 3) return text;
  return text.replace(INCLUDE_RE, (m, k: string) => (includeKey(k) in strings ? expandIncludes(strings[includeKey(k)], strings, depth + 1) : m));
}

/** The string table entries the adapter reads for a champion: the passive tooltip and every {{include}} of it and of the ability tooltips. */
export function stringsFor(bin: Record<string, unknown>, rcp: { spells: { dynamicDescription: string }[] }, table: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  const includes = (t: string) => [...t.matchAll(INCLUDE_RE)].map((m) => includeKey(m[1]));
  const queue = [...stringKeys(bin), ...rcp.spells.flatMap((s) => includes(s.dynamicDescription))];
  for (let k = queue.pop(); k !== undefined; k = queue.pop()) {
    if (k in out || !(k in table)) continue;
    out[k] = table[k];
    queue.push(...includes(table[k]));
  }
  return out;
}

/** String table keys of the passive tooltip (lowercase). The rcp passive text has no damage tags. */
function stringKeys(bin: Record<string, unknown>): string[] {
  const path = passivePath(bin);
  const rec = path ? SpellRecord.safeParse(bin[path]) : undefined;
  const key = rec?.success ? rec.data.mSpell.mClientData?.mTooltipData?.mLocKeys?.keyTooltip : undefined;
  return key ? [key.toLowerCase()] : [];
}

/**
 * The champion's Q/W/E/R and passive spells by lowercase spell name, with rank 0 kept, for "@spell.<name>:X@" references.
 * A spell whose record is missing is left out, so a reference to it stays unresolved.
 */
export function spellRefs(raw: RawChampion): Record<string, SpellRef> {
  const root = RootRecord.safeParse(Object.values(raw.bin).find((v) => (v as { __type?: string })?.__type === 'CharacterRecord'));
  if (!root.success) return {};
  const { mCharacterName, spellNames, mCharacterPassiveSpell } = root.data;
  const paths: [AbilityKey, string, number][] = [
    ...(['Q', 'W', 'E', 'R'] as const).map((key, i): [AbilityKey, string, number] => [key, `Characters/${mCharacterName}/Spells/${spellNames[i]}`, MAX_RANK[key]]),
    ['P', mCharacterPassiveSpell, 1],
  ];
  const out: Record<string, SpellRef> = {};
  for (const [key, path, maxRank] of paths) {
    try {
      const ctx = spellContext(raw.bin, path, maxRank, `${raw.id} ${key}`, true);
      if (ctx.spell) out[ctx.spell.toLowerCase()] = { key, ctx };
    } catch { /* missing record: references to it stay unresolved */ }
  }
  return out;
}

export function adaptChampion(raw: RawChampion): AdaptedChampion {
  const rootEntry = Object.values(raw.bin).find((v) => (v as { __type?: string })?.__type === 'CharacterRecord');
  const rootParse = RootRecord.safeParse(rootEntry);
  if (!rootParse.success) throw new AdapterError(`${raw.id}: character record malformed: ${z.prettifyError(rootParse.error)}`);
  const root = rootParse.data;
  const rcpParse = RcpChampion.safeParse(raw.rcp);
  if (!rcpParse.success) throw new AdapterError(`${raw.id}: rcp champion JSON malformed: ${z.prettifyError(rcpParse.error)}`);
  const rcp = rcpParse.data;

  const spells = {} as Record<AbilityKey, SpellContext>;
  const abilities = {} as AdaptedChampion['champion']['abilities'];
  const refs = spellRefs(raw);

  const keys = ['Q', 'W', 'E', 'R'] as const;
  keys.forEach((key, i) => {
    const info = rcp.spells.find((s) => s.spellKey === key.toLowerCase())!;
    const ctx = { ...spellContext(raw.bin, `Characters/${root.mCharacterName}/Spells/${root.spellNames[i]}`, MAX_RANK[key], `${raw.id} ${key}`), refs };
    spells[key] = ctx;
    const tooltip = expandIncludes(info.dynamicDescription, raw.strings);
    abilities[key] = {
      key, name: info.name, maxRank: MAX_RANK[key],
      ...(ctx.tags.includes('PositiveEffect_EmpowerAttack') && { empoweredAttack: 'next' as const }),
      hits: hitsFromTooltip(tooltip, ctx, effectsFromTooltip(tooltip, ctx)),
      values: ctx.values,
    };
  });

  // The rcp passive text is untagged; the string table has the tagged one.
  const p = { ...spellContext(raw.bin, root.mCharacterPassiveSpell, 1, `${raw.id} P`), refs };
  spells.P = p;
  const passiveTooltip = p.tooltipKey && raw.strings?.[p.tooltipKey] !== undefined ? expandIncludes(raw.strings[p.tooltipKey], raw.strings) : undefined;
  abilities.P = { key: 'P', name: rcp.passive.name, maxRank: 1, hits: passiveTooltip ? hitsFromTooltip(passiveTooltip, p, effectsFromTooltip(passiveTooltip, p)) : [], values: p.values };

  return {
    champion: {
      id: raw.id,
      name: rcp.name,
      hp: { base: root.baseHPModifiable, perLevel: root.hpPerLevelModifiable },
      armor: { base: root.baseArmorModifiable, perLevel: root.armorPerLevelModifiable },
      mr: { base: root.baseMR, perLevel: root.mrPerLevel },
      ad: { base: root.baseDamageModifiable, perLevel: root.damagePerLevelModifiable },
      moveSpeed: root.baseMoveSpeedModifiable,
      attackRange: root.attackRangeModifiable,
      attackSpeed: root.attackSpeedModifiable,
      attackSpeedRatio: root.attackSpeedRatioModifiable,
      attackSpeedPerLevel: root.attackSpeedPerLevelModifiable / 100,
      abilities,
    },
    spells,
  };
}

// ---------- items ----------

const ITEM_FIELDS: Record<string, StatKey> = {
  mFlatHPPoolMod: 'hp',
  mFlatArmorMod: 'armor',
  mFlatSpellBlockMod: 'mr',
  mFlatPhysicalDamageMod: 'ad',
  mFlatMagicDamageMod: 'ap',
  mPercentAttackSpeedMod: 'attackSpeed',
  mFlatCritChanceMod: 'critChance',
  mFlatCritDamageMod: 'critDamage',
  PhysicalLethality: 'lethality',
  mPercentArmorPenetrationMod: 'armorPenPct',
  mFlatMagicPenetrationMod: 'magicPenFlat',
  mPercentMagicPenetrationMod: 'magicPenPct',
  mAbilityHasteMod: 'abilityHaste',
  mFlatMovementSpeedMod: 'moveSpeed',
};

const DDragonItems = z.looseObject({
  data: z.record(z.string(), z.looseObject({
    name: z.string(),
    gold: z.looseObject({ total: z.number(), purchasable: z.boolean() }),
    maps: z.record(z.string(), z.boolean()),
    into: z.array(z.string()).optional(),
    inStore: z.boolean().optional(),
  })),
});

const CDragonItem = z.looseObject({
  itemID: z.number(),
  mDataValues: z.array(z.looseObject({ mName: z.string(), mValue: z.number().default(0) })).default([]),
});

/** Summoner's Rift items that are in the shop. Logs (never throws) items CDragon lacks. */
export function adaptItems(cdragonItems: Record<string, unknown>, ddragonItems: unknown, log: (msg: string) => void = console.warn): Item[] {
  const dd = DDragonItems.parse(ddragonItems).data;
  const cd = new Map<string, { raw: Record<string, unknown>; values: Record<string, number> }>();
  for (const v of Object.values(cdragonItems)) {
    const p = CDragonItem.safeParse(v);
    if (p.success) cd.set(String(p.data.itemID), { raw: v as Record<string, unknown>, values: Object.fromEntries(p.data.mDataValues.map((d) => [d.mName, d.mValue])) });
  }
  const items: Item[] = [];
  for (const [id, d] of Object.entries(dd)) {
    // shortcut: ids longer than 4 digits are mode-specific copies flagged as SR in DDragon; revisit if Riot moves SR items there.
    if (!d.maps['11'] || !d.gold.purchasable || d.inStore === false || id.length > 4) continue;
    const c = cd.get(id);
    if (!c) { log(`item ${id} ${d.name}: not in CommunityDragon, skipped`); continue; }
    const stats: Item['stats'] = {};
    for (const [field, key] of Object.entries(ITEM_FIELDS)) {
      const v = c.raw[field];
      if (v === undefined) continue;
      if (typeof v !== 'number' || !Number.isFinite(v)) throw new AdapterError(`item ${id} ${d.name}: ${field} is not a number`);
      if (v !== 0) stats[key] = v;
    }
    items.push({ id, name: d.name, cost: d.gold.total, completed: !d.into?.length, stats, values: c.values });
  }
  return items.sort((a, b) => Number(a.id) - Number(b.id));
}
