// adapter -> overrides -> checks -> schema. Pure: used by the data script and the normalizer tests.
import { z } from 'zod';
import type { AbilityKey, Champion } from '../engine/types.ts';
import { AdapterError, adaptChampion, type AdaptedChampion, type RawChampion } from './cdragon/adapter.ts';
import { OVERRIDES, type Override, type UnusedFormula } from './overrides.ts';
import { ChampionSchema } from './schema.ts';

export function buildChampion(raw: RawChampion, overrides: Override[] = OVERRIDES): Champion {
  const adapted = adaptChampion(raw);
  const unused = unusedFormulas(adapted, raw.id, overrides);
  for (const o of overrides) if (o.champion === raw.id) o.apply(adapted);
  for (const ab of Object.values(adapted.champion.abilities)) {
    for (const h of ab.hits) for (const v of h.variants) for (const e of v.effects)
      if (e.unresolved) throw new AdapterError(`${raw.id} ${ab.key}: ${e.unresolved} in a damage tooltip has no formula. Add an override in src/data/overrides.ts.`);
    for (const h of ab.hits)
      if (h.unclear) throw new AdapterError(`${raw.id} ${ab.key}: ${h.unclear}. Add an override in src/data/overrides.ts that says how it lands.`);
    const notDamage = overrides.flatMap((o) => (o.champion === raw.id && o.notDamage?.key === ab.key ? o.notDamage.formulas : []));
    const damageCalcs = Object.keys(adapted.spells[ab.key].calcs).filter((n) => /damage/i.test(n) && !notDamage.includes(n));
    if (!ab.hits.length && damageCalcs.length)
      throw new AdapterError(`${raw.id} ${ab.key}: has damage formula(s) ${damageCalcs.join(', ')} but no damage type in its tooltip. Add an override in src/data/overrides.ts.`);
  }

  for (const u of unused) {
    const fail = (msg: string) => new AdapterError(`${raw.id} ${u.key}: ${msg}`);
    if (u.stale.length) throw fail(`unusedFormulas entry for ${u.stale.join(', ')}, which a hit uses now or which is gone; remove it from src/data/overrides.ts`);
    if (u.undeclared.length) throw fail(`damage formula(s) ${u.undeclared.join(', ')} used by no hit (another form, recast, crit or minion variant?). Declare them with unusedFormulas in src/data/overrides.ts.`);
    if (u.missing.length) throw fail(`missing hit: ${u.missing.map(([n, why]) => `${n} (${why})`).join('; ')}`);
  }

  const parsed = ChampionSchema.safeParse(adapted.champion);
  if (!parsed.success) throw new AdapterError(`${raw.id}: output failed validation:\n${z.prettifyError(parsed.error)}`);
  return parsed.data;
}

/**
 * Damage-named formulas no hit of the ability's tooltip uses, directly or inside a used formula (other forms such as Gnar Mega,
 * recasts such as Rell W flip, crit or minion variants), sorted by their unusedFormulas declaration. Call with the adapter's
 * output before overrides run, so a hit an override drops still counts as used: that override already says why.
 */
export function unusedFormulas(a: AdaptedChampion, champion: string, overrides: Override[] = OVERRIDES) {
  return (Object.keys(a.champion.abilities) as AbilityKey[]).flatMap((key) => {
    const ab = a.champion.abilities[key];
    const calcs = a.spells[key].calcs;
    const mine = overrides.filter((o) => o.champion === champion);
    const decls = mine.flatMap((o) => (o.unused?.key === key ? [o.unused.formulas] : []));
    if (decls.length > 1) throw new AdapterError(`${champion} ${key}: ${decls.length} unusedFormulas entries; merge them into one in src/data/overrides.ts`);
    const declared: Record<string, UnusedFormula> = decls[0] ?? {};
    const notDamage = mine.flatMap((o) => (o.notDamage?.key === key ? o.notDamage.formulas : []));
    const used = new Set<string>();
    const markUsed = (n: string) => {
      if (used.has(n)) return;
      used.add(n);
      const json = JSON.stringify(calcs[n] ?? '');
      for (const m of Object.keys(calcs)) if (json.includes(`"${m}"`)) markUsed(m);
    };
    for (const h of ab.hits) for (const v of h.variants) for (const e of v.effects)
      markUsed(Object.keys(calcs).find((k) => k.toLowerCase() === e.id.toLowerCase()) ?? e.id); // tooltips may spell a formula in another case
    // An ability without hits is the "no damage type" check's business.
    const unused = ab.hits.length ? Object.keys(calcs).filter((n) => /damage/i.test(n) && !used.has(n) && !notDamage.includes(n)) : [];
    const entry = {
      key,
      undeclared: unused.filter((n) => !declared[n]),
      missing: unused.flatMap((n) => { const d = declared[n]; return d && 'missing' in d ? [[n, d.missing] as const] : []; }),
      crit: unused.filter((n) => declared[n] && 'crit' in declared[n]),
      stale: Object.keys(declared).filter((n) => !unused.includes(n)),
    };
    return unused.length || entry.stale.length ? [entry] : [];
  });
}
