// Spec tests for specs/optimizer-search.md (topBuilds). Written from the spec only.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildChampion } from '../src/data/build.ts';
import { rawChampion } from '../src/data/__fixtures__/load.ts';
import { runCombo, type ComboInput } from '../src/engine/combo.ts';
import type { Item, Manifest } from '../src/engine/types.ts';
import { topBuilds } from '../src/optimizer/search.ts';

const garen = buildChampion(rawChampion('Garen'));
const base = garen.ad.base;

const item = (id: string, stats: Item['stats'], cost: number, extra: Partial<Item> = {}): Item => ({
  id, name: id, cost, completed: true, stats, values: {}, ...extra,
});

// Spec example items.
const A = item('A', { ad: 10 }, 100);
const B = item('B', { ad: 30 }, 300);
const C = item('C', { ad: 30 }, 200);
const E = item('E', { ad: 40 }, 500, { groups: { G: 1 } });
const F = item('F', { ad: 35 }, 400, { groups: { G: 1 } });
const D = item('D', { ap: 50 }, 50);
const U = item('U', { ad: 99 }, 10, { completed: false });
const S = item('S', {}, 1); // completed but no stats
const POOL = [A, B, C, E, F, D, U, S];

const input = (extra: Partial<ComboInput> = {}): ComboInput => ({
  champion: garen, level: 1, ranks: { Q: 0, W: 0, E: 0, R: 0 }, items: [],
  target: { maxHp: 100000, armor: 0, mr: 0 }, steps: ['auto'], ...extra,
});

const ids = (bs: { itemIds: string[] }[]) => bs.map((b) => b.itemIds);
const key = (itemIds: string[]) => [...itemIds].sort().join(',');

/** Spec group rule: for every group g of every item, at most groups[g] items list g. */
function legal(build: Item[]): boolean {
  return build.every((i) => Object.entries(i.groups ?? {}).every(([g, max]) => build.filter((o) => o.groups?.[g] !== undefined).length <= max));
}

/** The "must NOT happen" list, checked on every result. */
function checkInvariants(builds: { itemIds: string[] }[], items: Item[], locked: string[]) {
  const byId = new Map(items.map((i) => [i.id, i]));
  for (const b of builds) {
    expect(new Set(b.itemIds).size).toBe(b.itemIds.length); // no item twice
    expect(b.itemIds.slice(0, locked.length)).toEqual(locked); // locked first, in order
    const its = b.itemIds.map((id) => byId.get(id)!);
    expect(legal(its)).toBe(true);
    for (const it of its.slice(locked.length)) {
      expect(it.completed).toBe(true);
      expect(Object.keys(it.stats).length).toBeGreaterThan(0);
    }
  }
  expect(new Set(builds.map((b) => key(b.itemIds))).size).toBe(builds.length); // distinct sets
}

describe('topBuilds: spec examples (Garen lvl 1, one auto, armor 0)', () => {
  it('size 2, nothing locked: [E,C], [E,B], [F,C]', () => {
    const r = topBuilds(input(), POOL, [], { size: 2 });
    expect(ids(r)).toEqual([['E', 'C'], ['E', 'B'], ['F', 'C']]);
    // one auto = base + items AD: E+C = 40+30 = 70, cost 500+200 = 700
    expect(r[0].total).toBeCloseTo(base + 70, 6);
    expect(r[0].cost).toBe(700);
    // E+B = 40+30 = 70, cost 500+300 = 800 (same damage, dearer, so second)
    expect(r[1].total).toBeCloseTo(base + 70, 6);
    expect(r[1].cost).toBe(800);
    // F+C = 35+30 = 65, cost 400+200 = 600 (E+F = 75 is illegal: both in G max 1)
    expect(r[2].total).toBeCloseTo(base + 65, 6);
    expect(r[2].cost).toBe(600);
    checkInvariants(r, POOL, []);
  });

  it('size 2, locked [A]: [A,E], [A,F], [A,C]', () => {
    const r = topBuilds(input(), POOL, ['A'], { size: 2 });
    expect(ids(r)).toEqual([['A', 'E'], ['A', 'F'], ['A', 'C']]);
    // A+E = 10+40 = 50, 100+500 = 600
    expect(r[0].total).toBeCloseTo(base + 50, 6);
    expect(r[0].cost).toBe(600);
    // A+F = 10+35 = 45, 100+400 = 500
    expect(r[1].total).toBeCloseTo(base + 45, 6);
    expect(r[1].cost).toBe(500);
    // A+C = 10+30 = 40, 100+200 = 300 (beats A+B 40 at 400 on cost)
    expect(r[2].total).toBeCloseTo(base + 40, 6);
    expect(r[2].cost).toBe(300);
    checkInvariants(r, POOL, ['A']);
  });

  it('size 2, locked [E]: F excluded because the locked item fills G', () => {
    const r = topBuilds(input(), POOL, ['E'], { size: 2 });
    expect(ids(r)).toEqual([['E', 'C'], ['E', 'B'], ['E', 'A']]);
    // E+A = 40+10 = 50, 500+100 = 600
    expect(r[2].total).toBeCloseTo(base + 50, 6);
    expect(r[2].cost).toBe(600);
    expect(r.some((b) => b.itemIds.includes('F'))).toBe(false);
    checkInvariants(r, POOL, ['E']);
  });

  it('size 3, pool only A and C: one shorter build [C, A]', () => {
    const r = topBuilds(input(), [A, C], [], { size: 3 });
    expect(ids(r)).toEqual([['C', 'A']]);
    // C+A = 30+10 = 40, 200+100 = 300
    expect(r[0].total).toBeCloseTo(base + 40, 6);
    expect(r[0].cost).toBe(300);
  });
});

