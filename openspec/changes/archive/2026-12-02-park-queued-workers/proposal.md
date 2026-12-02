# Proposal

## Why

A worker queued for the test slot keeps its Claude process (about 200 MB) alive while it does nothing but wait for the grant. With several workers queued behind a long validation run, that memory goes to idle sessions.

## What Changes

- The coordinator parks a queued worker: it marks it `parked` in `team.json` and writes `requests/<name>.json` as `{ "name": "<name>", "action": "park" }`. The extension closes the worker's tab once its turn has ended waiting for the test slot (`STATUS: WAITING`); if that turn ends any other way, or the developer starts a new turn, the park is cancelled with a rejection note and the coordinator sets the worker back to `active`.
- On the grant, the coordinator writes `{ "name": "<name>", "action": "grant" }` for a parked worker whose session is not running. The extension resumes the recorded session with a fixed prompt telling it that it holds the test slot (check `.coord/test-slot.md`, then continue the validation it was waiting for). A worker that is running gets the grant by message, as today.
- `team.json` states become `active | parked | done`. Parked workers are not reopened when VS Code opens the project, so a restart does not undo parking.
- The Claude Sessions view lists each parked worker under its project with a distinct parked look and its place in the test-slot queue, although its process has ended. Left click shows that it is parked and offers "Resume now", which reopens it early with no prompt; it stays queued and later gets the grant by message.
- The session view marks the test-slot holder with a play icon and "holds the test slot", so the worker validating stands apart from those waiting (requested by the developer during implementation).
- A machine-scoped setting `claudeToolkit.parkQueuedWorkers` (default on) switches parking off: park requests are then rejected with a note, and the coordinator keeps the worker open and tells it its place.
- The worker prompt tells workers to finish or record all other work before ending a turn with `STATUS: WAITING`, since they may be parked while they wait.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `vscode-session-launcher`: park and grant requests, the switch-off setting, parked workers skipped at start-up, early resume.
- `project-coordinator`: `parked` team state, the coordinator parks queued workers and resumes them on the grant, the worker's wait rule.
- `session-status`: parked workers stay listed in the sessions view with their queue place.

## Impact

`vscode/core.js`, `vscode/status-core.js`, `vscode/extension.js`, `vscode/sessions-view.js`, `vscode/package.json`, `plugins/toolkit/agents/coordinator.md` and `worker.md` (text applied by the developer), README board and colour tables, INSTALL.md settings, `tests/vscode-core.test.mjs`, `tests/status-core.test.mjs`, `tests/toolkit.test.mjs`, a black-box test file. No change to the status hooks or the plugin hooks.
