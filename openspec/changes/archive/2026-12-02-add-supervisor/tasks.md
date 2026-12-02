# Tasks

Part A of the supervisor (developer agreed the split on 2026-11-23). Surfaces: `security` (hard block, path validation), `architecture` (new role and cross-window requests).

## 1. Black-box tests

- [x] 1.1 Fresh subagent writes black-box tests from the specs and public interfaces only (`core.validateProjectRequest`, `core.supervisorArgs`, `core.validateRequest` for `coordinator`, `core.startMode`, the guard hook over stdin, the session-start hook record): `tests/supervisor-blackbox.test.mjs`; verify they run under `node --test` and fail only where the feature is missing

## 2. Hard block and hooks

- [x] 2.1 `plugins/toolkit/hooks/supervisor-guard.mjs` and its `hooks.json` entry (PreToolUse, `Write|Edit|MultiEdit|NotebookEdit`); verify with the guard tests in `tests/supervisor-blackbox.test.mjs` (supervisor: project write, `<root>/x`, `..`, junction, missing `.coord/`, NotebookEdit denied; `.coord/` write allowed; other agents and unreadable input silent)
- [x] 2.2 `session-start.mjs` records the coordinator's session ID too; verify with `tests/session-start-hook.test.mjs` and the blackbox suite
- [x] 2.3 `plugins/toolkit/agents/supervisor.md` (tools allowlist, board, discovery, briefs, alignment, heavy slot, closing, `STATUS:` line; developer applies the draft); verify with pins in `tests/toolkit.test.mjs` and `tests/turn-status-hook.test.mjs`
- [x] 2.4 `tests/supervisor.e2e.mjs`: a real headless supervisor cannot write outside `<root>/.coord/` nor run Bash, and can write on its board; verify by running it in the test slot

## 3. Extension

- [x] 3.1 `vscode/core.js`: `supervisorArgs`, `supervisorSessionName`, `startMode` with supervisor, reserved `supervisor`, `validateProjectRequest`, `validateRequest` accepting `coordinator`, `supervisorLink`; verify with `tests/vscode-core.test.mjs`
- [x] 3.2 `vscode/extension.js` and `package.json`: "Toolkit: Enable supervisor in this folder", supervisor start, root request handling (enable project, `supervisor.json`, forwarded open/close, `vscode.openFolder` new window), coordinator requests in projects (open, close with active-worker check, leftover close discarded), "Stop opening" and "Start coordinator" covering the supervisor; verify with `node --test` for the pure parts and the manual check after a VS Code reload

## 4. Coordinator and docs

- [x] 4.1 `plugins/toolkit/agents/coordinator.md` supervised section and heavy slot (developer applies the draft); verify with pins in `tests/toolkit.test.mjs`
- [x] 4.2 README (supervisor section and board table), INSTALL.md (Part 3), AGENTS.md (layout and board-agreement rule including the supervisor); verify against `core.js` and the prompts

## 5. Merge with new-chat and slot-park (2026-12-02)

- [x] 5.1 Reapply Part A on origin/main ef078e5: coordinator and project requests accept only open and close, worker requests keep park and grant, session records read by session name, `supervisor` reserved in `status-core`, board watcher kept, Stop opening also forgets kept chats, coordinator close refused with active or parked workers; verify with `tests/vscode-core.test.mjs`
- [x] 5.2 Heavy slot and parking: while a heavy project waits for the supervisor's grant, its workers queue and park as for a held slot (coordinator prompt, developer applies the draft; README); verify with the pin in `tests/toolkit.test.mjs`
- [x] 5.3 Review corrections: `resolveInRoot` and `coordinatorCloseDecision` in `core.js` (real junctions, board paths, unreadable `team.json`), one role per folder, plain tab defers to the supervisor, shared name pattern, docs say three parts; verify with `tests/vscode-core.test.mjs`

## Workflow follow-up

- Acceptance (developer, 2026-12-02): only automated tests are SDD evidence; manual VS Code checks are extra. Verified manually: enabling a root, opening a project in a new window, close refused with active or parked workers, forwarded close of a finished coordinator.

- SDD completion, then archive after Definition of Done PASS; commit with the developer's approval.
