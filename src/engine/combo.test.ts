// Combo engine tests on real patch 16.24 data (built from the test fixtures). Expected values are hand-computed.
import { describe, expect, it } from 'vitest';
import { annieFixtureOverrides, rawChampion, rawItems } from '../data/__fixtures__/load.ts';
import { adaptItems } from '../data/cdragon/adapter.ts';
import { buildChampion } from '../data/build.ts';
import { OVERRIDES, landings } from '../data/overrides.ts';
import { runCombo, type ComboInput } from './combo.ts';
import { effectValue } from './formula.ts';
import type { Ranks } from './handlers/types.ts';
import type { Item } from './types.ts';

const { cdragon, ddragon } = rawItems();
const allItems = adaptItems(cdragon, ddragon);
const items = (...names: string[]): Item[] => names.map((n) => {
  const i = allItems.find((x) => x.name === n);
  if (!i) throw new Error(`fixture item ${n} missing`);
  return i;
});
const Garen = buildChampion(rawChampion('Garen'));
const Lux = buildChampion(rawChampion('Lux'));
const Jinx = buildChampion(rawChampion('Jinx'));
const Veigar = buildChampion(rawChampion('Veigar'));
const Vi = buildChampion(rawChampion('Vi'));
const Annie = buildChampion(rawChampion('Annie'), annieFixtureOverrides());
const Cassiopeia = buildChampion(rawChampion('Cassiopeia'));
const Rammus = buildChampion(rawChampion('Rammus'));
const Jax = buildChampion(rawChampion('Jax'));
const Pantheon = buildChampion(rawChampion('Pantheon'));
const Gangplank = buildChampion(rawChampion('Gangplank'));
const Twitch = buildChampion(rawChampion('Twitch'));
const Tristana = buildChampion(rawChampion('Tristana'));
const Gwen = buildChampion(rawChampion('Gwen'));
const Graves = buildChampion(rawChampion('Graves'));

const MAX: Ranks = { Q: 5, W: 5, E: 5, R: 3 };
const EARLY: Ranks = { Q: 3, W: 1, E: 1, R: 1 };
const dummy = (armor = 0, mr = 0, maxHp = 10_000, currentHp?: number) => ({ armor, mr, maxHp, currentHp });
const run = (o: Partial<ComboInput> & Pick<ComboInput, 'champion' | 'steps'>) =>
  runCombo({ level: 18, ranks: MAX, items: [], target: dummy(), ...o });
const early = (o: Partial<ComboInput> & Pick<ComboInput, 'champion' | 'steps'>) => run({ level: 6, ranks: EARLY, ...o });

describe('autos and crit', () => {
  it('plain auto is total AD, mitigated by armor', () => {
    const r = run({ champion: Garen, steps: ['auto'], target: dummy(100) });
    expect(r.total).toBeCloseTo(145.5 * 0.5, 3);
  });

  it('expected crit: AD * (1 + chance * (critDamage - 1))', () => {
    // AD 59 + 51 + 75 = 185; 25% crit, crit damage 1.75 + 0.30
    const r = run({ champion: Jinx, steps: ['auto'], items: items('Infinity Edge') });
    expect(r.total).toBeCloseTo(185 * (1 + 0.25 * 1.05), 3);
  });

  it('lethality is flat armor pen', () => {
    // AD 145.5 + 55; armor 100 - 18 = 82
    const r = run({ champion: Garen, steps: ['auto'], items: items("Youmuu's Ghostblade"), target: dummy(100) });
    expect(r.total).toBeCloseTo(200.5 * 100 / 182, 3);
  });
});

