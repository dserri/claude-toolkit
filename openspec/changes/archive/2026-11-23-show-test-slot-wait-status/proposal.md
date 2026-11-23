# Proposal

## Why

A worker queued for the test slot ends its turn and shows yellow, like any finished session, so the developer cannot tell it is parked waiting for another agent rather than waiting for review. The colours also have no shared logic: purple marks "possibly stuck", an alarm, among the calm colours.

## What Changes

- A worker waiting for the test slot ends its turn with `STATUS: WAITING`. The shared `STATUS: QUESTION`/`STATUS: DONE` instruction stays word for word; the new line is one extra sentence in the worker prompt.
- The status hook records that line on the Stop event; the session view shows "waiting for the test slot" in purple, sorted with working sessions, never counted as waiting for the developer.
- Palette approved by the developer: warm colours need the developer (red now, orange possibly stuck, yellow review), cool ones run on their own (green working, blue background, purple queued), grey idle. "Possibly stuck" moves from purple to orange.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `session-status`: new status rule and colour, palette change for possibly stuck.
- `project-coordinator`: the turn status line allows `STATUS: WAITING` for a worker waiting for the test slot.

## Impact

`status/status-hook.mjs`, `tests/status-hook.test.mjs`, `vscode/status-core.js`, `tests/status-core.test.mjs`, `plugins/toolkit/agents/worker.md`, `tests/toolkit.test.mjs`, the README colour table. No change to `turn-status-hook.mjs`, the extension glue or plain sessions.
