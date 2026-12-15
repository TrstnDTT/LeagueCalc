# LeagueCalc

React 19 + TypeScript + Vite damage calculator for League of Legends. Data comes from CommunityDragon via a build-time script; the damage engine lives in `src/engine/`.

## Start of every session

Read the "Current status / next steps" section at the top of `NOTES.md` first. It is the single source of truth for project state.

## Commands

- `npm test` (vitest), `npm run typecheck`, `npm run lint`, `npm run build`
- `npm run data:update`, `npm run data:coverage` (rewrites `COVERAGE.md`)

## Working agreement

- Stop after each phase so the user can test it.
- On `main` itself: commit only when asked. On a session branch (worktree): commit and merge automatically, see below.
- Tests use hand-computed expected values, never values copied from the code under test.
- Before declaring a task done, run typecheck, lint and tests.

## Changes bigger than a small fix: spec first

A small fix is a few lines with no new behavior (a bug in one function, a typo, docs). Everything else follows this workflow:

1. **Spec:** write `specs/<short-name>.md`: what changes, the expected behavior with examples, edge cases (rank/level limits, 0 and max values), and what must NOT happen (e.g. double counting).
2. **Tests:** run the `test-writer` agent with the spec path. It writes `tests/<short-name>.spec-tests.ts` from the spec without reading the implementation; they fail until step 3.
3. **Implementation:** make the spec tests pass, plus your own tests as usual.
4. **Review:** run the `reviewer` agent.
5. **Report to the user and wait:** spec summary, the test-writer report (including its practice tool checklist), the reviewer verdict, and the check results. Commit and merge only after the user says go.

Rules:
- Never edit or delete a `.spec-tests.ts` file to make it pass. If a test-writer test looks wrong, stop and tell the user why.
- `tests/verified-values.ts` holds the user's in-game values. Only the user adds entries; no agent or coder edits or deletes one. Tests may use them as expected values.
- A hook enforces both rules (`.claude/settings.json`).

## Session branches: merge automatically when the checks pass

When this session runs in a worktree on its own branch (`git branch --show-current` is not `main`), finish every task like this. Small fixes: without being asked. Changes that follow the spec workflow: only after the user's go on the report (step 5 above).

1. Update `NOTES.md` and `PROGRESS.md` (see below), then commit everything for the task on the session branch.
2. `git merge main` to bring in what other sessions merged. If a conflict is more than lines in `NOTES.md`/`PROGRESS.md`, abort the merge and stop: report it to the user.
3. Run `npm run typecheck`, `npm run lint`, `npm test -- --run`, `npm run build`. If any fails, fix it on the branch and rerun; if you can't, stop and report. Never merge a failing branch.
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
