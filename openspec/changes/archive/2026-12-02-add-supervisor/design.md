# Design

## Context

The extension opens the coordinator and workers of one enabled folder and watches that folder's `.coord/requests/` (one global `watching` flag). Close requests (Part 2) are decided by `core.closeDecision` from the session's status events, found through `.coord/sessions/<session name>.id`, which the start-up hook records for workers only. Plugin hooks run in every session that loads the plugin (coordinator, workers and now the supervisor); their input carries `agent_type` when a session runs with `--agent` (verified in the Claude Code hooks reference). Plugin agents ignore `hooks` frontmatter, so a per-agent hook must live in `hooks.json` and filter on `agent_type`. See proposal.md for scope; decisions 1-9 in `.coord/plans/supervisor.md` are fixed.

## Goals / Non-Goals

**Goals:** a supervisor that can open, brief and close project coordinators in new windows, a hard block that does not rely on the prompt, and the heavy slot.

**Non-Goals (part B):** `open: "same"`, `<project>/<name>` tab names, project colours, pinned supervisor group, `per-project` layout, reopening active projects when the root reopens. Also out: changing `status/`, workers' prompt, or the session view.

## Decisions

- **One window per role.** A workspace folder is either a supervisor root, a coordinator project or a plain folder (precedence in that order, `core.startMode`). The supervisor window watches only `<root>/.coord/requests/`; each project window keeps watching its own board as today. No multi-project watchers are needed until part B.
- **Supervisor launch, fixed.** `core.supervisorArgs({ rootFolder, pluginDir })` returns the common args, `--agent toolkit:supervisor`, `--disallowedTools Bash,PowerShell,NotebookEdit,Agent,Workflow,mcp__*` as one comma-separated value followed by `--name`, so the variadic option cannot swallow the prompt, then a fixed prompt. `mcp__*` removes every MCP tool (CLI reference). Nothing comes from the board.
- **Hook.** `hooks/supervisor-guard.mjs` on `PreToolUse` with matcher `Write|Edit|MultiEdit|NotebookEdit`: Bash and PowerShell are already gone through the flags and the allowlist, and a narrower matcher keeps the cost off the coordinator's and workers' Bash calls. For any other `agent_type` it exits 0 with no output at once. For the supervisor it denies NotebookEdit, and denies Write, Edit and MultiEdit unless the target, resolved against `cwd` with the deepest existing ancestor passed through `realpath`, lies inside `realpath(<cwd>/.coord)`; comparison is case-insensitive on Windows. A missing `.coord/` or path denies. Output is `hookSpecificOutput.permissionDecision: "deny"` with a reason. Unreadable input exits 0 (the session kind is unknown and other sessions must stay unaffected); the flags and allowlist still hold.
- **Project requests, pure validation.** `core.validateProjectRequest({ fileName, content, projectsJson, isGitRepo, resolveInRoot, briefExists })` returns `{ ok, name, action, project }` or a reason. Name rule = worker-name pattern. Path rule: a string, relative, `/` or `\` separated, 1 or 2 segments, none `.`, `..` or empty; `resolveInRoot` (extension: realpath inside the root's realpath) and `isGitRepo` (`<path>/.git` exists) are injected. `tests` must be `heavy` or `light`; `open` `window` or `same`, missing means `window`. Duplicate names reject.
- **Open in a window.** The extension enables the project exactly like "Enable coordinator" without starting it (records the folder in `enabledFolders`, creates `.coord/workers`, `team.json`, git exclude), writes `supervisor.json` `{ project, supervisor, root, brief, tests }` with `JSON.stringify`, writes `requests/coordinator.json` `{ "name": "coordinator" }`, then runs `vscode.openFolder` with `vscode.Uri.file(path)` and `{ forceNewWindow: true }`. If the window is new, its extension starts the coordinator and the leftover open request is a no-op; if the window was already open and enabled, the request reopens a closed coordinator there.
- **Close across windows.** The root writes `{ "name": "coordinator", "action": "close" }` into the project's requests. The project window handles `coordinator` as a reserved request name: open → `openTab` (no-op if open); close → reject at once if `team.json` has an active worker, otherwise the Part 2 pending-close loop with the coordinator's session record. At start-up a leftover coordinator close is deleted without acting, so a stale close can never shut a freshly started coordinator.
- **Coordinator session record.** `session-start.mjs` records the session ID for both worker and coordinator agents; the coordinator's recap logic is unchanged. `readSessionRecord` takes the session name, so the coordinator path does not go through the worker-name check.
- **Supervised coordinator.** The coordinator prompt gains a short section keyed on `.coord/supervisor.json`. Heavy slot: when its own slot is free and a worker asks, a heavy project's coordinator asks the supervisor first, grants locally on the supervisor's grant, and releases upstream when its slot falls free with an empty queue. The extension needs nothing for the slot.
- **Board pins.** `tests/toolkit.test.mjs` pins the supervisor's board paths, allowlist and request shapes against `core.validateProjectRequest`; `turn-status-hook.test.mjs` adds the supervisor to the identical `STATUS:` text check.

## Risks / Trade-offs

- [PreToolUse deny under `--permission-mode auto` is not stated outright in the docs] → `tests/supervisor.e2e.mjs` runs a real headless supervisor and checks that writes outside `.coord/` and a Bash command leave no file.
- [A project window already open but never enabled does not watch requests] → the forwarded open request waits there; README tells the developer to run "Toolkit: Start coordinator" in that window.
- [globalState written by the root window is read by the new window at activation] → VS Code shares global storage across windows; enabling happens before `openFolder`.
- [Hook adds a node start to every Write/Edit of plugin sessions] → it returns before any file I/O for non-supervisor sessions; Bash calls are not matched.
- [Session prefixes] → by decision 8 project folder names are unique; the extension only rejects duplicate names.

## Migration Plan

Additive: existing coordinators have no `supervisor.json` and behave as before. Rollback: revert the commit; a root's `.coord/` can be deleted.
