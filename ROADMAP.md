# Roadmap

The project's big-picture phases. Session titles show the phase being worked on and its progress (see CLAUDE.md).
Progress = ticked items / all items of the phase, rounded to 5%, unless the phase names another measure.
Tick an item in the same commit that finishes it. Add or remove items only when the user decides to.

## Phase 1: Data layer (done)
- [x] CommunityDragon + Data Dragon pipeline, zod-validated JSON in `public/data/`

## Phase 2: Damage engine (done)
- [x] Mitigation, autos, ability damage, `runCombo`, champion and item handlers

## Champion coverage
Progress = (resolve automatically + covered with overrides/handlers) / all champions, from the Summary of `COVERAGE.md`.
- [ ] "several hits" blockers
- [ ] "percent value" blockers (multipliers, other units' health, Zed P)
- [ ] "no damage type" blockers
- [ ] "formula part" blockers

## Phase 4: UI
- [x] First page: combo calculator
- [ ] User test of the first page
- [x] Pick a redesign direction (A Field instrument, B Bench sheet, C Broadcast)
- [x] Redesign: main screen with target champion, item search, builds, Data Dragon icons, disclaimer
- [x] Engine requests for the UI (unverified flag, toggled-attack source, hit id)
- [x] Per-hit choice UI
- [ ] `dotWindow` input

## Phase 3: Build optimizer
Agreed with the user 2026-12-14; design and decisions in NOTES "Key decisions" (Phase 3 optimizer).
- [ ] Item limit groups: `Item.groups` from CommunityDragon `mItemGroups` (non-Default), regenerate data
- [ ] `src/optimizer/search.ts` `topBuilds()`: pool filter, legality (once, one per group, locks), beam search (B = 100), ties to the cheaper build; hand-computed and brute-force tests
- [ ] Web Worker + hook (latest request wins, 150 ms debounce) and a speed check (full search < 1 s for Garen, Lux, Jinx)
- [ ] UI: Top 1-3 from the optimizer, "Searching…" state, passive caveat; delete `mockTopBuilds`
- [ ] User test of the optimizer

## Verification
- [ ] Practice-tool check of Garen, Lux, Jinx (`PRACTICE_TOOL.md`, done by the user)
