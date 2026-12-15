// Build optimizer: the item builds that deal the most combo damage to the current target (NOTES "Phase 3 optimizer").
import { runCombo, type ComboInput } from '../engine/combo.ts';
import { ITEM_HANDLERS } from '../engine/handlers/items.ts';
import type { Item } from '../engine/types.ts';

export interface TopBuild {
  /** Locked items first, then the picked ones in the order the search added them. */
  itemIds: string[];
  /** Combo damage (runCombo total). */
  total: number;
  cost: number;
}

export interface SearchOptions {
  /** Builds returned. Default 3. */
  count?: number;
  /** Partial builds kept per slot. Default 100. */
  beam?: number;
  /** Slots. Default 6. */
  size?: number;
}

interface Build { items: Item[]; key: string; total: number; cost: number }

/** Each group's count stays within its limit (Item.groups); a build that holds an item twice is never formed. */
const fits = (build: Item[], item: Item) =>
  Object.entries(item.groups ?? {}).every(([g, max]) => build.filter((i) => i.groups?.[g] !== undefined).length < max);

/** Totals this close count as equal: item stats are float32 values, so equal builds can differ in the last bits. */
const same = (a: number, b: number) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));
/** More damage first, then cheaper, then by key (plain comparison, not locale-dependent) so the order is fixed. */
const better = (a: Build, b: Build) =>
  (same(a.total, b.total) ? 0 : b.total - a.total) || a.cost - b.cost || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0);

/**
 * The best `count` distinct builds for `input` (its own `items` are ignored): locked items stay, every free slot is
 * filled from finished items with stats, within the shop's group limits. Beam search, one slot at a time.
 * shortcut: beam search can miss the true best when more than `beam` partial builds beat it early; tested against brute force.
 */
export function topBuilds(input: ComboInput, items: Item[], locked: string[], options: SearchOptions = {}): TopBuild[] {
  const { count = 3, beam = 100, size = 6 } = options;
  const byId = new Map(items.map((i) => [i.id, i]));
  const lockedItems = locked.map((id) => {
    const item = byId.get(id);
    if (!item) throw new Error(`locked item ${id} not found`);
    return item;
  });
  lockedItems.forEach((item, n) => {
    if (lockedItems.indexOf(item) !== n) throw new Error(`locked item ${item.id} is locked twice`);
    if (!fits(lockedItems.slice(0, n), item)) throw new Error(`locked item ${item.id} breaks a shop limit (${Object.keys(item.groups ?? {}).join(', ')})`);
  });
  if (size - lockedItems.length <= 0) return [];

  const make = (build: Item[]): Build => ({
    items: build,
    key: build.map((i) => i.id).sort().join(','),
    total: runCombo({ ...input, items: build }).total,
    cost: build.reduce((a, i) => a + i.cost, 0),
  });
  const start = make(lockedItems);
  // Drop items that add nothing to this combo on their own, unless a handler could (Rabadon's, Black Cleaver).
  // shortcut: an item that only helps together with others (e.g. crit damage alone at 0 crit) would be dropped; none in 16.24 is,
  // since every crit-damage and %-pen item also has AD or AP. Drop this filter if one appears.
  const pool = items.filter((i) => i.completed && Object.keys(i.stats).length && !locked.includes(i.id)
    && (ITEM_HANDLERS[i.id] || make([...lockedItems, i]).total > start.total));

  let builds = [start];
  for (let slot = lockedItems.length; slot < size; slot++) {
    const next = new Map<string, Build>();
    for (const b of builds)
      for (const item of pool) {
        if (b.items.includes(item) || !fits(b.items, item)) continue;
        const key = [...b.items.map((i) => i.id), item.id].sort().join(',');
        if (!next.has(key)) next.set(key, make([...b.items, item]));
      }
    if (!next.size) break; // pool ran out: return shorter builds
    builds = [...next.values()].sort(better).slice(0, beam);
  }
  return builds.slice(0, count).map((b) => ({ itemIds: b.items.map((i) => i.id), total: b.total, cost: b.cost }));
}
