import { describe, expect, it } from 'vitest';
import { CHAMPION_HANDLERS } from '../engine/handlers/champions.ts';
import { effectValue } from '../engine/formula.ts';
import { statsAt, type ChampionStats } from '../engine/stats.ts';
import type { AbilityKey, Champion, Item, Part } from '../engine/types.ts';
import { annieFixtureOverrides, rawChampion, rawItems } from './__fixtures__/load.ts';
import { AdapterError, adaptChampion, adaptItems, effectsFromTooltip, expandIncludes, hitsFromTooltip, resolveCalc, spellContext, stringsFor, type SpellContext } from './cdragon/adapter.ts';
import { buildChampion, unusedFormulas } from './build.ts';
import { STAT_CODES } from './cdragon/statCodes.ts';
import { OVERRIDES, notDamage, separateHits, unusedFormulas as declareUnused } from './overrides.ts';

const { cdragon, ddragon } = rawItems();
const items = adaptItems(cdragon, ddragon);
const item = (name: string): Item => {
  const i = items.find((x) => x.name === name);
  if (!i) throw new Error(`fixture item ${name} missing`);
  return i;
};
const champs: Record<string, Champion> = Object.fromEntries(['Garen', 'Lux', 'Jinx'].map((id) => [id, buildChampion(rawChampion(id))]));

type Ranks = Record<'Q' | 'W' | 'E' | 'R', number>;
interface Setup { level: number; ranks: Ranks; items: string[] }

/** The number the in-game tooltip shows for one effect. */
function tooltip(c: Champion, s: Setup, key: AbilityKey, id: string) {
  const effect = c.abilities[key].hits.flatMap((h) => h.variants.flatMap((v) => v.effects)).find((e) => e.id === id);
  if (!effect) throw new Error(`${c.id} ${key} has no effect ${id}`);
  return effectValue(effect, {
    rank: key === 'P' ? 1 : s.ranks[key],
    level: s.level,
    stats: statsAt(c, s.level, s.items.map(item)),
  });
}

// Practice-tool snapshots. Expected values are hand-computed from patch 16.24 data and
// must be confirmed in game (see PRACTICE_TOOL.md). Fix the number here if the game disagrees.
const EARLY: Setup = { level: 6, ranks: { Q: 3, W: 1, E: 1, R: 1 }, items: [] };
const LATE = (...names: string[]): Setup => ({ level: 18, ranks: { Q: 5, W: 5, E: 5, R: 3 }, items: names });

const CASES: [champion: string, setup: Setup, key: AbilityKey, effect: string, expected: number, pins?: string][] = [
  ['Garen', EARLY, 'Q', 'TotalDamage', 220.16],
  ['Garen', EARLY, 'E', 'TotalDamage', 38.71],
  ['Garen', EARLY, 'R', 'BaseDamage', 125],
  ['Garen', LATE('B. F. Sword', 'Ruby Crystal'), 'Q', 'TotalDamage', 428.25, 'stat code 2 (total AD)'],
  ['Garen', LATE('B. F. Sword', 'Ruby Crystal'), 'E', 'TotalDamage', 112.46],
  ['Garen', LATE('B. F. Sword', 'Ruby Crystal'), 'R', 'BaseDamage', 275],

  ['Lux', EARLY, 'P', 'TotalDamage', 70],
  ['Lux', EARLY, 'Q', 'TotalDamageTT', 160],
  ['Lux', EARLY, 'E', 'TotalDamageTT', 65],
  ['Lux', EARLY, 'R', 'TotalDamage', 300],
  ['Lux', LATE('Needlessly Large Rod', 'Needlessly Large Rod'), 'P', 'TotalDamage', 235.5],
  ['Lux', LATE('Needlessly Large Rod', 'Needlessly Large Rod'), 'Q', 'TotalDamageTT', 337.5, 'stat code 0 (AP)'],
  ['Lux', LATE('Needlessly Large Rod', 'Needlessly Large Rod'), 'E', 'TotalDamageTT', 369],
  ['Lux', LATE('Needlessly Large Rod', 'Needlessly Large Rod'), 'R', 'TotalDamage', 656],

  ['Jinx', EARLY, 'Q', 'RocketDamage', 77.94],
  ['Jinx', EARLY, 'W', 'TotalDamage', 109.19],
  ['Jinx', EARLY, 'E', 'TotalDamage', 90],
  ['Jinx', EARLY, 'R', 'DamageMax', 200],
  ['Jinx', LATE('B. F. Sword', 'Pickaxe'), 'Q', 'RocketDamage', 192.5],
  ['Jinx', LATE('B. F. Sword', 'Pickaxe'), 'W', 'TotalDamage', 455],
  ['Jinx', LATE('B. F. Sword', 'Pickaxe'), 'E', 'TotalDamage', 290],
  ['Jinx', LATE('B. F. Sword', 'Pickaxe'), 'R', 'DamageMax', 578, 'stat code 2 with bonus scope'],
];

describe('tooltip values (confirm in practice tool)', () => {
  it.each(CASES)('%s %#: %s %s', (id, setup, key, effect, expected) => {
    expect(tooltip(champs[id], setup, key, effect)).toBeCloseTo(expected, 1);
  });

  it('Garen W shield at 18 with Ruby Crystal (stat code 12, bonus health)', () => {
    const g = adaptChampion(rawChampion('Garen'));
    const stats = statsAt(g.champion, 18, [item('B. F. Sword'), item('Ruby Crystal')]);
    const shield = effectValue({ id: 'TotalShield', damageType: 'true', parts: resolveCalc(g.spells.W, 'TotalShield') }, { rank: 5, level: 18, stats });
    expect(shield).toBeCloseTo(172, 1); // 145 + 18% of 150 bonus HP
  });

  it('Malphite E at level 1 with Cloth Armor (stat code 1, armor)', () => {
    const m = adaptChampion(rawChampion('Malphite'));
    const stats = statsAt(m.champion, 1, [item('Cloth Armor')]);
    const v = effectValue({ id: 'EDamageCalc', damageType: 'magic', parts: resolveCalc(m.spells.E, 'EDamageCalc') }, { rank: 1, level: 1, stats });
    expect(v).toBeCloseTo(82, 1); // 60 + 40% of (40 + 15) armor
  });

  it('Galio passive at level 1 with Null-Magic Mantle (stat code 6, bonus MR)', () => {
    // Galio's W can't be adapted yet, so resolve the passive directly from the bin.
    const raw = rawChampion('Galio');
    const root = Object.values(raw.bin).find((v) => (v as { __type?: string }).__type === 'CharacterRecord') as { mCharacterPassiveSpell: string };
    const ctx = spellContext(raw.bin, root.mCharacterPassiveSpell, 1, 'Galio P');
    const galio = { ...champs.Garen, hp: { base: 600, perLevel: 0 }, ad: { base: 59, perLevel: 0 }, mr: { base: 32, perLevel: 0 } };
    const stats = statsAt(galio, 1, [item('Null-Magic Mantle')]);
    const v = effectValue({ id: 'TotalDamage', damageType: 'magic', parts: resolveCalc(ctx, 'TotalDamage') }, { rank: 1, level: 1, stats });
    expect(v).toBeCloseTo(86, 1); // 15 + 100% AD (59) + 60% of 20 bonus MR
  });

  it('Garen E spins: 7 at level 6, 9 at level 18 (level attack speed counts as bonus)', () => {
    const g = champs.Garen;
    const spins = (s: Setup) => CHAMPION_HANDLERS.Garen.repeat!.E!.count({ ability: g.abilities.E, rank: s.ranks.E, stats: statsAt(g, s.level, s.items.map(item)) });
    expect(spins(EARLY)).toBe(7);
    expect(spins(LATE())).toBe(9); // 62% bonus AS from levels
    expect(spins({ ...LATE(), items: ['Dagger', 'Dagger', 'Dagger', 'Dagger'] })).toBe(11); // 62% + 40% = 102% bonus AS -> 4 extra spins
  });
});