describe('topBuilds: options and defaults', () => {
  it('count limits the number of builds', () => {
    const r = topBuilds(input(), POOL, [], { size: 2, count: 1 });
    expect(ids(r)).toEqual([['E', 'C']]);
  });

  it('defaults: count 3, size 6', () => {
    const pool = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => item(`I${n}`, { ad: n }, 100));
    const r = topBuilds(input(), pool, []);
    expect(r).toHaveLength(3);
    for (const b of r) expect(b.itemIds).toHaveLength(6);
    // best 6 of AD 1..8 = 3+4+5+6+7+8 = 33
    expect(r[0].total).toBeCloseTo(base + 33, 6);
    expect(r[0].cost).toBe(600);
    expect(key(r[0].itemIds)).toBe(key(['I3', 'I4', 'I5', 'I6', 'I7', 'I8']));
    // best single addition first: I8 (8 AD)
    expect(r[0].itemIds[0]).toBe('I8');
    checkInvariants(r, pool, []);
  });

  it('same input, same output', () => {
    expect(topBuilds(input(), POOL, [], { size: 2 })).toEqual(topBuilds(input(), POOL, [], { size: 2 }));
  });

  it('locked items keep their given order at the front', () => {
    const r = topBuilds(input(), POOL, ['B', 'A'], { size: 3 });
    for (const b of r) expect(b.itemIds.slice(0, 2)).toEqual(['B', 'A']);
    // B+A+E = 30+10+40 = 80, 300+100+500 = 900
    expect(ids(r)[0]).toEqual(['B', 'A', 'E']);
    expect(r[0].total).toBeCloseTo(base + 80, 6);
    expect(r[0].cost).toBe(900);
  });
});

describe('topBuilds: candidates and pool filter', () => {
  it('never uses unfinished or stat-less items, or 0-damage items without a handler', () => {
    const r = topBuilds(input(), POOL, [], { size: 3, count: 50 });
    for (const b of r) for (const id of ['U', 'S', 'D']) expect(b.itemIds).not.toContain(id);
    checkInvariants(r, POOL, []);
  });

  it('keeps a 0-damage item that has an ITEM_HANDLERS entry (Rabadon 3089), drops one without (D)', () => {
    const manifest = JSON.parse(readFileSync(join(process.cwd(), 'public/data/manifest.json'), 'utf8')) as Manifest;
    const all = JSON.parse(readFileSync(join(process.cwd(), `public/data/${manifest.patch}/items.json`), 'utf8')) as Item[];
    const rabadon = all.find((i) => i.id === '3089')!;
    expect(rabadon).toBeDefined();
    const r = topBuilds(input(), [A, C, D, rabadon], [], { size: 4 });
    // D filtered, so only {A, C, 3089} exists: one build of 3 items
    expect(r).toHaveLength(1);
    expect(key(r[0].itemIds)).toBe(key(['A', 'C', '3089']));
    // Rabadon amplifies AP; one auto has no AP ratio, so damage = base + 30 + 10 = base + 40
    expect(r[0].total).toBeCloseTo(base + 40, 6);
    // cost = 100 + 200 + Rabadon's cost
    expect(r[0].cost).toBe(300 + rabadon.cost);
  });
});

