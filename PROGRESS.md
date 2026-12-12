# Progress log

Newest at the bottom. One entry per completed task (see CLAUDE.md).

## 2026-12-12 - GameCalculationModified support (commit 39a61bd)
- Changed: `src/data/cdragon/adapter.ts` resolves "formula x multiplier"; Veigar/Vi fixtures; tests in `src/data/build.test.ts`.
- Why: blocked 82 champions.
- Verified: typecheck, tests (80); coverage 21 -> 39 automatic (later found to overcount).
- Next / open questions: none.

## 2026-12-12 - Coverage honesty (commit 11d6d01)
- Changed: coverage report flags alternative damage values and separate hits.
- Why: the combo summed every effect of an ability into one hit.
- Verified: typecheck, tests (85); real automatic count 10.
- Next / open questions: variants + hits model (decided below).

## 2026-12-12 - Ability hits model (committed together with the hits model)
- Changed: `Ability.effects` -> `Ability.hits` (versions, range, repeat, condition) in `src/engine/types.ts` and `src/data/schema.ts`; new `src/data/cdragon/structure.ts` (tooltip -> hits, shared with `scripts/coverage.ts`); adapter builds hits, build fails on unclear separate hits; `runCombo` takes per-step hit choices and `dotWindow`, returns `assumptions`; `DamageEffect.ramp` and `params` removed; Garen handler `hits` -> `repeat`; Jinx R override reduced to the % fix; Annie/Cassiopeia fixtures; tests moved from `scripts/coverage.test.ts` to `src/data/cdragon/structure.test.ts`.
- Why: user asked for one model for variants and several hits, with stated defaults (3 s DoT window, real ticks where the data has them, automatic hits only for clear wording).
- Verified: typecheck clean, lint clean, 102 tests pass (all earlier expected values unchanged); coverage 29 automatic / 3 overrides / 141 need work; all 29 automatic champions build and run a Q-W-E-R combo (scratch script, not a test).
- Next / open questions: override shape for the 72 "several hits" blockers; condition labels from "additional" wording are long; Vi Q / Veigar R linearity and tick rates unverified in game.

## 2026-12-12 - Reviewer fixes for the hits model (committed together with the hits model)
- Changed: `src/engine/combo.ts`: whole ticks only (floor, so a 2.5 s duration at 1/s is 2 ticks); a handler repeat (Garen E spins) applies to the first hit only and never to toggled attacks; shred counts landings of the current hit; setting both `variant` and `at` throws. `scripts/coverage.ts`: "automatic" now requires that `buildChampion` succeeds (any unexplained build failure becomes a blocking "other" issue). 2 new engine tests (default version + assumption, chosen version, data tick rate, fractional duration cap) and one error case.
- Why: findings of the reviewer agent (verdict ok, minor issues; no drift, no earlier expectations changed).
- Verified: typecheck clean, lint clean, 104 tests pass; coverage unchanged at 29 / 3 / 141 with no unexplained build failures, so the 29 are now checked by the report itself.
- Next / open questions: override shape for the 72 "several hits" blockers; commit.

## 2026-12-12 - Review fix: test the Jinx R travel guard
- Changed: `src/data/build.test.ts`: new test that rewords "travel time" in the Jinx R tooltip and expects the override's "no longer finds the travel range" error.
- Why: finding 1 of the /ponytail-review: the guard branch was never run by a test.
- Verified: typecheck clean, lint clean, 105 tests pass.
- Next / open questions: next formula parts or the "several hits" override shape (user to choose order).

## 2026-12-12 19:10 - Override format for unclear separate hits (uncommitted)
- Changed: `src/data/overrides.ts`: `separateHits()` with four kinds (always, when, versionOf, ignore) and stale-entry checks; entries for Malphite W, Malzahar R, Anivia Q, Swain R, Ivern W, Ambessa W. `src/data/cdragon/adapter.ts`: `AdaptedChampion.champion` no longer intersects `Champion` (hits were typed as finished hits). `scripts/coverage.ts`: applies a champion's overrides before reporting "several hits". Fixtures for Anivia, Ivern, Swain, Ambessa, Malzahar. Tests: 5 override tests in `src/data/build.test.ts`, an Anivia Q combo test (90 + 130 at Q3).
- Why: user chose the "several hits" override format before the remaining formula types.
- Verified: typecheck clean, lint clean, 111 tests pass; coverage 29 automatic / 8 overrides / 136 need work, "several hits" 72 -> 66.
- Next / open questions: entries for the other 66 blockers; LeBlanc R (alternatives across multi-hit groups) and Zac R (repeated bounces at a different value) need more than the four kinds; Ambessa W's "increases to" could be read by the detector instead of an override.

## 2026-12-12 19:20 - Reviewer fixes for separateHits (uncommitted)
- Changed: `src/data/overrides.ts`: `versionOf` with `isDefault` now points the default at an existing version id (was the bare hit id, which does not exist when the merged hit has several versions); refuses a merged hit with its own range/repeat/condition and version-id clashes; no longer rewrites the target's default without `isDefault`. `scripts/coverage.ts`: a failed build is reported for champions with overrides too, so a broken override cannot hide. `src/data/build.test.ts`: 4 tests (when default false, versionOf without isDefault, several versions, refusals). `NOTES.md`: stale "Anivia Q, Malphite W need an override" line.
- Why: reviewer agent findings 1, 2, 4, 5 (user: "fix them").
- Verified: typecheck clean, lint clean, 119 tests pass (incl. the other session's UI tests); coverage unchanged at 29 / 8 / 136, "several hits" 66.
- Next / open questions: an Ambessa W combo test needs Ambessa to build (passive still blocked); the coverage build-failure row for overridden champions was not exercised with a deliberately broken override.