describe('model shape', () => {
  it('Garen Q is an empowered next attack, Jinx Q replaces every attack', () => {
    expect(champs.Garen.abilities.Q.empoweredAttack).toBe('next');
    expect(champs.Jinx.abilities.Q.empoweredAttack).toBe('toggle');
    expect(champs.Lux.abilities.Q.empoweredAttack).toBeUndefined();
  });

  const ids = (c: Champion, key: AbilityKey) => c.abilities[key].hits.map((h) => h.variants.map((v) => `${v.id}: ${v.effects.map((e) => e.id).join(' + ')}`));

  it('damage types come from tooltip tags', () => {
    const types = (c: Champion, key: AbilityKey) => c.abilities[key].hits.flatMap((h) => h.variants.flatMap((v) => v.effects.map((e) => e.damageType)));
    expect(types(champs.Garen, 'R')).toEqual(['true', 'true']);
    expect(types(champs.Lux, 'P')).toEqual(['magic']);
    expect(types(champs.Jinx, 'E')).toEqual(['magic']);
    expect(types(champs.Jinx, 'W')).toEqual(['physical']);
    expect(champs.Lux.abilities.W.hits).toEqual([]); // shield, not damage
  });

  it('Garen R: base true damage + 25/30/35% missing health, one hit', () => {
    expect(ids(champs.Garen, 'R')).toEqual([['base: BaseDamage + ExecuteDamage']]);
    const [base, exec] = champs.Garen.abilities.R.hits[0].variants[0].effects;
    expect(base.parts).toEqual([{ kind: 'rank', values: [125, 200, 275] }]);
    expect(exec.parts[0]).toMatchObject({ kind: 'targetHealth', of: 'missing' });
    const stats = statsAt(champs.Garen, 6);
    expect(effectValue(exec, { rank: 1, level: 6, stats, target: { maxHp: 2000, currentHp: 800 } })).toBeCloseTo(300, 1);
  });

  it('Jinx R: one hit with a travel range from floor to max; the missing-health part is in both versions', () => {
    const r = champs.Jinx.abilities.R.hits;
    expect(ids(champs.Jinx, 'R')).toEqual([['min: DamageFloor + PercentDamage', 'max: DamageMax + PercentDamage']]);
    expect(r[0].range).toEqual({ from: 'min', to: 'max', param: { input: 'travel' } });
    const stats = statsAt(champs.Jinx, 18, [item('B. F. Sword'), item('Pickaxe')]);
    const [floor, pct] = r[0].variants[0].effects;
    // R3 floor: 50 + 0.12 * 65 bonus AD (B. F. Sword 40 + Pickaxe 25) = 57.8
    expect(effectValue(floor, { rank: 3, level: 18, stats })).toBeCloseTo(57.8, 1);
    expect(effectValue(pct, { rank: 3, level: 18, stats, target: { maxHp: 3000, currentHp: 1000 } })).toBeCloseTo(700, 1); // 35% of 2000 missing
  });

  it('Garen E nearest-enemy bonus moved to the handler', () => {
    const g = champs.Garen;
    expect(ids(g, 'E')).toEqual([['base: TotalDamage']]);
    const m = CHAMPION_HANDLERS.Garen.damageMultiplier!.E!({ ability: g.abilities.E, rank: 1, stats: statsAt(g, 1) });
    expect(m).toBeGreaterThan(1);
  });
});

describe('hits from tooltip structure', () => {
  const built = (id: string) => buildChampion(rawChampion(id), id === 'Annie' ? annieFixtureOverrides() : OVERRIDES);

  it('Veigar R: min/max versions on a missing-health range, maxed below 33% health', () => {
    const r = built('Veigar').abilities.R.hits;
    expect(r.map((h) => h.variants.map((v) => v.id))).toEqual([['min', 'max']]);
    expect(r[0].range).toEqual({ from: 'min', to: 'max', param: { target: 'missingHealth', fullAt: 0.67 } });
  });

  it('Vi Q: charge range', () => {
    expect(built('Vi').abilities.Q.hits[0].range).toEqual({ from: 'min', to: 'max', param: { input: 'charge' } });
  });

  it('Annie R: burst, then Tibbers damage per second for TibbersLifetime seconds (no tick rate in the data)', () => {
    const r = built('Annie').abilities.R.hits;
    expect(r.map((h) => h.id)).toEqual(['InitialBurstDamage', 'TibbersAuraDamage']);
    expect(r[0].repeat).toBeUndefined();
    expect(r[1].repeat).toEqual({ ticksPerSecond: 1, tickRateFromData: false, durationValue: 'TibbersLifetime' });
  });

  it('Cassiopeia E: bonus hit when the enemy is poisoned, assumed true', () => {
    const e = built('Cassiopeia').abilities.E.hits;
    expect(e.map((h) => h.id)).toEqual(['BasicDamage', 'BonusPoisonedDamage']);
    expect(e[1].condition).toEqual({ label: 'the enemy is Poisoned', default: true });
  });

  it('a separate hit with no condition or "per second" wording fails the build without an override (Malphite W splash)', () => {
    expect(() => buildChampion(rawChampion('Malphite'), [])).toThrow(/Malphite W: ThunderclapSplash is a separate hit/);
  });
});

