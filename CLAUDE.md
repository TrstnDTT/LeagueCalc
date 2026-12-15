# LeagueCalc

React 19 + TypeScript + Vite damage calculator for League of Legends.

- `scripts/data-update.ts`: build-time pipeline, CommunityDragon + Data Dragon -> `public/data/` (generated, never hand-edit; also `COVERAGE.md`).
- `src/data/`: adapter (`cdragon/`), schema, per-champion `overrides.ts`, `load.ts` (the only code that fetches).
- `src/engine/`: damage engine, `runCombo` in `combo.ts`. Pure: no React, DOM, fetch or imports from `src/ui`.
- `src/ui/`, `src/App.tsx`: the page. `src/optimizer/`: Phase 3 build search.
- `tests/`: spec tests and `verified-values.ts`. `specs/`: change specs.

## Start of every session

1. Read "Current status / next steps" in `NOTES.md` (the single source of truth for project state) and `ROADMAP.md`.
2. In a new worktree, run `npm install` first.

## Commands

- `npm test -- --run` (plain `npm test` is watch mode and never exits), `npm run typecheck`, `npm run lint`, `npm run build`
- `npm run dev`: the page on http://localhost:5173
- `npm run data:update`, `npm run data:coverage` (rewrites `COVERAGE.md`), `npm run data:fixtures` (test fixtures)
- "The checks" = typecheck, lint, `npm test -- --run`, build. Run them all before calling anything done.

## Working agreement

- After the last item of a ROADMAP phase, stop so the user can test it; within a phase, merge as below.
- On `main`: commit and push only when asked. Session branches: see "Session branches"; never push.
- Several sessions run in parallel, each in its own worktree. Never edit files in the main folder or in another worktree; touch only the files your task needs.
- Tests: expected values come from `tests/verified-values.ts` or hand calculations, never from the code under test.

## Changes bigger than a small fix: spec first

A small fix is a few lines with no new behavior (a bug in one function, a typo, docs). Everything else follows this workflow:

1. **Spec:** write `specs/<short-name>.md`: what changes, the expected behavior with examples, edge cases (rank/level limits, 0 and max values), and what must NOT happen (e.g. double counting).
2. **Tests:** run the `test-writer` agent with the spec path. It writes `tests/<short-name>.spec-tests.ts` from the spec without reading the implementation; they fail until step 3.
3. **Implementation:** make the spec tests pass, plus your own tests as usual.
4. **Review:** run the `reviewer` agent.
5. **Report to the user and wait:** spec summary, the test-writer report (including its practice tool checklist), the reviewer verdict, and the check results. Commit and merge only after the user says go.

Rules:
- Never edit or delete a `.spec-tests.ts` file to make it pass. If a test-writer test looks wrong, stop and tell the user why.
- `tests/verified-values.ts` holds the user's in-game values. Only the user adds entries; no agent or coder edits or deletes one.
- A hook enforces both rules (`.claude/settings.json`).

## Session branches: merge automatically when the checks pass

When this session runs in a worktree on its own branch (`git branch --show-current` is not `main`), finish every task like this. Small fixes: without being asked. Changes that follow the spec workflow: only after the user's go on the report (step 5 above).

1. Update `NOTES.md` and `PROGRESS.md` (see below), then commit everything for the task on the session branch.
2. `git merge main` to bring in what other sessions merged. If a conflict is more than lines in `NOTES.md`/`PROGRESS.md`, abort the merge and stop: report it to the user.
3. Run the checks. If any fails, fix it on the branch and rerun; if you can't, stop and report. Never merge a failing branch.
4. All green: `git -C "$(git worktree list | head -1 | cut -d' ' -f1)" merge --ff-only <session branch>` (updates `main` in the main folder).
   If it refuses (main moved, or the main folder has uncommitted changes in those files), repeat from step 2 once, then stop and report. Never force, reset or stash anything in the main folder.
5. Do not push. Report the merge commit in the final summary.

## Phase and progress in the session title

The user wants to see, per session, which big-picture phase of the project it is on and how far that phase is. Phases and their progress are in `ROADMAP.md`.

- Keep the session title as `<phase> · <n>%` (e.g. `Phase 4: UI · 15%`, `Champion coverage · 55%`), n computed as `ROADMAP.md` says for that phase. Rename with `mcp__ccd_session_mgmt__set_session_title` (session_id `"self"`) when the session starts work and after each merge that ticks an item or changes coverage. Add ` ✗ blocked` when stopped on a blocker.
- When the work moves to a different phase, say so on the first line of the reply (`Moving from <phase> to <phase>`) and retitle.
- Work that is in no phase (tooling, setup): title `Tooling`, no percentage.
- If the tool is unavailable, put the title text on the first line of the reply instead.

## Keeping the status current (important)

The user oversees this project from another conversation and does not want to relay summaries by hand. So after every completed task or meaningful change:

1. Update the "Current status / next steps" section of `NOTES.md`: move finished items to Done, set what is next, and list open questions or blockers.
2. Append one entry to `PROGRESS.md` (newest at the bottom), in this format:

```
## YYYY-MM-DD HH:MM - short title
- Changed: files and what
- Why: the reason or decision
- Verified: which checks were run and the result
- Next / open questions:
```

3. End your final reply with a 3-line summary: what changed, what is verified, what needs the user's decision.

4. End every reply, including short answers and questions, with one line: `**Your move:** <the single best thing for the user to do next>`, in plain words (e.g. "test the page with `npm run dev`", "nothing, I'm continuing", "pick option A or B"). It comes after the 3-line summary when there is one.

Create `PROGRESS.md` if it does not exist. Keep entries short and factual; do not claim something is verified unless you ran the check.
