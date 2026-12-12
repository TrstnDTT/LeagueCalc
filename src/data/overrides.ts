// Hand-maintained fixes for what CommunityDragon gets wrong or can't express.
// Applied right after the adapter (src/data/build.ts). Each entry says why it exists.
// Entries read numbers from the ability's own data values, so they stay correct across patches,
// and throw if the data no longer looks the way they expect.
import type { AbilityKey } from '../engine/types.ts';
import { AdapterError, resolveCalc, type AdaptedChampion, type DraftEffect, type DraftHit } from './cdragon/adapter.ts';

export interface Override {
  champion: string;
  why: string;
  apply(a: AdaptedChampion): void;
}

const notFound = (a: AdaptedChampion, key: AbilityKey, id: string) =>
  new AdapterError(`override ${a.champion.id} ${key}: effect ${id} not found; the tooltip changed, revisit src/data/overrides.ts`);

/** The hit that contains effect `id` (in any version). */
function hitOf(a: AdaptedChampion, key: AbilityKey, id: string): DraftHit {
  const h = a.champion.abilities[key].hits.find((x) => x.variants.some((v) => v.effects.some((e) => e.id === id)));
  if (!h) throw notFound(a, key, id);
  return h;
}

/** Effect `id`. Versions share effect objects, so changing it changes every version that uses it. */
function effect(a: AdaptedChampion, key: AbilityKey, id: string): DraftEffect {
  return hitOf(a, key, id).variants.flatMap((v) => v.effects).find((e) => e.id === id)!;
}

/** Remove effect `id` from every version; versions and hits left empty go too. */
function remove(a: AdaptedChampion, key: AbilityKey, id: string) {
  const ab = a.champion.abilities[key];
  hitOf(a, key, id);
  for (const h of ab.hits) h.variants = h.variants.map((v) => ({ ...v, effects: v.effects.filter((e) => e.id !== id) })).filter((v) => v.effects.length);
  ab.hits = ab.hits.filter((h) => h.variants.length);
}

function value(a: AdaptedChampion, key: AbilityKey, name: string): number[] {
  const v = a.champion.abilities[key].values[name];
  if (!v) throw new AdapterError(`override ${a.champion.id} ${key}: data value ${name} not found`);
  return v;
}

export const OVERRIDES: Override[] = [
  {
    champion: 'Garen',
    why: 'R has no spell formula; the tooltip shows "@ExecuteDamage*100@% missing Health", which the adapter cannot turn into damage on its own.',
    apply(a) {
      const e = effect(a, 'R', 'ExecuteDamage');
      delete e.unresolved;
      e.parts = [{ kind: 'targetHealth', of: 'missing', values: value(a, 'R', 'ExecuteDamage') }];
    },
  },
  {
    champion: 'Garen',
    why: 'E tooltip tags "@NearestEnemyBonus*100@% increased damage" as damage (the adapter sees a second hit). It is a multiplier, applied by the Garen handler (src/engine/handlers/champions.ts) together with spin count and armor shred.',
    apply(a) {
      value(a, 'E', 'NearestEnemyBonus');
      remove(a, 'E', 'NearestEnemyBonus');
    },
  },
  {
    champion: 'Jinx',
    why: 'R: the missing-health part is shown as "@PercentDamage@%" (25 = 25%) and has no formula. The floor-to-max travel range itself comes from the adapter ("@DamageFloor@ to @DamageMax@ … travel").',
    apply(a) {
      const r = hitOf(a, 'R', 'DamageFloor');
      if (!r.range || !('input' in r.range.param) || r.range.param.input !== 'travel') throw new AdapterError('override Jinx R: the adapter no longer finds the travel range; revisit src/data/overrides.ts');
      const pct = effect(a, 'R', 'PercentDamage');
      delete pct.unresolved;
      pct.parts = [{ kind: 'targetHealth', of: 'missing', values: value(a, 'R', 'PercentDamage').map((v) => v / 100) }];
    },
  },
  {
    champion: 'Jinx',
    why: 'Q rocket mode replaces every basic attack with RocketDamage. CDragon only tags Q as a toggle, so the adapter cannot tell it is an empowered attack.',
    apply(a) {
      effect(a, 'Q', 'RocketDamage');
      a.champion.abilities.Q.empoweredAttack = 'toggle';
    },
  },
  {
    champion: 'Lux',
    why: 'The passive tooltip in the rcp file is untagged plain text ("bonus magic damage"), so the adapter cannot see the damage type. The formula itself resolves.',
    apply(a) {
      a.champion.abilities.P.hits.push({ id: 'TotalDamage', variants: [{ id: 'base', effects: [{ id: 'TotalDamage', damageType: 'magic', parts: resolveCalc(a.spells.P, 'TotalDamage') }] }] });
    },
  },
];
