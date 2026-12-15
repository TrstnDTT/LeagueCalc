import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { rawChampion } from '../data/__fixtures__/load.ts';
import { buildChampion } from '../data/build.ts';
import { runCombo, type ComboInput } from '../engine/combo.ts';
import type { Item, Manifest } from '../engine/types.ts';
import { topBuilds } from './search.ts';

const Garen = buildChampion(rawChampion('Garen'));
const Lux = buildChampion(rawChampion('Lux'));
const Jinx = buildChampion(rawChampion('Jinx'));

const item = (id: string, ad: number, cost: number, groups?: Record<string, number>): Item =>
  ({ id, name: id, cost, completed: true, stats: { ad }, values: {}, ...(groups && { groups }) });

// Garen level 1, no ranks, one auto on a 0-armor target: damage = base AD + items' AD (no crit, no mitigation).
const oneAuto: ComboInput = { champion: Garen, level: 1, ranks: { Q: 0, W: 0, E: 0, R: 0 }, items: [], target: { maxHp: 5000, armor: 0, mr: 0 }, steps: ['auto'] };
const base = Garen.ad.base;

describe('topBuilds, hand-computed', () => {
  const pool = [
    item('A', 10, 100),
    item('B', 30, 300),
    item('C', 30, 200),
    item('E', 40, 500, { G: 1 }),
    item('F', 35, 400, { G: 1 }),
    { ...item('D', 0, 50), stats: { ap: 50 } }, // AP adds nothing to an auto: dropped
    { ...item('U', 99, 10), completed: false }, // not finished: never offered
  ];

  it('ranks by damage, then cost, and keeps group limits', () => {
    // E+F (75 AD) is the most AD but both are in group G (max 1).
    // Best: E+C = 40+30 = 70 AD, 700 gold; E+B also 70 AD but 800 gold; then F+C = 35+30 = 65 AD, 600 gold.
    expect(topBuilds(oneAuto, pool, [], { size: 2 })).toEqual([
      { itemIds: ['E', 'C'], total: base + 70, cost: 700 },
      { itemIds: ['E', 'B'], total: base + 70, cost: 800 },
      { itemIds: ['F', 'C'], total: base + 65, cost: 600 },
    ]);
  });

  it('keeps locked items first and fills the rest', () => {
    // A locked (10 AD) + the best other item E (40 AD) = 50 AD, 600 gold; then A+F = 45 AD, then A+B/A+C = 40 AD (C cheaper).
    expect(topBuilds(oneAuto, pool, ['A'], { size: 2 })).toEqual([
      { itemIds: ['A', 'E'], total: base + 50, cost: 600 },
      { itemIds: ['A', 'F'], total: base + 45, cost: 500 },
      { itemIds: ['A', 'C'], total: base + 40, cost: 300 },
    ]);
  });

  it('respects a group a locked item already fills', () => {
    // E locked fills G, so F is out: E+B and E+C (70 AD), C cheaper; then E+A (50 AD).
    expect(topBuilds(oneAuto, pool, ['E'], { size: 2 }).map((b) => b.itemIds)).toEqual([['E', 'C'], ['E', 'B'], ['E', 'A']]);
  });

  it('returns nothing when every slot is locked, and shorter builds when the pool runs out', () => {
    expect(topBuilds(oneAuto, pool, ['A', 'B'], { size: 2 })).toEqual([]);
    // Only A and C add damage: one 2-item build A+C (40 AD); size 3 can't be filled.
    expect(topBuilds(oneAuto, [pool[0], pool[2]], [], { size: 3 })).toEqual([{ itemIds: ['C', 'A'], total: base + 40, cost: 300 }]);
  });

  it('throws for a locked item that is not in the list', () => {
    expect(() => topBuilds(oneAuto, pool, ['nope'], { size: 2 })).toThrow('locked item nope not found');
  });

  it('throws for locked items that are illegal together', () => {
    expect(() => topBuilds(oneAuto, pool, ['A', 'A'], { size: 3 })).toThrow('locked item A is locked twice');
    expect(() => topBuilds(oneAuto, pool, ['E', 'F'], { size: 3 })).toThrow('locked item F breaks a shop limit (G)');
  });

  it('passes on errors from the combo', () => {
    expect(() => topBuilds({ ...oneAuto, steps: ['Q'] }, pool, [], { size: 2 })).toThrow('rank 0');
  });

  it('beats picking the best item each slot', () => {
    // X (45 AD) conflicts with both P and Q (40 AD each), which fit together.
    // Greedy (beam 1) takes X first and then can't add anything: [X], 45 AD.
    // The beam keeps P and Q as runners-up and finds P+Q = 80 AD (Q costs more, so P comes first).
    const tricky = [item('X', 45, 100, { G: 1, H: 1 }), item('P', 40, 300, { G: 1 }), item('Q', 40, 400, { H: 1 })];
    expect(topBuilds(oneAuto, tricky, [], { size: 2, beam: 1 })).toEqual([{ itemIds: ['X'], total: base + 45, cost: 100 }]);
    expect(topBuilds(oneAuto, tricky, [], { size: 2 })[0]).toEqual({ itemIds: ['P', 'Q'], total: base + 80, cost: 700 });
  });

  it('drops items that add nothing, but keeps items with a handler', () => {
    // For one auto, AP adds 0 damage. D (plain AP) is dropped; 3089 (Rabadon's id, has a handler) is kept anyway.
    // So the only build is 3089 alone (shorter than 2 slots); with D kept, 3089+D would exist too.
    const rabadon: Item = { id: '3089', name: 'Rabadon', cost: 3600, completed: true, stats: { ap: 10 }, values: { APAmp: 0.3 } };
    expect(topBuilds(oneAuto, [rabadon, pool[5]], [], { size: 2 })).toEqual([{ itemIds: ['3089'], total: base, cost: 3600 }]);
  });

  it('treats totals that differ only in float noise as a tie and picks the cheaper build', () => {
    // 0.3 stored as float32 (0.30000001192092896, like real item stats) vs 0.3: about 1.2e-8 AD apart, equal in game terms.
    // Without the tolerance the float32 item (900 gold) would win; with it, the cheaper one (100 gold) comes first.
    const noisy = [item('F32', 0.30000001192092896, 900), item('F64', 0.3, 100)];
    expect(topBuilds(oneAuto, noisy, [], { size: 1 }).map((b) => b.itemIds)).toEqual([['F64'], ['F32']]);
  });
});

