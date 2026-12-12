import { describe, expect, it } from 'vitest';
import { CHAMPION_HANDLERS } from '../engine/handlers/champions.ts';
import { effectValue } from '../engine/formula.ts';
import { statsAt } from '../engine/stats.ts';
import type { AbilityKey, Champion, Item, Part } from '../engine/types.ts';
import { rawChampion, rawItems } from './__fixtures__/load.ts';
import { AdapterError, adaptChampion, adaptItems, effectsFromTooltip, resolveCalc, spellContext, type SpellContext } from './cdragon/adapter.ts';
import { buildChampion } from './build.ts';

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
  const effect = c.abilities[key].effects.find((e) => e.id === id);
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
    const spins = (s: Setup) => CHAMPION_HANDLERS.Garen.hits!.E!({ ability: g.abilities.E, rank: s.ranks.E, stats: statsAt(g, s.level, s.items.map(item)) });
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

  it('damage types come from tooltip tags', () => {
    expect(champs.Garen.abilities.R.effects.map((e) => e.damageType)).toEqual(['true', 'true']);
    expect(champs.Lux.abilities.P.effects[0].damageType).toBe('magic');
    expect(champs.Jinx.abilities.E.effects[0].damageType).toBe('magic');
    expect(champs.Jinx.abilities.W.effects[0].damageType).toBe('physical');
    expect(champs.Lux.abilities.W.effects).toEqual([]); // shield, not damage
  });

  it('Garen R: base true damage + 25/30/35% missing health', () => {
    const [base, exec] = champs.Garen.abilities.R.effects;
    expect(base.parts).toEqual([{ kind: 'rank', values: [125, 200, 275] }]);
    expect(exec.parts[0]).toMatchObject({ kind: 'targetHealth', of: 'missing' });
    const stats = statsAt(champs.Garen, 6);
    expect(effectValue(exec, { rank: 1, level: 6, stats, target: { maxHp: 2000, currentHp: 800 } })).toBeCloseTo(300, 1);
  });

  it('Jinx R ramps from 10% to 100% with travel; missing-health part does not ramp', () => {
    const r = champs.Jinx.abilities.R;
    expect(r.effects.map((e) => e.id)).toEqual(['DamageMax', 'PercentDamage']);
    const max = r.effects[0];
    expect(max.ramp).toEqual({ param: 'rocketTravel', minFraction: 0.1 });
    const stats = statsAt(champs.Jinx, 18, [item('B. F. Sword'), item('Pickaxe')]);
    const at = (t: number) => effectValue(max, { rank: 3, level: 18, stats, params: { rocketTravel: t } });
    expect(at(0)).toBeCloseTo(57.8, 1);
    expect(at(1)).toBeCloseTo(578, 1);
    const pct = effectValue(r.effects[1], { rank: 3, level: 18, stats, target: { maxHp: 3000, currentHp: 1000 }, params: { rocketTravel: 0 } });
    expect(pct).toBeCloseTo(700, 1); // 35% of 2000 missing
  });

  it('Garen E nearest-enemy bonus moved to the handler', () => {
    const g = champs.Garen;
    expect(g.abilities.E.effects.map((e) => e.id)).toEqual(['TotalDamage']);
    const m = CHAMPION_HANDLERS.Garen.damageMultiplier!.E!({ ability: g.abilities.E, rank: 1, stats: statsAt(g, 1) });
    expect(m).toBeGreaterThan(1);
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

describe('failures are loud', () => {
  const ctx = (part: object): SpellContext => ({
    where: 'Test X', maxRank: 1, values: {}, tags: [],
    calcs: { C: { __type: 'GameCalculation', mFormulaParts: [part] } },
  });

  it('unknown stat code', () => {
    expect(() => resolveCalc(ctx({ __type: 'StatByCoefficientCalculationPart', mStat: 42, mCoefficient: 1 }), 'C')).toThrow(/unknown stat code 42/);
  });

  it('stat code 9 stays refused until a test pins it', () => {
    expect(() => resolveCalc(ctx({ __type: 'StatByCoefficientCalculationPart', mStat: 9, mCoefficient: 1 }), 'C')).toThrow(/unconfirmed/);
  });

  it('unsupported formula part', () => {
    expect(() => resolveCalc(ctx({ __type: 'BuffCounterByCoefficientCalculationPart' }), 'C')).toThrow(AdapterError);
  });

  it('percentage token in a damage tooltip without an override', () => {
    expect(() => buildChampion(rawChampion('Garen'), [])).toThrow(/Garen E: percentage token @NearestEnemyBonus\*100@% in a damage tooltip has no formula. Add an override/);
  });

  it('damage formula without a damage type and without an override', () => {
    expect(() => buildChampion(rawChampion('Lux'), [])).toThrow(/Lux P: has damage formula\(s\) TotalDamage but no damage type/);
  });

  it('override fails if the data it expects is gone', () => {
    const raw = structuredClone(rawChampion('Jinx'));
    const rcp = raw.rcp as { spells: { spellKey: string; dynamicDescription: string }[] };
    rcp.spells[3].dynamicDescription = rcp.spells[3].dynamicDescription.replace('@DamageFloor@ to ', '');
    expect(() => buildChampion(raw)).toThrow(/effect DamageFloor not found/);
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
