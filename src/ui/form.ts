// Page form state and its translation into the engine's ComboInput.
import type { ComboInput, ComboStep } from '../engine/combo.ts';
import type { Ranks } from '../engine/handlers/types.ts';
import type { Champion, Item } from '../engine/types.ts';

export interface FormState {
  level: number;
  ranks: Ranks;
  itemIds: string[];
  /** currentHp null = full health. Number fields are NaN while the input is empty. */
  target: { maxHp: number; currentHp: number | null; armor: number; mr: number };
  steps: ComboStep[];
}

export const MAX_ITEMS = 6;

export const initialForm: FormState = {
  level: 18,
  ranks: { Q: 5, W: 5, E: 5, R: 3 },
  itemIds: [],
  target: { maxHp: 2000, currentHp: null, armor: 80, mr: 50 },
  steps: ['Q', 'E', 'R'],
};

/** Throws a readable message for any field the engine can't use. */
export function toComboInput(form: FormState, champion: Champion, allItems: Item[]): ComboInput {
  const num = (label: string, v: number, min = 0) => {
    if (!Number.isFinite(v) || v < min) throw new Error(`${label} must be a number of at least ${min}`);
    return v;
  };
  const level = num('Level', form.level, 1);
  if (!Number.isInteger(level) || level > 18) throw new Error('Level must be a whole number from 1 to 18');
  const t = form.target;
  const maxHp = num('Target max HP', t.maxHp, 1);
  const currentHp = t.currentHp === null ? undefined : num('Target current HP', t.currentHp, 1);
  if (currentHp !== undefined && currentHp > maxHp) throw new Error('Target current HP is above max HP');
  const items = form.itemIds.map((id) => {
    const item = allItems.find((i) => i.id === id);
    if (!item) throw new Error(`Unknown item ${id}`);
    return item;
  });
  return {
    champion,
    level,
    // The engine checks rank limits; an empty field (NaN) gets a readable message here.
    ranks: { Q: num('Q rank', form.ranks.Q), W: num('W rank', form.ranks.W), E: num('E rank', form.ranks.E), R: num('R rank', form.ranks.R) },
    items,
    target: { maxHp, currentHp, armor: num('Target armor', t.armor), mr: num('Target MR', t.mr) },
    steps: form.steps,
  };
}

/** Moves the step at index i by delta places; out-of-range moves return the list unchanged. */
export function moveStep<T>(steps: T[], i: number, delta: number): T[] {
  const j = i + delta;
  if (j < 0 || j >= steps.length) return steps;
  const next = [...steps];
  [next[i], next[j]] = [next[j], next[i]];
  return next;
}

export type SetForm = (patch: Partial<FormState>) => void;
