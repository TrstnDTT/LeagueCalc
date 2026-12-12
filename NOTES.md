# Mechanics status

## Current status / next steps

Read this first in a new session. Details for each item are in the sections below.

### Done

- **Phase 1 (data layer):** build-time pipeline CommunityDragon + Data Dragon -> our own model -> zod-validated JSON in `public/data/{patch}/`. Shipped champions: Garen, Lux, Jinx (`SUPPORTED` in `scripts/data-update.ts`). 218 Summoner's Rift items.
- **Phase 2 (damage engine):** mitigation, autos with expected crit, ability damage, `runCombo` (`src/engine/combo.ts`), champion and item handler registries (`src/engine/handlers/`).
- **Hit model:** one auto, ability hit or passive proc = one `Hit`, which can mix physical/magic/true. All parts are mitigated against the target's state before the hit; `onDamage` hooks run once per hit. Abilities without damage effects (shields) produce no hit.
- **Rank validation:** Q+W+E+R <= level, Q/W/E rank n needs level 2n-1, R ranks need level 6/11/16. Invalid ranks throw.
- **Ability hits model (committed with CLAUDE.md, PROGRESS.md):** an ability is a list of hits (`AbilityHit` in `src/engine/types.ts`). Each hit has versions (min/max, empowered), an optional range (charge/travel set per step, or target missing health), a repeat (damage per second in ticks) and a condition (e.g. target poisoned). The adapter builds them from tooltip wording (`src/data/cdragon/structure.ts`); a separate hit with unclear wording fails the build. Each landing is one damage event. `runCombo` returns `assumptions`: every default it used. A handler repeat (Garen E spins) applies to an ability's first hit only. Coverage counts a champion as automatic only if it actually builds.
- **`GameCalculationModified`** supported (formula x multiplier).
- **Separate-hit override format:** `separateHits(champion, key, why, { hitId: how })` in `src/data/overrides.ts`, where how is `{ always: true }`, `{ when: label, default? }`, `{ versionOf: hitId, isDefault? }` or `{ ignore: reason }`. Each entry throws if the hit is gone or no longer unclear, so a reworded tooltip can't leave a stale entry. Applied to Malphite W, Malzahar R, Anivia Q, Swain R, Ivern W, Ambessa W. The coverage report applies overrides before reporting "several hits".
- **Coverage report:** `npm run data:coverage` writes `COVERAGE.md` (patch 16.24.1: 29 champions automatic, 8 via overrides/handlers, 136 need work; 66 "several hits" blockers left).
- **Not started:** Phase 3 (build optimizer in a Web Worker), Phase 4 (UI). `src/App.tsx` is still the Vite template.
- Working agreement: stop after each phase for testing; commit only when asked; tests use hand-computed expected values.

### Key decisions and why

- **CommunityDragon as the single source** for champion stats, ability formulas, tooltips (damage types) and item stats. Meraki was ~1 year stale (last champion change 25.15, missing champions); Data Dragon lacks ability scalings and item pen/lethality/haste. Data Dragon is only used for the patch version, item names, costs and map availability. Meraki fixtures are kept in `src/data/__fixtures__/meraki/` for a possible fallback adapter.
- **Build-time data script, not browser fetching:** CommunityDragon's raw files are large (items 16 MB), so the script trims them, validates once and fails loudly; the app only fetches small JSON files with normal HTTP caching.
- **One hit = one damage event:** otherwise multi-part abilities (Jinx R) got Black Cleaver stacks mid-hit and extra hook calls.
- **Durations not modeled:** all buffs/debuffs are assumed active for the whole combo; the combo is an ordered list of steps with no timing.
- **Cast events not modeled yet:** `onAbility` runs after an ability step's damage, for every ability step. Spellblade items (Sheen, Lich Bane, Trinity Force) will need an `onCast` hook at the start of every ability step, damaging or not.
- **Overrides read values from the ability's own data** and throw if the data changes shape, so a patch can't silently break them.
- **Hit defaults (2026-12-12, user-approved):** ranges you control -> max (full charge, max travel); choices -> max/empowered version; conditions -> met; missing-health ranges -> read from the target; minion/monster-only versions dropped. Damage over time counts a 3 s window (`ComboInput.dotWindow`), capped by the duration in the tooltip, in real ticks when the data has a tick value (`TickRate` etc.), else 1 tick/s (marked as assumed). Separate hits are built automatically only for clear wording ("per second", "If …", "an additional …"); others need a `separateHits` override in `src/data/overrides.ts` (done for Anivia Q, Malphite W, Malzahar R, Swain R, Ivern W, Ambessa W; LeBlanc R and Zac R do not fit its four kinds yet).
- **One way for ranges:** Jinx R's floor-to-max travel range now comes from the adapter; the old `ramp` field and minFraction check are gone. A range is a straight line between two versions, per damage type.

