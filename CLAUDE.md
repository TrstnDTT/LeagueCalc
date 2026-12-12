# LeagueCalc

React 19 + TypeScript + Vite damage calculator for League of Legends. Data comes from CommunityDragon via a build-time script; the damage engine lives in `src/engine/`.

## Start of every session

Read the "Current status / next steps" section at the top of `NOTES.md` first. It is the single source of truth for project state.

## Commands

- `npm test` (vitest), `npm run typecheck`, `npm run lint`, `npm run build`
- `npm run data:update`, `npm run data:coverage` (rewrites `COVERAGE.md`)

## Working agreement

- Stop after each phase so the user can test it.
- Commit only when asked.
- Tests use hand-computed expected values, never values copied from the code under test.
- Before declaring a task done, run typecheck, lint and tests.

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

Create `PROGRESS.md` if it does not exist. Keep entries short and factual; do not claim something is verified unless you ran the check.