describe('Garen', () => {
  it('Q is the empowered attack and replaces an auto (never counted twice)', () => {
    // level 6: AD 69 + 4.5 * 3.95 = 86.775; Q3 = 90 + 1.5 AD = 220.1625
    const r = run({ champion: Garen, level: 6, ranks: EARLY, steps: ['Q', 'auto'], target: dummy(100) });
    expect(r.hits.map((h) => h.source)).toEqual(['Q', 'auto']);
    expect(r.bySource.Q).toBeCloseTo(220.1625 * 0.5, 3);
    expect(r.bySource.auto).toBeCloseTo(86.775 * 0.5, 3);
  });

  it('E: 9 spins at 18, +25% single-target bonus, 25% armor shred after 6 spins', () => {
    const perSpin = (16 + 0.52 * 145.5) * 1.25;
    const r = run({ champion: Garen, steps: ['E'], target: dummy(100) });
    expect(r.hits).toHaveLength(9);
    expect(r.total).toBeCloseTo(6 * perSpin * 0.5 + 3 * perSpin * (100 / 175), 1);
    expect(r.assumptions).toEqual([{ step: 0, ability: 'E', hit: 'TotalDamage', text: '9 spins (7 + 1 per 25% bonus attack speed, unconfirmed)', unconfirmed: true }]);
  });

  it('E spin count can be set per step (no assumption then)', () => {
    const perSpin = (16 + 0.52 * 145.5) * 1.25;
    const r = run({ champion: Garen, steps: [{ ability: 'E', hits: { TotalDamage: { repeat: 3 } } }] });
    expect(r.hits).toHaveLength(3);
    expect(r.total).toBeCloseTo(3 * perSpin, 3);
    expect(r.assumptions).toEqual([]);
  });

  it('R uses missing health from before the hit', () => {
    // 125 + 25% of (2000 - 800), true damage
    const r = run({ champion: Garen, level: 6, ranks: EARLY, steps: ['R'], target: dummy(300, 300, 2000, 800) });
    expect(r.total).toBeCloseTo(425, 3);
    expect(r.byType.true).toBeCloseTo(425, 3);
  });

  it('missing health grows as the combo lands', () => {
    const r = run({ champion: Garen, level: 6, ranks: EARLY, steps: ['Q', 'R'], target: dummy(0, 0, 2000) });
    expect(r.bySource.R).toBeCloseTo(125 + 0.25 * 220.1625, 3);
  });
});

describe('Lux', () => {
  // level 6: AD 54 + 3.3 * 3.95 = 67.035, passive 70, Q3 160, E1 65, R1 300
  it('abilities mark, the next auto detonates the passive', () => {
    const r = run({ champion: Lux, level: 6, ranks: EARLY, steps: ['Q', 'E', 'auto', 'R'] });
    expect(r.bySource).toMatchObject({ Q: 160, E: 65, P: 70, R: 300 });
    expect(r.total).toBeCloseTo(662.035, 3);
  });

  it('Final Spark detonates an existing mark', () => {
    const r = run({ champion: Lux, level: 6, ranks: EARLY, steps: ['Q', 'R'] });
    expect(r.hits.map((h) => h.source)).toEqual(['Q', 'R', 'P']);
    expect(r.total).toBeCloseTo(530, 3);
  });

  it('magic pen: % then flat', () => {
    // AP 95; MR 100 * 0.6 - 12 = 48; Q5 = 240 + 0.75 * 95
    const r = run({ champion: Lux, steps: ['Q'], items: items('Void Staff', "Sorcerer's Shoes"), target: dummy(0, 100) });
    expect(r.total).toBeCloseTo((240 + 71.25) * 100 / 148, 3);
  });
});

describe('Jinx', () => {
  it('Q toggles rockets: later autos deal RocketDamage instead of AD', () => {
    // AD 175: auto 175, rockets 1.1 * 175
    const r = run({ champion: Jinx, steps: ['auto', 'Q', 'auto', 'auto', 'Q', 'auto'], items: items('B. F. Sword', 'Pickaxe') });
    expect(r.hits.map((h) => h.source)).toEqual(['auto', 'Q', 'Q', 'auto']);
    expect(r.bySource.Q).toBeCloseTo(2 * 192.5, 3);
    expect(r.bySource.auto).toBeCloseTo(2 * 175, 3);
  });

  it('R ramps with travel (default max travel, listed as an assumption); missing-health part does not', () => {
    // R3, 65 bonus AD: floor 50 + 0.12 * 65 = 57.8, max 500 + 1.2 * 65 = 578; 35% of 2000 missing = 700
    const base = { champion: Jinx, items: items('B. F. Sword', 'Pickaxe'), target: dummy(0, 0, 3000, 1000) };
    const full = run({ ...base, steps: ['R'] });
    expect(full.total).toBeCloseTo(578 + 700, 3);
    expect(full.assumptions).toEqual([{ step: 0, ability: 'R', hit: 'DamageFloor', text: 'max travel' }]);
    expect(run({ ...base, steps: [{ ability: 'R', hits: { DamageFloor: { at: 0 } } }] }).total).toBeCloseTo(57.8 + 700, 3);
    expect(run({ ...base, steps: [{ ability: 'R', hits: { DamageFloor: { at: 0.5 } } }] }).total).toBeCloseTo(317.9 + 700, 3);
  });
});

