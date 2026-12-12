// Pure display logic for the result column: hit labels, the HP bar layout, and what to flag as unverified.
import type { ComboStep } from '../engine/combo.ts';
import type { Hit } from '../engine/handlers/types.ts';
import { ITEM_HANDLERS } from '../engine/handlers/items.ts';
import type { AbilityKey, Champion, DamageType, Item } from '../engine/types.ts';

export const fmt = (n: number) => Math.round(n).toLocaleString('en-US');

export const DAMAGE_TYPES = ['physical', 'magic', 'true'] as const satisfies readonly DamageType[];

export const stepKey = (s: ComboStep) => (typeof s === 'string' ? s : s.ability);

/** Kill or HP-left text after the total, shown on screen and read out by the live region. */
export function killStatus(total: number, currentHp: number) {
  const kills = total >= currentHp;
  return { kills, status: kills ? `kills, ${fmt(total - currentHp)} overkill` : `${fmt(currentHp - total)} HP left` };
}

/**
 * Row label for a hit. An ability hit inside an 'auto' step is a toggled attack (Jinx rockets), which the engine
 * reports with the ability as source; the UI tells it apart by the step.
 */
export function hitLabel(hit: Hit, steps: ComboStep[], champion: Champion, items: Item[]): string {
  const s = hit.source;
  if (s.startsWith('item:')) return items.find((i) => i.id === s.slice(5))?.name ?? s;
  if (s === 'auto') return 'Auto attack';
  const name = champion.abilities[s as AbilityKey]?.name ?? s;
  if (s !== 'P' && stepKey(steps[hit.step]) === 'auto') return `Auto attack (${name})`;
  return `${s} ${name}`;
}

/** Damage per label, in first-seen order. */
export function bySourceLabel(hits: Hit[], label: (h: Hit) => string): [string, number][] {
  const sums = new Map<string, number>();
  for (const h of hits) sums.set(label(h), (sums.get(label(h)) ?? 0) + h.total);
  return [...sums];
}

export interface BarPart { hit: number; type: DamageType; from: number; width: number }
export interface BarLayout {
  /** Health already missing before the combo, from 0. */
  missing: number;
  parts: BarPart[];
  /** Where the target dies; parts past it are overkill. */
  killAt: number;
}

/**
 * The HP bar read left to right in combo order: health already missing, then each hit's damage by type.
 * Positions are fractions of the track, which is max HP or longer when the combo overkills.
 */
export function barLayout(hits: Hit[], maxHp: number, currentHp: number): BarLayout {
  const missing = maxHp - currentHp;
  const end = Math.max(maxHp, missing + hits.reduce((a, h) => a + h.total, 0));
  const parts: BarPart[] = [];
  let x = missing;
  hits.forEach((h, i) => {
    for (const type of DAMAGE_TYPES) {
      if (h.dealt[type] <= 0) continue;
      parts.push({ hit: i, type, from: x / end, width: h.dealt[type] / end });
      x += h.dealt[type];
    }
  });
  return { missing: missing / end, parts, killAt: maxHp / end };
}

/** An item whose data has passive values but no engine handler: only its stats count. */
export const passiveIgnored = (item: Item) => Object.keys(item.values).length > 0 && !ITEM_HANDLERS[item.id];

// shortcut: matches assumption wording; replace with the engine's flag once it has one (NOTES "Requests to the engine" 1).
export const assumptionUnverified = (text: string) => /unconfirmed|assumed\)/i.test(text);

// shortcut: no patch has been checked in the practice tool yet (PRACTICE_TOOL.md); replace with a per-hit flag from the engine.
export const VERIFIED_PATCHES: string[] = [];
