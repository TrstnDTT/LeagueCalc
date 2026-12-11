// adapter -> overrides -> checks -> schema. Pure: used by the data script and the normalizer tests.
import { z } from 'zod';
import type { Champion } from '../engine/types.ts';
import { AdapterError, adaptChampion, type RawChampion } from './cdragon/adapter.ts';
import { OVERRIDES, type Override } from './overrides.ts';
import { ChampionSchema } from './schema.ts';

export function buildChampion(raw: RawChampion, overrides: Override[] = OVERRIDES): Champion {
  const adapted = adaptChampion(raw);
  for (const o of overrides) if (o.champion === raw.id) o.apply(adapted);

  for (const ab of Object.values(adapted.champion.abilities)) {
    for (const e of ab.effects)
      if (e.unresolved) throw new AdapterError(`${raw.id} ${ab.key}: ${e.unresolved} in a damage tooltip has no formula. Add an override in src/data/overrides.ts.`);
    const damageCalcs = Object.keys(adapted.spells[ab.key].calcs).filter((n) => /damage/i.test(n));
    if (!ab.effects.length && damageCalcs.length)
      throw new AdapterError(`${raw.id} ${ab.key}: has damage formula(s) ${damageCalcs.join(', ')} but no damage type in its tooltip. Add an override in src/data/overrides.ts.`);
  }

  const parsed = ChampionSchema.safeParse(adapted.champion);
  if (!parsed.success) throw new AdapterError(`${raw.id}: output failed validation:\n${z.prettifyError(parsed.error)}`);
  return parsed.data;
}
