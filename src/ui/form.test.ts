import { describe, expect, it } from 'vitest';
import type { Champion, Item } from '../engine/types.ts';
import { initialForm, moveStep, toComboInput, type FormState } from './form.ts';

const champion = { id: 'Garen' } as Champion; // toComboInput only passes it through
const items: Item[] = [
  { id: '3031', name: 'Infinity Edge', cost: 3450, completed: true, stats: {}, values: {} },
  { id: '3071', name: 'Black Cleaver', cost: 3000, completed: true, stats: {}, values: {} },
];
const form = (o: Partial<FormState> = {}, target: Partial<FormState['target']> = {}): FormState =>
  ({ ...initialForm, ...o, target: { ...initialForm.target, ...target } });

describe('toComboInput', () => {
  it('maps item ids to items in order, duplicates kept, and full health as undefined', () => {
    const input = toComboInput(form({ itemIds: ['3071', '3031', '3071'] }), champion, items);
    expect(input.items.map((i) => i.name)).toEqual(['Black Cleaver', 'Infinity Edge', 'Black Cleaver']);
    expect(input.target).toEqual({ maxHp: 2000, currentHp: undefined, armor: 80, mr: 50 });
    expect(input.steps).toEqual(['Q', 'E', 'R']);
  });

  it('keeps each rank on its own ability', () => {
    expect(toComboInput(form({ ranks: { Q: 1, W: 2, E: 3, R: 4 } }), champion, items).ranks).toEqual({ Q: 1, W: 2, E: 3, R: 4 });
  });

  it('passes a set current HP through', () => {
    expect(toComboInput(form({}, { currentHp: 500 }), champion, items).target.currentHp).toBe(500);
  });

  it('rejects empty, out-of-range and inconsistent fields with readable messages', () => {
    expect(() => toComboInput(form({}, { armor: NaN }), champion, items)).toThrow('Target armor must be a number of at least 0');
    expect(() => toComboInput(form({ level: 19 }), champion, items)).toThrow('Level must be a whole number from 1 to 18');
    expect(() => toComboInput(form({ level: 0 }), champion, items)).toThrow('Level must be a number of at least 1');
    expect(() => toComboInput(form({}, { currentHp: 2500 }), champion, items)).toThrow('above max HP');
    expect(() => toComboInput(form({ itemIds: ['nope'] }), champion, items)).toThrow('Unknown item nope');
    expect(() => toComboInput(form({ ranks: { Q: 5, W: NaN, E: 5, R: 3 } }), champion, items)).toThrow('W rank must be a number of at least 0');
    expect(() => toComboInput(form({}, { currentHp: 0 }), champion, items)).toThrow('Target current HP must be a number of at least 1');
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