describe('separateHits overrides (how an unclear separate hit lands)', () => {
  const built = (id: string) => buildChampion(rawChampion(id), id === 'Annie' ? annieFixtureOverrides() : OVERRIDES);
  const shape = (c: { abilities: Record<string, { hits: { id: string; variants: { id: string }[]; defaultVariant?: string; condition?: unknown }[] }> }, key: string) =>
    c.abilities[key].hits.map((h) => ({ id: h.id, versions: h.variants.map((v) => v.id), ...(h.defaultVariant && { default: h.defaultVariant }), ...(h.condition ? { condition: h.condition } : {}) }));

  it('ignore: Malphite W splash and Ivern W ally damage are dropped', () => {
    expect(shape(built('Malphite'), 'W')).toEqual([{ id: 'TotalBonusDamage', versions: ['base'] }]);
    expect(shape(built('Ivern'), 'W')).toEqual([{ id: 'TotalDamage', versions: ['base'] }]);
  });

  it('always: Malzahar R zone stays a plain second hit', () => {
    expect(shape(built('Malzahar'), 'R')).toEqual([{ id: 'TotalDamageTooltip', versions: ['base'] }, { id: 'ZoneDamageTooltip', versions: ['base'] }]);
  });

  it('when: Anivia Q explosion and Swain R Demonflare become conditions, default met', () => {
    expect(shape(built('Anivia'), 'Q')[1]).toEqual({ id: 'TotalExplosionDamage', versions: ['base'], condition: { label: 'the ice detonates on the target', default: true } });
    expect(shape(built('Swain'), 'R')[1]).toEqual({ id: 'DemonflareDamageTotal', versions: ['base'], condition: { label: 'Swain casts Demonflare', default: true } });
  });

  it('versionOf: Ambessa W High becomes the default version of the Low slam (Ambessa itself is still blocked by its passive)', () => {
    const a = adaptChampion(rawChampion('Ambessa'));
    for (const o of OVERRIDES.filter((x) => x.champion === 'Ambessa')) o.apply(a);
    expect(shape(a.champion, 'W')).toEqual([{ id: 'Calc_Damage_Low', versions: ['base', 'Calc_Damage_High'], default: 'Calc_Damage_High' }]);
  });

  it('when with default false: the condition is assumed not met', () => {
    const a = adaptChampion(rawChampion('Anivia'));
    separateHits('Anivia', 'Q', 'test', { TotalExplosionDamage: { when: 'detonates', default: false } }).apply(a);
    expect(shape(a.champion, 'Q')[1]).toEqual({ id: 'TotalExplosionDamage', versions: ['base'], condition: { label: 'detonates', default: false } });
  });

  // Ambessa W before overrides: Calc_Damage_Low (one version 'base') and the unclear Calc_Damage_High (one version 'base').
  const ambessa = () => adaptChampion(rawChampion('Ambessa'));
  const W = (a: ReturnType<typeof ambessa>) => a.champion.abilities.W.hits;
  const mergeHigh = (a: ReturnType<typeof ambessa>, isDefault?: boolean) =>
    separateHits('Ambessa', 'W', 'test', { Calc_Damage_High: { versionOf: 'Calc_Damage_Low', isDefault } }).apply(a);

  it('versionOf without isDefault: the target keeps its own default version', () => {
    const a = ambessa();
    const before = W(a)[0].defaultVariant;
    mergeHigh(a);
    expect(W(a).map((h) => h.id)).toEqual(['Calc_Damage_Low']);
    expect(W(a)[0].variants.map((v) => v.id)).toEqual(['base', 'Calc_Damage_High']);
    expect(W(a)[0].defaultVariant).toBe(before);
  });

  it('versionOf with several versions: ids are prefixed and the default points at an existing one', () => {
    const a = ambessa();
    const high = W(a)[1];
    high.variants.push({ id: 'Empowered', effects: high.variants[0].effects });
    high.defaultVariant = 'Empowered';
    mergeHigh(a, true);
    expect(W(a)[0].variants.map((v) => v.id)).toEqual(['base', 'Calc_Damage_High.base', 'Calc_Damage_High.Empowered']);
    expect(W(a)[0].defaultVariant).toBe('Calc_Damage_High.Empowered');
  });

  it('versionOf refuses merges that would lose or clash', () => {
    const ranged = ambessa();
    W(ranged)[0].range = { from: 'base', to: 'base', param: { input: 'charge' } };
    expect(() => mergeHigh(ranged, true)).toThrow(/Calc_Damage_Low has a range, so a merged version cannot be its default/);
    const repeats = ambessa();
    W(repeats)[1].repeat = { ticksPerSecond: 1, tickRateFromData: false };
    expect(() => mergeHigh(repeats)).toThrow(/hit Calc_Damage_High has its own range, repeat or condition/);
    const clash = ambessa();
    W(clash)[0].variants[0].id = 'Calc_Damage_High';
    expect(() => mergeHigh(clash)).toThrow(/Calc_Damage_Low already has a version Calc_Damage_High/);
  });

  const withOverrides = (id: string) => {
    const a = adaptChampion(rawChampion(id));
    for (const o of OVERRIDES.filter((x) => x.champion === id)) o.apply(a);
    return a;
  };
  const sum = (effects: { id: string; damageType: 'physical' | 'magic' | 'true'; parts: Part[] }[], rank: number, stats: ChampionStats, target?: { maxHp: number; currentHp: number }) =>
    effects.reduce((t, e) => t + effectValue(e, { rank, level: 1, stats, target }), 0);

  it('partOf: Tahm Kench R base and max-health share are one hit; rank 1, 100 AP, 2000 max HP = 100 + (15% + 0.07% x 100) x 2000 = 540', () => {
    const r = withOverrides('TahmKench').champion.abilities.R.hits;
    expect(shape({ abilities: { R: { hits: r } } }, 'R')).toEqual([{ id: 'BaseDamage', versions: ['base'] }]);
    const st = { base: {}, bonus: {}, total: { ap: 100 } } as unknown as ChampionStats;
    expect(sum(r[0].variants[0].effects, 1, st, { maxHp: 2000, currentHp: 2000 })).toBeCloseTo(540, 3);
  });

  it('versionOf, two entries: Twisted Fate W cards; Gold rank 1 with 100 AD, 100 AP, 50% crit = (15 + 100 + 50) x (1 + 0.25 x 0.5) = 185.625', () => {
    const w = withOverrides('TwistedFate').champion.abilities.W.hits;
    expect(shape({ abilities: { W: { hits: w } } }, 'W')).toEqual([{ id: 'BlueDamage', versions: ['base', 'RedDamage', 'GoldDamage'], default: 'GoldDamage' }]);
    const st = { base: {}, bonus: {}, total: { ad: 100, ap: 100, critChance: 0.5 } } as unknown as ChampionStats;
    expect(sum(w[0].variants.find((v) => v.id === 'GoldDamage')!.effects, 1, st)).toBeCloseTo(185.625, 3);
  });

  it('partOf refuses a target that is itself or unclear, and a hit with a condition', () => {
    const tahm = () => adaptChampion(rawChampion('TahmKench'));
    const join = (a: ReturnType<typeof tahm>, partOf: string) => separateHits('TahmKench', 'R', 'test', { PercentHPDamage: { partOf } }).apply(a);
    expect(() => join(tahm(), 'PercentHPDamage')).toThrow(/partOf PercentHPDamage must be another, already classified hit/);
    const unclearBase = tahm();
    unclearBase.champion.abilities.R.hits[0].unclear = 'test';
    expect(() => join(unclearBase, 'BaseDamage')).toThrow(/must be another, already classified hit/);
    const conditional = tahm();
    conditional.champion.abilities.R.hits[1].condition = { label: 'x', default: true };
    expect(() => join(conditional, 'BaseDamage')).toThrow(/hit PercentHPDamage has versions, a range, repeat or condition/);
    expect(() => join(tahm(), 'Nope')).toThrow(/partOf Nope must be another, already classified hit/);
    const repeating = tahm();
    repeating.champion.abilities.R.hits[0].repeat = { ticksPerSecond: 1, tickRateFromData: false };
    expect(() => join(repeating, 'BaseDamage')).toThrow(/BaseDamage repeats or has a condition, which PercentHPDamage would take on/);
  });

  it('partOf into a hit with several versions: every version gets the effect', () => {
    const a = adaptChampion(rawChampion('TahmKench'));
    const base = a.champion.abilities.R.hits[0];
    base.variants.push({ id: 'Other', effects: [...base.variants[0].effects] });
    separateHits('TahmKench', 'R', 'test', { PercentHPDamage: { partOf: 'BaseDamage' } }).apply(a);
    expect(base.variants.map((v) => v.effects.map((e) => e.id))).toEqual([['BaseDamage', 'PercentHPDamage'], ['BaseDamage', 'PercentHPDamage']]);
  });

  it('stale or wrong entries fail loudly', () => {
    const annie = () => adaptChampion(rawChampion('Annie'));
    expect(() => separateHits('Annie', 'R', 'test', { TibbersAuraDamage: { always: true } }).apply(annie()))
      .toThrow(/hit TibbersAuraDamage is no longer unclear/);
    expect(() => separateHits('Annie', 'R', 'test', { Nope: { always: true } }).apply(annie()))
      .toThrow(/hit Nope not found \(hits: InitialBurstDamage, TibbersAuraDamage\)/);
    const malphite = adaptChampion(rawChampion('Malphite'));
    expect(() => separateHits('Malphite', 'W', 'test', { ThunderclapSplash: { versionOf: 'ThunderclapSplash' } }).apply(malphite))
      .toThrow(/must be another, already classified hit/);
  });
});

