// Page form state and its translation into the engine's ComboInput.
import type { ComboInput, ComboStep, HitChoice } from '../engine/combo.ts';
import type { Ranks } from '../engine/handlers/types.ts';
import { statsAt } from '../engine/stats.ts';
import type { Champion, Item } from '../engine/types.ts';

export interface TargetForm {
  /** null = custom stats (maxHp, armor, mr below); otherwise those come from the champion, level and items. */
  championId: string | null;
  level: number;
  itemIds: string[];
  /** Current health in % of max; null = full. */
  currentPct: number | null;
  maxHp: number;
  armor: number;
  mr: number;
}

/** Number fields are NaN while the input is empty. */
export interface FormState {
  championId: string;
  level: number;
  ranks: Ranks;
  /** Ranks follow the level (standard skill order) until the user sets one. */
  ranksAuto: boolean;
  itemIds: string[];
  /** Items the top builds must keep. */
  locked: string[];
  target: TargetForm;
  steps: ComboStep[];
  /** Seconds of damage over time to count; null = the engine default. */
  dotWindow: number | null;
}

export const MAX_ITEMS = 6;
// The engine deals each tick or landing in a loop, so huge counts would freeze the page.
export const MAX_DOT_WINDOW = 60;
export const MAX_REPEAT = 100;
const MAX_RANKS: Ranks = { Q: 5, W: 5, E: 5, R: 3 };

/**
 * Standard skill order: R at 6, 11 and 16; one point each in Q, W, E at levels 1-3; then max Q, then E, then W.
 * A basic rank n needs level 2n-1.
 */
export function standardRanks(level: number, max: Ranks = MAX_RANKS): Ranks {
  const r: Ranks = { Q: 0, W: 0, E: 0, R: 0 };
  for (let l = 1; l <= level; l++) {
    if ((l === 6 || l === 11 || l === 16) && r.R < max.R) { r.R++; continue; }
    const order = l <= 3 ? (['Q', 'W', 'E'] as const) : (['Q', 'E', 'W'] as const);
    const k = order.find((k) => r[k] < max[k] && 2 * r[k] + 1 <= l && (l > 3 || r[k] === 0));
    if (k) r[k]++;
  }
  return r;
}

export const maxRanks = (c?: Champion): Ranks =>
  c ? { Q: c.abilities.Q.maxRank, W: c.abilities.W.maxRank, E: c.abilities.E.maxRank, R: c.abilities.R.maxRank } : MAX_RANKS;

/** Result on first load: the first shipped champion at level 11 against the second. */
export function initialForm(championIds: string[]): FormState {
  const level = 11;
  return {
    championId: championIds[0],
    level,
    ranks: standardRanks(level),
    ranksAuto: true,
    itemIds: [],
    locked: [],
    target: { championId: championIds[1] ?? championIds[0], level, itemIds: [], currentPct: null, maxHp: 2000, armor: 80, mr: 50 },
    steps: ['Q', 'W', 'E', 'R', 'auto'],
    dotWindow: null,
  };
}

const num = (label: string, v: number, min = 0) => {
  if (!Number.isFinite(v) || v < min) throw new Error(`${label} must be a number of at least ${min}`);
  return v;
};
const atMost = (label: string, v: number, max: number) => {
  if (v > max) throw new Error(`${label} must be at most ${max}`);
  return v;
};
const levelOf = (label: string, v: number) => {
  const level = num(label, v, 1);
  if (!Number.isInteger(level) || level > 18) throw new Error(`${label} must be a whole number from 1 to 18`);
  return level;
};
const itemsOf = (ids: string[], all: Item[]) => ids.map((id) => {
  const item = all.find((i) => i.id === id);
  if (!item) throw new Error(`Unknown item ${id}`);
  return item;
});

/** Throws a readable message for any field the engine can't use. targetChampion is needed when the target is a champion. */
export function toComboInput(form: FormState, champion: Champion, allItems: Item[], targetChampion?: Champion): ComboInput {
  const level = levelOf('Level', form.level);
  const t = form.target;
  let maxHp: number, armor: number, mr: number;
  if (t.championId) {
    if (targetChampion?.id !== t.championId) throw new Error('Target champion is not loaded');
    ({ hp: maxHp, armor, mr } = statsAt(targetChampion, levelOf('Target level', t.level), itemsOf(t.itemIds, allItems)).total);
  } else {
    maxHp = num('Target max HP', t.maxHp, 1);
    armor = num('Target armor', t.armor);
    mr = num('Target MR', t.mr);
  }
  const pct = t.currentPct === null ? 100 : num('Target health %', t.currentPct, 1);
  if (pct > 100) throw new Error('Target health % must be at most 100');
  form.steps.forEach((s, i) => {
    for (const c of Object.values(stepChoices(s))) if (c.repeat !== undefined) atMost(`Step ${i + 1}: times it lands`, c.repeat, MAX_REPEAT);
  });
  return {
    champion,
    level,
    // The engine checks rank limits; an empty field (NaN) gets a readable message here.
    ranks: { Q: num('Q rank', form.ranks.Q), W: num('W rank', form.ranks.W), E: num('E rank', form.ranks.E), R: num('R rank', form.ranks.R) },
    items: itemsOf(form.itemIds, allItems),
    target: { maxHp, currentHp: pct === 100 ? undefined : (maxHp * pct) / 100, armor, mr },
    steps: form.steps,
    dotWindow: form.dotWindow === null ? undefined : atMost('Damage over time window', num('Damage over time window', form.dotWindow), MAX_DOT_WINDOW),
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

/** The per-hit choices a step sets ({} for a plain key or an auto). */
export const stepChoices = (s: ComboStep): Record<string, HitChoice> => (typeof s === 'string' ? {} : s.hits ?? {});

/**
 * Sets one hit's choices on a step; undefined fields go back to the engine default.
 * A cast step with no choices left becomes its plain key again.
 */
export function withHitChoice(s: ComboStep, hitId: string, patch: HitChoice): ComboStep {
  if (s === 'auto') return s;
  const ability = typeof s === 'string' ? s : s.ability;
  const choice = Object.fromEntries(Object.entries({ ...stepChoices(s)[hitId], ...patch }).filter(([, v]) => v !== undefined));
  const hits = { ...stepChoices(s), [hitId]: choice };
  if (!Object.keys(choice).length) delete hits[hitId];
  return Object.keys(hits).length ? { ability, hits } : ability;
}
