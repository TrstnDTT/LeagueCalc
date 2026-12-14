// Coverage report: how much of each champion the adapter resolves on its own.
// Used by `npm run data:coverage` (scripts/data-update.ts --coverage). Report only, changes no data.
import {
  AD_STAT_RE, DAMAGE_TAG_RE, SUPPORTED_PART_TYPES, TOKEN_RE, adaptChampion, effectsFromTooltip, expandIncludes, ownTooltip, resolveCalc, spellContext,
  type RawChampion, type SpellContext,
} from '../src/data/cdragon/adapter.ts';
import { hitShapes } from '../src/data/cdragon/structure.ts';
import { STAT_CODES } from '../src/data/cdragon/statCodes.ts';
import { buildChampion } from '../src/data/build.ts';
import { OVERRIDES } from '../src/data/overrides.ts';
import { CHAMPION_HANDLERS } from '../src/engine/handlers/champions.ts';

const STANDARD_RANKS = { Q: 5, W: 5, E: 5, R: 3 } as const;
const KEYS = ['Q', 'W', 'E', 'R'] as const;

interface Issue { key: string; kind: string; detail: string; blocking: boolean }
interface ChampionCoverage { id: string; issues: Issue[]; hasOverrides: boolean; builds: boolean }

type Json = Record<string, any>;

function classify(msg: string): { kind: string; detail: string } {
  let m: RegExpMatchArray | null;
  if ((m = msg.match(/unknown stat code (\S+)\./))) return { kind: 'stat code', detail: `unknown code ${m[1]}` };
  if ((m = msg.match(/stat code (\S+) \(\w+\?\) is unconfirmed/))) return { kind: 'stat code', detail: `unconfirmed code ${m[1]}` };
  if ((m = msg.match(/\(([^)]+)\): unsupported formula part/))) return { kind: 'formula part', detail: m[1] };
  if ((m = msg.match(/: (\w+) is not supported/))) return { kind: 'formula part', detail: m[1] };
  if ((m = msg.match(/tooltip token (\S+) is neither/))) return { kind: 'unknown token', detail: `${m[1]} (not a formula or value of this spell)` };
  if ((m = msg.match(/data value (\S+) not found/))) return { kind: 'missing value', detail: m[1] };
  return { kind: 'other', detail: msg.replace(/\s+/g, ' ').slice(0, 140) };
}

