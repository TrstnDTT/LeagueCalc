// How an ability's damage tokens form hits, read from its English tooltip. Used by the adapter and the coverage report.
// shortcut: wording heuristics over the English tooltip; when Riot rewords tooltips, check COVERAGE.md for new "several hits" blockers.
import type { RangeParam } from '../../engine/types.ts';

/** @Name@, @Name*100@, optionally followed by %. */
// The id may name another spell ("spell.RellW_Dismount:DismountDamage"); ownTooltip() strips the prefix when it is the ability's own spell.
export const TOKEN_RE = /@([\w.:]+)(\*-?[\d.]+)?@(%)?/g;

const RANGE_RE = /between ⟨([\w.:]+)⟩[^⟨]*? and ⟨([\w.:]+)⟩|⟨([\w.:]+)⟩[^⟨]{0,40}?\b(?:to|max) ⟨([\w.:]+)⟩/g;
const ALT_SENTENCE_RE = /\b(?:instead|increased to|reduced to|empowered|Max Ferocity|Fury Bonus)\b/i;
const ALT_NAME_RE = /(?:Min|Max|Emp|Empowered|Charged|SweetSpot|Big|Crit|SingleTarget)(?![a-z])(?!Health|HP)/;
// Lookahead so "A plus B plus C" yields both pairs.
// Ids may name another spell ("spell.PantheonQ:HoldDamageCalc"), so placeholders allow . and :, and ids built into a RegExp are escaped.
const esc = (id: string) => id.replace(/\./g, '\\.');
const SAME_HIT_RE = /⟨([\w.:]+)⟩[^⟨]{0,30}?(?:\bplus|\+) (?=⟨([\w.:]+)⟩)/g;
// Versions for minions, monsters or structures never apply to a champion target (Ziggs P vs structures).
const MINION_RE = /\b(?:minions?|monsters?|structures?|turrets?)\b/i;

export interface HitShape {
  /** First effect of the base version; used as the hit's id. */
  id: string;
  /** Effects of the base version (summed: parts of one hit). */
  effects: string[];
  /** Alternative versions. Minion/monster-only versions are dropped (never used against champions). */
  variants: { id: string; effects: string[] }[];
  /** Set when one alternative is the far end of a range the tooltip names ("based on charge time"). */
  range?: { to: string; param: RangeParam };
  /** "… per second": the hit repeats; durationValue = data value named in "for the next @X@ seconds". */
  perSecond?: { durationValue?: string };
  /** "If …, …" or "an additional …": the hit lands only if this holds. */
  condition?: string;
  /** A separate hit whose wording says neither condition nor repeat (LeBlanc R, Anivia Q). Needs an override. */
  unclear: boolean;
}

/**
 * Split an ability's damage effects (token ids, in tooltip order) into hits.
 * Alternatives (min/max, empowered/normal) become versions of one hit; "X plus Y" is one hit; anything else is a separate hit.
 */
