# Tasks

## 1. Recording

- [x] 1.1 `status/status-hook.mjs`: accept `STATUS: WAITING` as a status line and record `waits: true` on Stop (`asks` false); verify with `tests/status-hook.test.mjs`

## 2. Session view rules

- [x] 2.1 `vscode/status-core.js`: new `slot` status ("waiting for the test slot", `charts.purple`, ranked with working), set on Stop with `waits` and winning over background; possibly stuck becomes `charts.orange`; verify with `tests/status-core.test.mjs` (status, colour, rank, not in the waiting count)
- [x] 2.2 README colour table updated to the new palette; verify against `STATUS` in `vscode/status-core.js`

## 3. Worker prompt

- [x] 3.1 `plugins/toolkit/agents/worker.md`: end the turn with `STATUS: WAITING` while waiting for the slot, shared `STATUS:` instruction unchanged (applied by the developer: auto mode cannot evaluate edits to agent files); verify with a pin test in `tests/toolkit.test.mjs` and `tests/turn-status-hook.test.mjs`
