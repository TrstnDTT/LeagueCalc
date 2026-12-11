// Hand-maintained fixes for what CommunityDragon gets wrong or can't express.
// Applied right after the adapter (src/data/build.ts). Each entry says why it exists.
// Entries read numbers from the ability's own data values, so they stay correct across patches,
// and throw if the data no longer looks the way they expect.
import type { AbilityKey } from '../engine/types.ts';
import { AdapterError, resolveCalc, type AdaptedChampion, type DraftEffect } from './cdragon/adapter.ts';

export interface Override {
  champion: string;
  why: string;
  apply(a: AdaptedChampion): void;
}

function effect(a: AdaptedChampion, key: AbilityKey, id: string): DraftEffect {
  const e = a.champion.abilities[key].effects.find((x) => x.id === id);
  if (!e) throw new AdapterError(`override ${a.champion.id} ${key}: effect ${id} not found; the tooltip changed, revisit src/data/overrides.ts`);
  return e;
}

function remove(a: AdaptedChampion, key: AbilityKey, id: string) {
  const ab = a.champion.abilities[key];
  effect(a, key, id);
  ab.effects = ab.effects.filter((x) => x.id !== id);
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
    why: 'E tooltip tags "@NearestEnemyBonus*100@% increased damage" as damage. It is a multiplier, applied by the Garen handler (src/engine/handlers/champions.ts) together with spin count and armor shred.',
    apply(a) {
      value(a, 'E', 'NearestEnemyBonus');
      remove(a, 'E', 'NearestEnemyBonus');
    },
  },
  {
    champion: 'Jinx',
    why: 'R: the floor and the max are the same formula scaled by travel time, not two hits, so keep only DamageMax with a ramp. The missing-health part is shown as "@PercentDamage@%" (25 = 25%) and has no formula.',
    apply(a) {
      const floor = effect(a, 'R', 'DamageFloor').parts;
      const max = effect(a, 'R', 'DamageMax');
      // The ramp model assumes floor = max * constant for every part and rank.
      const ratios = floor.flatMap((p, i) => {
        const m = max.parts[i];
        if (!m || m.kind !== p.kind) throw new AdapterError('override Jinx R: DamageFloor and DamageMax no longer have the same shape');
        return p.values.map((v, r) => v / m.values[r]);
      });
      if (!ratios.length || ratios.some((r) => Math.abs(r - ratios[0]) > 1e-6)) throw new AdapterError(`override Jinx R: floor is no longer a fixed fraction of max (${ratios.join(', ')})`);
      remove(a, 'R', 'DamageFloor');
      max.ramp = { param: 'rocketTravel', minFraction: Math.round(ratios[0] * 1e6) / 1e6 };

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
      a.champion.abilities.P.effects.push({ id: 'TotalDamage', damageType: 'magic', parts: resolveCalc(a.spells.P, 'TotalDamage') });
    },
  },
];
