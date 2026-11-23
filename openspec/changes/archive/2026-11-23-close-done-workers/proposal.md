# Proposal

## Why

When a worker finishes, its tab stays open and its Claude process keeps running until the developer closes it by hand, although the coordinator already knows it is done and the session can be resumed later from the board. Done tabs pile up and take memory.

## What Changes

- The coordinator, after marking a worker done, writes `requests/<name>.json` as `{ "name": "<name>", "action": "close" }`. `{ "name": "<name>" }` keeps meaning open; `"action": "open"` is accepted too; any other shape is still rejected.
- The extension closes the worker's tab once its current turn has ended as finished (or the session has already ended or is idle), without asking the developer. If that turn ends any other way (a question, waiting for the test slot, background tasks) or a new turn starts, the close is cancelled and a rejection note tells the coordinator the worker is still active.
- Closing a tab that is not open is a no-op. An open request for the same worker cancels a pending close. Closing ends the Claude process; the session record keeps the conversation resumable by a later open request.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `vscode-session-launcher`: requests carry an optional action; close requests and their deferral.
- `project-coordinator`: the coordinator writes a close request for each done worker.

## Impact

`vscode/core.js`, `vscode/extension.js`, `tests/vscode-core.test.mjs`, `tests/coordinator-blackbox.test.mjs`, `tests/toolkit.test.mjs`, `plugins/toolkit/agents/coordinator.md` (applied by the developer), README board table. No change to hooks, `status-core.js` or `sessions-view.js`.
