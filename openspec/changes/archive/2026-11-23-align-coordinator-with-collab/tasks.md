# Tasks

## 1. Start-up hook

- [x] 1.1 Retarget `plugins/toolkit/hooks/session-start.mjs` to `~/.claude/skills/collab/scripts/collab.mjs` and name the collab pull in its messages; update `tests/session-start-hook.test.mjs`, `tests/coordinator-blackbox.test.mjs` and `tests/coordinator.e2e.mjs`; verify with `node --test`

## 2. Agent prompts

- [x] 2.1 Coordinator prompt: task-boundary pull, collab item in the brief, no store writes, brief written with the handoff assignment fields; verify with a pin test in `tests/toolkit.test.mjs`
- [x] 2.2 Worker prompt: skip the first-turn pull and recap, own the brief's collab item under approved-work rules, status and report with the return fields; verify with a pin test in `tests/toolkit.test.mjs`

## 3. Documentation

- [x] 3.1 Update `AGENTS.md`, `README.md` and `INSTALL.md` (collab pull, ownership split, rc.80 requirement, flashing-windows note removed); verify links and wording against the prompts

## Workflow follow-up

- SDD completion runs `node --test tests/coordinator.e2e.mjs` after the review: a real coordinator start-up with the installed rc.80 reports the collab pull line.
