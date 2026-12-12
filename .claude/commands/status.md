---
description: Summarize where the project stands, ready to paste into the overseer conversation
allowed-tools: Bash(git log:*), Bash(git status:*), Bash(git diff:*), Read
---

Give a concise status report of this project.

1. Read the "Current status / next steps" section of `NOTES.md` and the last 5 entries of `PROGRESS.md` (if it exists).
2. Run `git status --short` and `git log --oneline -10`; look at uncommitted changes with `git diff --stat`.
3. Reply in this format, and nothing else:

**Done recently:** 3-5 bullets
**In progress / uncommitted:** what is half-finished
**Next step:** the single most logical next task
**Decisions needed from the user:** questions or trade-offs, or "none"
**Risks / unverified:** anything not tested or checked

Be factual. If NOTES.md or PROGRESS.md disagree with the git state, say so.
