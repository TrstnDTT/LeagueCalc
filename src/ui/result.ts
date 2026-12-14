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

/** Row label for a hit. A toggled attack (Jinx rockets) has the ability as source and `attack` set. */
export function hitLabel(hit: Hit, champion: Champion, items: Item[]): string {
  const s = hit.source;
  if (s.startsWith('item:')) return items.find((i) => i.id === s.slice(5))?.name ?? s;
  if (s === 'auto') return 'Auto attack';
  const name = champion.abilities[s as AbilityKey]?.name ?? s;
  return hit.attack ? `Auto attack (${name})` : `${s} ${name}`;
}

export interface SourceRow { label: string; dealt: Record<DamageType, number>; total: number }

/** Damage per label and damage type, in first-seen order. */
export function bySource(hits: Hit[], label: (h: Hit) => string): SourceRow[] {
  const rows = new Map<string, SourceRow>();
  for (const h of hits) {
    const key = label(h);
    const row = rows.get(key) ?? { label: key, dealt: { physical: 0, magic: 0, true: 0 }, total: 0 };
    for (const t of DAMAGE_TYPES) row.dealt[t] += h.dealt[t];
    row.total += h.total;
    rows.set(key, row);
  }
  return [...rows.values()];
}

/** Damage as a whole-number percent of max HP, for headlines and table cells. */
export const pctOf = (damage: number, maxHp: number) => `${Math.round((damage / maxHp) * 100)}%`;

/**
 * Placeholder top builds until the Phase 3 optimizer exists: locked items, then the costliest completed items
 * with the stat the combo mostly scales with. Build n starts n items further down that list.
 * shortcut: picks by stat and cost, not by damage; replace with the optimizer's results (NOTES Phase 3).
 */
export function mockTopBuilds(items: Item[], locked: string[], stat: 'ad' | 'ap', count = 3, size = 6): string[][] {
  const pool = items
    .filter((i) => i.completed && (i.stats[stat] ?? 0) > 0 && !locked.includes(i.id))
    .sort((a, b) => b.cost - a.cost || a.name.localeCompare(b.name));
  const free = size - locked.length;
  if (free <= 0) return []; // every slot locked: a top build would just repeat yours
  return Array.from({ length: count }, (_, n) => [...locked, ...pool.slice(n, n + free).map((i) => i.id)])
    .filter((b) => b.length === size);
}

// shortcut: assumes the Data Dragon version equals the patch (true for 16.24.1); read it from the manifest if they ever differ.
export const iconUrl = (patch: string, kind: 'item' | 'champion', id: string) =>
  `https://ddragon.leagueoflegends.com/cdn/${patch}/img/${kind}/${id}.png`;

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
 * Positions are fractions of the track, which is max HP or longer when the combo (or a compared total, `fit`) overkills.
 */
export function barLayout(hits: Hit[], maxHp: number, currentHp: number, fit = 0): BarLayout {
  const missing = maxHp - currentHp;
  const end = Math.max(maxHp, missing + Math.max(fit, hits.reduce((a, h) => a + h.total, 0)));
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

// shortcut: looks at ability hits only; autos, items and stat rules (crit damage, lethality) are unchecked too, add them when hits start being verified.
/** Some ability hit of the champion is not checked in game yet. */
export const championUnverified = (champion: Champion) => Object.values(champion.abilities).some((a) => a.hits.some((h) => !h.verified));