describe('GameCalculationModified (another formula x multiplier)', () => {
  const spell = (id: string, key: 'Q' | 'R', path: string) =>
    spellContext(rawChampion(id).bin, `Characters/${id}/Spells/${path}`, key === 'R' ? 3 : 5, `${id} ${key}`);
  const tooltipOf = (id: string, key: string) =>
    (rawChampion(id).rcp as { spells: { spellKey: string; dynamicDescription: string }[] }).spells.find((s) => s.spellKey === key)!.dynamicDescription;
  const vals = (parts: Part[]) => parts.map((p) => ({ ...p, values: p.values.map((v) => +v.toFixed(4)) }));

  it('Veigar R: MaxDamage = MinDamage x 2 (NumberCalculationPart multiplier)', () => {
    const ctx = spell('Veigar', 'R', 'VeigarRAbility/VeigarR');
    expect(vals(resolveCalc(ctx, 'MaxDamage'))).toEqual([
      { kind: 'rank', values: [350, 500, 650] }, // BaseDamage 175/250/325 x 2
      { kind: 'stat', stat: 'ap', scope: 'total', values: [1.3, 1.4, 1.5] }, // APRatio 0.65/0.7/0.75 x 2
    ]);
    expect(effectsFromTooltip(tooltipOf('Veigar', 'r'), ctx).map((e) => [e.id, e.damageType])).toEqual([['MinDamage', 'magic'], ['MaxDamage', 'magic']]);
  });

  it('Vi Q: MaxDamageTooltip = TotalDamage x MaxDamageMult (data value multiplier, 2.5)', () => {
    const ctx = spell('Vi', 'Q', 'ViQAbility/ViQ');
    expect(vals(resolveCalc(ctx, 'MaxDamageTooltip'))).toEqual([
      { kind: 'rank', values: [100, 150, 200, 250, 300] }, // MinDamage 40..120 x 2.5
      { kind: 'stat', stat: 'ad', scope: 'bonus', values: [1.5, 1.5, 1.5, 1.5, 1.5] }, // ADRatio 0.6 x 2.5
    ]);
    expect(effectsFromTooltip(tooltipOf('Vi', 'q'), ctx).map((e) => [e.id, e.damageType])).toEqual([['TotalDamage', 'physical'], ['MaxDamageTooltip', 'physical']]);
  });

  it('missing or self-referencing base formula throws', () => {
    const ctx = (calcs: Record<string, unknown>): SpellContext => ({ where: 'Test X', maxRank: 1, values: {}, tags: [], calcs });
    const mod = (of: string) => ({ __type: 'GameCalculationModified', mModifiedGameCalculation: of, mMultiplier: { __type: 'NumberCalculationPart', mNumber: 2 } });
    expect(() => resolveCalc(ctx({ A: mod('Gone') }), 'A')).toThrow(/Gone: formula not found/);
    expect(() => resolveCalc(ctx({ A: mod('B'), B: mod('A') }), 'A')).toThrow(/A -> B -> A/);
  });
});

describe('formula parts: Sum, Product, StatBySubPart, EffectValue', () => {
  const spell = (id: string, path: string, maxRank: number) => spellContext(rawChampion(id).bin, `Characters/${id}/Spells/${path}`, maxRank, `${id} test`);
  const at = (parts: Part[], rank: number, level: number, ad = 0, ap = 0) =>
    effectValue({ id: 'x', damageType: 'true', parts }, { rank, level, stats: { base: {}, bonus: {}, total: { ad, ap } } as unknown as ChampionStats });

  it('EffectValue: Fizz Q reads effect amount 1 (10/25/40/55/70) + 55% AP', () => {
    const parts = resolveCalc(spell('Fizz', 'FizzQAbility/FizzQ', 5), 'QDamage');
    expect(parts[0]).toEqual({ kind: 'rank', values: [10, 25, 40, 55, 70] });
    expect(at(parts, 3, 9, 0, 100)).toBeCloseTo(95, 4); // 40 + 0.55 x 100
  });

  it('EffectValue counts from 1: Jarvan IV E index 2 = 80/120/160/200/240 (+80% AP)', () => {
    const parts = resolveCalc(spell('JarvanIV', 'JarvanIVDemacianStandardAbility/JarvanIVDemacianStandard', 5), 'TotalDamage');
    expect(at(parts, 5, 18, 0, 100)).toBeCloseTo(320, 4); // 240 + 0.8 x 100
  });

  it('StatBySubPart: Riven P = total AD x 30% at level 1, rising linearly to 45% at 18', () => {
    const parts = resolveCalc(spell('Riven', 'RivenPassiveAbility/RivenPassive', 1), 'TotalDamage');
    expect(at(parts, 1, 1, 200)).toBeCloseTo(60, 4);
    expect(at(parts, 1, 9, 200)).toBeCloseTo(74.1176, 3); // 30% + 15% x 8/17 = 37.0588%
    expect(at(parts, 1, 18, 200)).toBeCloseTo(90, 4);
  });

  it('Sum as a multiplier: Aatrox Q edge = QDamage x (1 + 75% sweet spot)', () => {
    const parts = resolveCalc(spell('Aatrox', 'AatroxQAbility/AatroxQ', 5), 'QEdgeDamage');
    expect(at(parts, 1, 1, 100)).toBeCloseTo(122.5, 4); // (10 + 0.6 x 100) x 1.75
    expect(at(parts, 5, 18, 100)).toBeCloseTo(280, 4); // (70 + 0.9 x 100) x 1.75
  });

  // Synthetic formulas (maxRank 2, data value A = 2/3) so every number is obvious.
  const synth = (part: object) => resolveCalc({ where: 'Test X', maxRank: 2, values: { A: [2, 3] }, tags: [], calcs: { C: { __type: 'GameCalculation', mFormulaParts: [part] } } }, 'C');
  const num = (n: number) => ({ __type: 'NumberCalculationPart', mNumber: n });
  const A = { __type: 'NamedDataValueCalculationPart', mDataValue: 'A' };
  const level = { __type: 'ByCharLevelInterpolationCalculationPart', mStartValue: 1, mEndValue: 18 }; // = the champion level
  const halfAd = { __type: 'StatByCoefficientCalculationPart', mStat: 2, mCoefficient: 0.5 };
  const prod = (a: object, b: object) => ({ __type: 'ProductOfSubPartsCalculationPart', mPart1: a, mPart2: b });
  const sum = (...p: object[]) => ({ __type: 'SumOfSubPartsCalculationPart', mSubparts: p });

  it('a product of sums is multiplied out', () => {
    expect(at(synth(prod(sum(A, halfAd), num(3))), 2, 1, 10)).toBeCloseTo(24, 6); // (3 + 0.5 x 10) x 3
  });

  it('rank, stat and level factors combine; a constant times level stays a level part', () => {
    expect(at(synth(prod(A, level)), 2, 5)).toBeCloseTo(15, 6); // 3 x level 5
    expect(at(synth(prod(halfAd, level)), 1, 4, 10)).toBeCloseTo(20, 6); // 0.5 x 10 AD x level 4
    expect(at(synth({ __type: 'StatBySubPartCalculationPart', mStat: 2, mSubpart: prod(A, level) }), 1, 3, 10)).toBeCloseTo(60, 6); // 10 AD x 2 x level 3
    const [p] = synth(prod(level, num(2)));
    expect(p.kind).toBe('level');
    expect(p.values[17]).toBe(36);
  });

  it('level x level multiplies per level', () => {
    expect(at(synth(prod(level, level)), 1, 7)).toBeCloseTo(49, 6);
  });

  it('a GameCalculationModified per-rank multiplier on a level part gives a rank part scaled by level', () => {
    const parts = resolveCalc({
      where: 'Test X', maxRank: 2, values: { A: [2, 3] }, tags: [],
      calcs: { Base: { __type: 'GameCalculation', mFormulaParts: [level] }, C: { __type: 'GameCalculationModified', mModifiedGameCalculation: 'Base', mMultiplier: A } },
    }, 'C');
    expect(at(parts, 1, 10)).toBeCloseTo(20, 6); // 2 x level 10
    expect(at(parts, 2, 10)).toBeCloseTo(30, 6); // 3 x level 10
  });

  it('stat factors multiply: AD x AD x AD', () => {
    const [p] = synth(prod(prod(halfAd, halfAd), halfAd));
    expect(p).toMatchObject({ kind: 'stat', stat: 'ad', times: [{ stat: 'ad', scope: 'total' }, { stat: 'ad', scope: 'total' }] });
    expect(at([p], 1, 1, 10)).toBeCloseTo(125, 6); // 0.125 x 10 x 10 x 10
  });

  it('a missing sub-part and a missing effect amount are refused', () => {
    expect(() => synth({ __type: 'ProductOfSubPartsCalculationPart', mPart1: A })).toThrow(/\(ProductOfSubPartsCalculationPart\): mPart2 missing/);
    expect(() => synth({ __type: 'SumOfSubPartsCalculationPart' })).toThrow(/mSubparts missing or empty/);
    expect(() => synth({ __type: 'EffectValueCalculationPart', mEffectIndex: 3 })).toThrow(/effect amount 3 not found/);
    // Jarvan IV E has an effect amount 3 entry with no values.
    const j4 = spell('JarvanIV', 'JarvanIVDemacianStandardAbility/JarvanIVDemacianStandard', 5);
    expect(() => resolveCalc({ ...j4, calcs: { C: { __type: 'GameCalculation', mFormulaParts: [{ __type: 'EffectValueCalculationPart', mEffectIndex: 3 }] } } }, 'C')).toThrow(/effect amount 3 not found/);
  });
});

