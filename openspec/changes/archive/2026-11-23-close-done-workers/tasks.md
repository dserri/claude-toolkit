# Tasks

Plan agreed with the developer on 2026-11-23: close only when the worker's turn ends as finished; any other turn end or a new turn cancels with a note; no timeout.

## 1. Request rules (pure)

- [x] 1.1 `vscode/core.js`: `validateRequest` accepts `{ name }` and `{ name, action: "open" | "close" }`, returns the action, and skips the open-only checks for close; verify with `tests/vscode-core.test.mjs` and `tests/coordinator-blackbox.test.mjs` (shapes, unknown action, extra field, close for an unopened tab)
- [x] 1.2 `vscode/core.js`: `closeDecision({ events, requestedAt, now })` returning close, wait or cancel per design.md; verify with unit tests over event sequences (already finished, finished after request, question, slot wait, background, new prompt, no events, permission pending)

## 2. Extension

- [x] 2.1 `vscode/extension.js`: handle close requests (tab lookup, no-op when not open, pending map per session name, 2-second check while pending, dispose on close, rejection note on cancel, open request cancels pending close); verify by `node --test` (pure parts) and the manual check after a VS Code reload

## 3. Coordinator and docs

- [x] 3.1 `plugins/toolkit/agents/coordinator.md` (developer applies the draft): request shapes on the board, close request when a worker is done, rejection note handling; verify with pin tests in `tests/toolkit.test.mjs`
- [x] 3.2 README board table and coordinator text for close requests; verify against `core.js` and the prompt
