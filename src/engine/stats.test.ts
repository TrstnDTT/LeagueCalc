import { describe, expect, it } from 'vitest';
import { growth, statsAt } from './stats.ts';
import type { Champion, Item } from './types.ts';

// Garen's patch 16.24 base stats, inlined so the engine tests don't depend on the data layer.
const garen = {
  id: 'Garen', name: 'Garen',
  hp: { base: 690, perLevel: 98 }, armor: { base: 38, perLevel: 4.2 }, mr: { base: 32, perLevel: 1.55 }, ad: { base: 69, perLevel: 4.5 },
  moveSpeed: 340, attackRange: 175, attackSpeed: 0.625, attackSpeedRatio: 0.625, attackSpeedPerLevel: 0.0365,
  abilities: {} as Champion['abilities'],
} satisfies Champion;

const bf: Item = { id: '1038', name: 'B. F. Sword', cost: 1300, completed: false, stats: { ad: 40 }, values: {} };
const dagger: Item = { id: '1042', name: 'Dagger', cost: 250, completed: false, stats: { attackSpeed: 0.1 }, values: {} };

describe('growth', () => {
  it('follows Riot\'s curve', () => {
    expect(growth(10, 1)).toBe(0);
    expect(growth(10, 2)).toBeCloseTo(7.2);
    expect(growth(10, 18)).toBeCloseTo(170); // the curve reaches exactly perLevel * 17 at 18
  });
});

describe('statsAt', () => {
  it('level 1, no items', () => {
    const s = statsAt(garen, 1);
    expect(s.total).toMatchObject({ hp: 690, armor: 38, mr: 32, ad: 69, attackSpeed: 0.625, critDamage: 1.75, moveSpeed: 340 });
    expect(s.bonus.ad).toBe(0);
  });

  it('level 18 with items splits base and bonus', () => {
    const s = statsAt(garen, 18, [bf, dagger]);
    expect(s.base.ad).toBeCloseTo(145.5);
    expect(s.bonus.ad).toBe(40);
    expect(s.total.ad).toBeCloseTo(185.5);
    expect(s.total.hp).toBeCloseTo(2356);
    expect(s.total.armor).toBeCloseTo(109.4);
    expect(s.bonus.attackSpeed).toBeCloseTo(0.6205 + 0.1);
    expect(s.total.attackSpeed).toBeCloseTo(0.625 + 0.7205 * 0.625);
  });

  it('rejects impossible levels', () => {
    expect(() => statsAt(garen, 0)).toThrow();
    expect(() => statsAt(garen, 19)).toThrow();
  });
});

describe('penetration stacking', () => {
  it('% armor pen from two items stacks multiplicatively', () => {
    const pen: Item = { id: 'x', name: 'pen', cost: 0, completed: true, stats: { armorPenPct: 0.35 }, values: {} };
    expect(statsAt(garen, 1, [pen, pen]).total.armorPenPct).toBeCloseTo(1 - 0.65 * 0.65, 6);
  });
});
