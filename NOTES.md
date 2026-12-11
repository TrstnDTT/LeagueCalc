# Mechanics status

## Data pipeline

- `npm run data:update`: fetches the current patch from Data Dragon and CommunityDragon, adapts, applies `src/data/overrides.ts`, validates with zod and writes `public/data/{patch}/` and `public/data/manifest.json`. Any unknown stat code, unresolvable formula or untyped damage fails the script, never the app.
- `npm run data:fixtures`: refreshes the trimmed test fixtures in `src/data/__fixtures__/cdragon/`.
- Supported champions are listed in `scripts/data-update.ts` (`SUPPORTED`). Add one at a time once its tests pass.
- GitHub Action `Update game data` (manual for now) runs the script and opens a PR.
- `scripts/cdragon-spike.mjs`: debug tool that prints a champion bin's formulas.

## Implemented (Phase 1)

- Champion base stats and level growth (Riot curve), base/bonus split, attack speed via attack-speed ratio, level attack speed counted as bonus.
- Item stats: AD, AP, HP, armor, MR, attack speed, crit chance/damage, lethality, armor pen %, flat/% magic pen, ability haste, flat move speed.
- Ability formulas from CommunityDragon: per-rank values, stat ratios (total/base/bonus), level tables, level breakpoints, constant multipliers.
- Damage types from tooltip tags (`<physicalDamage>` and so on).
- Empowered attacks: Garen Q (`next`) and Jinx Q rockets (`toggle`) are marked as replacing an auto.
- Overrides: Garen R missing-health damage, Garen E nearest-enemy bonus (moved to the handler), Jinx R ramp + missing-health damage, Jinx Q toggle, Lux passive damage type.
- Handlers: Garen E spin count, nearest-enemy multiplier, armor shred (hooks only; the combo engine uses them in Phase 2).

## Unconfirmed (needs the practice tool, see PRACTICE_TOOL.md)

- All tooltip test values.
- Stat code 9 (crit damage?): refused by the adapter until pinned.
- Garen E spin rule (7 + 1 per 25% bonus attack speed).
- Jinx R: whether the missing-health part also ramps with travel time (assumed: no).
- Base crit damage 175% (the CDragon record says 200%).

## Not supported yet

- Damage mitigation, penetration, crit and the combo engine (Phase 2).
- Item passives and actives (Phase 2 registry).
- Runes, summoner spells, buffs, stacking passives (Lux passive detonation timing, Jinx passive).
- Formula parts: products/sums of sub-parts, buff counters, `GameCalculationModified`. Champions that need these (e.g. Galio W) fail the data script.
- Champions without the standard 5/5/5/3 ranks.
- Move speed % from items, life steal, omnivamp, healing and shields in the optimizer.
- Data Dragon items with 5+ digit ids (mode-specific copies) are skipped.
