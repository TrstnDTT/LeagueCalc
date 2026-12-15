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

## 2026-12-12 19:15 - Phase 4: first combo calculator page (uncommitted)
- Changed: `src/App.tsx` (combo page replacing the Vite template), `src/ui/form.ts` (form state -> `ComboInput`, field validation, step reordering), `src/ui/form.test.ts`, `src/index.css` (rewritten); removed `src/App.css`, `src/assets/*`, `public/icons.svg`; `index.html` title; `.claude/launch.json` (dev server). Regenerated `public/data/16.24.1/champions/*.json` with `npm run data:update`.
- Why: user started Phase 4. The committed champion JSON predated the hits model (`effects`, no `hits`), so every combo crashed until regenerated. The regenerated files were built with the other session's uncommitted adapter/override changes.
- Verified: typecheck clean, lint clean, 115 tests pass, `npm run build` ok. In the browser pane: Garen Q-E-R (9 spins assumed), Lux E-Q-R-R-auto with Rabadon's (passive procs shown, reorder works), Jinx Q-auto-auto-W-R (rocket autos, R max travel assumed); W rank 0, empty level and too-high ranks show readable errors; no console errors.
- Next / open questions: user test of the page; whether to commit the regenerated `public/data` now or together with the other session's data work; per-hit choices UI later.