// Level 6, ranks Q3 W1 E1 R1, no items (0 AP, 0 bonus AD), 0 resists unless stated.
describe('hits: versions, ranges, repeats, conditions', () => {

  it('Veigar R: min 175 to max 350, by the target missing health before the hit, maxed at 67% missing', () => {
    const at = (currentHp: number) => early({ champion: Veigar, steps: ['R'], target: dummy(0, 0, 1000, currentHp) });
    expect(at(1000).total).toBeCloseTo(175, 3);
    expect(at(500).total).toBeCloseTo(175 + 175 * (0.5 / 0.67), 3);
    expect(at(300).total).toBeCloseTo(350, 3);
    expect(at(500).assumptions).toEqual([]); // read from the target, nothing assumed
  });

  it('Vi Q: Q3 = 80 uncharged, 200 at full charge (default, listed), 140 at half charge', () => {
    const full = early({ champion: Vi, steps: ['Q'] });
    expect(full.total).toBeCloseTo(200, 3);
    expect(full.assumptions).toEqual([{ step: 0, ability: 'Q', hit: 'TotalDamage', text: 'full charge' }]);
    expect(early({ champion: Vi, steps: [{ ability: 'Q', hits: { TotalDamage: { at: 0 } } }] }).total).toBeCloseTo(80, 3);
    expect(early({ champion: Vi, steps: [{ ability: 'Q', hits: { TotalDamage: { at: 0.5 } } }] }).total).toBeCloseTo(140, 3);
  });

  it('Annie R: 150 burst, then Tibbers ticks of 10 as separate damage instances; default 3 s window', () => {
    const r = early({ champion: Annie, steps: ['R'] });
    expect(r.hits.map((h) => h.total)).toEqual([150, 10, 10, 10]);
    expect(r.assumptions).toEqual([{ step: 0, ability: 'R', hit: 'TibbersAuraDamage', text: '3 ticks: 3 s damage-over-time window at 1/s (tick rate assumed)', unconfirmed: true }]);
    expect(early({ champion: Annie, steps: ['R'], dotWindow: 10 }).total).toBeCloseTo(250, 3);
    expect(early({ champion: Annie, steps: ['R'], dotWindow: 60 }).total).toBeCloseTo(150 + 45 * 10, 3); // capped by TibbersLifetime 45
    const set = early({ champion: Annie, steps: [{ ability: 'R', hits: { TibbersAuraDamage: { repeat: 5 } } }] });
    expect(set.total).toBeCloseTo(200, 3);
    expect(set.assumptions).toEqual([]);
  });

  it('Cassiopeia E: 70.59 + 20 bonus when poisoned (assumed), separate damage instances', () => {
    // BasicDamage at level 6: 50 + 5 * 4.1176 = 70.588; BonusPoisonedDamage rank 1: 20
    const r = early({ champion: Cassiopeia, steps: ['E'] });
    expect(r.hits.map((h) => h.total)).toEqual([expect.closeTo(70.588, 2), expect.closeTo(20, 6)]);
    expect(r.assumptions).toEqual([{ step: 0, ability: 'E', hit: 'BonusPoisonedDamage', text: 'assumed: the enemy is Poisoned' }]);
    const notPoisoned = early({ champion: Cassiopeia, steps: [{ ability: 'E', hits: { BonusPoisonedDamage: { when: false } } }] });
    expect(notPoisoned.total).toBeCloseTo(70.588, 2);
    expect(notPoisoned.assumptions).toEqual([]);
  });

  it('Anivia Q (override "when"): 90 pass-through + 130 explosion at Q3, explosion assumed; 90 when it does not detonate on the target', () => {
    const anivia = buildChampion(rawChampion('Anivia'));
    const r = early({ champion: anivia, steps: ['Q'] });
    expect(r.hits.map((h) => h.total)).toEqual([90, 130]);
    expect(r.assumptions).toEqual([{ step: 0, ability: 'Q', hit: 'TotalExplosionDamage', text: 'assumed: the ice detonates on the target' }]);
    expect(early({ champion: anivia, steps: [{ ability: 'Q', hits: { TotalExplosionDamage: { when: false } } }] }).total).toBe(90);
  });

  it('assumptions are collected across steps, with the step index', () => {
    const r = early({ champion: Cassiopeia, steps: ['E', 'E'] });
    expect(r.assumptions.map((a) => a.step)).toEqual([0, 1]);
  });

  // Synthetic W (no champion handler), so every number is obvious: versions 100 / 300, a 40-per-second hit ticking twice a second for 2.5 s.
  const synthetic = () => {
    const c = structuredClone(Garen);
    c.id = 'Synthetic';
    const flat = (id: string, v: number) => ({ id, damageType: 'true' as const, parts: [{ kind: 'rank' as const, values: [v, v, v, v, v] }] });
    c.abilities.W.values.Duration = [2.5, 2.5, 2.5, 2.5, 2.5];
    c.abilities.W.hits = [
      { id: 'Strike', variants: [{ id: 'base', effects: [flat('Strike', 100)] }, { id: 'Empowered', effects: [flat('Empowered', 300)] }], defaultVariant: 'Empowered' },
      { id: 'Burn', variants: [{ id: 'base', effects: [flat('Burn', 40)] }], repeat: { ticksPerSecond: 2, tickRateFromData: true, durationValue: 'Duration' } },
    ];
    return c;
  };

  it('default version is used and listed; a chosen version is not listed', () => {
    const r = run({ champion: synthetic(), steps: ['W'], dotWindow: 0 });
    expect(r.hits.map((h) => h.total)).toEqual([300]);
    expect(r.assumptions.map((a) => a.text)).toEqual(['Empowered version', '0 ticks: 0 s damage-over-time window at 2/s']);
    const base = run({ champion: synthetic(), steps: [{ ability: 'W', hits: { Strike: { variant: 'base' }, Burn: { repeat: 0 } } }] });
    expect(base.total).toBe(100);
    expect(base.assumptions).toEqual([]);
  });

  it('tick rate from data: 40/s at 2 ticks/s = 20 per tick; whole ticks only, capped by a fractional duration', () => {
    const one = run({ champion: synthetic(), steps: [{ ability: 'W', hits: { Strike: { variant: 'base' } } }], dotWindow: 1 });
    expect(one.hits.map((h) => h.total)).toEqual([100, 20, 20]); // 1 s window x 2/s = 2 ticks
    const capped = run({ champion: synthetic(), steps: [{ ability: 'W', hits: { Strike: { variant: 'base' } } }] });
    expect(capped.hits).toHaveLength(1 + 5); // 3 s window, capped at 2.5 s x 2/s = 5 ticks
    expect(capped.assumptions.map((a) => a.text)).toEqual(['5 ticks: 2.5 s (full duration) at 2/s']);
  });

  it('bad choices fail loudly', () => {
    expect(() => early({ champion: Vi, steps: [{ ability: 'Q', hits: { TotalDamage: { at: 0.5, variant: 'max' } } }] })).toThrow(/either 'variant' or 'at'/);
    expect(() => early({ champion: Vi, steps: [{ ability: 'Q', hits: { Nope: {} } }] })).toThrow('Vi Q: no hit Nope (hits: TotalDamage)');
    expect(() => early({ champion: Vi, steps: [{ ability: 'Q', hits: { TotalDamage: { at: 2 } } }] })).toThrow(/'at' must be 0..1/);
    expect(() => early({ champion: Veigar, steps: [{ ability: 'R', hits: { MinDamage: { at: 0.5 } } }] })).toThrow(/only applies to a charge or travel range/);
    expect(() => early({ champion: Vi, steps: [{ ability: 'Q', hits: { TotalDamage: { variant: 'huge' } } }] })).toThrow(/no version huge \(versions: min, max\)/);
    expect(() => early({ champion: Annie, steps: [{ ability: 'R', hits: { TibbersAuraDamage: { repeat: 1.5 } } }] })).toThrow(/whole number/);
  });
});

