import { STAT_KEYS, type Champion, type Item, type Stats } from './types.ts';

/** Global crit damage multiplier. The CDragon champion record says 2, but the live game uses 175%. */
export const BASE_CRIT_DAMAGE = 1.75;

export interface ChampionStats {
  /** Champion stats including level growth. attackSpeed is base attack speed. */
  base: Stats;
  /** Items (and level growth for attackSpeed, which Riot counts as bonus). attackSpeed is a fraction. */
  bonus: Stats;
  /** base + bonus, except attackSpeed = base + bonus * attackSpeedRatio (uncapped). */
  total: Stats;
}

/** Riot's per-level growth curve: stat gained from level 1 to `level`. */
export const growth = (perLevel: number, level: number) =>
  perLevel * (level - 1) * (0.7025 + 0.0175 * (level - 1));

const zero = (): Stats => Object.fromEntries(STAT_KEYS.map((k) => [k, 0])) as Stats;

export function statsAt(champ: Champion, level: number, items: Item[] = []): ChampionStats {
  if (!Number.isInteger(level) || level < 1 || level > 18) throw new Error(`level must be 1..18, got ${level}`);
  const base = zero();
  for (const k of ['hp', 'armor', 'mr', 'ad'] as const) base[k] = champ[k].base + growth(champ[k].perLevel, level);
  base.moveSpeed = champ.moveSpeed;
  base.attackSpeed = champ.attackSpeed;
  base.critDamage = BASE_CRIT_DAMAGE;

  const bonus = zero();
  bonus.attackSpeed = growth(champ.attackSpeedPerLevel, level);
  for (const item of items)
    for (const [k, v] of Object.entries(item.stats)) {
      // % penetration from several sources stacks multiplicatively: 1 - (1-a)(1-b).
      if (k === 'armorPenPct' || k === 'magicPenPct') bonus[k] = 1 - (1 - bonus[k]) * (1 - v);
      else bonus[k as keyof Stats] += v;
    }

  const total = zero();
  for (const k of STAT_KEYS) total[k] = base[k] + bonus[k];
  total.attackSpeed = base.attackSpeed + bonus.attackSpeed * champ.attackSpeedRatio;
  return { base, bonus, total };
}