describe('topBuilds vs brute force on real items', () => {
  const { patch } = JSON.parse(readFileSync('public/data/manifest.json', 'utf8')) as Manifest;
  const all = (JSON.parse(readFileSync(`public/data/${patch}/items.json`, 'utf8')) as Item[]).filter((i) => i.completed && Object.keys(i.stats).length);
  const named = (...names: string[]) => names.map((n) => {
    const i = all.find((x) => x.name === n);
    if (!i) throw new Error(`item ${n} missing`);
    return i;
  });

  /** Every legal 6-item set (each once, group limits), scored independently of the search. */
  function bruteBest(input: ComboInput, pool: Item[], size: number) {
    let best = -Infinity;
    const pick = (from: number, chosen: Item[]) => {
      if (chosen.length === size) {
        const counts = new Map<string, number>();
        for (const i of chosen) for (const g of Object.keys(i.groups ?? {})) counts.set(g, (counts.get(g) ?? 0) + 1);
        const legal = chosen.every((i) => Object.entries(i.groups ?? {}).every(([g, max]) => counts.get(g)! <= max));
        if (legal) best = Math.max(best, runCombo({ ...input, items: chosen }).total);
        return;
      }
      for (let k = from; k < pool.length; k++) pick(k + 1, [...chosen, pool[k]]);
    };
    pick(0, []);
    return best;
  }

  const cases: [string, ComboInput, Item[]][] = [
    ['Lux AP', { champion: Lux, level: 16, ranks: { Q: 3, W: 2, E: 5, R: 3 }, items: [], target: { maxHp: 3000, armor: 100, mr: 80 }, steps: ['E', 'Q', 'auto', 'R', 'auto'] },
      named("Rabadon's Deathcap", 'Void Staff', 'Cryptbloom', "Luden's Echo", "Shadowflame", 'Stormsurge', 'Nashor\'s Tooth', "Lord Dominik's Regards", 'Infinity Edge', "Zhonya's Hourglass", 'Lich Bane', 'Riftmaker')],
    ['Jinx crit', { champion: Jinx, level: 13, ranks: { Q: 5, W: 3, E: 2, R: 2 }, items: [], target: { maxHp: 2500, armor: 120, mr: 60 }, steps: ['W', 'auto', 'auto', 'Q', 'auto', 'auto', 'R'] },
      named('Infinity Edge', "Lord Dominik's Regards", "Serylda's Grudge", 'Black Cleaver', 'The Collector', 'Bloodthirster', 'Kraken Slayer', 'Phantom Dancer', "Rabadon's Deathcap", 'Mortal Reminder', 'Statikk Shiv', 'Essence Reaver')],
  ];

  it.each(cases)('%s: the search finds the brute-force best', (_, input, pool) => {
    const [top] = topBuilds(input, pool, []);
    expect(top.total).toBeCloseTo(bruteBest(input, pool, 6), 6);
  });
});
