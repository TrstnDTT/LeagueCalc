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
- **Formula parts `SumOfSubParts`, `ProductOfSubParts`, `StatBySubPart`, `EffectValue`** supported (2026-12-12). Products are multiplied out; a part can carry `byLevel` (a factor per champion level, e.g. Riven P = AD x 30-45% by level). A stat part can carry more stat factors (`times`, e.g. Sivir Q's bonus AD x crit chance x crit damage); only a product with a target-health part is refused (formula data never produces one). `EffectValue` reads the spell's `mEffectAmount` (index counts from 1; fixtures now keep it).
- **Separate-hit override format:** `separateHits(champion, key, why, { hitId: how })` in `src/data/overrides.ts`, where how is `{ always: true }`, `{ when: label, default? }`, `{ versionOf: hitId, isDefault? }`, `{ partOf: hitId }` (same damage instance, Tahm Kench R) or `{ ignore: reason }`. Each entry throws if the hit is gone or no longer unclear, so a reworded tooltip can't leave a stale entry. Applied to Malphite W, Malzahar R, Anivia Q, Swain R, Ivern W, Ambessa W. The coverage report applies overrides before reporting "several hits". Batch 2026-12-14: 41 entries for the 30 champions blocked only by "several hits" (27 now covered; Tristana E, Twitch E, Graves P need stack or bullet counts).
- **Tooltip references and includes (2026-12-14):** "@spell.<own spell>:X@" reads X of the ability's own spell (`ownTooltip`); a value of another spell of the champion ("@spell.PantheonQ:HoldDamageCalc@") resolves from that spell (see "Values of another ability"); an unknown spell name stays an unresolved effect, coverage kind "other spell". Before, those tokens were silently dropped, so Caitlyn, Pantheon, Sona, Tahm Kench and Zeri counted as covered while missing damage. `{{includes}}` expand from the string table (game mode 1 = Summoner's Rift; `stringsFor` keeps every reached entry). "@X@ Attack Damage" / "bonus AD" inside a damage tag is a stat gain, not a hit (Gnar P, Riven R, Vayne R and 12 more were counted as damage); a "%" token there ("@Ratio*100@% bonus AD") stays unresolved. On main since 660c10b (778b8fd + review fixes).
- **Passives from the string table (2026-12-12):** the rcp passive text is untagged, so the data script keeps each champion's passive tooltip from `lol.stringtable.json` (`RawChampion.strings`, `stringsFor()`); the adapter builds passive hits from it like Q/W/E/R. `{{includes}}` are expanded (see the next item). Lux P no longer needs an override.
- **Unused formulas declared (2026-12-14):** every damage-named formula no hit uses (103 abilities, not 58: the report hid covered champions' hints) is declared with `unusedFormulas(champion, key, { Formula: { ignore } | { crit } | { missing } })` in `src/data/overrides.ts`, judged from its formula and tooltip. `unusedFormulas()` in `src/data/build.ts` runs on the adapter output before overrides (a hit a `separateHits` ignore drops counts as used); the build refuses undeclared formulas, declared `missing` ones and stale entries. 20 `missing` (blocking "missing hit"): Gnar Mega Q/W/E, Rell W Mount Up, Kled dismounted Q, Rek'Sai burrowed Q, Annie Tibbers attacks, Zac Q second application, Syndra W Splinters bonus (the hit reads a tooltip-only percent as damage), Yone W base + AD, stacks (Hecarim Q, Twitch P x2, Gwen Q), wave counts (Gangplank R, Yuumi R), missing-health amps (Seraphine Q, Dr. Mundo E), Aphelios R Infernum, Ornn W damage floor per tick (after review: it beats the % share against low-health targets). 15 `crit` (hint "ability crit": ability crits are not modeled, Garen E among them). The rest `ignore`: minion/monster/structure, other enemies, tooltip totals and copies, reductions, and 8 formulas the tooltip never shows (Pantheon W/E, Qiyana W, Rammus W, Rell E, Gwen P, Zeri R). Annie is a test fixture; tests that use her burst and aura build her with `annieFixtureOverrides()`.
- **Values of another ability (2026-12-14):** `spellRefs(raw)` in the adapter gives each spell context the champion's Q/W/E/R/passive spells by name, with rank 0 kept (CommunityDragon's DataValues index 0 is rank 0, which normal contexts drop). The effect gets `rankOf: <key>` and the engine evaluates it at that ability's rank (index = rank, so an unleveled Q reads its rank-0 value, e.g. Illaoi P tentacles at Q rank 0); the passive counts as rank 1. `EvalContext.ranks` carries the ranks. All 20 "other spell" blockers resolve; Zyra, Sona, Zeri and Rammus became covered, the other 10 had more blockers behind (Smolder formula parts, Janna stat code 7 surfaced). Rammus added to the test fixtures. A conditional hit that uses an unlearned ability's value defaults to not met (Rammus R's Powerball bonus with Q rank 0), with "(Q not learned)" in the assumption; unconditional ones read the rank-0 value (Mel P, Elise P before R). Open: handlers call `effectValue` without ranks, so a handler evaluating a rankOf effect would throw (none does today); errors inside a referenced spell name that spell's key, not the referring ability.
- **Landing counts (2026-12-15):** `AbilityHit.count` = `{ default, label }`: the hit lands `default` times per cast, each landing its own damage instance, unless the step sets `repeat` ("Times it lands" shows the default as its placeholder); the combo reports "N label" as an assumption. Set with `landings(champion, key, why, { hitId: { times, label } })` in `src/data/overrides.ts` (`times` a number from the tooltip, or a data value that must be equal at every rank; also classifies an unclear hit). Not with `repeat` (ticks), and not on a hit with a handler repeat (throws). Applied: Graves P (3 more bullets), Gangplank R (12 waves; Death's Daughter a condition, met by default), Gwen Q (5 small snips + the final snip). Stacks that grow one damage instance became versions instead (a count would deal extra instances and give Black Cleaver extra stacks): Tristana E (base / ActiveMaxDamage at 4 stacks, default max; the on-kill splash removed), Twitch E (base / max at 6 stacks, default max), Twitch P (6-stack DamagePerSecondMax, default). Gwen R recasts are versions (1/3/5 needles), default 5 by the strongest-default rule. Open: whether Graves' extra bullets are separate damage instances in game. Gangplank, Twitch, Tristana, Gwen, Graves added to the test fixtures. Left: Hecarim Q (damage amp per earlier Q, needs a multiplier), Yuumi R (later waves deal 25%; also blocked by Q ranks), Bard P (chime count from game time).
- **Coverage report:** `npm run data:coverage` writes `COVERAGE.md` (patch 16.24.1: 38 champions automatic, 72 via overrides/handlers, 63 need work; 37 "several hits", 25 "formula part" and 18 "missing hit" blockers are the biggest groups). The covered list is sorted, so regenerating gives no order-only diff.
- **Separate-hit batch 2 (2026-12-15):** `separateHits` for 11 of the 14 champions whose only blocker was "several hits" (Brand P, Caitlyn P, Fiddlesticks W, Jax R, Bel'Veth R, Pantheon R, Poppy R, Tahm Kench Q, Vex R, Viego Q, Xin Zhao W); Bard P (chime count) left; Graves P and Tristana E done with landing counts. Ability passives' on-hits stay the first hit (see Key decisions). Jax and Pantheon added to the test fixtures.
- **Data value names in any case (2026-12-15):** formulas and tooltips often spell a data value differently from the data ("BaseApRatio" vs "BaseAPRatio", "BASE_DAMAGE" vs "Base_Damage"); `valueNamed()` in the adapter tries the exact name, then any case. All 8 "missing value" blockers were this: Ahri, Diana, Lissandra, Maokai, Morgana became automatic; Camille, Kennen, Shyvana, Fiora, Xayah, Nasus moved to their next blocker, and 6 newly visible unused formulas got declarations (Camille Q true-damage conversion and Shyvana E dragon-form health share are `missing`; the hit-structure heuristic drops Shyvana's). Automatic dropped from 63 because `unusedFormulas` entries count as overrides, and 10 champions are now blocked by a missing hit.
- **Phase 4 (UI), first page (2026-12-12, committed in fe10bd0, awaiting user test):** `src/App.tsx` is a combo calculator: champion, level, ranks, up to 6 completed items, each once (stat-less ones such as wards, elixirs and jungle pets are hidden), target (max/current HP, armor, MR), a combo strip of keycaps (add auto/Q/W/E/R; Alt+Left/Right moves a step, Delete or Backspace removes it; labelled mouse buttons for touch screen readers). Output: HP bar, total, by damage type, by source, every hit in order, and the engine's `assumptions` with "unverified" badges. Form validation and engine errors show as messages (the UI checks ranks are numbers >= 0 and current HP >= 1; the engine checks rank limits); an empty combo shows only the "add a step" hint, but still reports impossible ranks; while a champion loads, the dropdown shows it and a "Loading …" note sits under it (picking the loaded champion again cancels); a failed load after the first shows inline next to any form error, puts the dropdown back on the loaded champion, clears on the next pick, and picking the failed one again retries; one always-mounted polite live region reads "Loading …", a new load error once, or else the form error or the total. Restyled with `src/ui/tokens.css` (Archivo, self-hosted). Form-to-`ComboInput` logic in `src/ui/form.ts` (tested). Vite template files removed. `npm run dev` (also `.claude/launch.json` "dev").
- **Claude Code tooling (2026-12-14, committed in dfea04c):** `.claude/settings.json` PostToolUse hook runs typecheck + lint + tests after every .ts/.tsx edit and reports failures back to Claude; `/patch-update` command (data update, coverage, summary); `.github/workflows/ci.yml` runs typecheck, lint and tests on every push and PR. The `ui` worktree gets them only once main is merged into it.
- **Engine requests for the UI (2026-12-14, merged to main):** `Hit.attack` (basic attacks, incl. Jinx rockets with source 'Q'), `Hit.hit` + `Hit.landing` (ability hit id, landing from 1), `Hit.verified` / `AbilityHit.verified` (absent = not checked in game; schema accepts it, no data sets it yet), `Assumption.unconfirmed` (Garen E spin rule, assumed tick rates). The UI uses them instead of step kinds, assumption text and `VERIFIED_PATCHES`.
- **Phase 4 (UI), redesign (2026-12-14, merged to main):** direction A "Field instrument" picked by the user and built: tokens, fuzzy search, target champion, item slots with lock, builds (pinned, compared, mock top builds), Data Dragon icons, % of max HP headline, disclaimer. Replaces the first page's layout; details under "Frontend > UI structure and design". Awaiting the user's test.
- **Phase 3 (build optimizer), started 2026-12-15:** checklist in `ROADMAP.md`. Step 1 done: `Item.groups` = shop limits `{ group: max owned }` from CommunityDragon `mItemGroups` + the group record's `mMaxGroupOwnable` (`src/data/itemGroups.ts`, applied in `scripts/data-update.ts`; groups without a limit such as Default are left out; 166 of 218 items have some). The optimizer must check every group (Hydras carry `CleaveItems: 1` and `{3541a6d4}: 3`, so 1 wins). Many groups have hashed names and about 110 are max-1 groups with one item, the same as "each item once"; a UI message naming a group would need labels (`{8b55a7b3}` = Spellblade, `{3fcdbdac}` = Banshee's/Edge of Night/Verdant Barrier, `{87f1e822}` = Thornmail/Bramble Vest). Step 2 done: `topBuilds(input, items, locked, { count, beam, size })` in `src/optimizer/search.ts` (spec `specs/optimizer-search.md`): beam search (100 per slot), locked first, group limits incl. locked ones, ties within 1e-9 to the cheaper build, illegal locks throw; full search over all items 0.24-0.38 s in Node for Garen/Lux/Jinx. The pool filter drops items with 0 solo gain (no handler); an item that only helps combined with others would be missed (none in 16.24). Next: step 3, Web Worker + hook and the speed check.
- Working agreement: stop after each phase for testing; commit only when asked; tests use hand-computed expected values.

### Key decisions and why

- **Phase 3 optimizer (2026-12-14, user-approved):** maximizes `runCombo(...).total` against the current target, with the current champion, level, ranks and combo. It fills every free slot, forces locked items, sends ties to the cheaper build, and returns the top 3 distinct builds. Pool: finished items with stats; an item is dropped if, added alone to the locked build, it adds 0 damage and has no handler. Search: beam search slot by slot, keeping the best 100 partial builds (about 27k `runCombo` calls at ~9 µs each, so ~0.25 s), in a Vite module Web Worker where the latest request wins. Exhaustive search is too slow (C(40,6) = 3.8M builds, ~35 s); greedy misses items that work together. User decisions: (1) passives: v1 counts stats plus the modeled passives only (Rabadon's, Black Cleaver; 118 of 128 finished items have a passive), with the "passive not counted" badge, and passive handlers stay separate engine work outside Phase 3; (2) no gold limit in v1; (3) item limit groups (CommunityDragon `mItemGroups`, e.g. LastWhisper) are added first, so no suggestion breaks the shop's limits. Known limit: tier-2 boots are `completed: false`, so they are never suggested.

- **CommunityDragon as the single source** for champion stats, ability formulas, tooltips (damage types) and item stats. Meraki was ~1 year stale (last champion change 25.15, missing champions); Data Dragon lacks ability scalings and item pen/lethality/haste. Data Dragon is only used for the patch version, item names, costs and map availability. Meraki fixtures are kept in `src/data/__fixtures__/meraki/` for a possible fallback adapter.
- **Build-time data script, not browser fetching:** CommunityDragon's raw files are large (items 16 MB), so the script trims them, validates once and fails loudly; the app only fetches small JSON files with normal HTTP caching.
- **One hit = one damage event:** otherwise multi-part abilities (Jinx R) got Black Cleaver stacks mid-hit and extra hook calls.
- **Durations not modeled:** all buffs/debuffs are assumed active for the whole combo; the combo is an ordered list of steps with no timing.
- **Cast events not modeled yet:** `onAbility` runs after an ability step's damage, for every ability step. Spellblade items (Sheen, Lich Bane, Trinity Force) will need an `onCast` hook at the start of every ability step, damaging or not.
- **Overrides read values from the ability's own data** and throw if the data changes shape, so a patch can't silently break them.
- **Hit defaults (2026-12-12, user-approved):** ranges you control -> max (full charge, max travel); choices -> max/empowered version; conditions -> met; missing-health ranges -> read from the target; minion/monster-only versions dropped. Damage over time counts a 3 s window (`ComboInput.dotWindow`), capped by the duration in the tooltip, in real ticks when the data has a tick value (`TickRate` etc.), else 1 tick/s (marked as assumed). Separate hits are built automatically only for clear wording ("per second", "If …", "an additional …"); others need a `separateHits` override in `src/data/overrides.ts` (done for Anivia Q, Malphite W, Malzahar R, Swain R, Ivern W, Ambessa W; LeBlanc R and Zac R do not fit its four kinds yet).
- **Ability passives' on-hit damage counts in that ability's step (2026-12-15, follows existing data):** a tooltip with "Passive: … Attacks deal …" puts the on-hit into the ability's hits (Vi W, Twisted Fate E, Ivern W, Fizz W, Jax R, Bel'Veth R, Viego Q). A step of that ability counts it once, which overstates a lone cast like the other strongest defaults; autos never add it. Open for the user: move them to autos instead (needs per-attack proc counting).
- **Strongest defaults stay (2026-12-14, user decision):** the hit defaults hold even where they overstate a typical combo: Pantheon Q execute version and Mortal Will bonus, Pantheon W empowered, Shaco E/P execute versions, Miss Fortune Q crit bounce, Lucian P Vigilance. The user picks a lower version or turns a condition off per step.
- **Health shares (2026-12-12):** "@X@ max/missing/current Health" in a damage tag is a share of the target's health. It becomes `targetHealth` parts (stat ratios as `times`); which number is the fraction (2026-12-14, `healthShare()` in the adapter): "@X*k@%" -> X x k / 100 (Garen R, Bel'Veth R), "@X@%" -> X / 100 (Jinx R, Gragas W), "@X@" only when the formula has `mDisplayAsPercent` (Vi W, Malzahar R, Aatrox P), which a formula x multiplier inherits unless the multiplier is 100 or more (a display conversion). A % sign on a percent formula, a multiplier without %, or a share above 100% stays unresolved. 69 of 70 tokens resolve (Zed P is a conditional formula); Garen R and Jinx R need no override any more. Before this, 49 ability tokens were silently counted as flat damage. All 70 such tokens in patch 16.24 mean the target's health.
- **Stat products (2026-12-12):** pinning codes 8/9 alone unblocked nothing, because their formulas multiply stats (bonus AD x crit chance x crit damage), so stat parts got a list of extra stat factors instead of refusing.
- **One way for ranges:** Jinx R's floor-to-max travel range now comes from the adapter; the old `ramp` field and minFraction check are gone. A range is a straight line between two versions, per damage type.

### Stat codes (`src/data/cdragon/statCodes.ts`)

- Confirmed: 0 = AP, 1 = armor, 2 = AD, 6 = MR, 8 = crit chance, 9 = crit damage (total includes the 175% base, so formulas use stat9 - 1), 12 = health. Each is pinned by a test; the in-game values are still to be checked in the practice tool. 8 and 9 come from the formulas' shape (Sivir Q x (1 + 40% x crit chance x (crit damage - 1)), Xin Zhao W x (1 + 33.3% x crit chance)), not from a tooltip number. Crit chance counts up to 100% in formulas, as for autos.
- Unknown: 4, 7, 10, 13, 14, 15, 16, 18, 29, 31. 4 (Akshan, Katarina), 7 (Janna) and 29 (Pyke) block damage formulas today.

### Known adapter edge cases

- **Udyr:** a formula part fails zod validation because a number field is missing; CommunityDragon appears to omit zero-valued fields. Defaults of 0 are probably needed for more part fields.
- **Naafiri:** `spellNames` points to `NaafiriWAbility/Naafiriw` for a slot whose record isn't at that path; the champion is blocked.
- **False "no damage type" flags:** the check flags any formula whose name contains "damage". `notDamage(champion, key, why, formulas)` in `src/data/overrides.ts` declares the ones that are not damage from that ability (Fizz P, Pyke P, Rammus P, Aphelios P, Elise R passive damage, Yunara R); the build and coverage skip them.
- **Unused formulas are matched by name:** a formula counts as used if a hit's effect names it or a used formula's JSON contains its name in quotes. "Not shown in the tooltip" `ignore` entries are a judgement from the tooltip text; a practice-tool check could show some of them deal damage. Ability crits (15 `crit` entries) are not modeled; autos use expected crit.
- `expandIncludes` stops at depth 3, so a self-including entry leaves a raw `{{…}}` (none in 16.24). A `notDamage` entry goes stale only when the ability gets no hits at all, not when a listed formula starts being used.
- The coverage report stops at the first error per damage token, so issues hidden behind it appear only after it is fixed.
- rcp `maxLevel` is always 0, so ranks are assumed 5/5/5/3; Udyr, Jayce, Karma, Elise, Nidalee and Yuumi differ.
- **Structure-only versions** ("instead to structures/turrets") are dropped like minion-only ones (only Ziggs P had one).
- **Hit structure is a wording heuristic:** some misses are likely. Known weak spots: condition labels from "an additional …" are long sentence fragments (Alistar E, Evelynn Q); threshold variants without "missing Health" wording (Evelynn R below 30%) become a choice defaulting to max instead of reading target HP; ranges with no param wording (Hecarim E, Syndra R, Swain Q) become choices defaulting to max.

### Next steps, in priority order

0. Phase 4 frontend: steps 1-3 done 2026-12-12 (contract, design direction, restyle), awaiting the user's test. Engine requests for the UI done 2026-12-14 (`Hit.attack`/`hit`/`landing`/`verified`, `Assumption.unconfirmed`, `AbilityHit.verified`). `dotWindow` input done 2026-12-15. Committed in fe10bd0 together with the regenerated `public/data`. Reviewer nice-to-haves 5-10 and the follow-up review fixes committed in eb587e3; the reviewer's findings 1-7 on eb587e3 fixed in b577678, findings 1-5 on b577678 fixed in aeb48c1, and the reviewer nice-to-haves on aeb48c1 fixed in 4f23ca5. Pushed up to 4f23ca5 to origin/main (2026-12-14).
   - **`dotWindow` input (2026-12-15):** done, awaiting the user's test. No shipped champion has a ticking hit, so the field is hidden for Garen, Lux and Jinx today; checked in the browser with a test-only tick on Jinx W.
   - **Per-hit choice UI (2026-12-14):** done, awaiting the user's test (see "Frontend > UI structure and design"). Version select and condition checkbox are untested in the browser: no shipped champion has such a hit.
   - **UI redesign (2026-12-14):** direction A ("Field instrument") built on branch `ui` (9fdc3e6, PR https://github.com/TrstnDTT/LeagueCalc/pull/1) and merged to main; page described under "Frontend > UI structure and design". Dev server on main: `npm run dev` (launch config "dev", port 5173); launch config "ui" serves the old `../LeagueCalc-ui` worktree. Next: user test of the page (the only open Phase 4 item).

1. Remaining 37 "several hits" blockers (Bard P needs a chime count).
2. "missing hit" blockers (18, incl. Shyvana E, where the hit-structure heuristic drops the dragon-form health share: a structure.ts fix, not a count; see "Unused formulas declared"): other forms (Gnar, Kled, Rek'Sai, Rell), Hecarim Q stack amp, Yuumi R waves (25% after the first), amps (Seraphine, Dr. Mundo), pets (Annie Tibbers), Ornn W floor. Landing counts (`landings`) are in place for counts that fit.
3. "percent value" blockers left (9), none a plain share of the target's health: damage multipliers (Amumu P, Corki P, Fiora E, Yone P, Kog'Maw R "per 1% missing Health"), another unit's health (Lee Sin R kicked enemy, Sett R grabbed enemy) and Zed P (GameCalculationConditional). Each needs a handler or a formula-type addition.
4. Ability crits (15 "ability crit" hints, Garen E shipped): an expected-crit factor for abilities that can crit.
5. Rerun `npm run data:coverage` after each step and commit the updated `COVERAGE.md`.
6. Practice-tool verification for Garen, Lux and Jinx (`PRACTICE_TOOL.md`), done by the user; fix expected values in `src/data/build.test.ts` where the game disagrees. Later, for champions before they ship: the 8 "not shown in the tooltip" `ignore` entries (Pantheon W `DamageCalc`, Pantheon E `EmpoweredDamageCalc`, Qiyana W Cleave/Tremor, Rammus W, Rell E cap, Gwen P `ExecuteDamage`, Zeri R `TotalBonusDamage`) and Draven R's execute (declared `ignore`: executes are not modeled).

## Frontend

The contract between the UI (`src/App.tsx`, `src/ui/`) and the engine. The UI only uses the engine's public API below; it never changes `src/engine/` or `src/data/`. What it needs from them goes under a "Requests to the engine" heading here (none open).

### Data loading

- `npm run data:update` writes `public/data/manifest.json` (patch, CommunityDragon version, shipped champions) and `public/data/{patch}/champions/{id}.json` + `items.json`. Everything is zod-validated **at build time** by the script; a bad formula fails the script, never the app.
- The browser loads them with `src/data/load.ts`: `loadManifest()` (always revalidated), then `loadChampion(manifest, id)` and `loadItems(manifest)` (patch folders never change, normal HTTP caching). No validation in the browser; a missing file throws `Could not load game data … Run npm run data:update.`
- No server: everything after the fetch runs in the browser.
- The generated JSON must match the engine's current `Champion` type. If the engine model changes (as with the hits model), rerun `npm run data:update`, or every combo fails.

### Input: `runCombo(input: ComboInput)` (`src/engine/combo.ts`)

- `champion: Champion`: from `loadChampion`. `champion.abilities` has P, Q, W, E, R; each has `name`, `maxRank`, `empoweredAttack` ('next' = Garen Q is the attack, 'toggle' = Jinx Q switches autos to rockets) and `hits` (the ability's damage instances, see below).
- `level: number`: 1..18. The UI checks this (`src/ui/form.ts`); the engine does not.
- `ranks: { Q, W, E, R }`: the UI rejects empty or negative ranks with its own message; the engine (`validateRanks`, also called by the UI directly when the combo is empty) checks 0..maxRank, Q/W/E rank n needs level 2n-1, R ranks need 6/11/16, sum <= level. It throws a readable `Error`.
- `items: Item[]`: from `loadItems`, in any order. Stats of duplicates add up; unique passives run once. `Item` has `id`, `name`, `cost`, `completed`, `stats`, `values` (raw passive numbers), `groups?` (shop limits: group -> max items of that group in one build; missing = no limit).
- `target: { maxHp, currentHp?, armor, mr }`: `currentHp` defaults to `maxHp`. The UI checks these are numbers >= 0, maxHp and a set currentHp >= 1, and currentHp <= maxHp.
- `steps: ComboStep[]`: in order. `'auto' | 'Q' | 'W' | 'E' | 'R'`, or `{ ability, hits: { [hitId]: HitChoice } }` to set per-hit choices: `variant` (version id), `at` (0..1 along a charge or travel range), `repeat` (times it lands; default 1, ticks for `AbilityHit.repeat`, or `AbilityHit.count.default`), `when` (condition holds). Hit ids, versions, ranges and conditions are in `champion.abilities[key].hits`. Wrong ids or values throw.
- `dotWindow?: number`: seconds of damage over time to count (default `DEFAULT_DOT_WINDOW` = 3).
- Throws (as `Error` with a readable message) for invalid ranks, a rank-0 ability in the combo, and bad per-hit choices. The UI shows `error.message`.

### Output: `ComboResult`

- `hits: Hit[]`: every damage instance in order: `step` (index into `steps`), `source` ('auto', 'P'/'Q'/…, or 'item:<id>'), `raw` and `dealt` (per damage type, before / after mitigation), `total` (dealt). One ability can produce several hits (Garen E spins, Lux passive procs).
  - `attack?: true`: a basic attack, plain (`source: 'auto'`) or toggled (Jinx rockets, `source: 'Q'`). Not set for casts, Garen Q included.
  - `hit?: string`, `landing?: number`: for ability hits (passive procs too), the `AbilityHit` id and which landing of it in this cast, from 1 (Garen E `TotalDamage` 1..9). Unset for autos and items.
  - `verified?: boolean`: copied from `AbilityHit.verified`; absent = not checked in game.
- `byType: { physical, magic, true }` and `bySource: { [source]: number }`: sums of `dealt`.
- `total`: sum of all dealt damage, **overkill included**. The UI compares it to current HP for "kills".
- `stats: ChampionStats`: `base`, `bonus`, `total` stat blocks (`Stats`: hp, armor, mr, ad, ap, attackSpeed, critChance, critDamage, lethality, armorPenPct, magicPenFlat, magicPenPct, abilityHaste, moveSpeed; fractions for %).
- `assumptions: { step, ability, hit, text, unconfirmed? }[]`: every default the combo used (full charge, max travel, condition assumed met, tick counts, Garen E spin count, default version). The UI must show them next to the result. `unconfirmed: true` when the default rests on a rule not checked in game (Garen E spin rule, a tick rate the data does not give).
- Autos use expected crit (no crit/non-crit range).

### Shipped champions and what is unverified

- Shipped: Garen, Lux, Jinx (patch 16.24.1, `SUPPORTED` in `scripts/data-update.ts`). 218 items, of which the UI offers completed items with stats.
- **Every tooltip number of all three is unverified**: the practice-tool checklist (`PRACTICE_TOOL.md`) has not been done yet. That covers base values, ratios, Garen E spin rule (7 + 1 per 25% bonus attack speed, marked "unconfirmed" in its assumption text), Jinx R missing-health part (assumed not to ramp with travel), base crit damage 175%, lethality at full value at every level, Garen E shred and Black Cleaver on ranged champions. Full list: "Unconfirmed" below.
- Stat codes 8 and 9 (crit chance, crit damage) are pinned from formula shapes only; no shipped champion uses them.
- "Probably" items under "Known adapter edge cases" (Udyr zero-valued fields, rcp maxLevel, wording heuristics) don't affect the three shipped champions; they matter once more champions ship.
- **Item passives:** only Rabadon's Deathcap and Black Cleaver are modeled (`ITEM_HANDLERS` in `src/engine/handlers/items.ts`). Every other item counts its stats only. An item with non-empty `values` and no handler has a passive that is ignored (e.g. Luden's Echo, Liandry's Torment, Lich Bane). The UI can derive this today from `ITEM_HANDLERS` and `item.values`.

### What the UI can show today without engine changes

- An item badge "passive not modeled" from `item.values` + `ITEM_HANDLERS`.
- An "unverified" note while any ability hit of the champion lacks `verified` (`championUnverified` in `result.ts`).
- An "unverified" badge on assumptions with `unconfirmed`.

### UI structure and design (2026-12-14, redesign direction A "Field instrument", user-picked)

- `src/ui/tokens.css`: every color, font, size, space and radius as CSS variables. Navy base, damage colors only for damage (`--physical` orange, `--magic` blue, `--true` white; bars also use patterns and text labels since physical and magic have equal luminance), `--focus` teal, `--unverified` amber. Archivo (self-hosted, `public/fonts/`), tabular figures.
- `src/App.tsx`: loads data, holds form state, runs your combo and every build row's combo. Starts at level 11 with the standard skill order, so a result shows on first load. States: full-page loading before the first champion, "Loading …" in the result area on a switch, empty combo hint, load error with retry. Header shows the patch and an "unverified" note (while the champion has an ability hit without `verified`); footer has Riot's fan-project disclaimer. Mobile: a result bar sticks to the bottom.
- Left column: `AttackerPanel` ("You": fuzzy champion search, level, ranks, `ItemSlots`, `ComboStrip`) and `TargetPanel` (a target champion whose stats come from its level and items, or custom HP/armor/MR; health as % of max).
- `Search.tsx` + `fuzzy.ts`: ARIA 1.2 combobox with fuzzy matching (letters in order, ranked by word starts and runs) for champions and items.
- `ItemSlots.tsx`: six slots with Data Dragon icons; a slot shows its name with Lock and Remove on click/tap; each item once, stat-less items hidden, "passive not counted" badge.
- `controls.tsx` `Icon`: Data Dragon champion/item icon over its initials (fallback if the image fails); name on hover, focus and tap.
- Right column: `Summary` (damage as % of target max HP headline, kill status, notched `HpBar` read in combo order; compared builds show as markers), `Builds` (your build, pinned snapshots, and **mock** top builds from `mockTopBuilds` until the optimizer exists, none when all six items are locked; compare up to 3, use, pin/unpin), `Breakdown` (per source and damage type, one column per compared build), `Assumptions` (always visible, "unverified" badges).
- Pure logic in `form.ts`, `result.ts`, `fuzzy.ts`, all tested. `npm run dev` (also `.claude/launch.json` "dev").
- Per-hit choices (`StepChoices.tsx`, 2026-12-14): clicking a Q/W/E/R step opens a panel under the strip with one row per hit of the ability: "Times it lands" (empty = engine default; placeholder "auto" for ticks and handler counts such as Garen E spins, or the hit's landing count), "Charge %"/"Travel %" for a charge or travel range, a note for missing-health ranges, a version select for hits with several versions, and a checkbox for a condition. A step with choices gets an accent dot and ", choices set" in its label; "Reset to defaults" turns it back into a plain key. Picking another champion drops all choices (hit ids differ). Step logic in `form.ts` (`withHitChoice`, `stepChoices`, tested). Rows are named by hit id ("Damage Floor"); result rows carry the same id in `Hit.hit` (+ `Hit.landing`). The id is the only name the engine has for a hit.
- Damage-over-time window (2026-12-15): "Damage over time (s)" under the combo strip, shown only when the champion has a ticking hit (`AbilityHit.repeat`). Empty = `DEFAULT_DOT_WINDOW` (3 s, the placeholder); `FormState.dotWindow` (null = default) goes to `ComboInput.dotWindow`, checked 0..60 s in `toComboInput` (tested). Reset to the default on a champion change, so a bad value can't stay behind a hidden field. "Times it lands" is capped at 100 per hit (`MAX_REPEAT`, checked in `toComboInput`): the engine deals every tick or landing in a loop, so a huge count froze the page.
- Jinx rocket autos are labelled "Auto attack (Switcheroo!)" from `Hit.attack`.

## Data pipeline

- `npm run data:update`: fetches the current patch from Data Dragon and CommunityDragon, adapts, applies `src/data/overrides.ts`, validates with zod and writes `public/data/{patch}/` and `public/data/manifest.json`. Any unknown stat code, unresolvable formula or untyped damage fails the script, never the app.
- `npm run data:fixtures`: refreshes the trimmed test fixtures in `src/data/__fixtures__/cdragon/` (with each champion's string table entries).
- The data script downloads `lol.stringtable.json` (33 MB) once per run and keeps only the passive tooltips.
- Supported champions are listed in `scripts/data-update.ts` (`SUPPORTED`). Add one at a time once its tests pass.
- GitHub Action `Update game data` (manual for now) runs the script and opens a PR.
- `scripts/cdragon-spike.mjs`: debug tool that prints a champion bin's formulas.

## Implemented (Phase 1)

- Champion base stats and level growth (Riot curve), base/bonus split, attack speed via attack-speed ratio, level attack speed counted as bonus.
- Item stats: AD, AP, HP, armor, MR, attack speed, crit chance/damage, lethality, armor pen %, flat/% magic pen, ability haste, flat move speed.
- Ability formulas from CommunityDragon: per-rank values, stat ratios (total/base/bonus), level tables, level breakpoints, constant multipliers.
- Damage types from tooltip tags (`<physicalDamage>` and so on).
- Empowered attacks: Garen Q (`next`) and Jinx Q rockets (`toggle`) are marked as replacing an auto.
- Overrides: Garen E nearest-enemy bonus (moved to the handler), Jinx R travel-range guard, Jinx Q toggle. (Garen R and Jinx R missing-health damage now come from the adapter's health-share rule.) (Lux passive damage type now comes from the string table.)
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
- Stat codes 8 (crit chance) and 9 (crit damage): read from formula shapes, not from an in-game number.
- Formulas that multiply stats and now resolve unreviewed: Tahm Kench P (+ AP x bonus health / 100), Volibear W empowered (damage x (1.5 + 0.25% per bonus AD)). Both are still blocked for other reasons.
- Garen E spin rule (7 + 1 per 25% bonus attack speed).
- Jinx R: whether the missing-health part also ramps with travel time (assumed: no).
- Vi Q grows linearly with charge time; Veigar R linearly with missing health up to 67% missing (tooltip: "below 33% Health").
- Separate-hit overrides: Malphite W aftershock assumed not to hit the target; Anivia Q explosion and Swain R Demonflare assumed to land. The 2026-12-14 batch is from tooltip wording only; unsure: Shaco R mini boxes (three boxes, counted once), Shaco W AoE/single-target (total over 5 s or per attack), Sejuani R (does the stunned target also take the storm), Zac R (at most one later bounce), Zoe E (counts the sleep-break cap). LeBlanc R's mark and root conditions are not tied to which mimicked version is picked.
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