describe('stat codes 8 (crit chance) and 9 (crit damage)', () => {
  const spell = (id: string, path: string) => spellContext(rawChampion(id).bin, `Characters/${id}/Spells/${path}`, 5, `${id} test`);
  const stats = (s: { ad?: number; bonusAd?: number; critChance: number; critDamage: number }) =>
    ({ base: {}, bonus: { ad: s.bonusAd ?? 0 }, total: { ad: s.ad ?? 0, ap: 0, critChance: s.critChance, critDamage: s.critDamage } }) as unknown as ChampionStats;
  const value = (parts: Part[], st: ChampionStats) => effectValue({ id: 'x', damageType: 'physical', parts }, { rank: 1, level: 1, stats: st });

  it('Xin Zhao W thrust at rank 1: (50 + 90% AD + 65% AP) x (1 + 33.3% x crit chance)', () => {
    const parts = resolveCalc(spell('XinZhao', 'XinZhaoWAbility/XinZhaoW'), 'ThrustDamage');
    expect(value(parts, stats({ ad: 100, critChance: 0, critDamage: 1.75 }))).toBeCloseTo(140, 3);
    expect(value(parts, stats({ ad: 100, critChance: 0.5, critDamage: 1.75 }))).toBeCloseTo(163.31, 3); // 140 x 1.1665
  });

  it('Sivir Q at rank 1: (60 + 70% bonus AD + 60% AP) x (1 + 40% x crit chance x (crit damage - 1))', () => {
    const parts = resolveCalc(spell('Sivir', 'SivirQAbility/SivirQ'), 'TotalDamage');
    expect(value(parts, stats({ bonusAd: 100, critChance: 0.5, critDamage: 1.75 }))).toBeCloseTo(149.5, 3); // 130 x 1.15
    expect(value(parts, stats({ bonusAd: 100, critChance: 0.5, critDamage: 2.15 }))).toBeCloseTo(159.9, 3); // 130 x 1.23
    expect(value(parts, stats({ bonusAd: 100, critChance: 0, critDamage: 2.15 }))).toBeCloseTo(130, 3);
  });

  it('crit chance counts up to 100%', () => {
    const parts = resolveCalc(spell('Sivir', 'SivirQAbility/SivirQ'), 'TotalDamage');
    expect(value(parts, stats({ bonusAd: 100, critChance: 1.4, critDamage: 1.75 }))).toBeCloseTo(169, 3); // 130 x (1 + 0.4 x 1 x 0.75)
  });

  // Synthetic: 2 x bonus crit damage x level x total crit chance (maxRank 1), as Lucian P's "1.75 + bonus crit damage" uses the bonus scope.
  it('bonus-scope crit damage, a level factor and a second stat combine', () => {
    const ctx: SpellContext = {
      where: 'Test X', maxRank: 1, values: {}, tags: [],
      calcs: { C: { __type: 'GameCalculation', mFormulaParts: [{ __type: 'StatBySubPartCalculationPart', mStat: 9, mStatFormula: 2, mSubpart: {
        __type: 'ProductOfSubPartsCalculationPart', mPart1: { __type: 'ByCharLevelInterpolationCalculationPart', mStartValue: 2, mEndValue: 36 }, mPart2: { __type: 'StatByCoefficientCalculationPart', mStat: 8, mCoefficient: 1 },
      } }] } },
    };
    const parts = resolveCalc(ctx, 'C');
    expect(parts).toEqual([{ kind: 'stat', stat: 'critChance', scope: 'total', values: [1], times: [{ stat: 'critDamage', scope: 'bonus' }], byLevel: expect.any(Array) }]);
    const st = { base: {}, bonus: { critDamage: 0.4 }, total: { critChance: 0.5 } } as unknown as ChampionStats;
    expect(effectValue({ id: 'x', damageType: 'physical', parts }, { rank: 1, level: 3, stats: st })).toBeCloseTo(1.2, 6); // 2 x level 3 x 0.5 x 0.4
  });

  it('an unconfirmed stat code is refused', () => {
    STAT_CODES[99] = { stat: 'ad', confirmed: false, evidence: 'test' };
    try {
      expect(() => resolveCalc({ where: 'Test X', maxRank: 1, values: {}, tags: [], calcs: { C: { __type: 'GameCalculation', mFormulaParts: [{ __type: 'StatByCoefficientCalculationPart', mStat: 99, mCoefficient: 1 }] } } }, 'C'))
        .toThrow(/stat code 99 \(ad\?\) is unconfirmed/);
    } finally {
      delete STAT_CODES[99];
    }
  });
});

