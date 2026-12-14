import { describe, expect, it } from 'vitest';
import type { Hit } from '../engine/handlers/types.ts';
import type { Champion, Item } from '../engine/types.ts';
import { barLayout, bySource, championUnverified, hitLabel, killStatus, mockTopBuilds, passiveIgnored, pctOf } from './result.ts';

const hit = (step: number, source: string, physical = 0, magic = 0, tru = 0, attack?: true): Hit => {
  const dealt = { physical, magic, true: tru };
  return { step, source, raw: dealt, dealt, total: physical + magic + tru, attack };
};
const champion = { abilities: { P: { name: 'Get Excited!' }, Q: { name: 'Switcheroo!' }, W: { name: 'Zap!' } } } as unknown as Champion;
const item = (id: string, values: Record<string, number>): Item => ({ id, name: `Item ${id}`, cost: 0, completed: true, stats: {}, values });

describe('hitLabel and bySource', () => {
  const hits = [hit(1, 'Q', 100, 0, 0, true), hit(1, 'item:3071', 10), hit(2, 'W', 50), hit(2, 'P', 0, 5)];
  const label = (h: Hit) => hitLabel(h, champion, [item('3071', {})]);

  it('names an ability hit marked attack as a toggled attack, and items by name', () => {
    expect(hits.map(label)).toEqual(['Auto attack (Switcheroo!)', 'Item 3071', 'W Zap!', 'P Get Excited!']);
  });

  it('sums per label and damage type in first-seen order', () => {
    const more = [...hits, hit(1, 'Q', 30, 20, 0, true), hit(3, 'Q', 7)];
    expect(bySource(more, label).map((r) => [r.label, r.dealt.physical, r.dealt.magic, r.total])).toEqual([
      ['Auto attack (Switcheroo!)', 130, 20, 150], ['Item 3071', 10, 0, 10], ['W Zap!', 50, 0, 50], ['P Get Excited!', 0, 5, 5], ['Q Switcheroo!', 7, 0, 7],
    ]);
  });
});

describe('barLayout', () => {
  it('starts after missing health and splits a hit by damage type', () => {
    // max 1000, current 800: 200 missing; hit 1 = 100 phys + 50 magic, hit 2 = 50 true. Track = 1000.
    const b = barLayout([hit(0, 'Q', 100, 50), hit(1, 'W', 0, 0, 50)], 1000, 800);
    expect(b.missing).toBeCloseTo(0.2);
    expect(b.killAt).toBe(1);
    expect(b.parts).toEqual([
      { hit: 0, type: 'physical', from: 0.2, width: 0.1 },
      { hit: 0, type: 'magic', from: 0.3, width: 0.05 },
      { hit: 1, type: 'true', from: 0.35, width: 0.05 },
    ]);
  });

  it('lengthens the track on overkill so the kill line sits inside it', () => {
    // max 1000, full health, 1250 damage: track 1250, kill line at 0.8.
    const b = barLayout([hit(0, 'R', 0, 0, 1250)], 1000, 1000);
    expect(b.killAt).toBeCloseTo(0.8);
    expect(b.parts[0]).toEqual({ hit: 0, type: 'true', from: 0, width: 1 });
  });

  it('lengthens the track to fit a larger compared total', () => {
    // max 1000, current 800, own 100 damage, compared 1300: track 200 + 1300 = 1500, kill line at 1000/1500.
    const b = barLayout([hit(0, 'Q', 100)], 1000, 800, 1300);
    expect(b.killAt).toBeCloseTo(2 / 3);
    expect(b.parts[0]).toEqual({ hit: 0, type: 'physical', from: 200 / 1500, width: 100 / 1500 });
  });

  it('counts exactly lethal damage as a kill', () => {
    expect(killStatus(1500, 1500)).toEqual({ kills: true, status: 'kills, 0 overkill' });
    expect(killStatus(1499.4, 1500)).toEqual({ kills: false, status: '1 HP left' }); // 0.6 rounds to 1
    expect(killStatus(2750, 1500)).toEqual({ kills: true, status: 'kills, 1,250 overkill' });
  });
});

describe('flags', () => {
  it('flags items with passive values and no handler', () => {
    expect(passiveIgnored(item('6655', { BaseDamage: 100 }))).toBe(true); // Luden's-like, no handler
    expect(passiveIgnored(item('3089', { APAmp: 0.3 }))).toBe(false); // Rabadon's has a handler
    expect(passiveIgnored(item('3031', {}))).toBe(false); // stats only
  });

  it('a champion is unverified until every ability hit is verified', () => {
    const withHits = (...verified: (boolean | undefined)[]) =>
      ({ abilities: { P: { hits: [] }, Q: { hits: verified.map((v) => ({ id: 'x', variants: [], verified: v })) } } }) as unknown as Champion;
    expect(championUnverified(withHits(true, undefined))).toBe(true);
    expect(championUnverified(withHits(true, true))).toBe(false);
  });
});

describe('pctOf and mockTopBuilds', () => {
  it('rounds damage to a whole percent of max HP', () => {
    expect(pctOf(1583, 2140)).toBe('74%'); // 73.97
    expect(pctOf(2500, 2000)).toBe('125%');
  });

  it('keeps locked items and fills by cost among items with the stat, shifting one per build', () => {
    const pool = [
      { ...item('a', {}), cost: 3000, stats: { ad: 50 } }, { ...item('b', {}), cost: 3200, stats: { ad: 40 } },
      { ...item('c', {}), cost: 2800, stats: { ad: 30 } }, { ...item('d', {}), cost: 3500, stats: { ap: 90 } },
      { ...item('e', {}), cost: 1000, stats: { ad: 10 }, completed: false },
    ];
    // AD items by cost: b 3200, a 3000, c 2800. Locked c, size 3: build 1 = c, b, a; build 2 = c, a (too short, dropped).
    expect(mockTopBuilds(pool, ['c'], 'ad', 2, 3)).toEqual([['c', 'b', 'a']]);
    expect(mockTopBuilds(pool, [], 'ad', 2, 2)).toEqual([['b', 'a'], ['a', 'c']]);
    // All slots locked: no top build, it would only repeat yours.
    expect(mockTopBuilds(pool, ['a', 'b'], 'ad', 3, 2)).toEqual([]);
  });
});
