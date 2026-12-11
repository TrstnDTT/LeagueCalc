import { describe, expect, it } from 'vitest';
import { effectiveResist, resistMultiplier } from './mitigation.ts';

describe('resistMultiplier', () => {
  it.each([
    [0, 1],
    [100, 0.5],
    [300, 0.25],
    [-50, 2 - 100 / 150], // negative resist amplifies: 1.333
  ])('resist %d -> x%d', (resist, mult) => expect(resistMultiplier(resist)).toBeCloseTo(mult, 6));
});

describe('effectiveResist', () => {
  it('applies flat reduction, % reduction, % pen, flat pen in that order', () => {
    // (300 - 10) * 0.7 * 0.55 - 10 = 101.65
    expect(effectiveResist(300, { flatReduction: 10, pctReductions: [0.3], pctPen: 0.45, flatPen: 10 })).toBeCloseTo(101.65, 6);
  });

  it('stacks several % reductions multiplicatively', () => {
    expect(effectiveResist(100, { pctReductions: [0.25, 0.3] })).toBeCloseTo(52.5, 6);
  });

  it('flat reduction can go negative, and then % effects and pen do nothing', () => {
    expect(effectiveResist(5, { flatReduction: 10, pctReductions: [0.5], pctPen: 0.5, flatPen: 20 })).toBe(-5);
  });

  it('penetration never takes resist below 0', () => {
    expect(effectiveResist(10, { flatPen: 18 })).toBe(0);
    expect(effectiveResist(-20, { flatPen: 18 })).toBe(-20);
  });
});