function analyze(raw: RawChampion): ChampionCoverage {
  const issues: Issue[] = [];
  const add = (key: string, kind: string, detail: string, blocking = true) => {
    if (!issues.some((i) => i.key === key && i.kind === kind && i.detail === detail)) issues.push({ key, kind, detail, blocking });
  };
  let builds = false;
  let buildError = '';
  try { buildChampion(raw); builds = true; } catch (e) { buildError = (e as Error).message; }
  const hasOverrides = OVERRIDES.some((o) => o.champion === raw.id) || !!CHAMPION_HANDLERS[raw.id];
  // Hit ids still unclear after this champion's overrides (separateHits); undefined if the adapter itself fails.
  let stillUnclear: Set<string> | undefined;
  try {
    const a = adaptChampion(raw);
    for (const o of OVERRIDES) if (o.champion === raw.id) try { o.apply(a); } catch { /* reported by the build */ }
    stillUnclear = new Set(Object.values(a.champion.abilities).flatMap((ab) => ab.hits.filter((h) => h.unclear).map((h) => `${ab.key}:${h.id}`)));
    // A damage-named formula no hit uses, directly or inside a used formula, in an ability that has hits: other forms (Gnar Mega),
    // recasts (Rell W flip), crit or minion variants. The build only refuses abilities with no hits at all, so this is a hint.
    for (const ab of Object.values(a.champion.abilities)) {
      if (!ab.hits.length) continue;
      const calcs = a.spells[ab.key].calcs;
      const used = new Set<string>();
      const markUsed = (n: string) => {
        if (used.has(n)) return;
        used.add(n);
        const json = JSON.stringify(calcs[n] ?? '');
        for (const m of Object.keys(calcs)) if (json.includes(`"${m}"`)) markUsed(m);
      };
      for (const h of ab.hits) for (const v of h.variants) for (const e of v.effects)
        markUsed(Object.keys(calcs).find((k) => k.toLowerCase() === e.id.toLowerCase()) ?? e.id); // tooltips may spell a formula in another case
      const notDamage = OVERRIDES.flatMap((o) => (o.champion === raw.id && o.notDamage?.key === ab.key ? o.notDamage.formulas : []));
      const unused = Object.keys(calcs).filter((n) => /damage/i.test(n) && !used.has(n) && !notDamage.includes(n));
      if (unused.length) add(ab.key, 'unused formula', `${unused.join(', ')} (other form, recast, crit or minion variant?)`, false);
    }
  } catch { /* fall back to the raw tooltip below */ }
  const result = { id: raw.id, issues, hasOverrides, builds };

  const root = Object.values(raw.bin).find((v) => (v as Json)?.__type === 'CharacterRecord') as Json | undefined;
  const rcp = raw.rcp as Json;
  if (!root?.spellNames || !root.mCharacterPassiveSpell || !Array.isArray(rcp?.spells)) {
    add('-', 'blocked', 'character record or rcp spell list missing');
    return result;
  }

  const damageCalcs = (ctx: SpellContext) => Object.keys(ctx.calcs).filter((n) => /damage/i.test(n));

  /** Per-token, hit-structure and damage-type checks for one spell's tagged tooltip. */
  const checkTooltip = (key: string, ctx: SpellContext, text: string, untagged: string) => {
    const tooltip = ownTooltip(text, ctx);
    let tokens = 0;
    for (const tag of tooltip.matchAll(DAMAGE_TAG_RE)) {
      const toks = [...tag[2].matchAll(TOKEN_RE)];
      toks.forEach((tok, i) => {
        if (AD_STAT_RE.test(tag[2].slice(tok.index + tok[0].length))) return;
        tokens++;
        try {
          // From this token to the next, so the wording after it (e.g. "max Health") is seen and only this token is resolved.
          const [e] = effectsFromTooltip(`<${tag[1]}>${tag[2].slice(tok.index, toks[i + 1]?.index)}</${tag[1]}>`, ctx);
          // tok[3] = trailing %, tok[2] = *N display multiplier (e.g. *4 ticks, *0.5)
          const kind = e?.unresolved?.startsWith('another spell') ? 'other spell' : tok[3] || e?.unresolved?.startsWith('health share') ? 'percent value' : 'scaled value';
          if (e?.unresolved) add(key, kind, `${tok[0]} in "${tag[2].replace(/<[^>]+>/g, '').slice(0, 60)}"`);
        } catch (err) {
          const c = classify((err as Error).message);
          add(key, c.kind, c.detail);
        }
      });
    }
    let ids: string[] = [];
    try { ids = effectsFromTooltip(tooltip, ctx).map((e) => e.id); } catch { /* already reported per token */ }
    const shapes = hitShapes(tooltip, ids);
    const unclear = shapes.filter((h) => h.unclear && (!stillUnclear || stillUnclear.has(`${key}:${h.id}`)));
    if (unclear.length) add(key, 'several hits', `${unclear.map((h) => h.effects.join(' + ')).join('; ')} after ${shapes[0].effects.join(' + ')}: no condition or "per second" wording`);
    const notDamage = OVERRIDES.flatMap((o) => (o.champion === raw.id && o.notDamage?.key === key ? o.notDamage.formulas : []));
    const undeclared = damageCalcs(ctx).filter((n) => !notDamage.includes(n));
    if (!tokens && undeclared.length) add(key, 'no damage type', `formula(s) ${undeclared.join(', ')} but ${untagged}`);
    if (tokens && /@f\d+@/.test(tooltip)) add(key, 'runtime value', 'tooltip shows a value the game computes (@fN@), often hit count or stacks', false);
    return tokens;
  };

  KEYS.forEach((key, i) => {
    const path = `Characters/${root.mCharacterName}/Spells/${root.spellNames[i]}`;
    let ctx: SpellContext;
    try { ctx = spellContext(raw.bin, path, STANDARD_RANKS[key], `${raw.id} ${key}`); } catch {
      add(key, 'blocked', `spell record ${root.spellNames[i]} not found (hashed or renamed)`);
      return;
    }
    const levelCount = (raw.bin[path] as Json)?.mSpell?.mClientData?.mTooltipData?.mLists?.LevelUp?.levelCount;
    if (levelCount && levelCount !== STANDARD_RANKS[key]) add(key, 'ranks', `${levelCount} ranks instead of ${STANDARD_RANKS[key]}`);
    const tooltip = expandIncludes(rcp.spells.find((s: Json) => s.spellKey === key.toLowerCase())?.dynamicDescription ?? '', raw.strings);
    checkTooltip(key, ctx, tooltip, 'no damage tag in the tooltip');
  });

  // The rcp passive text is untagged; the tagged one comes from the string table (raw.strings).
  let p: SpellContext | undefined;
  try { p = spellContext(raw.bin, root.mCharacterPassiveSpell, 1, `${raw.id} P`); } catch {
    add('P', 'blocked', 'passive spell record not found');
  }
  if (p) {
    const tooltip = expandIncludes((p.tooltipKey && raw.strings?.[p.tooltipKey]) || '', raw.strings);
    const tokens = checkTooltip('P', p, tooltip, tooltip ? 'no damage tag in the passive text' : 'no passive text in the string table');
    // Untagged passive formulas are still worth resolving, so their other blockers show up too.
    if (!tokens) for (const n of damageCalcs(p)) {
      try { resolveCalc(p, n); } catch (err) { const c = classify((err as Error).message); add('P', c.kind, c.detail); }
    }
  }
  // "Automatic" and "covered" must mean it builds: surface any build failure the checks above did not explain (a broken override included).
  if (!builds && !issues.some((i) => i.blocking)) add('-', 'other', `build failed: ${buildError.replace(/\s+/g, ' ').slice(0, 140)}`);
  return result;
}