describe('topBuilds: group limits', () => {
  it('every group of an item holds (max-1 and max-3 together)', () => {
    const X = item('X', { ad: 40 }, 100, { groups: { G1: 1, G2: 3 } });
    const Y = item('Y', { ad: 35 }, 100, { groups: { G1: 1 } });
    const Z = item('Z', { ad: 30 }, 100, { groups: { G2: 3 } });
    const W = item('W', { ad: 25 }, 100, { groups: { G2: 3 } });
    const V = item('V', { ad: 20 }, 100, { groups: { G2: 3 } });
    const pool = [X, Y, Z, W, V, A];
    const r = topBuilds(input(), pool, [], { size: 4 });
    // X+Z+W+V = 115 breaks G2 (4 > 3); X+Y breaks G1. Best legal: Y+Z+W+V = 35+30+25+20 = 110
    expect(key(r[0].itemIds)).toBe(key(['Y', 'Z', 'W', 'V']));
    expect(r[0].total).toBeCloseTo(base + 110, 6);
    // next: X+Z+W+A = 40+30+25+10 = 105
    expect(key(r[1].itemIds)).toBe(key(['X', 'Z', 'W', 'A']));
    expect(r[1].total).toBeCloseTo(base + 105, 6);
    checkInvariants(r, pool, []);
  });
});

describe('topBuilds: input.items is ignored', () => {
  it('does not leak into builds or totals', () => {
    const junk = item('J', { ad: 1000 }, 1);
    const r = topBuilds(input({ items: [junk] }), POOL, [], { size: 2 });
    expect(ids(r)).toEqual([['E', 'C'], ['E', 'B'], ['F', 'C']]);
    // E+C = 70 AD, without J's 1000
    expect(r[0].total).toBeCloseTo(base + 70, 6);
  });
});

describe('topBuilds: edge cases', () => {
  it('every slot locked returns []', () => {
    expect(topBuilds(input(), POOL, ['A', 'B'], { size: 2 })).toEqual([]);
    expect(topBuilds(input(), POOL, ['A', 'B', 'C'], { size: 2 })).toEqual([]);
  });

  it('unknown locked id throws', () => {
    expect(() => topBuilds(input(), POOL, ['nope'], { size: 2 })).toThrow('locked item nope not found');
  });

  it('rank-0 ability in the combo throws', () => {
    expect(() => topBuilds(input({ steps: ['Q'] }), POOL, [], { size: 2 })).toThrow();
  });

  it('invalid ranks throw', () => {
    // rank 5 Q is impossible at level 1
    expect(() => topBuilds(input({ ranks: { Q: 5, W: 0, E: 0, R: 0 } }), POOL, [], { size: 2 })).toThrow();
  });
});

describe('topBuilds: beam search matches brute force on real items', () => {
  it('finds the best legal 6-item total among ~12 real AD items', () => {
    const manifest = JSON.parse(readFileSync(join(process.cwd(), 'public/data/manifest.json'), 'utf8')) as Manifest;
    const all = JSON.parse(readFileSync(join(process.cwd(), `public/data/${manifest.patch}/items.json`), 'utf8')) as Item[];
    const pool = all.filter((i) => i.completed && (i.stats.ad ?? 0) > 0).sort((a, b) => a.id.localeCompare(b.id)).slice(0, 12);
    expect(pool.length).toBeGreaterThanOrEqual(8);
    const inp = input({ level: 11, steps: ['auto', 'auto', 'auto'], target: { maxHp: 100000, armor: 60, mr: 40 } });

    let best = -Infinity;
    const pick = (from: number, chosen: Item[]) => {
      if (!legal(chosen)) return;
      if (chosen.length === 6) { best = Math.max(best, runCombo({ ...inp, items: chosen }).total); return; }
      for (let i = from; i < pool.length; i++) pick(i + 1, [...chosen, pool[i]]);
    };
    pick(0, []);
    expect(best).toBeGreaterThan(-Infinity);

    const r = topBuilds(inp, pool, []);
    expect(r[0].total).toBeCloseTo(best, 6);
    checkInvariants(r, pool, []);
    // total and cost are exactly runCombo / the cost sum of the build's items
    const byId = new Map(pool.map((i) => [i.id, i]));
    for (const b of r) {
      const its = b.itemIds.map((id) => byId.get(id)!);
      expect(b.total).toBe(runCombo({ ...inp, items: its }).total);
      expect(b.cost).toBe(its.reduce((s, i) => s + i.cost, 0));
    }
  });
});
