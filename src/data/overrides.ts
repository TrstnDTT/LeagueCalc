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

/** How a separate hit lands when its tooltip wording does not say (see separateHits). */
export type HowItLands =
  /** Also hits the main target on every cast (Malzahar R zone around his target). */
  | { always: true }
  /** Lands only if this holds; default assumed met unless default is false (Swain R Demonflare). */
  | { when: string; default?: boolean }
  /** An alternative version of another hit, not extra damage (Ambessa W braced). isDefault: the combo uses it unless the step says otherwise. */
  | { versionOf: string; isDefault?: boolean }
  /** Never hits the main target: splash on others, ally damage, monster-only. The reason is required. */
  | { ignore: string };

/**
 * Override for the separate hits the adapter could not classify in one ability ("several hits" in COVERAGE.md).
 * One entry per unclear hit id. Throws if a hit is missing or is no longer unclear, so a reworded tooltip
 * cannot leave a stale entry behind.
 */
export function separateHits(champion: string, key: AbilityKey, why: string, how: Record<string, HowItLands>): Override {
  return {
    champion,
    why: `${key}: ${why}`,
    apply(a) {
      const ab = a.champion.abilities[key];
      const fail = (msg: string) => new AdapterError(`override ${champion} ${key}: ${msg}; revisit src/data/overrides.ts`);
      for (const [id, h] of Object.entries(how)) {
        const hit = ab.hits.find((x) => x.id === id);
        if (!hit) throw fail(`hit ${id} not found (hits: ${ab.hits.map((x) => x.id).join(', ')})`);
        if (!hit.unclear) throw fail(`hit ${id} is no longer unclear, the adapter classifies it now; remove this entry`);
        delete hit.unclear;
        if ('when' in h) hit.condition = { label: h.when, default: h.default ?? true };
        else if ('ignore' in h) ab.hits = ab.hits.filter((x) => x !== hit);
        else if ('versionOf' in h) {
          const target = ab.hits.find((x) => x.id === h.versionOf);
          if (!target || target === hit || target.unclear) throw fail(`versionOf ${h.versionOf} must be another, already classified hit`);
          if (target.range && h.isDefault) throw fail(`${h.versionOf} has a range, so a merged version cannot be its default`);
          if (hit.range || hit.repeat || hit.condition) throw fail(`hit ${id} has its own range, repeat or condition, which a merged version would lose`);
          const rename = (v: string) => (hit.variants.length === 1 ? hit.id : `${hit.id}.${v}`);
          const merged = hit.variants.map((v) => ({ ...v, id: rename(v.id) }));
          const clash = merged.find((v) => target.variants.some((t) => t.id === v.id));
          if (clash) throw fail(`${h.versionOf} already has a version ${clash.id}`);
          target.variants.push(...merged);
          if (h.isDefault) target.defaultVariant = rename(hit.defaultVariant ?? hit.variants[0].id);
          ab.hits = ab.hits.filter((x) => x !== hit);
        }
      }
    },
  };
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

  // Separate hits the tooltip wording does not classify. Unverified in game unless noted.
  separateHits('Malphite', 'W', 'the aftershock hits enemies in a cone behind the target, not the target (unverified).', {
    ThunderclapSplash: { ignore: 'splash on other enemies' },
  }),
  separateHits('Malzahar', 'R', 'the zone is created around his target, so it always hits it.', {
    ZoneDamageTooltip: { always: true },
  }),
  separateHits('Anivia', 'Q', 'the ice detonates at the end of its range or on recast; the target is in the blast only if it is still near.', {
    TotalExplosionDamage: { when: 'the ice detonates on the target' },
  }),
  separateHits('Swain', 'R', 'Demonflare is a later recast while transformed, not part of the first cast.', {
    DemonflareDamageTotal: { when: 'Swain casts Demonflare' },
  }),
  separateHits('Ivern', 'W', 'allies get the empowered attacks; their damage is not Ivern\'s.', {
    TotalAllyDamage: { ignore: 'ally damage' },
  }),
  separateHits('Ambessa', 'W', '"increases to" High if she braced against an enemy champion: the same slam, stronger.', {
    Calc_Damage_High: { versionOf: 'Calc_Damage_Low', isDefault: true },
  }),
];