## 2026-12-12 19:20 - Reviewer fixes for separateHits (uncommitted)
- Changed: `src/data/overrides.ts`: `versionOf` with `isDefault` now points the default at an existing version id (was the bare hit id, which does not exist when the merged hit has several versions); refuses a merged hit with its own range/repeat/condition and version-id clashes; no longer rewrites the target's default without `isDefault`. `scripts/coverage.ts`: a failed build is reported for champions with overrides too, so a broken override cannot hide. `src/data/build.test.ts`: 4 tests (when default false, versionOf without isDefault, several versions, refusals). `NOTES.md`: stale "Anivia Q, Malphite W need an override" line.
- Why: reviewer agent findings 1, 2, 4, 5 (user: "fix them").
- Verified: typecheck clean, lint clean, 119 tests pass (incl. the other session's UI tests); coverage unchanged at 29 / 8 / 136, "several hits" 66.
- Next / open questions: an Ambessa W combo test needs Ambessa to build (passive still blocked); the coverage build-failure row for overridden champions was not exercised with a deliberately broken override.

## 2026-12-12 19:40 - Phase 4 step 1: frontend contract
- Changed: `NOTES.md`: new "Frontend" section (data loading, `runCombo` input and output, shipped champions and what is unverified, what the UI can flag today, requests to the engine); status "Next steps" item 0 updated with the three-step plan. No code changed.
- Why: user asked for the UI/engine contract before restyling.
- Verified: typecheck clean, lint clean, 119 tests pass (the other session added 4), `npm run build` ok; browser pane: Garen Q-E-R 1,357, Lux Q-E-R 797, Jinx Q-E-R 509 with assumptions shown, Q rank 0 shows a readable error.
- Next / open questions: user OK on the contract; three engine requests (unverified flag per hit/assumption, a way to tell toggled attacks from casts, optional hit id on `Hit`); then step 2, the design direction.

## 2026-12-12 19:55 - Phase 4 step 2: design direction proposed
- Changed: `NOTES.md` status line only. Proposal given in chat (palette, type, layout, badges); not yet written into the code or NOTES.
- Why: user approved the step 1 contract and asked for a design direction before any restyling.
- Verified: typecheck, lint, tests, build rerun (no code changed); browser check skipped, the page is unchanged since step 1.
- Next / open questions: user OK on the direction and on downloading the Archivo font (OFL) into `public/fonts/`; then step 3.

## 2026-12-12 20:30 - Phase 4 step 3: restyle and component split
- Changed: `src/ui/tokens.css` (design tokens, Archivo @font-face), `public/fonts/Archivo-latin.woff2` + `Archivo-OFL.txt` (downloaded from Google Fonts with the user's OK, 90 KB), `src/index.css` (rewritten on the tokens), `src/App.tsx` (thin: loading, state, runCombo), new `src/ui/` components (AttackerPanel, ItemsPanel, TargetPanel, ComboStrip, Result, HpBar, HitTable, controls), `src/ui/result.ts` + `result.test.ts` (hit labels, source sums, HP bar layout, unverified / passive-ignored flags), `SetForm` type in `form.ts`. NOTES "Frontend > UI structure and design".
- Why: user-approved design direction; review findings 1-3 (focus kept on champion switch, aria-live on the total only, each item once).
- Verified: typecheck clean, lint clean, 125 tests pass, `npm run build` ok. Browser pane: Garen Q-E-R 1,357 with an "unverified" assumption; Lux with Rabadon's + Luden's ("passive not counted") and an auto, 1,672; Jinx Q-A-A-W-R 680 with rocket autos labelled as autos; keyboard Alt+Right twice and Delete reorder/remove with focus following; W rank 0 shows a role=alert error; current HP 400 shows kill + 576 overkill on the bar; focus stays on the champion select after switching; one aria-live region; no horizontal overflow at 667 px and 1366 px.
- Next / open questions: user test; engine requests 1 (unverified flag) and 3 (hit id) still open; commit question for `public/data`.

## 2026-12-12 20:50 - Review fixes: focus after removals, one step-key helper
- Changed: `src/ui/ComboStrip.tsx`: after the last step is deleted or Clear is used, focus goes to the first Add key; uses `stepKey` from `result.ts` (its copy `keyOf` removed). `src/ui/ItemsPanel.tsx`: after removing an item, focus returns to the item picker once it has re-rendered (it is disabled while six items are chosen). `src/ui/result.ts`: `stepKey` exported. NOTES "UI structure and design" updated.
- Why: /ponytail-review findings 1 and 2.
- Verified: typecheck clean, lint clean, 125 tests pass, `npm run build` ok. Browser pane with real key presses: Delete on the only step focuses "Add Auto attack"; Enter on "Remove Rabadon's Deathcap" with six items focuses the (now enabled) item picker; Enter on Clear focuses "Add Auto attack"; no console errors.
- Next / open questions: user test of the page; commit question for `public/data`.

## 2026-12-12 22:30 - Reviewer fixes: touch controls, one live region, NOTES
- Changed: `src/ui/ComboStrip.tsx` (move/remove buttons labelled "Move step N left/right", "Remove step N" instead of `aria-hidden`, still out of the Tab order); `src/App.tsx` (one always-mounted visually hidden `aria-live="polite"` paragraph with the total or the error; error `<p>` no longer `role="alert"`); `src/ui/Result.tsx` (no `aria-live`); `src/ui/result.ts` (`killStatus`, shared by both); `src/ui/result.test.ts` (killStatus test); `src/index.css` (`.sr-only`); NOTES.md Phase 4 bullet and status item 0.
- Why: reviewer agent findings 1-4. Correction to the 20:30 entry: `role="alert"` was a second (assertive) live region, so "one aria-live region" was not accurate then; it is now.
- Verified: typecheck clean, lint clean, 126 tests pass, `npm run build` ok. Browser pane: live region text "1,357 damage, 643 HP left" (Garen); W rank 9 puts the error in the same live node, back to 5 restores the total in that node; no `role=alert` left; step tool buttons labelled with the right disabled states; clicking "Remove step 1" removes it; Lux and Jinx update the live text; layout unchanged.
- Next / open questions: user test; commit (public/data goes with the UI); reviewer nice-to-haves 5-10 open. Screen-reader behaviour itself not tested.

## 2026-12-12 22:40 - Commit Phase 4 UI
- Changed: committed the UI, fonts, regenerated `public/data` champion JSON, template removals, `.claude/launch.json`, NOTES and PROGRESS as fe10bd0; NOTES status now says committed.
- Why: user asked to commit.
- Verified: working tree clean after the commit (before this note); checks as in the 22:30 entry.
- Next / open questions: user test; reviewer nice-to-haves 5-10.

## 2026-12-12 22:55 - Reviewer nice-to-haves 5-10
- Changed: `src/ui/form.ts` (each rank checked as a number, readable message for an empty field; current HP at least 1); `src/ui/form.test.ts` (both cases); `src/App.tsx` (no result for an empty combo; champion load errors ignored once stale, shown inline after the first champion, cleared on the next successful load); `src/ui/HitTable.tsx` (assumption marker uses visually hidden "assumption" text instead of `aria-label` on `<sup>`); `src/ui/ComboStrip.tsx` (`aria-keyshortcuts` includes Backspace).
- Why: reviewer agent findings 5-10, user asked to fix them.
- Verified: typecheck clean, lint clean, 126 tests pass, `npm run build` ok. Browser pane: empty Q rank -> "Q rank must be a number of at least 0"; current HP 0 -> "Target current HP must be a number of at least 1"; Clear -> no summary, empty live region, hint shown; adding Q gives 205; Lux fetch forced to 500 -> inline error, page and focus kept; switching to Jinx clears it; marker reads "assumption 1" to screen readers and still shows "1".
- Next / open questions: user test; commit when asked. Open: the champion select runs ahead of the loaded champion during a switch or after a failed load.

## 2026-12-12 22:35 - Formula parts: Sum, Product, StatBySubPart, EffectValue (uncommitted)
- Changed: `src/data/cdragon/adapter.ts`: `resolvePart` returns a list of parts; `times()`/`product()` multiply parts out; the four part types; `GameCalculationModified` multipliers go through the same product (a per-rank multiplier on a level part now works instead of throwing); missing sub-parts throw an `AdapterError`. `src/engine/types.ts`, `formula.ts`, `src/data/schema.ts`: optional `byLevel` factor on rank/stat/targetHealth parts. `scripts/data-update.ts`: fixtures keep `mEffectAmount`; new fixtures Fizz, JarvanIV, Riven, Aatrox (all fixtures regenerated, same patch). `src/data/build.test.ts`: 9 tests. `COVERAGE.md`, `NOTES.md`.
- Why: next step 1 in NOTES; user asked for the formula parts plus a reviewer run.
- Verified: typecheck clean, lint clean, 135 tests pass. Hand-computed: Fizz Q 40 + 55% AP, Jarvan IV E 240 + 80% AP (EffectValue index from 1 matches the game's 80-240), Riven P 30% -> 45% AD by level, Aatrox Q edge x1.75. Coverage 29 -> 31 automatic (JarvanIV, Jhin), "formula part" blockers 84 -> 21; "stat code" 5 -> 29 and "several hits" 66 -> 71 because more formulas resolve. Reviewer agent: code correct; fixed its findings (docs, multiplier test, AdapterError for missing sub-parts, more refusal tests).
- Next / open questions: stat codes 8 and 9 are now the cheapest unblock; products of two stats (Tahm Kench P, Volibear W) need overrides; Udyr's `NumberCalculationPart` without `mNumber` still gives a raw zod error (pre-existing, Udyr is blocked by ranks anyway). Riven's 30-45% is from the data, not checked in game.

## 2026-12-12 23:10 - Retryable champion pick, both errors shown
- Changed: `src/App.tsx`: `championId` state replaced by a `pick` object (new object per pick, so the same champion can be retried); the dropdown shows the loaded champion's id; load error and form error are joined instead of the load error hiding the other.
- Why: ponytail-review findings 1 and 2 on the 5-10 fixes.
- Verified: typecheck clean, lint clean, 135 tests pass (count includes the other session's new tests), `npm run build` ok. Browser pane: Lux forced to 500 -> dropdown back on Garen, inline error, focus on the select; W rank 9 then shows both messages; picking Lux again fetched it again (2 calls); with fetch restored Lux loads (797), error gone; Jinx 509 and Garen 1,357 still right.
- Next / open questions: user test; commit when asked (UI files and NOTES/PROGRESS only).

## 2026-12-12 23:15 - Commit UI review fixes
- Changed: committed the 5-10 fixes and the retryable champion pick as eb587e3; NOTES status updated.
- Why: user asked to commit.
- Verified: working tree clean after the commit (before this note); checks as in the 23:10 entry.
- Next / open questions: user test of the page; next UI work (per-hit choices, `dotWindow` input) not started.

## 2026-12-12 23:20 - Stat codes 8 (crit chance) and 9 (crit damage) (uncommitted)
- Changed: `src/data/cdragon/statCodes.ts` (8, 9 confirmed with evidence); `src/engine/types.ts`, `formula.ts`, `src/data/schema.ts`: stat parts carry extra stat factors (`times`), crit chance capped at 100% in formulas; `src/data/cdragon/adapter.ts` `times()` merges stat factors, refuses products with target-health parts; `scripts/data-update.ts` + fixtures XinZhao, Sivir; `src/data/build.test.ts` (Xin Zhao W, Sivir Q, crit cap, bonus-scope crit x level x crit chance, AD x AD x AD, unconfirmed-code refusal); `COVERAGE.md`, `NOTES.md`.
- Why: NOTES next step 1. Pinning alone unblocked nothing (25 abilities then stopped at "product of two stats"), so stat products were added.
- Verified: typecheck clean, lint clean, 140 tests pass. Coverage 31 -> 32 automatic (Sivir), "stat code" blockers 29 -> 4, "several hits" 71 -> 77 (champions now reach their next blocker). Reviewer agent: evidence sound, `times()` correct; fixed its findings (crit cap, notes, missing tests).
- Next / open questions: codes 8/9 are inferred from formula shapes, not from tooltip numbers (practice tool); Tahm Kench P and Volibear W formulas now resolve unreviewed (still blocked otherwise). Next: string table vs separateHits entries.

## 2026-12-14 15:15 - Reviewer findings 1-7 on eb587e3
- Changed: `src/App.tsx` (form error kept apart from the load error; live region reads the load error, then the form error or the total; "Loading <champion>…" while a picked champion loads; every pick clears the load error; empty combo calls `validateRanks` so impossible ranks still show); `src/ui/AttackerPanel.tsx` (optional `loading` note); `src/index.css` (`.loading`); `src/ui/ComboStrip.tsx` (hint mentions Backspace); `src/ui/form.test.ts` (each rank lands on its own ability); NOTES.md wording of the input checks and the contract.
- Why: reviewer agent findings 1-7; 8 (empty champion list) skipped by the user.
- Verified: typecheck clean, lint clean, 141 tests pass (includes the other session's tests), `npm run build` ok. Browser pane: Lux delayed 1 s -> "Loading Lux…" with the dropdown on Garen, then Lux 797; Lux forced to 500 -> live region "load error + 1,357 damage, 643 HP left", Q rank 4 updates it to 1,334; picking Jinx (delayed) clears the error and shows "Loading Jinx…", then 509; empty combo with W rank 9 -> "Jinx level 18: W rank must be 0..5, got 9"; hint text includes Backspace.
- Next / open questions: user test; commit when asked. Re-picking the already loaded champion cannot clear a load error, because a native select fires no change for the same value.

## 2026-12-14 15:20 - Commit and push UI fixes
- Changed: committed reviewer findings 1-7 as b577678; pushed main to origin (a10d0b6..b577678, includes eb587e3 and the other session's e8f5d5b).
- Why: user asked to commit and push.
- Verified: `git status` shows main even with origin/main after the push; checks as in the previous entry.
- Next / open questions: user test of the page; next UI work (per-hit choices, `dotWindow` input) not started.

## 2026-12-14 15:50 - Passive damage types from the string table; health shares (uncommitted)
- Changed: `src/data/cdragon/adapter.ts` (`RawChampion.strings`, `stringKeys()`, passive hits from the string table text, health-share tokens -> `targetHealth` parts via `ofHealth()` or unresolved); `src/engine/types.ts`, `formula.ts`, `src/data/schema.ts` (`times` on target-health parts); `src/data/overrides.ts` (Lux P override removed); `scripts/data-update.ts` (downloads the string table, keeps passive entries, fixtures keep them and the tooltip key); `scripts/coverage.ts` (same tooltip checks for passives, per-token check from token to next token); all fixtures regenerated; `src/data/build.test.ts` (10 tests); `COVERAGE.md`, `NOTES.md`.
- Why: NOTES next step (string table for passives). The health-share fix is a pre-existing bug found on the way: 49 "@X@ max Health" tokens were counted as flat damage (Vi W, Malzahar R).
- Verified: typecheck clean, lint clean, 149 tests pass. Hand-computed: Malzahar R 10% / 22.5% with 100 AP, Vi W 7.5% with 100 bonus AD, Aatrox P 4% -> 10% by level, Riven P 30% AD at level 1; Lux P values unchanged (70 / 235.5). Garen, Lux, Jinx rebuild byte-identical to `public/data`. Coverage 32 -> 44 automatic, 8 -> 9 covered (Ambessa), "no damage type" 103 -> 28. Corki, Jarvan IV, Jhin, Wukong, Renata left "automatic" because their passives (or Wukong R's health share) are now checked. All 70 health-share tokens checked by script: none means the caster's own health. Reviewer agent: code sound; fixed its findings (docs, coverage slice, error location, tests).
- Next / open questions: next step choice: separateHits entries (86) or "percent value" blockers (50).

## 2026-12-14 17:10 - separateHits for the 30 champions blocked only by "several hits"
- Changed: `src/data/overrides.ts` (new `partOf` kind; 41 separateHits entries; Sona Q ally on-hit and Shaco W monster-only bonus removed); `src/data/cdragon/structure.ts` (versions "instead to structures/turrets" dropped, only Ziggs P affected across all 173); `scripts/data-update.ts` + fixtures TahmKench, TwistedFate; tests in `src/data/build.test.ts`, `structure.test.ts`; `COVERAGE.md`, `NOTES.md`.
- Why: NOTES next step 1. Picked the champions for which these blockers were the only ones, so each entry unlocks a champion.
- Verified: typecheck clean, lint clean, 154 tests pass. Hand-computed: Tahm Kench R rank 1, 100 AP, 2000 HP = 540; Twisted Fate Gold rank 1 = 185.625. Coverage 9 -> 36 covered, 120 -> 93 need work, "several hits" 86 -> 48. Reviewer agent: fixed Ziggs P structure default, Shaco W monster bonus, Sona Q ally on-hit, partOf repeat/condition check, two partOf tests.
- Next / open questions: user decision on overstating defaults (Pantheon Q/W, Shaco E/P, Miss Fortune Q, Lucian P); unsure entries listed under NOTES "Unconfirmed". None checked in game.

## 2026-12-14 17:20 - Decision: strongest hit defaults stay on
- Changed: `NOTES.md` (key decision recorded, next step removed and renumbered).
- Why: user decided to keep Pantheon Q/W, Shaco E/P, Miss Fortune Q and Lucian P on their strongest default versions and conditions.
- Verified: docs only; no code changed.
- Next / open questions: separateHits work still uncommitted; next step is the 48 remaining "several hits" or the 50 "percent value" blockers.

## 2026-12-14 17:55 - Reviewer findings 1-5 on b577678
- Changed: `src/App.tsx` (live region reads "Loading <champion>…" during a switch, a new load error once, then the form error or the total; `errorFresh` state cleared on any form edit; dropdown shows the picked champion while it loads, the loaded one otherwise); `src/ui/form.test.ts` (rank test uses four different ranks); NOTES.md Frontend lines for loading, Backspace and the live region.
- Why: reviewer agent findings 1-5; the user approved the dropdown following the pick (5). 6 is covered by this NOTES update, 7 (error text built twice) became moot because the live text now differs from the visible error.
- Verified: typecheck clean, lint clean, 149 tests pass (includes the other session's tests), `npm run build` ok. Browser pane: Lux delayed 1 s -> dropdown Lux, note and live "Loading Lux…"; picking Garen during the load cancels it (still Garen 1,357 after the Lux response); Lux forced to 500 -> dropdown Garen, live reads the error, Q rank 4 then reads only "1,334 damage, 666 HP left" while the error stays visible; retry Lux loads 797 and clears the error.
- Next / open questions: user test of the page; commit when asked.

## 2026-12-14 18:00 - Commit and push aeb48c1
- Changed: committed the findings 1-5 fixes as aeb48c1 (UI files, NOTES, PROGRESS only; the other session's uncommitted scripts/data files left out) and pushed main (ad81a16..aeb48c1).
- Why: user asked to commit and push.
- Verified: `git status` shows main even with origin/main after the push.
- Next / open questions: user test of the page; next UI work (per-hit choices, `dotWindow` input) not started.

## 2026-12-14 - UI redesign step 1: design directions
- Changed: created branch `ui` (no checkout, no commits); `NOTES.md` next step 0 sub-item. No code changed.
- Why: user asked the new UI session for 2-3 visual directions, tokens and a layout sketch before building.
- Verified: palette contrast computed (all text tokens >= 5.6:1 on every surface, control borders 3.3:1+); physical and magic colors have equal luminance, so bars also use patterns and text labels.
- Next / open questions: user picks a direction; whether the UI session works in a separate worktree so the engine session's checkout stays on main.

## 2026-12-14 18:10 - Cancel without refetch; PROGRESS times
- Changed: `src/App.tsx` (picking the loaded champion during a load clears the pick instead of fetching that champion again); PROGRESS.md (my four 2026-12-14 entries got HH:MM times; the two later ones moved below the other session's 17:10 and 17:20 entries).
- Why: reviewer agent nice-to-haves 1 and 2 on aeb48c1.
- Verified: typecheck clean, lint clean, 154 tests pass (includes the other session's tests), `npm run build` ok. Browser pane: Garen fetch forced to 500 and Lux delayed 1 s; picking Garen during the Lux load made no Garen request, showed no error and kept 1,357; failed Lux still reads the error, retry loads 797.
- Next / open questions: user test of the page; next UI work (per-hit choices, `dotWindow` input) not started.

## 2026-12-14 18:15 - Push 4f23ca5
- Changed: pushed main to origin (aeb48c1..4f23ca5, includes the other session's 05aedcf); NOTES status updated.
- Why: user asked to push.
- Verified: `git status` shows main even with origin/main.
- Next / open questions: user test of the page; next UI work (per-hit choices, `dotWindow` input) not started.

## 2026-12-14 18:30 - Percent values: health shares from "%" tokens
- Changed: `src/data/cdragon/adapter.ts` (`healthShare()`: "@X*k@%" -> X x k / 100, "@X@%" -> X / 100, "@X@" with mDisplayAsPercent; `shownAsPercent()` follows formula x multiplier unless x100 or more; "missing-Health" wording; shares above 100% unresolved); `src/data/overrides.ts` (Garen R and Jinx R missing-health overrides removed, Jinx R travel-range guard kept); `src/data/build.test.ts` (8 tests); `COVERAGE.md`, `NOTES.md`.
- Why: NOTES next step ("percent value" blockers). 42 of the 50 were shares of the target's health written with a % sign.
- Verified: typecheck clean, lint clean, 162 tests pass. Garen, Lux, Jinx rebuild byte-identical to `public/data`. Scan of all 70 health-share tokens: 69 resolve with plausible rank-1 shares (Gragas W 7%, Garen R 25% missing, Xin Zhao R 15% current, Fiddlesticks Q feared 8%); reviewer agent found no 100x or max/missing/current errors. Coverage 44 -> 57 automatic, 93 -> 80 need work, "percent value" 50 -> 8. Reviewer findings fixed: real-data test for Garen R / Jinx R shares, 100% check on the product of a part's factors and the sum of parts, x100 multiplier not treated as a percent formula, tests for level/stat scaling and formula chains.
- Next / open questions: the 8 remaining are multipliers or other units' health (need handlers). Next candidates: "no damage type" (28) or "formula part" (23).

## 2026-12-14 18:20 - Claude Code tooling: hook, /patch-update, CI
- Changed: `.claude/settings.json` (PostToolUse hook: typecheck + lint + vitest after .ts/.tsx edits, exit 2 with output on failure); `.claude/commands/patch-update.md`; `.github/workflows/ci.yml` (typecheck, lint, tests on push and PR); NOTES Done.
- Why: user asked to finish the remaining items from the Claude Code feature list (CLAUDE.md, browser tool, worktrees, /status and reviewer were already there).
- Verified: hook run by hand: ignores .md, blocks a planted type error (exit 2), passes typecheck/lint. It also reports 3 failing Tahm Kench tests in `src/data/build.test.ts`, caused by the uncommitted adapter.ts/structure.ts work in progress (162/162 pass with those changes stashed). CI workflow not run yet (needs a push).
- Next / open questions: the in-progress adapter change must fix Tahm Kench Q (`@Spell.TahmKenchPassive:TotalDamage@`) or every .ts edit will show those failures. Claude GitHub app not installed (user step: `/install-github-app`).

## 2026-12-14 18:23 - Commit Claude Code tooling
- Changed: committed .claude/settings.json, .claude/commands/patch-update.md, .github/workflows/ci.yml (nothing else).
- Why: user asked.
- Verified: git show --stat lists only those 3 files.
- Next / open questions: not pushed; CI runs on the first push.

## 2026-12-14 18:24 - Ignore session worktrees
- Changed: .gitignore ignores .claude/worktrees/ (where the desktop app puts per-session worktrees).
- Why: user wants each session on its own branch; without this, worktrees show as untracked files in main.
- Verified: git check-ignore matches .claude/worktrees/x.
- Next / open questions: not committed.

## 2026-12-14 18:26 - Auto-merge and progress titles for session branches
- Changed: CLAUDE.md: worktree sessions commit, merge main in, run typecheck/lint/tests/build, then fast-forward main; main itself still commits only when asked. Session title kept as "<task> · <n>%".
- Why: user wants finished, green tasks merged without asking, and each session's task and progress visible.
- Verified: the main-folder path command returns the main checkout. Not yet exercised by a real worktree session.
- Next / open questions: CLAUDE.md and .gitignore must be committed to main before new worktree sessions see them.

## 2026-12-14 18:30 - UI redesign step 2: direction A main screen (branch ui)
- Changed (worktree `../LeagueCalc-ui`, branch `ui`, uncommitted): `src/ui/tokens.css`, `src/index.css`, `src/App.tsx`; new `src/ui/fuzzy.ts` (+test), `Search.tsx`, `ItemSlots.tsx`, `Builds.tsx`; rewritten `form.ts` (+test: standard ranks, target champion stats, health %), `result.ts` (+test: `bySource`, `pctOf`, `mockTopBuilds`, `barLayout` fit), `Result.tsx`, `HpBar.tsx`, `AttackerPanel.tsx`, `TargetPanel.tsx`, `controls.tsx` (Icon, Mock badge); `ComboStrip.tsx` works before the champion loads; `ItemsPanel.tsx` removed. Main checkout: `.claude/launch.json` gained a "ui" config (port 5176). No engine or data files touched.
- Why: user picked direction A and a worktree.
- Verified: in the worktree typecheck clean, lint clean, 162 tests pass, build ok. Browser pane (port 5176): result on first load (Garen 11 vs Lux 11: 997 = 69% of 1,449); "bork" + Enter adds Blade of The Ruined King, "ie" adds Infinity Edge; lock keeps it in every top build; pin and compare add markers and breakdown columns; empty combo, invalid target level, Jinx load forced to 500 then Retry all show the right state; 375 px mobile fits without horizontal scroll (fixed: sr-only labels widened the page) with the sticky result bar; no console errors. Not checked: screen reader pass, Riot disclaimer wording against Riot's current page.
- Next / open questions: user test; commit on `ui` when asked; whether to update NOTES "Frontend" now or at merge.

## 2026-12-14 20:10 - "no damage type": spell references, includes, notDamage
- Changed: `src/data/cdragon/adapter.ts` (`ownTooltip`, `SpellContext.spell`, other-spell tokens unresolved, `expandIncludes`, `stringsFor` replacing `stringKeys`, `AD_STAT_RE` skips "@X@ Attack Damage"); `src/data/cdragon/structure.ts` (`TOKEN_RE` and placeholders allow `.`/`:`, ids escaped in RegExps); `src/data/build.ts` and `scripts/coverage.ts` (skip `notDamage` formulas; coverage kind "other spell", hint "unused formula"); `src/data/overrides.ts` (`notDamage` + 6 entries, Nocturne Q override removed); `scripts/data-update.ts` (`stringsFor`); fixtures TahmKench, TwistedFate regenerated; `src/data/build.test.ts` (14 tests); `COVERAGE.md`, `NOTES.md`.
- Why: NOTES next step ("no damage type", 28). Most were tooltips writing "@spell.KhazixQ:X@" or "{{includes}}", which the adapter could not read.
- Verified: typecheck clean, lint clean, 172 tests pass. Garen, Lux, Jinx rebuild byte-identical to `public/data`. Coverage: automatic 57 -> 63, covered 36 -> 32, need work 80 -> 78, "no damage type" 28 -> 11 (the 11 left are real missing damage: forms, summons, multipliers, runtime includes). Caitlyn, Pantheon, Sona, Tahm Kench, Zeri left "covered" and Zyra left "automatic": their tooltips use another spell's value, which was silently dropped before. Reviewer agent: fixed Elise R spiderlings wrongly declared not damage, "@X@ Attack Damage" stat tokens counted as damage (Gnar P and 14 more), added the "unused formula" hint and the missing tests.
- Next / open questions: Gnar (Mega form) and Rell (W flip) are automatic but miss damage; the "unused formula" hint (60 abilities, including shipped Garen E `CriticalDamage`) needs a per-formula pass before it can block.

## 2026-12-14 18:28 - Session titles show the project phase
- Changed: new ROADMAP.md (phases as checklists, taken from NOTES.md; coverage % from COVERAGE.md); CLAUDE.md title rule is now "<phase> · <n>%", "Tooling" for setup work.
- Why: user wants the big-picture phase and its progress per session, not the per-task step count.
- Verified: this session renamed to "Tooling". Current values: Phase 4 UI 1/7 = 15%, Champion coverage (63+32)/173 = 55%.
- Next / open questions: user to confirm ROADMAP.md phases/items; CLAUDE.md, ROADMAP.md, .gitignore uncommitted.

## 2026-12-14 18:30 - Commit session-branch rules
- Changed: committed CLAUDE.md, ROADMAP.md, .gitignore (nothing else).
- Why: user asked, so new worktree sessions pick up the rules.
- Verified: git show --stat lists only those 3 files.
- Next / open questions: not pushed; first worktree session is the real test of auto-merge and titles.

## 2026-12-14 18:40 - Session branch `backend`; review fixes for "no damage type"
- Changed: committed the leftover "no damage type" work on new branch `backend` (worktree `.claude/worktrees/backend`; main's `.claude/launch.json` "ui" config left for the UI session). Review fixes: `adapter.ts` a "%" token before "AD" stays unresolved instead of being skipped as a stat gain; `scripts/coverage.ts` "unused formula" matches formula names ignoring case (Caitlyn W, Aurora Q were false hints) and its `use` helper renamed (lint took it for a React hook); 1 test; `COVERAGE.md`; NOTES stale lines (includes, tooling, Elise R).
- Why: user asked for a session branch and a reviewer pass on the uncommitted work.
- Verified: typecheck, lint, 173 tests, build (see merge). Coverage unchanged except the 2 dropped false hints (58 abilities). Trundle Q "@SappedAD*-1@ Attack Damage" and Yone P "@YoneCritToAD*.01@ Bonus AD" checked: stat gains, still skipped.
- Next / open questions: reviewer lows left as notes (include depth cap, coarse `notDamage` stale check). Next: "unused formula" pass.

## 2026-12-14 18:30 - UI redesign step 2: direction A main screen (branch ui)
- Changed (worktree `../LeagueCalc-ui`, branch `ui`): `src/ui/tokens.css`, `src/index.css`, `src/App.tsx`; new `src/ui/fuzzy.ts` (+test), `Search.tsx`, `ItemSlots.tsx`, `Builds.tsx`; rewritten `form.ts`, `result.ts` (+tests), `Result.tsx`, `HpBar.tsx`, `AttackerPanel.tsx`, `TargetPanel.tsx`, `controls.tsx`; `ItemsPanel.tsx` removed. Main checkout: `.claude/launch.json` "ui" config (port 5176). No engine or data files touched.
- Why: user picked direction A and a worktree.
- Verified: in the worktree typecheck clean, lint clean, 162 tests pass, build ok. Browser pane: result on first load (Garen 11 vs Lux 11: 997 = 69% of 1,449); fuzzy item search, lock, pin, compare; empty combo, invalid target level, forced champion load failure + Retry; 375 px mobile without horizontal scroll; no console errors. Not checked: screen reader pass, disclaimer wording against Riot's page.
- Next / open questions: user test.

## 2026-12-14 18:40 - Commit UI redesign on ui
- Changed: committed the step 2 UI files as 9fdc3e6 on branch `ui` (only `src/` UI files). Re-added this and the step 2 entry here and in NOTES: they were lost when main's NOTES/PROGRESS were committed from another session's copy.
- Why: user asked to commit on the ui branch.
- Verified: worktree `git status` clean after the commit; the checks above ran on exactly these files.
- Next / open questions: push and merge into main not done; `.claude/launch.json` "ui" config is uncommitted on main.

## 2026-12-14 18:50 - PR for the UI redesign
- Changed: merged origin/main (4f23ca5) into `ui` as eafcf2e, keeping the redesigned `src/App.tsx` (its per-id loader already never refetches a loaded champion); pushed `ui`; opened PR #1 into main, ready for review.
- Why: user chose Create PR.
- Verified: after the merge, typecheck and lint clean, 162 tests pass, build ok; GitHub reports the PR mergeable with no CI checks run (the CI workflow commit dfea04c is on local main, not on origin).
- Next / open questions: review and merge PR #1; local main has 3 unpushed commits (73f4d66, dfea04c, 077ab9d) that also touch NOTES/PROGRESS.

## 2026-12-14 18:36 - "Your move" line in every reply
- Changed: CLAUDE.md: every reply ends with "**Your move:** <best next action for the user>".
- Why: user wants their next step stated every time.
- Verified: n/a (instruction only).
- Next / open questions: CLAUDE.md change uncommitted.

## 2026-12-14 18:55 - Push main
- Changed: pushed local main to origin (fast-forward 4f23ca5..077ab9d: 73f4d66, dfea04c, 077ab9d). Uncommitted NOTES/PROGRESS/launch.json edits stay local.
- Why: user asked to push local main.
- Verified: `git status` shows main even with origin/main.
- Next / open questions: review and merge PR #1.

## 2026-12-14 18:37 - Commit and push "Your move" rule
- Changed: committed CLAUDE.md (96ac025); pushed main to origin.
- Why: user asked.
- Verified: main even with origin/main.
- Next / open questions: first CI run result.

## 2026-12-14 18:43 - UI redesign merged to main
- Changed: merged main (tooling, CLAUDE.md session rules, ROADMAP.md) into the redesign branch (second merge for 2966087: NOTES/PROGRESS conflicts, both sides kept); `NOTES.md` (Phase 4 redesign in Done, step 0 updated, "Frontend > UI structure and design" rewritten for the redesigned page); `ROADMAP.md` Phase 4 (direction pick and redesign main screen ticked, 3/7).
- Why: take over the Phase 4 redesign (PR #1, branch `ui`) and get it onto main.
- Verified: typecheck clean, lint clean, 170 tests pass, `npm run build` ok. Not re-checked in the browser this session.
- Next / open questions: user test of the redesigned page; then engine requests, per-hit choice UI, `dotWindow` input.

## 2026-12-14 18:48 - Review fixes: icon after a failed load, fully locked builds
- Changed: `src/ui/controls.tsx` (`Icon` img keyed by id, so a hidden failed image is not reused for the next champion); `src/ui/result.ts` (`mockTopBuilds` returns no builds when all slots are locked); `src/ui/result.test.ts` (test for that); NOTES Frontend line.
- Why: ponytail review findings 1 and 2 on the redesign; user asked to fix both.
- Verified: typecheck clean, lint clean, 170 tests pass (the new assertion fails without the fix: three identical builds), build ok. Icon fix not checked in a browser.
- Next / open questions: user test of the redesigned page.

## 2026-12-14 20:45 - Backend work on main; unused formulas declared and blocking
- Changed: merged branch `backend` work (spell references, includes, notDamage) to main via session branch `claude/coverage-45f29f` (660c10b). `src/data/build.ts`: `unusedFormulas()` (before overrides) and the build now refuses undeclared, `missing` and stale or duplicate declarations; `src/data/overrides.ts`: `unusedFormulas(champion, key, {...})` with declarations for all 103 abilities (20 missing, 15 crit, rest ignore); `scripts/coverage.ts` uses the helper ("missing hit" and "stale override" blocking, "ability crit" hint); tests in `src/data/build.test.ts`, `annieFixtureOverrides()` in `src/data/__fixtures__/load.ts`; COVERAGE.md regenerated (32 automatic, 53 covered, 88 need work).
- Why: unused formulas hid real damage (Gnar Mega, Rell W flip, Syndra W bonus read as a percent, Yone W losing its AD ratio); the "58" in NOTES was low because covered champions' hints were not shown.
- Verified: typecheck, lint, 186 tests, build; reviewer agent (no blockers; fixed: Ornn W floor now missing, duplicate entries fail, coverage reports stale entries, "not in tooltip" ignores listed for the practice tool).
- Next / open questions: coverage % drops to 50% (was 55%) because 10 champions are now honestly blocked. Next: "other spell" blockers.

## 2026-12-14 18:52 - Per-hit choice UI
- Changed: new `src/ui/StepChoices.tsx` (per hit: times it lands, charge/travel %, version, condition); `src/ui/ComboStrip.tsx` (click a cast step to open its choices, open step follows moves and removals, dot + ", choices set" on changed steps); `src/ui/AttackerPanel.tsx` (champion change drops choices); `src/ui/form.ts` (`withHitChoice`, `stepChoices`) + test; `src/index.css`; NOTES, ROADMAP (Per-hit choice UI ticked, Phase 4 4/7).
- Why: user asked to start the per-hit choice UI (ROADMAP Phase 4).
- Verified: typecheck clean, lint clean, tests pass, build ok. Browser pane: Garen E "Times it lands" 0 -> 997 to 509 and the spins assumption gone; Reset restores 997; switching to Jinx drops the choice; Jinx R travel 0% -> 328, 50% -> 422 (halfway to 517), max-travel assumption gone; no console errors. Not checked: version select and condition checkbox (no shipped champion has such a hit), screen reader pass.
- Next / open questions: user test; `dotWindow` input; engine request 3 (hit labels) would replace the hit-id row names.

## 2026-12-14 19:00 - Engine requests for the UI
- Changed: `src/engine/handlers/types.ts` (`Hit.attack`, `hit`, `landing`, `verified`; `HitMeta`; handler repeat `unconfirmed`), `src/engine/combo.ts` (sets them; `Assumption.unconfirmed`), `src/engine/types.ts` + `src/data/schema.ts` (`AbilityHit.verified?`), `src/engine/handlers/champions.ts` (Garen E rule unconfirmed, Lux detonation names its hit), tests in `combo.test.ts`; UI: `hitLabel` uses `Hit.attack`, assumption badge uses `unconfirmed`, header note uses `championUnverified` (replaces `VERIFIED_PATCHES` and the text regex). ROADMAP ticked, NOTES contract updated, requests list removed.
- Why: the three NOTES "Requests to the engine", so the UI stops matching text and step kinds.
- Verified: after merging main (per-hit choice UI, unused formulas): typecheck clean, lint clean, 193 tests pass, build ok. Reviewer agent: no bugs; doc/comment fixes applied. Not checked in a browser.
- Next / open questions: no data sets `verified` yet; the practice-tool check (PRACTICE_TOOL.md) would set it via an override.

## 2026-12-14 18:55 - Phase 3 optimizer planned
- Changed: `ROADMAP.md` Phase 3 checklist (5 items); `NOTES.md` status line and the "Phase 3 optimizer" key decision.
- Why: Phase 3 steps had to be agreed with the user first; the user approved the plan and picked all three recommendations (stats-only passives with a badge, no gold limit, item groups first).
- Verified: `runCombo` benchmarked at ~9 µs per call (Lux, 6 items); `mItemGroups` confirmed in the CommunityDragon item fixture. Docs only, no code changed.
- Next / open questions: step 1, item limit groups (`src/data/`, coordinate with the coverage session).

## 2026-12-14 21:30 - Values of another ability ("other spell" blockers)
- Changed: `src/data/cdragon/adapter.ts` (`spellRefs`, rank-0 contexts, `rankCount`, cross-spell tokens resolve with `rankOf`); `src/engine/types.ts` (`DamageEffect.rankOf`), `formula.ts` (`EvalContext.ranks`, rank lookup), `combo.ts` (passes ranks; a condition on an unlearned ability's value defaults to not met); `src/data/schema.ts`; `scripts/coverage.ts`; Rammus fixture (`scripts/data-update.ts` FIXTURE_ONLY); tests in `combo.test.ts`, `build.test.ts`; COVERAGE.md (33 automatic, 56 covered, 84 need work; 0 "other spell").
- Why: 20 blockers were tooltip values of the champion's other spells (Pantheon R uses Q's spear at Q's rank).
- Verified: typecheck, lint, 192 tests, build; reviewer agent (fixed: Rammus R Powerball bonus with Q unlearned, rank-0 ratio length test, AP test).
- Next / open questions: progress stays 50% (89/173). Next: "several hits" (52) or "missing hit" (20); a shared stack/repeat count would unblock both groups partly.

## 2026-12-15 20:11 - dotWindow input
- Changed: `src/ui/form.ts` (`FormState.dotWindow`, null = engine default, checked >= 0, passed to `ComboInput.dotWindow`) + test; `src/ui/AttackerPanel.tsx` ("Damage over time (s)" field under the combo, only for champions with a ticking hit); NOTES, ROADMAP (`dotWindow` input ticked, Phase 4 6/7). Merged main (6a25493, engine-request fields) first, no conflicts. Per-hit rows already use the hit id, the same value as `Hit.hit`, so no label change.
- Why: Mastermind session: last open Phase 4 build item.
- Verified: typecheck clean, lint clean, tests pass, build ok. Browser pane: field hidden for Garen; with a test-only 1/s tick on Jinx W (fetch patched in the page), default 3 s = 3 ticks, 700 damage; 1 s = 1 tick, 517; -1 shows "Damage over time window must be a number of at least 0"; empty goes back to 3 s; label on one line; no console errors.
- Next / open questions: user test of the Phase 4 page (the only open Phase 4 item).

## 2026-12-15 20:40 - Data value names in any case
- Changed: `src/data/cdragon/adapter.ts` (`valueNamed`: exact name, then any case, throws if two values differ only in case); `src/data/overrides.ts` (6 unused-formula declarations for champions that now adapt); `scripts/coverage.ts` (covered list sorted); test in `src/data/build.test.ts`; COVERAGE.md (38 automatic, 56 covered, 79 need work).
- Why: all 8 "missing value" blockers were formulas spelling a data value in another case (BaseApRatio vs BaseAPRatio).
- Verified: typecheck, lint, 200 tests, build; reviewer agent (fixed: ambiguity throws, single lookup).
- Next / open questions: progress 50% -> 55% (94/173). Next: `separateHits` for the single-blocker "several hits" champions.

## 2026-12-15 21:20 - Separate-hit batch 2 (11 champions)
- Changed: `src/data/overrides.ts` (`separateHits` for Brand P, Caitlyn P, Fiddlesticks W, Jax R, Bel'Veth R, Pantheon R, Poppy R, Tahm Kench Q, Vex R, Viego Q, Xin Zhao W); Jax and Pantheon fixtures (`scripts/data-update.ts`); tests in `src/engine/combo.test.ts`; NOTES key decision on ability passives' on-hits; COVERAGE.md (38 automatic, 67 covered, 68 need work).
- Why: these were the champions whose only blocker was "several hits".
- Verified: typecheck, lint, 203 tests, build; reviewer agent (fixed: dropped a helper that removed passive on-hits, inconsistent with Vi W/TF E/Ivern W/Fizz W on main; Pantheon test now uses Q rank != R rank).
- Next / open questions: progress 55% -> 60% (105/173). User call (optional): count ability passives' on-hits on autos instead of in the ability's step. Next: stack/repeat count (Tristana E, Graves P, Bard P, Hecarim Q, Twitch) or "formula part" (25).

## 2026-12-15 20:16 - Review fixes: cap tick and landing counts, reset window on champion change
- Changed: `src/ui/form.ts` (`MAX_DOT_WINDOW` 60 s and `MAX_REPEAT` 100, checked in `toComboInput` with readable messages) + tests; `src/ui/AttackerPanel.tsx` (champion change resets the window; field max); `src/ui/StepChoices.tsx` (field max); NOTES Frontend line. Merged main (c6546da) first, no conflicts.
- Why: ponytail review of fd9e102, findings 1 and 2: a huge "Times it lands" (live on Garen E) or window looped the engine and froze the tab; a bad window could stay behind the hidden field after a champion switch. Mastermind relayed the user's "fix it".
- Verified: typecheck clean, lint clean, tests pass (new tests fail without the caps), build ok. Browser pane: Garen E "Times it lands" 100000000 -> "Step 3: times it lands must be at most 100" within 58 ms, no hang; 100 -> 5,858 damage.
- Next / open questions: user test of the Phase 4 page.

## 2026-12-15 20:30 - Phase 3 step 1: item limit groups
- Changed: `src/data/itemGroups.ts` (+ test): per item `{ group: max owned }` from CommunityDragon `mItemGroups` and `mMaxGroupOwnable`; `scripts/data-update.ts` merges it into items; `Item.groups?` in `src/engine/types.ts` and `ItemSchema`; regenerated `public/data/16.24.1/items.json` (only `groups` added); ROADMAP step 1 ticked; NOTES status and Frontend contract.
- Why: so the optimizer never suggests two Last Whisper, Hydra, Spellblade or boots items (user decision 3).
- Verified: typecheck, lint, 207 tests, build ok; data update logged no missing groups; reviewer agent: no bugs, doc and test gaps fixed.
- Next / open questions: step 2, `topBuilds()` search. Nothing visible on the page yet.

## 2026-12-15 20:24 - Spec-first workflow: test-writer agent, verified values
- Changed: new `.claude/agents/test-writer.md` (tests from the spec only, `tests/*.spec-tests.ts`, expected values from verified values or written-out hand calculations, practice tool checklist); new `tests/verified-values.ts` (typed, empty, user-only); `.claude/settings.json` PreToolUse guard (no edits to verified values; spec tests only created, edited by test-writer) and per-edit hook skips spec tests; `.claude/agents/reviewer.md` flags spec-test/verified-value edits; `CLAUDE.md` spec -> test-writer -> implementation -> reviewer -> report and wait for the user's go, auto-merge only for small fixes; `vite.config.ts` includes spec tests and excludes `.claude/**` (vitest was running every worktree's tests); `tsconfig.node.json` typechecks `tests/`.
- Why: user asked for tests written independently of the implementation, and in-game values only the user can change.
- Verified: typecheck, lint, build ok; 208 tests pass incl. a throwaway spec test; guard hook gave the intended result in 6 hand-fed cases. The test-writer agent has not run yet.
- Next / open questions: running sessions use the workflow from their next task.

## 2026-12-15 20:40 - Landing counts: Graves, Gangplank, Gwen, Tristana, Twitch
- Changed: `src/engine/types.ts` + `src/data/schema.ts` (`AbilityHit.count`), `src/engine/combo.ts` (count default + assumption), `src/data/overrides.ts` (`landings()`; entries for Graves P, Gangplank R, Gwen Q/R, Tristana E, Twitch E/P; 3 unused formulas now TOTAL), `src/ui/StepChoices.tsx` (placeholder shows the count), fixtures Gangplank/Twitch/Tristana/Gwen/Graves (`scripts/data-update.ts`), tests in `src/engine/combo.test.ts`; COVERAGE.md (38 automatic, 72 covered, 63 need work).
- Why: NOTES next step: one count mechanism for "several hits" and "missing hit" blockers that are counts of landings.
- Verified: typecheck, lint, 214 tests, build; reviewer agent (fixed: Twitch E dealt as 7 hits gave Black Cleaver 6 extra stacks, now one hit with base/max versions; Gwen R and Death's Daughter defaults back to the strongest-default rule; count + handler repeat throws; Gwen, Graves fixtures and tests).
- Next / open questions: progress 60% -> 65% (110/173). Shyvana E structure fix next; Hecarim Q needs a stack multiplier.

## 2026-12-15 20:30 - Phase 3 step 2: optimizer search
- Changed: `src/optimizer/search.ts` (`topBuilds`, beam search) + `search.test.ts` (hand-computed, beam vs greedy, brute force on 12 real items); `specs/optimizer-search.md`; `tests/optimizer-search.spec-tests.ts` (test-writer, 17 tests); ROADMAP step 2 ticked; NOTES status.
- Why: Phase 3 step 2; first change under the spec-first workflow (spec written after the code, which existed before the workflow arrived; the test-writer did not read the code).
- Verified: typecheck, lint, 236 tests, build ok; mutation checks (no group check, no tie tolerance) fail tests; reviewer: "issues", fixed (illegal locks, float ties, locale-free order, beam-vs-greedy and pool-filter tests); fixes not re-reviewed. User said go.
- Next / open questions: step 3, Web Worker + hook. Nothing visible on the page yet.

## 2026-12-15 20:29 - CLAUDE.md audit
- Changed: CLAUDE.md: project map (generated files, pure engine, where things live); session start reads ROADMAP.md and runs `npm install` in a new worktree; commands use `npm test -- --run` (watch mode hangs agents), add `dev` and `data:fixtures`; one definition of "the checks"; working agreement: stop after a ROADMAP phase, push only when asked, never edit the main folder or another worktree; test rule in one place.
- Why: user asked for an audit; gaps found against package.json, the code and today's session problems.
- Verified: engine purity and script names checked against the code; docs only.
- Next / open questions: running sessions pick it up when they merge main and re-read CLAUDE.md.
