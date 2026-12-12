import { describe, expect, it } from 'vitest';
import type { Hit } from '../engine/handlers/types.ts';
import type { Champion, Item } from '../engine/types.ts';
import { assumptionUnverified, barLayout, bySourceLabel, hitLabel, killStatus, passiveIgnored } from './result.ts';

const hit = (step: number, source: string, physical = 0, magic = 0, tru = 0): Hit => {
  const dealt = { physical, magic, true: tru };
  return { step, source, raw: dealt, dealt, total: physical + magic + tru };
};
const champion = { abilities: { P: { name: 'Get Excited!' }, Q: { name: 'Switcheroo!' }, W: { name: 'Zap!' } } } as unknown as Champion;
const item = (id: string, values: Record<string, number>): Item => ({ id, name: `Item ${id}`, cost: 0, completed: true, stats: {}, values });

describe('hitLabel and bySourceLabel', () => {
  const steps = ['Q', 'auto', 'W'] as const;
  const hits = [hit(1, 'Q', 100), hit(1, 'item:3071', 10), hit(2, 'W', 50), hit(2, 'P', 0, 5)];
  const label = (h: Hit) => hitLabel(h, [...steps], champion, [item('3071', {})]);

  it('names an ability hit in an auto step as a toggled attack, and items by name', () => {
    expect(hits.map(label)).toEqual(['Auto attack (Switcheroo!)', 'Item 3071', 'W Zap!', 'P Get Excited!']);
  });

  it('sums per label in first-seen order', () => {
    const more = [...hits, hit(1, 'Q', 30)];
    expect(bySourceLabel(more, label)).toEqual([['Auto attack (Switcheroo!)', 130], ['Item 3071', 10], ['W Zap!', 50], ['P Get Excited!', 5]]);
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

  it('flags unconfirmed rules and assumed tick rates, not plain defaults', () => {
    expect(assumptionUnverified('9 spins (7 + 1 per 25% bonus attack speed, unconfirmed)')).toBe(true);
    expect(assumptionUnverified('3 ticks: 3 s damage-over-time window at 1/s (tick rate assumed)')).toBe(true);
    expect(assumptionUnverified('max travel')).toBe(false);
    expect(assumptionUnverified('assumed: the enemy is Poisoned')).toBe(false);
  });
});
