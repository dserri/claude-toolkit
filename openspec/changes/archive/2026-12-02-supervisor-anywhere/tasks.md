# Tasks

Supervisor from any window, merged with the launcher (developer, 2026-12-02). Surfaces: `ui` (command, setting, folder picker, new windows), `security` (hard block unchanged, handoff path and prompt), `architecture` (cross-window focus and handoff).

## 1. Black-box tests

- [x] 1.1 Fresh subagent writes black-box tests from the delta specs and public interfaces only (`core` root validation, supervisor args with and without a recorded ID, handoff request validation and prompt, the session-start hook for the supervisor): `tests/supervisor-anywhere-blackbox.test.mjs`; verify they run under `node --test` and fail only where the feature is missing

## 2. Core and hooks

- [x] 2.1 `vscode/core.js`: `supervisorRootProblem`, `supervisorArgs` with resume, `validateProjectRequest` accepting `handoff` (note required), `handoffPrompt`, pending-handoff helpers; remove the supervisor `startMode` branch; verify with `tests/vscode-core.test.mjs`
- [x] 2.2 `plugins/toolkit/hooks/session-start.mjs` records `toolkit:supervisor` sessions (developer applies the draft); verify with `tests/session-start-hook.test.mjs`

## 3. Extension

- [x] 3.1 `vscode/sessions-view.js`: focus a live session by name in this or another window; verify with `tests/vscode-core.test.mjs` or `status-core` tests for the pure lookup
- [x] 3.2 `vscode/extension.js` and `package.json`: setting, "Toolkit: Open supervisor" (picker, validation, board creation, single instance, resume), request watcher bound to the tab, handoff open and pending-handoff start in the new window; remove "Enable supervisor in this folder", `supervisorFolders` and the one-role checks; verify with `node --test` for the pure parts and the developer's live use

## 4. Prompts and docs

- [x] 4.1 `plugins/toolkit/agents/supervisor.md`: opening from any window, handoff flow and request shape (developer applies the draft); verify with pins in `tests/toolkit.test.mjs`
- [x] 4.2 README, INSTALL.md (Part 3), AGENTS.md, `vscode/package.json` 1.1.0 and `vscode/CHANGELOG.md`; verify against `core.js` and the prompts

## Workflow follow-up

- SDD completion (automated tests are the evidence; manual checks are extra, developer decision 2026-12-02), archive, commit with tag `v1.1.0` with the developer's approval.