describe('passives from the string table, health shares', () => {
  const stub = { base: { ad: 0 }, bonus: { ad: 100 }, total: { ad: 0, ap: 0 } } as unknown as ChampionStats;
  const value = (parts: Part[], rank: number, maxHp: number, st = stub) => effectValue({ id: 'x', damageType: 'true', parts }, { rank, level: 1, stats: st, target: { maxHp, currentHp: maxHp } });
  const effect = (c: { abilities: Record<string, { hits: { variants: { effects: { id: string; damageType: string; parts: Part[] }[] }[] }[] }> }, key: string) =>
    c.abilities[key].hits.flatMap((h) => h.variants.flatMap((v) => v.effects));

  it('Lux P is built from its tagged string table text, no override needed', () => {
    const lux = buildChampion(rawChampion('Lux'), []);
    expect(effect(lux, 'P').map((e) => [e.id, e.damageType])).toEqual([['TotalDamage', 'magic']]);
  });

  it('Riven P gets its damage type (physical) from the string table: 30% total AD at level 1', () => {
    const [p] = effect(adaptChampion(rawChampion('Riven')).champion, 'P');
    expect([p.id, p.damageType]).toEqual(['TotalDamage', 'physical']);
    const st = { base: {}, bonus: {}, total: { ad: 200 } } as unknown as ChampionStats;
    expect(effectValue({ id: 'x', damageType: 'physical', parts: p.parts }, { rank: 1, level: 1, stats: st })).toBeCloseTo(60, 3);
  });

  it('Malzahar R zone: 10/15/20% max health (+2.5% per 100 AP) from a percent formula', () => {
    const [zone] = effect(buildChampion(rawChampion('Malzahar')), 'R').filter((e) => e.id === 'ZoneDamageTooltip');
    expect(zone.parts.every((p) => p.kind === 'targetHealth' && p.of === 'max')).toBe(true);
    expect(value(zone.parts, 1, 2000)).toBeCloseTo(200, 3); // 2 x 0.05 = 10% of 2000
    expect(value(zone.parts, 3, 2000, { base: {}, bonus: {}, total: { ap: 100 } } as unknown as ChampionStats)).toBeCloseTo(450, 3); // (4 + 0.005 x 100) x 0.05 = 22.5%
  });

  it('Vi W: (4% + 3.5% per 100 bonus AD) max health keeps the AD ratio as a stat factor', () => {
    const [w] = effect(buildChampion(rawChampion('Vi')), 'W');
    expect(value(w.parts, 1, 2000)).toBeCloseTo(150, 3); // (4 + 0.035 x 100) x 0.01 = 7.5% of 2000
  });

  it('Aatrox P: 4% max health at level 1 rising to 10% at 18 (a level formula as a health share)', () => {
    const [pd] = effect(adaptChampion(rawChampion('Aatrox')).champion, 'P');
    expect(pd.parts).toMatchObject([{ kind: 'targetHealth', of: 'max', values: [1] }]);
    const at = (level: number) => effectValue({ id: 'x', damageType: 'magic', parts: pd.parts }, { rank: 1, level, stats: stub, target: { maxHp: 2000, currentHp: 2000 } });
    expect(at(1)).toBeCloseTo(80, 3);
    expect(at(18)).toBeCloseTo(200, 3);
  });

  it('Ambessa Q "@A@ + @B@ max Health": only B is a health share', () => {
    const ids = effect(adaptChampion(rawChampion('Ambessa')).champion, 'Q');
    const kinds = (id: string) => ids.find((e) => e.id === id)!.parts.map((p) => p.kind);
    expect(kinds('Calc_Damage_1_Max').every((k) => k !== 'targetHealth')).toBe(true);
    expect(kinds('Calc_Damage_1_Percent_Max').every((k) => k === 'targetHealth')).toBe(true);
  });

  it("\"of the target's maximum Health\" is a max-health share", () => {
    const ctx: SpellContext = { where: 'Test X', maxRank: 1, values: {}, tags: [], calcs: { Pct: { __type: 'GameCalculation', mDisplayAsPercent: true, mFormulaParts: [{ __type: 'NumberCalculationPart', mNumber: 0.1 }] } } };
    const [e] = effectsFromTooltip("<magicDamage>@Pct@ of the target's maximum Health</magicDamage>", ctx);
    expect(e.parts).toEqual([{ kind: 'targetHealth', of: 'max', values: [0.1] }]);
  });

  it('a health share that is not a percent formula stays unresolved', () => {
    const ctx: SpellContext = { where: 'Test X', maxRank: 1, values: {}, tags: [], calcs: { Flat: { __type: 'GameCalculation', mFormulaParts: [{ __type: 'NumberCalculationPart', mNumber: 5 }] } } };
    const [e] = effectsFromTooltip('<magicDamage>@Flat@ of the target\'s missing Health</magicDamage>', ctx);
    expect(e.unresolved).toBe('health share @Flat@ missing Health: no % sign and not a percent formula');
  });

  const share = (tooltip: string, calcs: SpellContext['calcs'], values: Record<string, number[]> = {}) =>
    effectsFromTooltip(tooltip, { where: 'Test X', maxRank: 2, values, tags: [], calcs })[0];
  const flat = (n: number) => ({ __type: 'GameCalculation', mFormulaParts: [{ __type: 'NumberCalculationPart', mNumber: n }] });

  it('"@X*k@%" is X x k / 100 of the health; a data value works too (Ornn W "*50": 0.1 x 50 / 100 = 5%)', () => {
    expect(share('<magicDamage>@X*50@% max Health</magicDamage>', {}, { X: [0.1, 0.2] }).parts).toEqual([{ kind: 'targetHealth', of: 'max', values: [0.05, 0.1] }]);
  });

  it('"@X@%" is in percent: 7 = 7% (Gragas W), and 35 stays exactly 0.35', () => {
    expect(share('<magicDamage>@X@% current Health</magicDamage>', { X: flat(7) }).parts).toEqual([{ kind: 'targetHealth', of: 'current', values: [0.07, 0.07] }]);
    expect(share('<magicDamage>@X@% missing Health</magicDamage>', {}, { X: [35, 35] }).parts[0]).toMatchObject({ values: [0.35, 0.35] });
    expect(share('<trueDamage>@X*100@% missing-Health true damage</trueDamage>', {}, { X: [0.25, 0.3] }).parts[0]).toEqual({ kind: 'targetHealth', of: 'missing', values: [0.25, 0.3] }); // Bel'Veth R wording
  });

  it('a formula x multiplier takes the percent display from its formula (Fiddlesticks Q feared: 4% x 2 = 8%)', () => {
    const calcs = { Base: { ...flat(0.04), mDisplayAsPercent: true }, Feared: { __type: 'GameCalculationModified', mModifiedGameCalculation: 'Base', mMultiplier: { __type: 'NumberCalculationPart', mNumber: 2 } } };
    expect(share('<magicDamage>@Feared@ current Health</magicDamage>', calcs).parts).toEqual([{ kind: 'targetHealth', of: 'current', values: [0.08, 0.08] }]);
  });

  it('Garen R and Jinx R missing-health shares come from the tooltip alone (25/30/35% and 25/30/35%, no override)', () => {
    const share = (id: string, eff: string) => champs[id].abilities.R.hits.flatMap((h) => h.variants.flatMap((v) => v.effects)).find((e) => e.id === eff)!.parts;
    for (const [id, eff] of [['Garen', 'ExecuteDamage'], ['Jinx', 'PercentDamage']]) {
      const [p, ...rest] = share(id, eff);
      expect(rest).toEqual([]);
      expect(p).toMatchObject({ kind: 'targetHealth', of: 'missing' });
      [0.25, 0.3, 0.35].forEach((v, i) => expect((p as { values: number[] }).values[i]).toBeCloseTo(v, 6));
    }
  });

  it('"%" scaling reaches level, per-level and stat parts: 4% at level 1 to 10% at 18, plus 2% per 100 AP', () => {
    const calcs = { X: { __type: 'GameCalculation', mFormulaParts: [
      { __type: 'ByCharLevelInterpolationCalculationPart', mStartValue: 4, mEndValue: 10 },
      { __type: 'StatByCoefficientCalculationPart', mStat: 0, mCoefficient: 0.02 },
    ] } };
    const e = share('<magicDamage>@X@% max Health</magicDamage>', calcs);
    const at = (level: number, ap: number) => effectValue({ id: 'x', damageType: 'magic', parts: e.parts }, { rank: 1, level, stats: { base: {}, bonus: {}, total: { ap } } as unknown as ChampionStats, target: { maxHp: 1000, currentHp: 1000 } });
    expect(at(1, 0)).toBeCloseTo(40, 3); // 4% of 1000
    expect(at(18, 100)).toBeCloseTo(120, 3); // (10% + 2%) of 1000
  });

  it('a x100 multiplier is a display conversion, not a percent formula (Galio-style), and a chain of formulas is followed', () => {
    const pctBase = { ...flat(0.04), mDisplayAsPercent: true };
    const mod = (of: string, n: number) => ({ __type: 'GameCalculationModified', mModifiedGameCalculation: of, mMultiplier: { __type: 'NumberCalculationPart', mNumber: n } });
    expect(share('<magicDamage>@C@ max Health</magicDamage>', { B: pctBase, C: mod('B', 100) }).unresolved).toMatch(/no % sign and not a percent formula/);
    expect(share('<magicDamage>@D@ max Health</magicDamage>', { B: pctBase, C: mod('B', 2), D: mod('C', 0.5) }).parts).toEqual([{ kind: 'targetHealth', of: 'max', values: [0.04, 0.04] }]);
  });

  it('the 100% check multiplies a part\'s factors and adds the parts', () => {
    // 0.5% / 0.6% per rank x a level factor 1..18 = at most 10.8%: allowed although the level factor alone is above 1.
    const perLevel = { X: { __type: 'GameCalculation', mDisplayAsPercent: true, mFormulaParts: [{ __type: 'ProductOfSubPartsCalculationPart',
      mPart1: { __type: 'NamedDataValueCalculationPart', mDataValue: 'P' },
      mPart2: { __type: 'ByCharLevelFormulaCalculationPart', values: Array.from({ length: 18 }, (_, i) => i + 1) } }] } };
    const e = share('<magicDamage>@X@ max Health</magicDamage>', perLevel, { P: [0.005, 0.006] });
    expect(e.unresolved).toBeUndefined();
    expect(e.parts[0]).toMatchObject({ kind: 'targetHealth', values: [0.005, 0.006] });
    expect(share('<magicDamage>@X@% max Health</magicDamage>', { X: { __type: 'GameCalculation', mFormulaParts: [{ __type: 'NumberCalculationPart', mNumber: 60 }, { __type: 'NumberCalculationPart', mNumber: 60 }] } }).unresolved).toMatch(/above 100%/);
  });

  it('ambiguous or impossible shares stay unresolved', () => {
    expect(share('<magicDamage>@P@% max Health</magicDamage>', { P: { ...flat(0.04), mDisplayAsPercent: true } }).unresolved).toMatch(/a % sign on a percent formula/);
    expect(share('<magicDamage>@X*100@ max Health</magicDamage>', { X: { ...flat(0.04), mDisplayAsPercent: true } }).unresolved).toMatch(/a multiplier without a % sign/);
    expect(share('<magicDamage>@X@% max Health</magicDamage>', { X: flat(150) }).unresolved).toMatch(/a share of 1.5 is above 100%/);
  });
});

