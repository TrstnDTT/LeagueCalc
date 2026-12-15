import { describe, expect, it } from 'vitest';
import { itemGroups } from './itemGroups.ts';

// Hand-made raw records in CommunityDragon's shape: items reference group records by key.
const raw = {
  'Items/ItemGroups/Default': { mItemGroupID: 'Default', __type: 'ItemGroup' },
  'Items/ItemGroups/LastWhisper': { mItemGroupID: 'LastWhisper', mMaxGroupOwnable: 1, __type: 'ItemGroup' },
  '{3541a6d4}': { mItemGroupID: '{8c259571}', mMaxGroupOwnable: 3, __type: 'ItemGroup' },
  'Items/3036': { itemID: 3036, mItemGroups: ['Items/ItemGroups/Default', 'Items/ItemGroups/LastWhisper'] },
  'Items/3074': { itemID: 3074, mItemGroups: ['{3541a6d4}', 'Items/ItemGroups/LastWhisper'] },
  'Items/1001': { itemID: 1001, mItemGroups: ['Items/ItemGroups/Default'] },
  'Items/1002': { itemID: 1002 },
};

describe('itemGroups', () => {
  it('keeps only groups with a limit, under a short name', () => {
    const g = itemGroups(raw);
    expect(g.get('3036')).toEqual({ LastWhisper: 1 });
    expect(g.get('3074')).toEqual({ '{3541a6d4}': 3, LastWhisper: 1 });
    expect(g.has('1001')).toBe(false); // Default sets no limit
    expect(g.has('1002')).toBe(false); // no mItemGroups
  });

  it('reports a missing group record and applies no limit for it', () => {
    const logs: string[] = [];
    const g = itemGroups({ 'Items/1': { itemID: 1, mItemGroups: ['{dead}'] } }, (m) => logs.push(m));
    expect(g.has('1')).toBe(false);
    expect(logs).toEqual(['item 1: group {dead} not found, no limit applied']);
  });

  it('keeps a limit of 0 and throws on a limit that is not a whole number >= 0', () => {
    expect(itemGroups({ G: { mMaxGroupOwnable: 0 }, I: { itemID: 1, mItemGroups: ['G'] } }).get('1')).toEqual({ G: 0 });
    expect(() => itemGroups({ G: { mMaxGroupOwnable: 1.5 }, I: { itemID: 1, mItemGroups: ['G'] } })).toThrow('item group G');
    expect(() => itemGroups({ G: { mMaxGroupOwnable: -1 }, I: { itemID: 1, mItemGroups: ['G'] } })).toThrow('item group G');
  });
});