describe('values of another ability (rankOf)', () => {
  // Rammus R tooltip: 150/250/350 (+60% AP); during Powerball, plus Q's Powerball damage 80/120/160/200/240 (+100% AP) at Q's rank.
  it('Rammus R during Powerball adds Q\'s damage at Q\'s rank, not R\'s', () => {
    const at = (Q: number) => run({ champion: Rammus, level: 11, ranks: { Q, W: 1, E: 1, R: 2 }, steps: ['R'] }).total;
    expect(at(3)).toBeCloseTo(250 + 160, 3);
    expect(at(1)).toBeCloseTo(250 + 80, 3);
  });

  it('Rammus R with Q unlearned: no Powerball, so its condition defaults to not met (rank-0 value 40 not added)', () => {
    const r = run({ champion: Rammus, level: 11, ranks: { Q: 0, W: 3, E: 3, R: 2 }, steps: ['R'] });
    expect(r.total).toBeCloseTo(250, 3);
    expect(r.assumptions.map((x) => x.text)).toContain('assumed not: used during Powerball (Q not learned)');
  });

  it('Rammus R Powerball part scales with 100% AP at Q\'s rank', () => {
    const hit = Rammus.abilities.R.hits.find((h) => h.condition)!;
    const st = { base: {}, bonus: {}, total: { ap: 100 } } as unknown as Parameters<typeof effectValue>[1]['stats'];
    expect(effectValue(hit.variants[0].effects[0], { rank: 2, level: 11, stats: st, ranks: { Q: 3, W: 1, E: 1, R: 2 } })).toBeCloseTo(160 + 100, 3);
  });

  const stats = { base: {}, bonus: {}, total: {} } as unknown as Parameters<typeof effectValue>[1]['stats'];
  const e = (rankOf: 'P' | 'Q', values: number[]) => ({ id: 'x', damageType: 'magic' as const, parts: [{ kind: 'rank' as const, values }], rankOf });

  it('arrays start at rank 0, so an unleveled ability reads its first value', () => {
    expect(effectValue(e('Q', [10, 20, 30]), { rank: 3, level: 1, stats, ranks: { Q: 0, W: 0, E: 0, R: 3 } })).toBe(10);
    expect(effectValue(e('Q', [10, 20, 30]), { rank: 3, level: 1, stats, ranks: { Q: 2, W: 0, E: 0, R: 3 } })).toBe(30);
  });

  it('the passive counts as rank 1; another ability\'s rank needs ranks', () => {
    expect(effectValue(e('P', [5, 7]), { rank: 3, level: 1, stats })).toBe(7);
    expect(() => effectValue(e('Q', [10, 20]), { rank: 1, level: 1, stats })).toThrow(/uses Q's rank, but no ranks were given/);
  });
});

describe('separate-hit batch 2026-12-15', () => {
  it('Jax R: the passive on-hit (130 at rank 2, the ability\'s first hit, as for Vi W) and the lantern slam (175 at rank 2)', () => {
    const r = run({ champion: Jax, level: 11, ranks: { Q: 2, W: 3, E: 3, R: 2 }, steps: ['R'] });
    expect(r.hits.map((h) => h.total)).toEqual([expect.closeTo(130, 3), expect.closeTo(175, 3)]);
  });

  it('Pantheon R: Q\'s spear at Q\'s rank (Q 3: 130), then the meteor at R\'s rank (R 1: 300); no bonus AD or AP', () => {
    const r = run({ champion: Pantheon, level: 11, ranks: { Q: 3, W: 3, E: 3, R: 1 }, steps: ['R'] });
    expect(r.hits.map((h) => h.total)).toEqual([expect.closeTo(130, 3), expect.closeTo(300, 3)]);
  });
});

describe('landing counts and stacks', () => {
  const R1: Ranks = { Q: 1, W: 1, E: 1, R: 1 };

  it('Gangplank R: 12 waves of 40 magic at rank 1 (no AP), then Death\'s Daughter 120 true (condition met by default)', () => {
    const r = run({ champion: Gangplank, level: 6, ranks: R1, steps: ['R'] });
    expect(r.hits).toHaveLength(13);
    expect(r.byType).toEqual({ physical: 0, magic: expect.closeTo(480, 3), true: expect.closeTo(120, 3) });
    expect(r.assumptions.map((a) => a.text)).toEqual(['12 waves hit (without the Fire at Will upgrade)', "assumed: Death's Daughter upgrade bought"]);
  });

  it('Gangplank R: the step sets 18 waves (Fire at Will) and no Death\'s Daughter; 0 waves lands none', () => {
    const r = run({ champion: Gangplank, level: 6, ranks: R1, steps: [{ ability: 'R', hits: { OneWaveDamage: { repeat: 18 }, DeathsDaughterDamage: { when: false } } }] });
    expect(r.byType).toEqual({ physical: 0, magic: expect.closeTo(720, 3), true: 0 });
    expect(r.assumptions).toEqual([]);
    const none = run({ champion: Gangplank, level: 6, ranks: R1, steps: [{ ability: 'R', hits: { OneWaveDamage: { repeat: 0 }, DeathsDaughterDamage: { when: false } } }] });
    expect(none.hits).toEqual([]);
  });

  it('Twitch E rank 1, Pickaxe + Rod: one hit; 6 stacks = 20 + 6 x (15 + 35% of 25 bonus AD) physical and 6 x 35% of 65 AP magic', () => {
    const r = run({ champion: Twitch, level: 6, ranks: R1, steps: ['E'], items: items('Pickaxe', 'Needlessly Large Rod') });
    expect(r.hits).toHaveLength(1);
    expect(r.byType.physical).toBeCloseTo(20 + 6 * 23.75, 3);
    expect(r.byType.magic).toBeCloseTo(6 * 22.75, 3);
    const none = run({ champion: Twitch, level: 6, ranks: R1, steps: [{ ability: 'E', hits: { BaseDamage: { variant: 'base' } } }], items: items('Pickaxe', 'Needlessly Large Rod') });
    expect(none.total).toBeCloseTo(20, 3);
  });

  it('Gwen Q rank 1, no AP: 5 small snips of 10, then the final snip of 60', () => {
    const r = run({ champion: Gwen, level: 6, ranks: R1, steps: ['Q'] });
    expect(r.hits.map((h) => h.total)).toEqual([10, 10, 10, 10, 10, 60].map((x) => expect.closeTo(x, 3)));
  });

  it('Gwen R rank 1, no AP: 30 per needle; default 5 needles (150), the first cast 1 needle', () => {
    expect(run({ champion: Gwen, level: 6, ranks: R1, steps: ['R'] }).total).toBeCloseTo(150, 3);
    expect(run({ champion: Gwen, level: 6, ranks: R1, steps: [{ ability: 'R', hits: { TotalDamage: { variant: 'base' } } }] }).total).toBeCloseTo(30, 3);
  });

  it('Graves P: one first bullet, then 3 more bullets', () => {
    expect(Graves.abilities.P.hits.map((h) => [h.id, h.count?.default])).toEqual([['SingleBulletDamage', undefined], ['MultiBulletDamage', 3]]);
  });

  it('Twitch P: the 6-stack damage per second is the default version', () => {
    expect(Twitch.abilities.P.hits.map((h) => [h.id, h.defaultVariant])).toEqual([['DamagePerSecond', 'DamagePerSecondMax']]);
  });

  it('Tristana E rank 1, Pickaxe: bomb 60 + 80% of 25 bonus AD = 80, doubled at 4 stacks (default); the on-kill splash is gone', () => {
    const max = run({ champion: Tristana, level: 6, ranks: R1, steps: ['E'], items: items('Pickaxe') });
    expect(max.hits.map((h) => h.total)).toEqual([expect.closeTo(160, 3)]);
    const none = run({ champion: Tristana, level: 6, ranks: R1, steps: [{ ability: 'E', hits: { ActiveDamage: { variant: 'base' } } }], items: items('Pickaxe') });
    expect(none.total).toBeCloseTo(80, 3);
  });

  it('a landing count on a hit with a handler repeat (Garen E spins) throws', () => {
    const g = structuredClone(Garen);
    g.abilities.E.hits[0].count = { default: 2, label: 'x' };
    expect(() => run({ champion: g, steps: ['E'] })).toThrow(/handler repeat and a landing count/);
  });

  it('landings refuses a data value that differs by rank, and a hit that already has a condition', () => {
    const others = OVERRIDES.filter((o) => !(o.champion === 'Gangplank' && o.why.includes('every wave')));
    expect(() => buildChampion(rawChampion('Gangplank'), [...others, landings('Gangplank', 'R', 't', { OneWaveDamage: { times: 'DamagePerWave', label: 'w' } })])).toThrow(/differs by rank/);
    expect(() => buildChampion(rawChampion('Gangplank'), [...OVERRIDES, landings('Gangplank', 'R', 't', { DeathsDaughterDamage: { times: 1, label: 'w' } })])).toThrow(/already repeats or has a condition/);
  });
});

describe('item passives', () => {
  it("Rabadon's amplifies total AP once, even if bought twice", () => {
    const one = run({ champion: Lux, steps: ['Q'], items: items("Rabadon's Deathcap", 'Needlessly Large Rod') });
    expect(one.stats.total.ap).toBeCloseTo(195 * 1.3, 3);
    expect(one.total).toBeCloseTo(240 + 0.75 * 253.5, 3);
    const two = run({ champion: Lux, steps: ['Q'], items: items("Rabadon's Deathcap", "Rabadon's Deathcap") });
    expect(two.stats.total.ap).toBeCloseTo(260 * 1.3, 3);
  });

  it('Black Cleaver shreds 6% armor per physical hit (after the hit)', () => {
    // AD 145.5 + 45 = 190.5; second auto sees 94 armor
    const r = run({ champion: Garen, steps: ['auto', 'auto'], items: items('Black Cleaver'), target: dummy(100) });
    expect(r.hits[0].total).toBeCloseTo(95.25, 3);
    expect(r.hits[1].total).toBeCloseTo(190.5 * 100 / 194, 2);
  });

  it('Black Cleaver caps at 5 stacks and stacks with Garen E shred', () => {
    const r = run({ champion: Garen, steps: ['E'], items: items('Black Cleaver'), target: dummy(100) });
    // last spin: armor 100 * (1 - 0.30) * (1 - 0.25) = 52.5
    expect(r.hits[8].total / r.hits[8].raw.physical).toBeCloseTo(100 / 152.5, 2);
  });
});

describe('one ability hit is one damage instance', () => {
  it('Jinx R + Black Cleaver: 1 stack, the whole rocket uses the original armor', () => {
    // AD 59 + 51 + 45 = 155 (45 bonus): R3 = 500 + 1.2 * 45 = 554, plus 35% of 2000 missing = 700
    const r = run({ champion: Jinx, steps: ['R', 'auto'], items: items('Black Cleaver'), target: dummy(100, 0, 3000, 1000) });
    expect(r.hits).toHaveLength(2);
    expect(r.hits[0].total).toBeCloseTo((554 + 700) * 0.5, 2);
    expect(r.hits[1].total).toBeCloseTo(155 * 100 / 194, 2); // 94 armor: exactly one 6% stack
  });

  it('a hit mixing physical and magic parts is mitigated against the state before the hit', () => {
    const mixed = structuredClone(Garen);
    mixed.id = 'Mixed'; // no champion handler
    const rank = (v: number) => [v, v, v, v, v];
    mixed.abilities.W.hits = [{ id: 'A', variants: [{ id: 'base', effects: [
      { id: 'A', damageType: 'physical', parts: [{ kind: 'rank', values: rank(100) }] },
      { id: 'B', damageType: 'magic', parts: [{ kind: 'rank', values: rank(100) }] },
      { id: 'C', damageType: 'physical', parts: [{ kind: 'rank', values: rank(100) }] },
    ] }] }];
    const r = run({ champion: mixed, steps: ['W', 'W'], items: items('Black Cleaver'), target: dummy(100, 100) });
    expect(r.hits[0].raw).toEqual({ physical: 200, magic: 100, true: 0 });
    expect(r.hits[0].dealt.physical).toBeCloseTo(100, 6); // both physical parts at 100 armor
    expect(r.hits[0].dealt.magic).toBeCloseTo(50, 6);
    expect(r.hits[1].dealt.physical).toBeCloseTo(200 * 100 / 194, 6); // the hit added exactly one stack
    expect(r.byType.magic).toBeCloseTo(100, 6);
  });
});

describe('hit labels and flags for the UI', () => {
  it('each ability hit carries its hit id and landing number; autos and items carry none', () => {
    // Garen E at 18: 9 spins of the one hit TotalDamage; Black Cleaver deals no hit of its own.
    const r = run({ champion: Garen, steps: ['auto', 'E'] });
    expect(r.hits.map((h) => [h.source, h.hit, h.landing])).toEqual([
      ['auto', undefined, undefined],
      ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => ['E', 'TotalDamage', n]),
    ]);
  });

  it('two hits of one cast each count landings from 1 (Annie R burst, then 3 Tibbers ticks)', () => {
    const r = early({ champion: Annie, steps: ['R'] });
    expect(r.hits.map((h) => [h.hit, h.landing])).toEqual([['InitialBurstDamage', 1], ['TibbersAuraDamage', 1], ['TibbersAuraDamage', 2], ['TibbersAuraDamage', 3]]);
  });

  it('a passive proc from a handler names its hit (Lux detonation)', () => {
    const r = run({ champion: Lux, level: 6, ranks: EARLY, steps: ['Q', 'auto'] });
    expect(r.hits.map((h) => [h.source, h.hit, h.landing])).toEqual([['Q', Lux.abilities.Q.hits[0].id, 1], ['auto', undefined, undefined], ['P', Lux.abilities.P.hits[0].id, 1]]);
  });

  it('attack marks basic attacks, including toggled rockets (source Q), but not casts', () => {
    const r = run({ champion: Jinx, steps: ['auto', 'Q', 'auto', 'R'] });
    expect(r.hits.map((h) => [h.source, h.attack, h.hit, h.landing])).toEqual([['auto', true, undefined, undefined], ['Q', true, Jinx.abilities.Q.hits[0].id, 1], ['R', undefined, Jinx.abilities.R.hits[0].id, 1]]);
    // Garen Q is a cast step, even though it replaces an auto.
    expect(run({ champion: Garen, steps: ['Q'] }).hits[0].attack).toBeUndefined();
  });

  it('verified is copied from the ability hit; shipped data has none, so every ability hit is unverified', () => {
    expect(run({ champion: Jinx, steps: ['R'] }).hits[0].verified).toBeUndefined();
    const c = structuredClone(Jinx);
    c.abilities.R.hits[0].verified = true;
    expect(run({ champion: c, steps: ['R'] }).hits[0].verified).toBe(true);
  });

  it('only defaults resting on unchecked rules are unconfirmed (Garen E spin rule, assumed tick rate)', () => {
    expect(run({ champion: Jinx, steps: ['R'] }).assumptions[0].unconfirmed).toBeUndefined(); // max travel: a plain default
    expect(early({ champion: Cassiopeia, steps: ['E'] }).assumptions[0].unconfirmed).toBeUndefined();
    expect(run({ champion: Garen, steps: ['E'] }).assumptions[0].unconfirmed).toBe(true);
  });
});