describe('tooltip references and includes', () => {
  const ctx: SpellContext = { where: 'Test Q', maxRank: 1, values: { Base: [40] }, tags: [], calcs: {}, spell: 'KhazixQ' };

  it('"@spell.<own spell>:X@" reads X of this spell, in any case', () => {
    const tt = '<physicalDamage>@spell.KhazixQ:Base@ physical damage</physicalDamage> and <physicalDamage>@Spell.khazixq:Base*2@ damage</physicalDamage>';
    expect(effectsFromTooltip(tt, ctx)).toEqual([{ id: 'Base', damageType: 'physical', parts: [{ kind: 'rank', values: [40] }] }]);
  });

  it("a value of another spell of the champion resolves from that spell, at that spell's rank (rankOf)", () => {
    // Pantheon Q's HoldDamage, rank 0..2 (the referenced context keeps rank 0).
    const pantheonQ: SpellContext = { where: 'Test Q', maxRank: 2, values: { HoldDamage: [40, 70, 100] }, tags: [], calcs: {}, spell: 'PantheonQ' };
    const r: SpellContext = { ...ctx, refs: { pantheonq: { key: 'Q', ctx: pantheonQ } } };
    expect(effectsFromTooltip('<physicalDamage>@spell.PantheonQ:HoldDamage@ physical damage</physicalDamage>', r))
      .toEqual([{ id: 'spell.PantheonQ:HoldDamage', damageType: 'physical', parts: [{ kind: 'rank', values: [40, 70, 100] }], rankOf: 'Q' }]);
    // Fixed ratios in a referenced context get one entry per rank including rank 0 (0.5 x AD at ranks 0..2).
    const ratioQ: SpellContext = { ...pantheonQ, fromRank0: true, calcs: { Calc: { __type: 'GameCalculation', mFormulaParts: [{ __type: 'StatByCoefficientCalculationPart', mStat: 2, mCoefficient: 0.5 }] } } };
    expect(effectsFromTooltip('<physicalDamage>@spell.PantheonQ:Calc@ damage</physicalDamage>', { ...ctx, refs: { pantheonq: { key: 'Q', ctx: ratioQ } } })[0].parts)
      .toEqual([{ kind: 'stat', stat: 'ad', scope: 'total', values: [0.5, 0.5, 0.5] }]);
    // A spell the champion does not have stays unresolved.
    expect(effectsFromTooltip('<physicalDamage>@spell.KaynQ:HoldDamage@ damage</physicalDamage>', r)[0].unresolved).toBe("another spell's value @spell.KaynQ:HoldDamage@");
  });

  it("an unknown spell's value is an unresolved effect that keeps its hit, so the build refuses instead of dropping it", () => {
    const tt = 'Deals <physicalDamage>@spell.PantheonQ:HoldDamageCalc@ physical damage</physicalDamage>. Then deals <magicDamage>@Base@ magic damage</magicDamage>.';
    const effects = effectsFromTooltip(tt, ctx);
    expect(effects[0]).toEqual({ id: 'spell.PantheonQ:HoldDamageCalc', damageType: 'physical', parts: [], unresolved: "another spell's value @spell.PantheonQ:HoldDamageCalc@" });
    expect(hitsFromTooltip(tt, ctx, effects).map((h) => h.id)).toEqual(['spell.PantheonQ:HoldDamageCalc', 'Base']);
  });

  it('a longer spell name is another spell (KhazixQEvolved is not KhazixQ)', () => {
    const [e] = effectsFromTooltip('<physicalDamage>@spell.KhazixQEvolved:Base@ damage</physicalDamage>', ctx);
    expect(e.unresolved).toBe("another spell's value @spell.KhazixQEvolved:Base@");
  });

  it('ids with . and : work in the "additional" and "per second" wording checks', () => {
    const tt = 'Deals <magicDamage>@Base@ magic damage</magicDamage>. Deals an additional <magicDamage>@spell.ZyraP:PlantDamage@ magic damage</magicDamage>. Then <magicDamage>@spell.ZyraP:Tick@ magic damage</magicDamage> per second for 2 seconds.';
    const effects = effectsFromTooltip(tt, ctx);
    const hits = hitsFromTooltip(tt, ctx, effects);
    expect(hits.map((h) => [h.id, !!h.condition, !!h.repeat])).toEqual([['Base', false, false], ['spell.ZyraP:PlantDamage', true, false], ['spell.ZyraP:Tick', false, true]]);
  });

  it('"@X@ Attack Damage" in a damage tag is a stat gain, not a hit (Gnar P, Riven R, Trundle Q)', () => {
    expect(effectsFromTooltip('gains <physicalDamage>@Base@ Attack Damage</physicalDamage> and <physicalDamage>@Base@ bonus AD</physicalDamage> and <physicalDamage>@Base*-1@ Attack Damage</physicalDamage>', ctx)).toEqual([]);
  });

  it('a percent token before "AD" is a scaling, not a stat gain, and stays unresolved', () => {
    expect(effectsFromTooltip('<physicalDamage>@Base*100@% bonus AD</physicalDamage>', ctx)).toEqual([
      { id: 'Base', damageType: 'physical', parts: [], unresolved: 'percentage token @Base*100@%' },
    ]);
  });

  it('an included tooltip resolves its tokens against this spell (Gangplank Q)', () => {
    const strings = { spell_q_tooltip_1: 'fires a bullet dealing <physicalDamage>@Base@ physical damage</physicalDamage>' };
    const tt = expandIncludes('{{Spell_Q_Tooltip_@GameModeInteger@}}@SpellModifierDescriptionAppend@', strings);
    expect(effectsFromTooltip(tt, ctx)).toEqual([{ id: 'Base', damageType: 'physical', parts: [{ kind: 'rank', values: [40] }] }]);
  });

  it('{{includes}} expand from the string table, game mode 1, nested; unknown ones stay', () => {
    const strings = { spell_x_tooltip_1: 'deals <magicDamage>@D@ damage</magicDamage> ({{ Spell_X_Name }})', spell_x_name: 'Bolt' };
    expect(expandIncludes('{{ Spell_X_Tooltip_@GameModeInteger@ }}!', strings)).toBe('deals <magicDamage>@D@ damage</magicDamage> (Bolt)!');
    expect(expandIncludes('{{ game_spell_Kayn_P_main_@f1@ }}', strings)).toBe('{{ game_spell_Kayn_P_main_@f1@ }}');
  });

  it('stringsFor keeps the passive tooltip and every include it or an ability tooltip reaches', () => {
    const tf = rawChampion('TwistedFate');
    const table = { ...tf.strings, spell_a_1: 'A {{ spell_b }}', spell_b: 'B', unused: 'x' };
    const rcp = { spells: [{ dynamicDescription: '{{ Spell_A_@GameModeInteger@ }}' }] };
    expect(stringsFor(tf.bin, rcp, table)).toEqual({ ...tf.strings, spell_a_1: 'A {{ spell_b }}', spell_b: 'B' });
  });
});