/** Every formula building block and stat code used anywhere in the champions' spell formulas. */
function census(raws: RawChampion[]) {
  const parts = new Map<string, { uses: number; champs: Set<string> }>();
  const codes = new Map<number, { uses: number; champs: Set<string> }>();
  const bump = <K>(m: Map<K, { uses: number; champs: Set<string> }>, k: K, champ: string) => {
    const e = m.get(k) ?? { uses: 0, champs: new Set() };
    e.uses++; e.champs.add(champ); m.set(k, e);
  };
  for (const raw of raws) {
    const walk = (o: unknown) => {
      if (!o || typeof o !== 'object') return;
      const r = o as Json;
      if (typeof r.__type === 'string' && r.__type !== 'Breakpoint') bump(parts, r.__type, raw.id);
      if (typeof r.__type === 'string' && r.__type.startsWith('Stat')) bump(codes, r.mStat ?? 0, raw.id);
      Object.values(r).forEach(walk);
    };
    for (const rec of Object.values(raw.bin)) {
      const calcs = (rec as Json)?.mSpell?.mSpellCalculations;
      if (calcs) Object.values(calcs).forEach(walk);
    }
  }
  return { parts, codes };
}

const list = (s: Iterable<string>, n = 6) => { const a = [...s].sort(); return a.slice(0, n).join(', ') + (a.length > n ? `, … (+${a.length - n})` : ''); };

