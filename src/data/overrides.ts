// Hand-maintained fixes for what CommunityDragon gets wrong or can't express.
// Applied right after the adapter (src/data/build.ts). Each entry says why it exists.
// Entries read numbers from the ability's own data values, so they stay correct across patches,
// and throw if the data no longer looks the way they expect.
import type { AbilityKey } from '../engine/types.ts';
import { AdapterError, effectsFromTooltip, type AdaptedChampion, type DraftEffect, type DraftHit } from './cdragon/adapter.ts';

export interface Override {
  champion: string;
  why: string;
  apply(a: AdaptedChampion): void;
  /** Set by notDamage: these damage-named formulas of the ability are not damage, so the build and COVERAGE.md do not ask for a damage type. */
  notDamage?: { key: AbilityKey; formulas: string[] };
  /** Set by unusedFormulas: why each damage-named formula no hit uses is left out. */
  unused?: { key: AbilityKey; formulas: Record<string, UnusedFormula> };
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
 * Hits that land a fixed number of times per cast, each landing its own damage instance (Graves P bullets, Gangplank R waves). times is a number from the tooltip
 * text, or the name of a data value that must be the same at every rank. The step's "times it lands" still overrides it.
 * Also classifies an unclear hit (a count says how it lands). Throws if the hit is gone, already repeats or has a condition.
 */
export function landings(champion: string, key: AbilityKey, why: string, hits: Record<string, { times: number | string; label: string }>): Override {
  return {
    champion,
    why: `${key}: ${why}`,
    apply(a) {
      const fail = (msg: string) => new AdapterError(`override ${champion} ${key}: ${msg}; revisit src/data/overrides.ts`);
      for (const [id, { times, label }] of Object.entries(hits)) {
        const hit = a.champion.abilities[key].hits.find((x) => x.id === id);
        if (!hit) throw fail(`hit ${id} not found`);
        if (hit.repeat || hit.count || hit.condition) throw fail(`hit ${id} already repeats or has a condition`);
        let n = times;
        if (typeof n === 'string') {
          const v = value(a, key, n);
          if (v.some((x) => x !== v[0])) throw fail(`${n} differs by rank (${v.join('/')})`);
          n = v[0];
        }
        if (!Number.isInteger(n) || n < 0) throw fail(`count for ${id} must be a whole number >= 0, got ${n}`);
        delete hit.unclear;
        hit.count = { default: n, label };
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

/** Why a damage-named formula that no hit uses is left out (see unusedFormulas). */
export type UnusedFormula =
  /** Not damage to the main target in a combo: minion, monster or structure only, other enemies, a tooltip total or copy, a reduction. */
  | { ignore: string }
  /** The crit version of a hit. Ability crits are not modeled yet (autos only), so COVERAGE.md lists it as a hint. */
  | { crit: string }
  /** Damage to the target that no hit models yet (another form, recast, stacks, a missing modifier). The build refuses the champion. */
  | { missing: string };

/**
 * Declares the damage-named formulas of one ability that its hits do not use ("unused formula" in COVERAGE.md).
 * The build refuses undeclared ones and "missing" ones, and an entry whose formula a hit uses now or that is gone.
 */
export function unusedFormulas(champion: string, key: AbilityKey, formulas: Record<string, UnusedFormula>): Override {
  return { champion, why: `${key}: damage formulas no hit uses`, unused: { key, formulas }, apply() {} };
}

const MINION = { ignore: 'minion, monster or structure damage only' };
const TOTAL = { ignore: 'a tooltip total, minimum, maximum or copy of a damage the hits already count' };
const OTHERS = { ignore: 'damage to enemies other than the main target' };
const NOT_IN_TOOLTIP = { ignore: 'not shown in the tooltip' };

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
  // Tristana E, Twitch E and Graves P are under "Landing counts and stacks" below.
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

  // Landing counts and stacks (2026-12-15). From the tooltip wording and formulas; none checked in game.
  landings('Graves', 'P', 'each Attack fires 4 bullets: the first deals SingleBulletDamage, each other one MultiBulletDamage. All 4 hit a target in close range.', {
    MultiBulletDamage: { times: 3, label: 'more bullets hit (4 per Attack)' },
  }),
  separateHits('Gangplank', 'R', "Death's Daughter is a shop upgrade (Parrrley).", { DeathsDaughterDamage: { when: "Death's Daughter upgrade bought" } }),
  landings('Gangplank', 'R', 'every wave can hit the target (TotalDamageTooltip = OneWaveDamage x TotalWavesTooltip).', {
    OneWaveDamage: { times: 'TotalWavesTooltip', label: 'waves hit (without the Fire at Will upgrade)' },
  }),
  separateHits('Gwen', 'Q', 'the final snip comes on every cast.', { FinalSwipeDamage: { always: true } }),
  landings('Gwen', 'Q', 'one snip plus one per stack consumed (max 4); MaxDamage counts 5 small snips.', {
    MiniSwipeDamage: { times: 5, label: 'small snips (1 + 4 stacks)' },
  }),
  separateHits('Gwen', 'R', 'each step is one cast: the first fires 1 needle, the second 3, the third 5. Default: 5 needles (strongest-default rule).', {
    TotalDamage3: { versionOf: 'TotalDamage' },
    TotalDamage5: { versionOf: 'TotalDamage', isDefault: true },
  }),
  {
    champion: 'Tristana',
    why: 'E: the passive splash (PassiveDamage) hits other enemies on a kill, but the adapter made it a version of the bomb\'s max damage. The bomb grows 25% per stack up to ActiveMaxDamage at 4 stacks: versions base (no stacks) and ActiveMaxDamage (default, strongest).',
    apply(a) {
      const max = hitOf(a, 'E', 'ActiveMaxDamage');
      const bomb = hitOf(a, 'E', 'ActiveDamage');
      if (bomb === max || bomb.variants.length !== 1) throw new AdapterError('override Tristana E: the bomb hit changed shape; revisit src/data/overrides.ts');
      remove(a, 'E', 'PassiveDamage');
      delete bomb.unclear;
      bomb.variants.push(...max.variants.filter((v) => v.effects.some((e) => e.id === 'ActiveMaxDamage')).map((v) => ({ ...v, id: 'ActiveMaxDamage' })));
      bomb.defaultVariant = 'ActiveMaxDamage';
      a.champion.abilities.E.hits = a.champion.abilities.E.hits.filter((h) => h !== max);
    },
  },
  {
    champion: 'Twitch',
    why: 'E is one damage instance: BaseDamage plus PhysicalDamagePerStack and MagicDamagePerStack per Deadly Venom stack (max 6). The adapter made each max total its own version and the per-stack parts separate hits. Now: versions base (no stacks) and max (MaxPhysicalDamage + MaxMagicDamage, 6 stacks, default).',
    apply(a) {
      // shortcut: no stack count between 0 and 6; a count of separate landings would give Black Cleaver 6 extra stacks per cast.
      const hit = hitOf(a, 'E', 'BaseDamage');
      const phys = hitOf(a, 'E', 'MaxPhysicalDamage'), magic = hitOf(a, 'E', 'MaxMagicDamage');
      if (phys !== hit || magic !== hit) throw new AdapterError('override Twitch E: the max totals are no longer versions of BaseDamage; revisit src/data/overrides.ts');
      const max = [effect(a, 'E', 'MaxPhysicalDamage'), effect(a, 'E', 'MaxMagicDamage')];
      hit.variants = [hit.variants[0], { id: 'max', effects: max }];
      hit.defaultVariant = 'max';
      remove(a, 'E', 'PhysicalDamagePerStack');
      remove(a, 'E', 'MagicDamagePerStack');
    },
  },
  {
    champion: 'Twitch',
    why: 'P: Deadly Venom stacks up to 6 times; DamagePerSecondMax is the damage per second at 6 stacks. Versions: base (1 stack) and DamagePerSecondMax (default, strongest).',
    apply(a) {
      const hit = hitOf(a, 'P', 'DamagePerSecond');
      if (hit.variants.length !== 1) throw new AdapterError('override Twitch P: the hit changed shape; revisit src/data/overrides.ts');
      const effects = effectsFromTooltip('<trueDamage>@DamagePerSecondMax@</trueDamage>', a.spells.P);
      hit.variants.push({ id: 'DamagePerSecondMax', effects });
      hit.defaultVariant = 'DamagePerSecondMax';
    },
  },

  // 2026-12-15 batch: champions whose only blocker was "several hits". From the tooltip wording; none checked in game.
  // Left out: Bard P (chime count).
  separateHits('Brand', 'P', 'the Blaze detonation needs 3 stacks.', { ExplosionDamage: { when: 'the target reaches 3 Blaze stacks' } }),
  separateHits('Caitlyn', 'P', 'the further Headshot damage needs Yordle Snap Trap on the target.', { 'spell.CaitlynW:HeadshotBonusDamage': { when: 'the target was hit by Yordle Snap Trap' } }),
  separateHits('Fiddlesticks', 'W', '"plus … at the end" of the channel.', { PercentForTooltip: { always: true } }),
  separateHits('Jax', 'R', 'the lantern slam lands on every cast.', { SwingDamageTotal: { always: true } }),
  separateHits('Belveth', 'R', 'the explosion lands on every cast.', { TotalExplosionDamage: { always: true } }),
  separateHits('Pantheon', 'R', 'the spear lands first, then the meteor.', { DamageCalc: { always: true } }),
  separateHits('Poppy', 'R', 'an uncharged swing is the weaker version of the same smash.', { HalfDamage: { versionOf: 'Damage' } }),
  separateHits('TahmKench', 'Q', 'the passive stack\'s extra damage comes with the tongue hit on a champion.', { 'Spell.TahmKenchPassive:TotalDamage': { partOf: 'TotalDamage' } }),
  separateHits('Vex', 'R', 'the recast dash to the marked champion is a second cast.', { RecastDamageCalc: { when: 'Vex recasts to dash to the marked champion' } }),
  separateHits('Viego', 'Q', 'the stab always lands; the passive\'s second attack follows an ability hit.', {
    TotalDamage: { always: true },
    SecondAttackDamage: { when: 'Viego attacks the target after damaging it with an ability' },
  }),
  separateHits('XinZhao', 'W', 'the slash, then the thrust.', { ThrustDamage: { always: true } }),

  // "unused formula" pass (2026-12-14, patch 16.24): every damage-named formula no hit uses, declared from its formula and tooltip.
  // MINION/TOTAL/OTHERS/NOT_IN_TOOLTIP are left out on purpose; crit versions wait for ability crits; "missing" blocks the champion.
  unusedFormulas('Aatrox', 'Q', { QMinionDamage: MINION }),
  unusedFormulas('Aatrox', 'P', { MonsterDamageCap: MINION }),
  unusedFormulas('Akali', 'Q', { MinionDamage: MINION }),
  unusedFormulas('Ambessa', 'Q', { Calc_Damage_1_Min_Ratio: OTHERS, Calc_Damage_2_Min_Ratio: OTHERS, Calc_Damage_Monster_Flat_Bonus: MINION, Calc_Damage_Monster_Percent_Cap: MINION }),
  unusedFormulas('Amumu', 'E', { DamageReduction: { ignore: 'damage Amumu takes less of' } }),
  unusedFormulas('Annie', 'R', { TibbersAADamage: { missing: 'Tibbers\' attacks; needs an attack count' } }),
  unusedFormulas('Aphelios', 'R', {
    InfernumRBonusDamage: { missing: 'bonus damage when Infernum is the main weapon (tooltip include picked at runtime, @f1@)' },
    CritDamageModCalc: { crit: 'crit modifier of the follow-up attacks' },
  }),
  unusedFormulas('Azir', 'W', { SecondaryTargetDamageMod: OTHERS }),
  unusedFormulas('Bard', 'P', { ChimesForSplashDamageUpgrade: { ignore: 'a chime count, not damage' } }),
  unusedFormulas('Caitlyn', 'P', { HeadShotMinionBonusDamage: MINION }),
  unusedFormulas('Camille', 'Q', { DamageConversionPercentage: { missing: 'the empowered recast turns part of the attack into true damage' } }),
  unusedFormulas('Camille', 'W', { MonsterHealthDamageCap: MINION }),
  unusedFormulas('Draven', 'R', { RPassiveTrueDamage: { ignore: 'execute threshold from League of Draven stacks; executes are not modeled' } }),
  unusedFormulas('DrMundo', 'E', { MaxDamageAmpTooltip: { missing: 'damage increase by Mundo\'s own missing health' } }),
  unusedFormulas('Elise', 'Q', { MonsterDamageCapCalc: MINION }),
  unusedFormulas('Ezreal', 'R', { DamageMinionMonster: MINION }),
  unusedFormulas('Fiddlesticks', 'R', { DamageDone: { ignore: 'damage per tick; the hit is the total over the duration' } }),
  unusedFormulas('Fiora', 'P', { RDamageTotal: { ignore: 'Fiora R\'s hit uses it' } }),
  unusedFormulas('Galio', 'Q', { SuperQMonsterMaxDamageTotal: MINION }),
  unusedFormulas('Galio', 'W', { MagicDamageReduction: { ignore: 'damage Galio takes less of' }, PhysicalDamageReduction: { ignore: 'damage Galio takes less of' } }),
  unusedFormulas('Gangplank', 'R', { TotalDamageTooltip: TOTAL }),
  unusedFormulas('Garen', 'E', { CriticalDamage: { crit: 'spins can crit' } }),
  unusedFormulas('Gnar', 'Q', { MegaTotalDamage: { missing: 'Mega Gnar form' } }),
  unusedFormulas('Gnar', 'W', { MegaTotalDamage: { missing: 'Mega Gnar form' } }),
  unusedFormulas('Gnar', 'E', { MegaTotalDamage: { missing: 'Mega Gnar form' } }),
  unusedFormulas('Gragas', 'W', { DamageReduction: { ignore: 'damage Gragas takes less of' } }),
  unusedFormulas('Graves', 'P', { CritDamageMult: { crit: 'shells can crit' } }),
  unusedFormulas('Gwen', 'Q', { MaxDamage: TOTAL }),
  unusedFormulas('Gwen', 'R', { MaxDamage: TOTAL }),
  unusedFormulas('Gwen', 'P', { MonsterDamageCap: MINION, ExecuteDamage: NOT_IN_TOOLTIP }),
  unusedFormulas('Hecarim', 'Q', { MinionDamage: MINION, RampageBonusDamagePerc: { missing: 'damage increase per stack from earlier Q hits; needs a stack count' } }),
  unusedFormulas('Heimerdinger', 'W', { ExtraHitDamage: { ignore: 'reduced damage of further rockets, part of the Max Damage hit' }, ExtraHitDamageMinions: MINION }),
  unusedFormulas('Hwei', 'R', { TotalMaxDamage: TOTAL }),
  unusedFormulas('Illaoi', 'Q', { DamageIncreaseTooltip: TOTAL }),
  unusedFormulas('Jax', 'W', { FinalDamage: { ignore: 'the same TotalDamage behind a buff check' } }),
  unusedFormulas('Jax', 'E', { MonsterDamageCap: MINION }),
  unusedFormulas('Jax', 'R', { FinalDamage: { ignore: 'the same OnHitDamage behind a buff check' } }),
  unusedFormulas('Kled', 'Q', { DismountedQDamage: { missing: 'dismounted Kled\'s Q' } }),
  unusedFormulas('Kennen', 'W', { TotalDamagePassiveCrit: { crit: 'the empowered 5th attack can crit' } }),
  unusedFormulas('KogMaw', 'R', { MidDamageCalc: TOTAL }),
  unusedFormulas('Leblanc', 'Q', { BonusMinionDamage: MINION }),
  unusedFormulas('Lillia', 'P', { MonsterDamageCap: MINION }),
  unusedFormulas('Lucian', 'P', { CritDamage: { crit: 'the second shot can crit' }, MinionCritDamage: MINION }),
  unusedFormulas('MasterYi', 'Q', { SingleCritTotalDamage: { crit: 'strikes can crit' } }),
  unusedFormulas('MissFortune', 'P', { MinionDamage: MINION }),
  unusedFormulas('MonkeyKing', 'Q', { TotalDamage: TOTAL }),
  unusedFormulas('MonkeyKing', 'E', { TotalDamageMonsters: MINION }),
  unusedFormulas('Mordekaiser', 'P', { MaxAuraMonsterDamage: MINION }),
  unusedFormulas('Nautilus', 'P', { BonusDamage: { ignore: 'the bonus part of TotalDamageTooltip' } }),
  unusedFormulas('Nilah', 'Q', { AttackTotalDamageTooltip: { ignore: 'her attack damage (the auto itself)' } }),
  unusedFormulas('Nocturne', 'P', { TotalDamageCrit: { crit: 'the empowered attack can crit' } }),
  unusedFormulas('Nunu', 'R', { MinDamage: TOTAL }),
  unusedFormulas('Ornn', 'W', {
    TotalMinimumDamage: { missing: 'a damage floor per tick, which beats the max-health share against low-health targets' },
    TotalMonsterDamageCap: MINION,
  }),
  unusedFormulas('Pantheon', 'W', { DamageCalc: NOT_IN_TOOLTIP }),
  unusedFormulas('Pantheon', 'E', { EmpoweredDamageCalc: NOT_IN_TOOLTIP }),
  unusedFormulas('Pantheon', 'R', { MinDamage: TOTAL }),
  unusedFormulas('Qiyana', 'Q', { FalloffDamage: OTHERS }),
  unusedFormulas('Qiyana', 'W', { CleaveDamage: NOT_IN_TOOLTIP, TremorDamage: NOT_IN_TOOLTIP }),
  unusedFormulas('Quinn', 'Q', { TotalDamageMonster: MINION }),
  unusedFormulas('Rammus', 'W', { RecastDamageTooltip: NOT_IN_TOOLTIP }),
  unusedFormulas('Rammus', 'R', { PulseDamageCalc: { ignore: 'aftershocks; the tooltip says they only slow' }, TooltipMaxDamageCalc: TOTAL }),
  unusedFormulas('RekSai', 'Q', { BurrowDamageTooltip: { missing: 'burrowed Rek\'Sai\'s Q' } }),
  unusedFormulas('Rell', 'W', { FlipDamage: { missing: 'Mount Up, the other W form' } }),
  unusedFormulas('Rell', 'E', { PercentHealthDamageCap: NOT_IN_TOOLTIP }),
  unusedFormulas('Rengar', 'Q', { QBonusDamage: { ignore: 'the bonus part of QTotalDamage' } }),
  unusedFormulas('Rengar', 'W', { BonusMonsterDamage: MINION }),
  unusedFormulas('Rumble', 'Q', { MinionDamage: MINION }),
  unusedFormulas('Rumble', 'R', { TotalDamage: TOTAL }),
  unusedFormulas('Samira', 'Q', { CriticalDamageCalc: { crit: 'Q can crit' } }),
  unusedFormulas('Samira', 'R', { CriticalDamageCalc: { crit: 'shots can crit' } }),
  unusedFormulas('Senna', 'P', { CriticalDamage: { crit: 'her crit damage, shown in the passive' } }),
  unusedFormulas('Seraphine', 'Q', { TotalEmpoweredDamage: { missing: 'damage increase by the target\'s missing health' } }),
  unusedFormulas('Shaco', 'Q', { QCritDamageMod: { crit: 'the backstab attack can crit' } }),
  unusedFormulas('Shaco', 'P', { MonsterDamageTooltip: MINION }),
  unusedFormulas('Shen', 'Q', { TowerDamageCalc: MINION }),
  unusedFormulas('Shyvana', 'E', { Calc_Max_Health_Dragon_Damage: { missing: 'dragon-form pulse health share; the tooltip wording heuristic leaves it out of the hits' } }),
  unusedFormulas('Singed', 'Q', { ApproximateTotalDamageTooltip: TOTAL }),
  unusedFormulas('Sivir', 'Q', { PreCritDamage: { ignore: 'TotalDamage before its crit factor' } }),
  unusedFormulas('Sivir', 'W', { FirstTargetDamage: { ignore: 'her attack damage (the auto itself)' }, TotalMaxDamage: TOTAL }),
  unusedFormulas('Skarner', 'P', { DamageMonsterCap: MINION }),
  unusedFormulas('Swain', 'W', { MinionDamage: MINION }),
  unusedFormulas('Syndra', 'W', { PassiveBonusDamage: { missing: 'Splinters of Wrath true damage (a share of ThrowDamage); the hit reads the tooltip-only percent as damage' } }),
  unusedFormulas('Syndra', 'R', { MinDamageCalc: TOTAL }),
  unusedFormulas('Taliyah', 'Q', { MaxDamageTooltip: TOTAL, TotalBonusFlatMonsterDamage: MINION }),
  unusedFormulas('Taliyah', 'E', { MaxDetonationDamageTooltip: TOTAL }),
  unusedFormulas('TwistedFate', 'W', { ttBlueDamage: TOTAL, ttRedDamage: TOTAL, ttGoldDamage: TOTAL }),
  unusedFormulas('Twitch', 'P', { DamageMaxTotal: TOTAL, DamagePerSecondMax: { ignore: 'the 6-stack version; the Twitch P override above adds it (this check runs before overrides)' } }),
  unusedFormulas('Vi', 'R', { SecondaryTargetDamage: OTHERS }),
  unusedFormulas('Viego', 'Q', { HealthCritDamage: { crit: 'the on-hit can crit' } }),
  unusedFormulas('Volibear', 'E', { CalculatedDamage: TOTAL, MonsterDamageCap: MINION }),
  unusedFormulas('Xayah', 'E', { MinionDamage: MINION }),
  unusedFormulas('Yasuo', 'Q', { TotalDamageCrit: { crit: 'Q can crit' } }),
  unusedFormulas('Yone', 'Q', { TotalDamageCrit: { crit: 'Q can crit' } }),
  unusedFormulas('Yone', 'W', {
    WDamage: { missing: 'the real W damage (base + AD); the tooltip halves the data value BaseDamage, which loses the AD part' },
    MinimumDamageMinions: MINION, MonsterDamageCap: MINION,
  }),
  unusedFormulas('Yone', 'P', { CurrentCritDamage: { crit: 'his crit damage, shown in the passive' } }),
  unusedFormulas('Yorick', 'E', { Calc_MinimumDamage: MINION, Calc_MonsterCapDamage: MINION }),
  unusedFormulas('Yunara', 'W', { Calc_Minion_Damage_Mod: MINION }),
  unusedFormulas('Yuumi', 'R', { TotalSingleTargetDamage: { missing: 'all waves on one target; the hit counts one wave, needs a wave count' } }),
  unusedFormulas('Zac', 'Q', { MaxDamageTooltip: { missing: 'the empowered next attack deals TotalDamage again' } }),
  unusedFormulas('Zac', 'R', { MaxDamageTooltip: TOTAL }),
  unusedFormulas('Zed', 'P', { TotalDamage: { ignore: 'MaxHPDamage times max health, the hit itself' }, FinalDamage: { ignore: 'MaxHPDamage times max health behind a buff check' } }),
  unusedFormulas('Zeri', 'Q', { MinDamage: TOTAL, CurrentCritDamage: { crit: 'her crit damage, shown in the tooltip' }, PassiveMaxDamage: { ignore: 'her passive\'s damage, shown in the passive tooltip' } }),
  unusedFormulas('Zeri', 'R', { TotalBonusDamage: NOT_IN_TOOLTIP }),
  unusedFormulas('Ziggs', 'E', { ReducedDamage: TOTAL }),
  unusedFormulas('Ziggs', 'P', { StructureDamage: MINION }),
];