### Stat codes (`src/data/cdragon/statCodes.ts`)

- Confirmed: 0 = AP, 1 = armor, 2 = AD, 6 = MR, 12 = health. Each is pinned by a test; the in-game values are still to be checked in the practice tool.
- Unconfirmed: 9 (probably crit damage). The adapter refuses it; it blocks Senna, Yasuo, Yone.
- Unknown: 4, 7, 8, 10, 13, 14, 15, 16, 18, 29, 31. Only 7 (Janna) blocks a damage formula today.

### Known adapter edge cases

- **Udyr:** a formula part fails zod validation because a number field is missing; CommunityDragon appears to omit zero-valued fields. Defaults of 0 are probably needed for more part fields.
- **Naafiri:** `spellNames` points to `NaafiriWAbility/Naafiriw` for a slot whose record isn't at that path; the champion is blocked.
- **False "no damage type" flags:** the coverage report flags any formula whose name contains "damage", including non-damage values such as `MonsterDamageCap` or Fizz's `DamageReductionCalc`.
- The coverage report stops at the first error per damage token, so issues hidden behind it appear only after it is fixed.
- rcp `maxLevel` is always 0, so ranks are assumed 5/5/5/3; Udyr, Jayce, Karma, Elise, Nidalee and Yuumi differ.
- **Hit structure is a wording heuristic:** some misses are likely. Known weak spots: condition labels from "an additional …" are long sentence fragments (Alistar E, Evelynn Q); threshold variants without "missing Health" wording (Evelynn R below 30%) become a choice defaulting to max instead of reading target HP; ranges with no param wording (Hecarim E, Syndra R, Swain Q) become choices defaulting to max.

### Next steps, in priority order

1. Next formula parts: `StatBySubPartCalculationPart`, `SumOfSubPartsCalculationPart`, `ProductOfSubPartsCalculationPart`, `EffectValueCalculationPart`.
2. Write `separateHits` entries for the remaining 66 "several hits" blockers (needs a judgement per hit; LeBlanc R's mimicked spells and Zac R's repeated bounces don't fit the four kinds yet).
3. Use the string table (`game/en_us/data/menu/en_us/lol.stringtable.json`, 33 MB, fine at build time) to get damage types for passives.
4. Rerun `npm run data:coverage` after each step and commit the updated `COVERAGE.md`.
5. Practice-tool verification for Garen, Lux and Jinx (`PRACTICE_TOOL.md`), done by the user; fix expected values in `src/data/build.test.ts` where the game disagrees.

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
- Overrides: Garen R missing-health damage, Garen E nearest-enemy bonus (moved to the handler), Jinx R missing-health damage (travel range from the adapter), Jinx Q toggle, Lux passive damage type.
- Handlers: Garen E spin count (default repeat, settable per step), nearest-enemy multiplier, armor shred.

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
  - Jinx R: per step `{ ability: 'R', hits: { DamageFloor: { at: 0..1 } } }` (default 1 = max travel, listed in assumptions).
- Item handler registry (`src/engine/handlers/items.ts`), unique passives run once:
  - Rabadon's Deathcap: total AP x (1 + APAmp).
  - Black Cleaver: 6% armor reduction per physical hit, max 5 stacks, applied after the hit.

## Unconfirmed (needs the practice tool, see PRACTICE_TOOL.md)

- All tooltip test values.
- Stat code 9 (crit damage?): refused by the adapter until pinned.
- Garen E spin rule (7 + 1 per 25% bonus attack speed).
- Jinx R: whether the missing-health part also ramps with travel time (assumed: no).
- Vi Q grows linearly with charge time; Veigar R linearly with missing health up to 67% missing (tooltip: "below 33% Health").
- Separate-hit overrides: Malphite W aftershock assumed not to hit the target; Anivia Q explosion and Swain R Demonflare assumed to land.
- Damage-over-time tick rates where the data has none (Annie R Tibbers, Cassiopeia W assume 1 tick/s).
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
- Formula parts: products/sums of sub-parts, buff counters. Champions that need these (e.g. Galio W) fail the data script.
- Champions without the standard 5/5/5/3 ranks.
- Move speed % from items, life steal, omnivamp, healing and shields in the optimizer.
- Data Dragon items with 5+ digit ids (mode-specific copies) are skipped.