describe('notDamage overrides', () => {
  it('Fizz P builds only with its reduction formulas declared as not damage', () => {
    expect(buildChampion(rawChampion('Fizz')).abilities.P.hits).toEqual([]);
    expect(() => buildChampion(rawChampion('Fizz'), OVERRIDES.filter((o) => !o.notDamage))).toThrow(/Fizz P: has damage formula\(s\) DamageReductionCalc, MonsterDamageReductionCalc but no damage type/);
  });

  it('fails loudly when a formula is gone or the ability now has damage hits', () => {
    expect(() => notDamage('Fizz', 'P', 'test', ['Nope']).apply(adaptChampion(rawChampion('Fizz')))).toThrow(/override Fizz P: formula Nope not found/);
    expect(() => notDamage('Fizz', 'Q', 'test', ['TotalDamage']).apply(adaptChampion(rawChampion('Fizz')))).toThrow(/override Fizz Q: the ability has damage hits now; remove this entry/);
  });
});

describe('unusedFormulas: every damage formula no hit uses is declared', () => {
  const without = (champion: string) => OVERRIDES.filter((o) => !(o.champion === champion && o.unused));

  it('Garen E crit version: a hint, the build goes through; undeclared it fails', () => {
    const [e] = unusedFormulas(adaptChampion(rawChampion('Garen')), 'Garen');
    expect(e).toEqual({ key: 'E', undeclared: [], missing: [], crit: ['CriticalDamage'], stale: [] });
    expect(() => buildChampion(rawChampion('Garen'))).not.toThrow();
    expect(() => buildChampion(rawChampion('Garen'), without('Garen'))).toThrow(/Garen E: damage formula\(s\) CriticalDamage used by no hit/);
  });

  it('a declared missing hit refuses the champion (Annie R, Tibbers attacks)', () => {
    expect(() => buildChampion(rawChampion('Annie'))).toThrow(/Annie R: missing hit: TibbersAADamage \(Tibbers' attacks/);
    expect(buildChampion(rawChampion('Annie'), annieFixtureOverrides()).abilities.R.hits.map((h) => h.id)).toEqual(['InitialBurstDamage', 'TibbersAuraDamage']);
  });

  it('a formula used through another counts as used; one a separateHits ignore drops needs no entry', () => {
    // Ivern W: separateHits ignores the ally hit TotalAllyDamage, so it is accounted for without an unusedFormulas entry.
    expect(unusedFormulas(adaptChampion(rawChampion('Ivern')), 'Ivern').filter((u) => u.key === 'W')).toEqual([]);
  });

  it('two entries for one ability fail instead of one silently winning', () => {
    const twice = [...OVERRIDES, declareUnused('Garen', 'E', { CriticalDamage: { ignore: 'test' } })];
    expect(() => buildChampion(rawChampion('Garen'), twice)).toThrow(/Garen E: 2 unusedFormulas entries; merge them/);
  });

  it('a stale entry fails: the formula is used by a hit now, or gone', () => {
    const stale = [...without('Garen'), declareUnused('Garen', 'E', { CriticalDamage: { crit: 'test' }, TotalDamage: { ignore: 'test' }, Nope: { ignore: 'test' } })];
    expect(() => buildChampion(rawChampion('Garen'), stale)).toThrow(/Garen E: unusedFormulas entry for TotalDamage, Nope, which a hit uses now or which is gone/);
  });
});

describe('failures are loud', () => {
  const ctx = (part: object): SpellContext => ({
    where: 'Test X', maxRank: 1, values: {}, tags: [],
    calcs: { C: { __type: 'GameCalculation', mFormulaParts: [part] } },
  });

  it('unknown stat code', () => {
    expect(() => resolveCalc(ctx({ __type: 'StatByCoefficientCalculationPart', mStat: 42, mCoefficient: 1 }), 'C')).toThrow(/unknown stat code 42/);
  });

  it('data values match by name in any case (Morgana W: formula BaseApRatio, data BaseAPRatio)', () => {
    const c: SpellContext = { where: 'Test W', maxRank: 2, values: { BaseAPRatio: [0.2, 0.2], Base_Damage: [5, 10] }, tags: [], calcs: {
      C: { __type: 'GameCalculation', mFormulaParts: [{ __type: 'NamedDataValueCalculationPart', mDataValue: 'BASE_DAMAGE' }, { __type: 'StatByNamedDataValueCalculationPart', mStat: 0, mDataValue: 'BaseApRatio' }] },
    } };
    expect(resolveCalc(c, 'C')).toEqual([{ kind: 'rank', values: [5, 10] }, { kind: 'stat', stat: 'ap', scope: 'total', values: [0.2, 0.2] }]);
    expect(effectsFromTooltip('<magicDamage>@base_damage@ magic damage</magicDamage>', c)[0].parts).toEqual([{ kind: 'rank', values: [5, 10] }]);
 
    // Exact name wins; two values that differ only in case and match neither exactly fail loudly.
    const twin: SpellContext = { ...c, values: { slowDuration: [1], SlowDuration: [2] } };
    expect(effectsFromTooltip('<magicDamage>@SlowDuration@ magic damage</magicDamage>', twin)[0].parts).toEqual([{ kind: 'rank', values: [2] }]);
    expect(() => effectsFromTooltip('<magicDamage>@SLOWDURATION@ magic damage</magicDamage>', twin)).toThrow(/data value SLOWDURATION matches slowDuration and SlowDuration/);
  });

  it('unsupported formula part', () => {
    expect(() => resolveCalc(ctx({ __type: 'BuffCounterByCoefficientCalculationPart' }), 'C')).toThrow(AdapterError);
  });

  it('percentage token in a damage tooltip without an override', () => {
    expect(() => buildChampion(rawChampion('Garen'), [])).toThrow(/Garen E: percentage token @NearestEnemyBonus\*100@% in a damage tooltip has no formula. Add an override/);
  });

  it('damage formula without a damage type and without an override', () => {
    // Lux P is typed by its string table text; without that text it has no damage type.
    expect(() => buildChampion({ ...rawChampion('Lux'), strings: {} }, [])).toThrow(/Lux P: has damage formula\(s\) TotalDamage but no damage type/);
  });

  it('override fails if the data it expects is gone', () => {
    const raw = structuredClone(rawChampion('Jinx'));
    const rcp = raw.rcp as { spells: { spellKey: string; dynamicDescription: string }[] };
    rcp.spells[3].dynamicDescription = rcp.spells[3].dynamicDescription.replace('@DamageFloor@ to ', '');
    expect(() => buildChampion(raw)).toThrow(/effect DamageFloor not found/);
  });

  it('Jinx override fails if the tooltip no longer names travel (range would silently become a max-version choice)', () => {
    const raw = structuredClone(rawChampion('Jinx'));
    const rcp = raw.rcp as { spells: { spellKey: string; dynamicDescription: string }[] };
    expect(rcp.spells[3].dynamicDescription).toContain('travel time');
    rcp.spells[3].dynamicDescription = rcp.spells[3].dynamicDescription.replace('travel time', 'flight');
    expect(() => buildChampion(raw)).toThrow(/no longer finds the travel range/);
  });
});

describe('items', () => {
  it('maps the stats we need', () => {
    expect(item("Youmuu's Ghostblade").stats).toMatchObject({ ad: 55, lethality: 18 });
    expect(item("Serylda's Grudge").stats.armorPenPct).toBeCloseTo(0.35);
    expect(item('Void Staff').stats.magicPenPct).toBeCloseTo(0.4);
    expect(item("Sorcerer's Shoes").stats).toMatchObject({ magicPenFlat: 12, moveSpeed: 45 });
    expect(item('Black Cleaver').stats).toEqual({ hp: 400, ad: 45, abilityHaste: 20 });
    expect(item('Black Cleaver')).toMatchObject({ cost: 3000, completed: true });
    expect(item('B. F. Sword').completed).toBe(false);
  });

  it('logs and skips items CommunityDragon lacks', () => {
    const cd = Object.fromEntries(Object.entries(cdragon).filter(([, v]) => (v as { itemID: number }).itemID !== 3071));
    const logs: string[] = [];
    const out = adaptItems(cd, ddragon, (m) => logs.push(m));
    expect(out.find((i) => i.id === '3071')).toBeUndefined();
    expect(logs).toEqual(['item 3071 Black Cleaver: not in CommunityDragon, skipped']);
  });
});
