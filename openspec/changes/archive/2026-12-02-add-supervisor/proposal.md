# Proposal

## Why

Work that spans several projects (an API and its clients, a shared library and its users) needs one place that agrees the impacted projects with the developer, briefs each project's coordinator, keeps them aligned and keeps memory-heavy test runs from overlapping across projects. Today each coordinator sees only its own project. The design and the developer's decisions 1-9 are in `.coord/plans/supervisor.md`; this change is part A of two (part B: same-window projects and the session view).

## What Changes

- New `toolkit:supervisor` agent: a coordinator one level up, started from a folder holding several projects (`repos/` or `repos/<client>/`). It discovers candidate git repositories (depth 1 or 2), agrees the impacted list with the developer (each with `tests: heavy | light` and `open: window | same`), writes each project's brief and an open request, talks only to coordinators, keeps cross-project work aligned, holds the machine-wide heavy test slot and closes coordinators when their work is done.
- Supervisor board `<root>/.coord/`: `projects.json`, `projects/<name>/brief.md`, `requests/<name>.json`, `test-slot.md`, `log.md`.
- **Hard block**: the supervisor runs no commands and changes nothing outside `<root>/.coord/`, enforced by fixed launch flags (`--disallowedTools`), the agent's `tools` allowlist and a plugin PreToolUse hook that acts only for the supervisor session.
- VS Code: "Toolkit: Enable supervisor in this folder" makes a `supervisor` tab start with the folder. The extension handles the supervisor's requests: it validates the project path (relative, no `..`, inside the root, depth 1 or 2, a git repository), enables the project, writes `<project>/.coord/supervisor.json`, opens the project folder in a new VS Code window through the VS Code API (no shell), where the coordinator starts as today, and forwards close requests to the project's own `.coord/requests/coordinator.json`, which that window handles with the existing close rules plus "no active worker". `open: "same"` is rejected until part B.
- Coordinator: a supervised coordinator reads `.coord/supervisor.json` and its brief, reports done and cross-project needs to the supervisor, and for a heavy project obtains the heavy slot from the supervisor before granting its own slot. Without `supervisor.json` it behaves exactly as today. Workers are unchanged: they still ask only their coordinator.
- The start-up hook also records the coordinator's session ID, so its close can follow its turns.

## Capabilities

### New Capabilities

- `project-supervisor`: the supervisor role, its board, its hard block, the heavy test slot and the supervised coordinator.

### Modified Capabilities

- `vscode-session-launcher`: supervisor enabling and automatic start, project requests (open in a new window, forwarded close), coordinator requests in a project, "Stop opening" covering the supervisor, reserved names.
- `project-coordinator`: the session record also covers the coordinator.

## Impact

New `plugins/toolkit/agents/supervisor.md` and `plugins/toolkit/hooks/supervisor-guard.mjs`; `plugins/toolkit/hooks/hooks.json`, `session-start.mjs`; `plugins/toolkit/agents/coordinator.md` (applied by the developer); `vscode/core.js`, `vscode/extension.js`, `vscode/package.json`; tests; README, INSTALL.md, AGENTS.md. `worker.md`, `sessions-view.js`, `status/` and SDD files are unchanged.
