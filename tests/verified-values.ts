// Values read in the game (practice tool). Only the user adds entries here.
// No agent or coder may edit or delete an existing entry, even to make a test pass:
// if code and an entry disagree, the code is wrong or the entry needs the user's recheck.

export interface VerifiedValue {
  champion: string; // champion id as in public/data, e.g. 'Garen'
  ability: 'P' | 'Q' | 'W' | 'E' | 'R' | 'auto';
  hit?: string; // which hit of the ability, if it has several, e.g. 'per spin'
  rank: number; // 0 for passive and auto
  level: number;
  items: string[]; // item names as the shop shows them
  stats?: Record<string, number>; // stats read in the game, e.g. { AD: 186, bonusHP: 150 }
  // 'tooltip' = number shown in the ability tooltip (before resistances).
  // 'dealt' = damage dealt to the target described in `target`.
  kind: 'tooltip' | 'dealt';
  target?: { champion?: string; level?: number; maxHealth: number; currentHealth?: number; armor: number; mr: number };
  expected: number;
  patch: string; // e.g. '16.24'
  verifiedOn: string; // date, YYYY-MM-DD
  note?: string;
}

export const VERIFIED_VALUES: readonly VerifiedValue[] = [];
