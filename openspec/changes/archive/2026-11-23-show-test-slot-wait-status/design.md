# Design

## Context

See proposal.md for motivation. The status hook (`status/status-hook.mjs`) parses the final `STATUS:` line into an `asks` flag on the Stop event; every status rule and colour lives in `vscode/status-core.js` (AGENTS.md). The shared `STATUS:` instruction must stay identical in both agent prompts and `status/turn-status-hook.mjs`.

## Goals / Non-Goals

**Goals:** a distinct, calm status for a worker queued for the test slot; a palette whose hue tells urgency.

**Non-Goals:** changing the shared instruction or plain sessions; any change in `sessions-view.js` or the extension glue; a status for the slot holder (it is simply working).

## Decisions

- **Worker-only `STATUS: WAITING`.** One extra sentence in the worker prompt's test slot step, not in the shared instruction, so `turn-status-hook.mjs` and plain sessions are untouched and the identity test still holds. Alternative rejected: adding WAITING to the shared instruction, which would offer plain sessions a status they never need.
- **Hook records, core decides.** The hook adds `waits: true` next to `asks`, mirroring the existing flag; `status-core.js` maps it to a new `slot` status. A line with text after `WAITING` is not a status line, as for the other values.
- **Precedence.** question > slot > background > finished. A queued worker is not doing background work worth showing; a question still needs the developer first.
- **Rank with working, outside the waiting set.** The developer has nothing to do for it, so it neither raises the status-bar count nor sorts above review. Only `working` can become stuck, so `slot` never does.
- **Palette.** Warm for developer attention (red, orange, yellow), cool for autonomous progress (green, blue, purple), grey for idle; theme `charts.*` colours, so light, dark and high-contrast themes keep working. Only "possibly stuck" changes colour (purple to orange).

## Risks / Trade-offs

- [Developers used to purple meaning stuck] → the card label still says "possibly stuck"; the README explains the palette.
- [A worker forgets the WAITING line] → its card shows yellow finished as before; nothing breaks.
