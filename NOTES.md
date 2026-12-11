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
- Handlers: Garen E spin count, nearest-enemy multiplier, armor shred.

## Implemented (Phase 2)

- Mitigation (`src/engine/mitigation.ts`): flat reduction -> % reduction -> % pen -> flat pen (lethality / flat magic pen). Negative resist amplifies damage. Several % reductions and several % pen items stack multiplicatively.
- Autos: total AD with expected crit, `AD * (1 + crit chance * (crit damage - 1))`, crit chance capped at 100%.
- Ability damage from the data. One ability hit (or auto, or passive proc) is one damage instance: all its parts, of any damage type, are mitigated against the target's state before the hit, and after-damage hooks (e.g. Black Cleaver stacks) run once per hit. Missing-health parts see the HP before the hit.
- Rank validation: Q+W+E+R <= level, Q/W/E rank n needs level 2n-1, R ranks need level 6/11/16. Invalid ranks throw.
- Combo engine (`src/engine/combo.ts`): any sequence of `auto`/`Q`/`W`/`E`/`R`, with breakdowns by source and by damage type.
  - Garen Q: the Q step is the empowered attack (counts as an attack, no separate auto, does not crit).
  - Jinx Q: toggles rockets; autos while on deal RocketDamage and still crit.
  - Garen E: per-spin hits, +25% single-target bonus, 25% armor shred from the 6th spin on.
  - Lux passive: damaging abilities mark, the next auto or Final Spark detonates (R re-marks).
  - Jinx R: `params.rocketTravel` 0..1 (default 1 = full damage).
- Item handler registry (`src/engine/handlers/items.ts`), unique passives run once:
  - Rabadon's Deathcap: total AP x (1 + APAmp).
  - Black Cleaver: 6% armor reduction per physical hit, max 5 stacks, applied after the hit.

## Unconfirmed (needs the practice tool, see PRACTICE_TOOL.md)

- All tooltip test values.
- Stat code 9 (crit damage?): refused by the adapter until pinned.
- Garen E spin rule (7 + 1 per 25% bonus attack speed).
- Jinx R: whether the missing-health part also ramps with travel time (assumed: no).
- Base crit damage 175% (the CDragon record says 200%).
- Lethality as full flat pen at every level (older patches scaled it with level).
- Garen Q can't crit; Jinx rockets can.
- Black Cleaver's `RangedMod` value is ignored (ranged champions may get fewer stacks or less shred).

## Not supported yet

- Item passives other than Rabadon's and Black Cleaver; item actives.
- Durations and combo timing are not modeled; all buffs/debuffs are assumed active for the whole combo.
- Cast events not modeled yet; needed for Spellblade items.
- Bonus-armor-only penetration, damage reduction on the target, shields, healing.
- "Always crit" / "never crit" modes (only expected crit).
- Overkill is counted in the total.
- Runes, summoner spells, buffs, Jinx passive (move/attack speed on takedown).
- Formula parts: products/sums of sub-parts, buff counters, `GameCalculationModified`. Champions that need these (e.g. Galio W) fail the data script.
- Champions without the standard 5/5/5/3 ranks.
- Move speed % from items, life steal, omnivamp, healing and shields in the optimizer.
- Data Dragon items with 5+ digit ids (mode-specific copies) are skipped.