export function coverageReport(patch: string, raws: RawChampion[], fetchErrors: { id: string; error: string }[]): string {
  const all = raws.map(analyze);
  for (const f of fetchErrors) all.push({ id: f.id, issues: [{ key: '-', kind: 'blocked', detail: `fetch failed: ${f.error}`, blocking: true }], hasOverrides: false, builds: false });
  const blocking = (c: ChampionCoverage) => c.issues.filter((i) => i.blocking);
  const hints = (c: ChampionCoverage) => c.issues.filter((i) => !i.blocking);

  const covered = all.filter((c) => c.builds && c.hasOverrides);
  const ready = all.filter((c) => !c.hasOverrides && !blocking(c).length);
  const work = all.filter((c) => !covered.includes(c) && blocking(c).length)
    .sort((a, b) => blocking(a).length - blocking(b).length || hints(a).length - hints(b).length || a.id.localeCompare(b.id));

  // Which building blocks / stat codes block damage formulas, and for whom.
  const blockers = new Map<string, Set<string>>();
  for (const c of all) for (const i of blocking(c)) if (['formula part', 'stat code'].includes(i.kind)) {
    const k = `${i.kind}: ${i.detail}`;
    blockers.set(k, (blockers.get(k) ?? new Set()).add(c.id));
  }
  const { parts, codes } = census(raws);
  const kindCount = new Map<string, number>();
  for (const c of work) for (const i of blocking(c)) kindCount.set(i.kind, (kindCount.get(i.kind) ?? 0) + 1);

  const fmt = (issues: Issue[]) => issues.map((i) => `**${i.key}** ${i.kind}: ${i.detail.replace(/\|/g, '\\|')}`).join('<br>');
  const out: string[] = [];
  out.push(`# Champion coverage, patch ${patch}`, '');
  out.push('Generated by `npm run data:coverage`. Report only: no overrides were written.', '');
  out.push('"Resolves automatically" means every damage number in the ability tooltips turns into a formula with a damage type, without overrides, and every hit is either one damage instance, a version of another, a repeat or a condition (see below). Mechanics the data does not show at all (multi-hit, stacks, conditional bonuses) can still be missing; the "runtime value" hint catches some of them.', '');
  out.push('Each ability is split into hits from its tooltip wording (src/data/cdragon/structure.ts): alternative values (min/max, empowered) become versions of one hit, "per second" hits repeat, "If …" / "an additional …" hits are conditional; the combo lists every default it uses. "several hits" = a separate hit whose wording says neither, so the build refuses it until an override says how it lands. Wording heuristics, so expect some misses.', '');
  out.push('## Summary', '', '| | Champions |', '|---|---|');
  out.push(`| Resolve automatically | ${ready.length} |`);
  out.push(`| Already covered with overrides/handlers | ${covered.length} (${covered.map((c) => c.id).join(', ')}) |`);
  out.push(`| Need overrides or handlers | ${work.length} |`);
  out.push(`| Total | ${all.length} |`, '');
  out.push('Blocking issues by kind, across champions that need work:', '');
  out.push('| Kind | Issues |', '|---|---|');
  for (const [k, n] of [...kindCount].sort((a, b) => b[1] - a[1])) out.push(`| ${k} | ${n} |`);
  out.push('');

  out.push('## New building blocks', '', '### Formula parts', '');
  out.push('| Part type | Supported | Blocks damage for | Uses anywhere | Champions using it |', '|---|---|---|---|---|');
  for (const [type, e] of [...parts].sort((a, b) => b[1].uses - a[1].uses)) {
    if (type === 'GameCalculation') continue;
    const supported = SUPPORTED_PART_TYPES.includes(type);
    const blocks = blockers.get(`formula part: ${type}`);
    out.push(`| ${type} | ${supported ? 'yes' : '**no**'} | ${blocks ? `${blocks.size}: ${list(blocks, 4)}` : '–'} | ${e.uses} | ${e.champs.size} |`);
  }
  out.push('', '### Stat codes', '');
  out.push('| Code | Status | Blocks damage for | Uses anywhere | Example champions |', '|---|---|---|---|---|');
  for (const [code, e] of [...codes].sort((a, b) => a[0] - b[0])) {
    const known = STAT_CODES[code];
    const status = known ? `${known.stat}${known.confirmed ? '' : ' (unconfirmed)'}` : '**unknown**';
    const blocks = blockers.get(`stat code: ${known ? (known.confirmed ? '' : `unconfirmed code ${code}`) : `unknown code ${code}`}`);
    out.push(`| ${code} | ${status} | ${blocks ? `${blocks.size}: ${list(blocks, 4)}` : '–'} | ${e.uses} | ${list(e.champs, 4)} |`);
  }
  out.push('');

  out.push(`## Champions that need work (${work.length}, least work first)`, '');
  out.push('Blocking = must be fixed before the champion can be shipped. Hints = likely needs a handler but does not stop the build.', '');
  out.push('| Champion | Blocking | Hints | What is missing |', '|---|---|---|---|');
  for (const c of work) out.push(`| ${c.id} | ${blocking(c).length} | ${hints(c).length} | ${fmt(c.issues)} |`);
  out.push('');

  out.push(`## Resolve automatically (${ready.length})`, '');
  const plain = ready.filter((c) => !hints(c).length);
  const hinted = ready.filter((c) => hints(c).length);
  out.push(`No hints (${plain.length}): ${plain.map((c) => c.id).sort().join(', ')}`, '');
  out.push(`With hints, probably need a handler (${hinted.length}):`, '');
  out.push('| Champion | Hints |', '|---|---|');
  for (const c of hinted.sort((a, b) => a.id.localeCompare(b.id))) out.push(`| ${c.id} | ${fmt(hints(c))} |`);
  out.push('');
  return out.join('\n');
}
