import { describe, expect, it } from 'vitest';
import type { Champion, Item } from '../engine/types.ts';
import { initialForm, moveStep, standardRanks, stepChoices, toComboInput, withHitChoice, type FormState } from './form.ts';

const champion = { id: 'Garen' } as Champion; // toComboInput only passes it through
// Target: growth(perLevel, 2) = perLevel x 1 x (0.7025 + 0.0175) = 0.72 x perLevel.
const target = { id: 'Lux', hp: { base: 600, perLevel: 100 }, armor: { base: 30, perLevel: 4 }, mr: { base: 32, perLevel: 2 }, ad: { base: 50, perLevel: 3 },
  moveSpeed: 330, attackSpeed: 0.625, attackSpeedRatio: 0.625, attackSpeedPerLevel: 0.02 } as unknown as Champion;
const items: Item[] = [
  { id: '3031', name: 'Infinity Edge', cost: 3450, completed: true, stats: {}, values: {} },
  { id: '3071', name: 'Black Cleaver', cost: 3000, completed: true, stats: {}, values: {} },
  { id: '3083', name: "Warmog's Armor", cost: 3100, completed: true, stats: { hp: 400 }, values: {} },
];
const custom = (o: Partial<FormState> = {}, t: Partial<FormState['target']> = {}): FormState => {
  const f = initialForm(['Garen', 'Lux']);
  return { ...f, ...o, target: { ...f.target, championId: null, ...t } };
};

describe('standardRanks', () => {
  it('follows R 6/11/16, Q W E first, then max Q, E, W', () => {
    expect(standardRanks(1)).toEqual({ Q: 1, W: 0, E: 0, R: 0 });
    // 1-3 Q W E, 4 Q2, 5 Q3, 6 R1, 7 Q4, 8 E2 (Q5 needs 9), 9 Q5, 10 E3, 11 R2.
    expect(standardRanks(11)).toEqual({ Q: 5, W: 1, E: 3, R: 2 });
    expect(standardRanks(18)).toEqual({ Q: 5, W: 5, E: 5, R: 3 });
  });
});

describe('toComboInput', () => {
  it('maps item ids to items in order, duplicates kept, and full health as undefined', () => {
    const input = toComboInput(custom({ itemIds: ['3071', '3031', '3071'] }), champion, items);
    expect(input.items.map((i) => i.name)).toEqual(['Black Cleaver', 'Infinity Edge', 'Black Cleaver']);
    expect(input.target).toEqual({ maxHp: 2000, currentHp: undefined, armor: 80, mr: 50 });
    expect(input.steps).toEqual(['Q', 'W', 'E', 'R', 'auto']);
  });

  it('passes the damage-over-time window only when set, and rejects a negative one', () => {
    expect(toComboInput(custom(), champion, items).dotWindow).toBeUndefined();
    expect(toComboInput(custom({ dotWindow: 5 }), champion, items).dotWindow).toBe(5);
    expect(() => toComboInput(custom({ dotWindow: -1 }), champion, items)).toThrow('Damage over time window must be a number of at least 0');
    expect(toComboInput(custom({ dotWindow: 60 }), champion, items).dotWindow).toBe(60);
    expect(() => toComboInput(custom({ dotWindow: 61 }), champion, items)).toThrow('Damage over time window must be at most 60');
  });

  it('caps how often a hit lands, so a huge count cannot freeze the page', () => {
    const steps = ['Q', { ability: 'E', hits: { TotalDamage: { repeat: 100 } } }] as FormState['steps'];
    expect(toComboInput(custom({ steps }), champion, items).steps).toBe(steps);
    const huge = ['Q', { ability: 'E', hits: { TotalDamage: { repeat: 100000000 } } }] as FormState['steps'];
    expect(() => toComboInput(custom({ steps: huge }), champion, items)).toThrow('Step 2: times it lands must be at most 100');
  });

  it('keeps each rank on its own ability', () => {
    expect(toComboInput(custom({ ranks: { Q: 1, W: 2, E: 3, R: 4 } }), champion, items).ranks).toEqual({ Q: 1, W: 2, E: 3, R: 4 });
  });

  it('takes a champion target from its level and items, and current health as a share', () => {
    const f = { ...initialForm(['Garen', 'Lux']), target: { ...initialForm(['Garen', 'Lux']).target, level: 2, itemIds: ['3083'], currentPct: 50 } };
    // HP 600 + 72 + 400 = 1072, half = 536; armor 30 + 2.88; MR 32 + 1.44.
    const t = toComboInput(f, champion, items, target).target;
    expect(t.maxHp).toBeCloseTo(1072);
    expect(t.currentHp).toBeCloseTo(536);
    expect(t.armor).toBeCloseTo(32.88);
    expect(t.mr).toBeCloseTo(33.44);
  });

  it('rejects empty, out-of-range and inconsistent fields with readable messages', () => {
    expect(() => toComboInput(custom({}, { armor: NaN }), champion, items)).toThrow('Target armor must be a number of at least 0');
    expect(() => toComboInput(custom({ level: 19 }), champion, items)).toThrow('Level must be a whole number from 1 to 18');
    expect(() => toComboInput(custom({ level: 0 }), champion, items)).toThrow('Level must be a number of at least 1');
    expect(() => toComboInput(custom({}, { currentPct: 120 }), champion, items)).toThrow('at most 100');
    expect(() => toComboInput(custom({}, { currentPct: 0 }), champion, items)).toThrow('Target health % must be a number of at least 1');
    expect(() => toComboInput(custom({ itemIds: ['nope'] }), champion, items)).toThrow('Unknown item nope');
    expect(() => toComboInput(custom({ ranks: { Q: 5, W: NaN, E: 5, R: 3 } }), champion, items)).toThrow('W rank must be a number of at least 0');
    expect(() => toComboInput(initialForm(['Garen', 'Lux']), champion, items)).toThrow('Target champion is not loaded');
  });
});

describe('moveStep', () => {
  it('swaps with the neighbour and ignores moves past either end', () => {
    expect(moveStep(['Q', 'W', 'E'], 1, -1)).toEqual(['W', 'Q', 'E']);
    expect(moveStep(['Q', 'W', 'E'], 1, 1)).toEqual(['Q', 'E', 'W']);
    expect(moveStep(['Q', 'W', 'E'], 0, -1)).toEqual(['Q', 'W', 'E']);
    expect(moveStep(['Q', 'W', 'E'], 2, 1)).toEqual(['Q', 'W', 'E']);
  });
});

describe('withHitChoice', () => {
  it('turns a key into a step with choices, merges per hit, and goes back to the key when cleared', () => {
    const a = withHitChoice('R', 'DamageFloor', { at: 0.5 });
    expect(a).toEqual({ ability: 'R', hits: { DamageFloor: { at: 0.5 } } });
    const b = withHitChoice(a, 'DamageFloor', { repeat: 0 });
    expect(b).toEqual({ ability: 'R', hits: { DamageFloor: { at: 0.5, repeat: 0 } } });
    const c = withHitChoice(b, 'Other', { when: false });
    expect(stepChoices(c)).toEqual({ DamageFloor: { at: 0.5, repeat: 0 }, Other: { when: false } });
    const d = withHitChoice(withHitChoice(c, 'Other', { when: undefined }), 'DamageFloor', { at: undefined, repeat: undefined });
    expect(d).toBe('R');
    expect(withHitChoice('auto', 'X', { repeat: 2 })).toBe('auto');
  });
});
