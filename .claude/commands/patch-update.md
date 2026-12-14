---
description: Pull the latest patch data, rerun coverage and summarize what changed
allowed-tools: Bash(npm run data:update), Bash(npm run data:coverage), Bash(npm test:*), Bash(npm run typecheck), Bash(git diff:*), Bash(git status:*), Read, Edit
---

1. Run `npm run data:update`. If it fails, stop and report the error with the champion or item it names.
2. Run `npm run data:coverage`, then `npm test -- --run` and `npm run typecheck`.
3. From `git diff --stat` and `git diff COVERAGE.md public/data/manifest.json`, report:
   - **Patch:** old -> new
   - **Coverage:** automatic / via overrides / need work, before -> after, and champions that moved
   - **Broken:** failing tests, overrides that now throw, new adapter errors
   - **Recheck in practice tool:** Garen, Lux or Jinx if their numbers changed (see PRACTICE_TOOL.md)
4. Update NOTES.md and PROGRESS.md as CLAUDE.md says. Do not commit.
