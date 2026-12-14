// Hand-maintained fixes for what CommunityDragon gets wrong or can't express.
// Applied right after the adapter (src/data/build.ts). Each entry says why it exists.
// Entries read numbers from the ability's own data values, so they stay correct across patches,
// and throw if the data no longer looks the way they expect.
import type { AbilityKey } from '../engine/types.ts';
import { AdapterError, type AdaptedChampion, type DraftEffect, type DraftHit } from './cdragon/adapter.ts';

export interface Override {
  champion: string;
  why: string;
  apply(a: AdaptedChampion): void;
  /** Set by notDamage: these damage-named formulas of the ability are not damage, so the build and COVERAGE.md do not ask for a damage type. */
  notDamage?: { key: AbilityKey; formulas: string[] };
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
  /** The same damage instance as another hit (Tahm Kench R "@Base@ (+@Pct@ of their Max Health)"): its effects join every version of that hit. */
  | { partOf: string }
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
        else if ('partOf' in h) {
          const target = ab.hits.find((x) => x.id === h.partOf);
          if (!target || target === hit || target.unclear) throw fail(`partOf ${h.partOf} must be another, already classified hit`);
          if (target.repeat || target.condition) throw fail(`${h.partOf} repeats or has a condition, which ${id} would take on`);
          if (hit.variants.length !== 1 || hit.range || hit.repeat || hit.condition) throw fail(`hit ${id} has versions, a range, repeat or condition, which joining ${h.partOf} would lose`);
          for (const v of target.variants) v.effects.push(...hit.variants[0].effects);
          ab.hits = ab.hits.filter((x) => x !== hit);
        } else if ('versionOf' in h) {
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

/**
 * Formulas named like damage that deal no damage to the target from this ability ("no damage type" in COVERAGE.md):
 * a stat or a damage reduction, or a value another ability's tooltip uses. The reason is required.
 * Throws if a formula is gone or the ability now has damage hits, so a changed tooltip cannot hide damage.
 */
export function notDamage(champion: string, key: AbilityKey, why: string, formulas: string[]): Override {
  return {
    champion,
    why: `${key}: ${why}`,
    notDamage: { key, formulas },
    apply(a) {
      const ctx = a.spells[key];
      const fail = (msg: string) => new AdapterError(`override ${champion} ${key}: ${msg}; revisit src/data/overrides.ts`);
      for (const f of formulas) if (!(f in ctx.calcs) && !ctx.values[f]) throw fail(`formula ${f} not found`);
      if (a.champion.abilities[key].hits.length) throw fail('the ability has damage hits now; remove this entry');
    },
  };
}

export const OVERRIDES: Override[] = [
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
    why: 'R: guard only. The floor-to-max travel range and the missing-health share come from the adapter; if the tooltip stops saying "travel", the range would silently become a max-version choice.',
    apply(a) {
      const r = hitOf(a, 'R', 'DamageFloor');
      if (!r.range || !('input' in r.range.param) || r.range.param.input !== 'travel') throw new AdapterError('override Jinx R: the adapter no longer finds the travel range; revisit src/data/overrides.ts');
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
  // Formulas named like damage that are not damage from this ability (2026-12-14).
  notDamage('Fizz', 'P', 'a reduction of the damage Fizz takes.', ['DamageReductionCalc', 'MonsterDamageReductionCalc']),
  notDamage('Pyke', 'P', 'the cap on stored damage Pyke regenerates as health.', ['DamageStorageMax']),
  notDamage('Rammus', 'P', 'Attack Damage Rammus gains from his resistances (a stat, not modeled).', ['TotalDamage']),
  notDamage('Aphelios', 'P', 'Attack Damage from his rank-ups (a stat, not modeled).', ['AttackDamage', 'AttackDamageMax']),
  notDamage('Elise', 'R', 'spider-form attack damage, which her passive tooltip shows.', ['PassiveTotalDamage']),
  notDamage('Yunara', 'R', 'the upgraded W laser damage, which her W tooltip shows.', ['Calc_RW_Damage']),

  // Patch 16.24 batch: the champions whose only blockers were "several hits". From the tooltip wording; none checked in game.
  // Left out: Tristana E (max damage grouped with the on-kill splash) and Twitch E (per-stack hits, max grouped with the base) need a stack handler;
  // Graves P needs a bullet count (repeat is per second only).
  {
    champion: 'Sona',
    why: 'Q: Melody gives allied champions the on-hit damage ("granting allied champions an additional …"); the adapter reads "additional" as a condition, met by default. Ally damage is not Sona\'s (like Ivern W).',
    apply(a) {
      remove(a, 'Q', 'TotalOnHitDamage');
    },
  },
  {
    champion: 'Shaco',
    why: 'W: "Jack in the Box\'s attacks deal an additional … damage to monsters" is monster-only; the adapter reads "additional" as a condition, met by default.',
    apply(a) {
      remove(a, 'W', 'MonsterBonusDamage');
    },
  },
  separateHits('Akali', 'E', 'the recast dash to the marked target is a second cast.', {
    E2DamageCalc: { when: 'Akali recasts to dash to the target' },
  }),
  separateHits('Caitlyn', 'Q', 'the first target hit takes the full damage; the wider shot hits enemies behind it.', {
    SecondaryDamage: { ignore: 'reduced damage to enemies after the first' },
  }),
  separateHits('Ekko', 'Q', 'the device is recalled through the field, so it passes the target again.', {
    RecallDamage: { when: 'the returning device hits the target' },
  }),
  separateHits('Lulu', 'Q', 'Lulu and Pix each fire a bolt; the second bolt to hit an enemy deals the reduced damage.', {
    BonusMissileDamage: { when: "Pix's bolt also hits the target" },
  }),
  separateHits('Nautilus', 'R', 'the shockwave chases the target; enemies on its path take the secondary damage.', {
    SecondaryTargetDamage: { ignore: 'other enemies on the path' },
  }),
  separateHits('Nilah', 'R', 'the whirl always ends with the burst.', {
    DamageCalc: { always: true },
  }),
  separateHits('Renata', 'P', 'an ally consumes the mark.', {
    PercentAmpCalc: { when: 'an ally consumes the mark', default: false },
  }),
  separateHits('Sona', 'Q', 'Staccato is the bonus of her next Power Chord, which is a later attack.', {
    TotalStaccatoDamage: { when: 'her next Power Chord follows Hymn of Valor', default: false },
  }),
  separateHits('TahmKench', 'R', '"@BaseDamage@ (+@PercentHPDamage@ of their Max Health)" is one damage instance.', {
    PercentHPDamage: { partOf: 'BaseDamage' },
  }),
  separateHits('Taliyah', 'E', 'the stones detonate when the target dashes or is knocked through them (her W combo).', {
    DetonationDamage: { when: 'the target is knocked or dashes through the stones' },
  }),
  separateHits('Talon', 'W', 'the blades return to Talon and can hit the target again.', {
    TotalReturnDamage: { when: 'the returning blades hit the target' },
  }),
  separateHits('TwistedFate', 'W', 'he locks in one of three cards; Gold is the usual pick in a combo.', {
    RedDamage: { versionOf: 'BlueDamage' },
    GoldDamage: { versionOf: 'BlueDamage', isDefault: true },
  }),
  separateHits('Velkoz', 'W', 'the rift erupts along the same line.', {
    SecondaryDamage: { always: true },
  }),
  separateHits('Zac', 'R', 'later bounces deal less; how many hit the target depends on movement.', {
    // shortcut: at most one later bounce; a count would need a repeat that is not per second.
    DamagePerSubsequentBounce: { when: 'a later bounce hits the target', default: false },
  }),
  separateHits('Zeri', 'R', 'the empowered Burst Fire chains to nearby enemies, not the target.', {
    ChainPhysicalDamage: { ignore: 'chains to other enemies' },
  }),
  separateHits('Ziggs', 'R', 'center or edge of the blast.', {
    BlastDamage: { versionOf: 'EmpoweredDamage' },
  }),
  separateHits('Zoe', 'E', 'waking the sleeping target doubles that hit, capped at this true damage.', {
    // shortcut: counts the cap; the real bonus is the waking hit's damage, up to the cap.
    BreakDamageTooltip: { when: 'damage wakes the sleeping target', default: false },
  }),
  separateHits('Darius', 'Q', 'the edge or the handle hits the target.', {
    HandleDamage: { versionOf: 'BladeDamage' },
  }),
  separateHits('Darius', 'R', 'the maximum is the damage at 5 Hemorrhage stacks.', {
    MaximumDamage: { versionOf: 'Damage' },
  }),
  separateHits('Leblanc', 'Q', 'damaging the marked target with an ability detonates the mark.', {
    MarkDamage: { when: 'an ability detonates the mark' },
  }),
  separateHits('Leblanc', 'R', 'R mimics one ability: Q, W or E, each a version; the mark and the root are later hits of the mimicked Q or E.', {
    RWDamage: { versionOf: 'RQ1Damage' },
    RE1Damage: { versionOf: 'RQ1Damage' },
    RQ2Damage: { when: 'the mimicked Sigil is detonated', default: false },
    RE2Damage: { when: 'the mimicked chains root the target', default: false },
  }),
  separateHits('Lucian', 'R', 'the total is every shot hitting the target.', {
    TotalDamage: { versionOf: 'DamagePerBullet', isDefault: true },
  }),
  separateHits('Lucian', 'P', 'the higher damage is against minions only.', {
    MinionDamage: { ignore: 'minions only' },
  }),
  separateHits('MissFortune', 'E', 'the total is the per-second damage over the duration, which the repeat already counts.', {
    TotalDamage: { ignore: 'total of the per-second hits' },
  }),
  separateHits('MissFortune', 'R', 'the total is every wave hitting the target.', {
    TotalPhysicalDamage: { versionOf: 'PhysicalDamagePerWave', isDefault: true },
  }),
  separateHits('Pantheon', 'Q', 'tap or hold: two ways to cast the same spear.', {
    HoldDamageCalc: { versionOf: 'TapDamageCalc' },
  }),
  separateHits('Pantheon', 'E', 'the shield slam ends the channel.', {
    ShieldDamageCalc: { always: true },
  }),
  separateHits('Sejuani', 'W', 'two swings, both in front of her.', {
    SecondHitDamageTooltip: { always: true },
  }),
  separateHits('Sejuani', 'R', 'the ice storm needs the bola to travel at least 25% of its range.', {
    TotalDamageTooltip: { when: 'the bola travels at least 25% of its range' },
  }),
  separateHits('Shaco', 'W', 'the box fires at all nearby enemies, or harder at a single one (the 1v1 case).', {
    STDamage: { versionOf: 'AoEDamage', isDefault: true },
  }),
  separateHits('Shaco', 'R', 'the clone dies and three mini boxes fire, at the target alone in a 1v1.', {
    AoEDamage: { when: 'the mini boxes fire at the target' },
    STDamage: { versionOf: 'AoEDamage', isDefault: true },
  }),
  separateHits('Sylas', 'Q', 'the chains explode where they cross.', {
    ExplosionDamage: { when: 'the target is where the chains cross' },
  }),
  separateHits('Sylas', 'P', 'the AoE damage hits other enemies around the main target.', {
    PassiveAoEDamage: { ignore: 'other enemies around the target' },
  }),
  separateHits('Viktor', 'Q', 'his next attack within 4 seconds is empowered.', {
    AttackTotalDMG: { when: 'Viktor attacks within 4 seconds' },
  }),
  separateHits('Viktor', 'E', 'the aftershock comes only once Hextech Ray is upgraded.', {
    AftershockDamage: { when: 'Hextech Ray is upgraded', default: false },
  }),
  separateHits('Graves', 'Q', 'the round detonates and hits along its path again.', {
    TotalDetonationDamage: { always: true },
  }),
  separateHits('Graves', 'R', 'the explosion hits enemies in a cone behind the first enemy hit, not the first enemy.', {
    FalloffDamage: { ignore: 'cone behind the first enemy' },
  }),
];
