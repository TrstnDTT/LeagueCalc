// Combo engine tests on real patch 16.24 data (built from the test fixtures). Expected values are hand-computed.
import { describe, expect, it } from 'vitest';
import { rawChampion, rawItems } from '../data/__fixtures__/load.ts';
import { adaptItems } from '../data/cdragon/adapter.ts';
import { buildChampion } from '../data/build.ts';
import { runCombo, type ComboInput } from './combo.ts';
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

const MAX: Ranks = { Q: 5, W: 5, E: 5, R: 3 };
const EARLY: Ranks = { Q: 3, W: 1, E: 1, R: 1 };
const dummy = (armor = 0, mr = 0, maxHp = 10_000, currentHp?: number) => ({ armor, mr, maxHp, currentHp });
const run = (o: Partial<ComboInput> & Pick<ComboInput, 'champion' | 'steps'>) =>
  runCombo({ level: 18, ranks: MAX, items: [], target: dummy(), ...o });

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

  it('R ramps with travel; missing-health part does not', () => {
    const base = { champion: Jinx, steps: ['R'] as const, items: items('B. F. Sword', 'Pickaxe'), target: dummy(0, 0, 3000, 1000) };
    expect(run({ ...base, steps: [...base.steps] }).total).toBeCloseTo(578 + 700, 3);
    expect(run({ ...base, steps: [...base.steps], params: { rocketTravel: 0 } }).total).toBeCloseTo(57.8 + 700, 3);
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
    expect(r.hits[0].dealt).toBeCloseTo(95.25, 3);
    expect(r.hits[1].dealt).toBeCloseTo(190.5 * 100 / 194, 2);
  });

  it('Black Cleaver caps at 5 stacks and stacks with Garen E shred', () => {
    const r = run({ champion: Garen, steps: ['E'], items: items('Black Cleaver'), target: dummy(100) });
    // last spin: armor 100 * (1 - 0.30) * (1 - 0.25) = 52.5
    expect(r.hits[8].dealt / r.hits[8].raw).toBeCloseTo(100 / 152.5, 2);
  });
});

describe('input checks', () => {
  it('rejects using an unranked ability or an impossible rank', () => {
    expect(() => run({ champion: Lux, ranks: { ...MAX, R: 0 }, steps: ['R'] })).toThrow(/rank 0/);
    expect(() => run({ champion: Lux, ranks: { ...MAX, R: 4 }, steps: [] })).toThrow(/rank must be/);
  });
});