export function hitShapes(tooltip: string, ids: string[]): HitShape[] {
  const byLower = new Map(ids.map((i) => [i.toLowerCase(), i]));
  const sentences = tooltip.replace(/<br\s*\/?>/g, '. ').replace(/<[^>]+>/g, '').split(/\.\s+/)
    .map((s) => s.replace(TOKEN_RE, (_t, name: string) => {
      const id = byLower.get(name.toLowerCase());
      return id ? `⟨${id}⟩` : `{${name}}`;
    }));
  const tokensIn = (s: string) => [...new Set([...s.matchAll(/⟨([\w.:]+)⟩/g)].map((m) => m[1]))];
  const text = sentences.join('. ');
  // "an additional X" / "X bonus damage" adds to the base instead of replacing it (Cassiopeia E, Vayne E).
  const additive = (x: string) => new RegExp(`(?:additional|bonus) ⟨${esc(x)}⟩|⟨${esc(x)}⟩ bonus`, 'i').test(text);

  const alts = new Map<string, { base: string; range: boolean; sentence: number }>();
  const addAlt = (base: string, alt: string, range: boolean, sentence: number) => {
    if (base !== alt && !additive(alt) && !alts.has(alt)) alts.set(alt, { base, range, sentence });
  };
  const seen: string[] = [];
  const firstSentence = new Map<string, number>();
  sentences.forEach((s, i) => {
    const here = tokensIn(s);
    for (const m of s.matchAll(RANGE_RE)) addAlt(m[1] ?? m[3], m[2] ?? m[4], true, i);
    if (seen.length && ALT_SENTENCE_RE.test(s)) for (const h of here) if (!seen.includes(h)) addAlt(seen[0], h, false, i);
    for (const h of here) if (!seen.includes(h)) { seen.push(h); firstSentence.set(h, i); }
  });
  for (const h of seen.slice(1)) if (ALT_NAME_RE.test(h)) addAlt(seen.find((x) => !ALT_NAME_RE.test(x)) ?? seen[0], h, false, firstSentence.get(h)!);

  // Hits: union of "X plus Y" pairs and alternative -> base.
  const plus = sentences.map((s) => [...s.matchAll(SAME_HIT_RE)].map((m) => [m[1], m[2]] as const));
  const parent = new Map(seen.map((s) => [s, s]));
  const root = (x: string): string => (parent.get(x) === x ? x : root(parent.get(x)!));
  const join = (a: string, b: string) => { const ra = root(a), rb = root(b); if (ra !== rb) parent.set(rb, ra); };
  for (const [alt, a] of alts) join(a.base, alt);
  for (const pairs of plus) for (const [a, b] of pairs) join(a, b);

  /** x plus everything joined to it by "plus" inside sentence i, in tooltip order. */
  const sameHitIn = (x: string, i: number) => {
    const out = new Set([x]);
    for (let grew = true; grew;) {
      grew = false;
      for (const [a, b] of plus[i]) if (out.has(a) !== out.has(b)) { out.add(a); out.add(b); grew = true; }
    }
    return tokensIn(sentences[i]).filter((t) => out.has(t));
  };

  const groups = new Map<string, string[]>();
  for (const s of seen) groups.set(root(s), [...(groups.get(root(s)) ?? []), s]);

  return [...groups.values()].map((members, gi): HitShape => {
    const effects = members.filter((m) => !alts.has(m));
    const s = sentences[Math.min(...members.map((m) => firstSentence.get(m)!))];
    const shape: HitShape = { id: effects[0], effects, variants: [], unclear: false };

    for (const m of members) {
      const a = alts.get(m);
      if (!a || MINION_RE.test(sentences[a.sentence]) || shape.variants.some((v) => v.effects.includes(m))) continue;
      const param = a.range ? rangeParam(sentences[a.sentence], text) : undefined;
      const id = param && !shape.range ? 'max' : m;
      shape.variants.push({ id, effects: sameHitIn(m, a.sentence) });
      if (param && !shape.range) shape.range = { to: id, param };
    }

    if (effects.some((e) => new RegExp(`⟨${esc(e)}⟩[^⟨.]{0,40}per second`).test(s)))
      shape.perSecond = { durationValue: s.match(/\b(?:for|over) (?:the next )?\{(\w+)\} seconds/i)?.[1] };

    if (gi > 0) {
      const before = s.slice(0, s.indexOf(`⟨${shape.id}⟩`));
      const ifClause = before.match(/\bIf ([^,]+),/i)?.[1];
      if (ifClause) shape.condition = clean(ifClause);
      // "an additional X" right before this hit's first token; an earlier "additional" belongs to another hit (Malphite W).
      else if (/\badditional\s*$/i.test(before)) shape.condition = clean(before);
      shape.unclear = !shape.perSecond && !shape.condition;
    }
    return shape;
  });
}

function rangeParam(sentence: string, text: string): RangeParam | undefined {
  if (/\bcharge/i.test(sentence)) return { input: 'charge' };
  if (/\b(?:travel|distance)/i.test(sentence)) return { input: 'travel' };
  const below = text.match(/below (\d+)% Health/i);
  if (/missing Health/i.test(sentence) && below) return { target: 'missingHealth', fullAt: Math.round((1 - Number(below[1]) / 100) * 100) / 100 };
  return undefined;
}

const clean = (s: string) => s.replace(/⟨([\w.:]+)⟩|\{(\w+)\}/g, '$1$2').replace(/@[^@\s]+@/g, '').replace(/\s+/g, ' ').trim().slice(0, 100);
