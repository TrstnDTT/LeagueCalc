// Shop limits from CommunityDragon: an item lists group records (mItemGroups), a group may cap how many of its items one build holds.
import type { Item } from '../engine/types.ts';

/**
 * For each item id, the groups that cap it, as { group: max owned } (e.g. { LastWhisper: 1 }).
 * Groups without mMaxGroupOwnable (Default, Consumable) set no limit and are left out; a missing group record is reported via log.
 */
export function itemGroups(cdragonItems: Record<string, unknown>, log: (msg: string) => void = console.warn): Map<string, NonNullable<Item['groups']>> {
  const out = new Map<string, NonNullable<Item['groups']>>();
  for (const v of Object.values(cdragonItems)) {
    const raw = v as { itemID?: unknown; mItemGroups?: unknown };
    if (typeof raw?.itemID !== 'number' || !Array.isArray(raw.mItemGroups)) continue;
    const groups: Record<string, number> = {};
    for (const key of raw.mItemGroups) {
      const g = cdragonItems[key] as { mMaxGroupOwnable?: unknown } | undefined;
      if (!g) { log(`item ${raw.itemID}: group ${key} not found, no limit applied`); continue; }
      if (g.mMaxGroupOwnable === undefined) continue;
      if (!Number.isInteger(g.mMaxGroupOwnable) || (g.mMaxGroupOwnable as number) < 0) throw new Error(`item group ${key}: mMaxGroupOwnable is not a whole number >= 0`);
      groups[String(key).replace('Items/ItemGroups/', '')] = g.mMaxGroupOwnable as number;
    }
    if (Object.keys(groups).length) out.set(String(raw.itemID), groups);
  }
  return out;
}
