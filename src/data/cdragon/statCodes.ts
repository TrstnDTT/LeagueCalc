import type { StatKey, StatScope } from '../../engine/types.ts';

// CommunityDragon spell formulas name stats by undocumented numeric codes (mStat).
// Each code is pinned by a test in src/data/build.test.ts against an in-game tooltip value.
// The adapter refuses any code that is missing here or not confirmed.
export const STAT_CODES: Record<number, { stat: StatKey; confirmed: boolean; evidence: string }> = {
  0: { stat: 'ap', confirmed: true, evidence: 'Lux Q / Lux R AP ratio' },
  1: { stat: 'armor', confirmed: true, evidence: 'Malphite E armor ratio' },
  2: { stat: 'ad', confirmed: true, evidence: 'Garen Q / Jinx W AD ratio, Jinx R bonus AD' },
  6: { stat: 'mr', confirmed: true, evidence: 'Galio passive bonus MR ratio' },
  // Yasuo uses it for crit chance, but Garen E's crit formula 1 + 0.3 * (stat9 - 1) only makes sense as crit damage.
  9: { stat: 'critDamage', confirmed: false, evidence: 'unpinned: no test yet' },
  12: { stat: 'hp', confirmed: true, evidence: 'Garen W bonus health shield ratio' },
};

/** mStatFormula: absent/0 = total, 1 = base, 2 = bonus. */
export const STAT_SCOPES: Record<number, StatScope> = { 0: 'total', 1: 'base', 2: 'bonus' };