describe('non-damaging abilities', () => {
  it.each([['Lux', Lux], ['Garen', Garen]] as const)('%s W (shield) produces no hits', (_, champion) => {
    const r = run({ champion, steps: ['W'], items: items('Black Cleaver') });
    expect(r.hits).toEqual([]);
    expect(r.total).toBe(0);
  });
});

describe('rank validation', () => {
  const none: Ranks = { Q: 0, W: 0, E: 0, R: 0 };
  it('level 1 with R1', () => {
    expect(() => run({ champion: Lux, level: 1, ranks: { ...none, R: 1 }, steps: [] })).toThrow('Lux level 1: R rank 1 needs level 6');
  });
  it('level 5 with Q5', () => {
    expect(() => run({ champion: Lux, level: 5, ranks: { ...none, Q: 5 }, steps: [] })).toThrow('Lux level 5: Q rank 5 needs level 9');
  });
  it('more points than the level gives', () => {
    expect(() => run({ champion: Lux, level: 6, ranks: { Q: 3, W: 2, E: 1, R: 1 }, steps: [] })).toThrow('Lux level 6: ranks add up to 7, but only 6 skill points are available');
  });
  it('rank above the ability maximum', () => {
    expect(() => run({ champion: Lux, ranks: { ...MAX, R: 4 }, steps: [] })).toThrow('Lux level 18: R rank must be 0..3, got 4');
  });
  it('valid: level 18 with every ability maxed', () => {
    expect(run({ champion: Lux, level: 18, ranks: MAX, steps: ['Q', 'W', 'E', 'R'] }).total).toBeGreaterThan(0);
  });
  it('using an ability with rank 0', () => {
    expect(() => run({ champion: Lux, ranks: { ...MAX, R: 0 }, steps: ['R'] })).toThrow(/rank 0/);
  });
});
