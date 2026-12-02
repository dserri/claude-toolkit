# Tasks

Implementation starts after the new-chat commit has landed on origin/main and this branch is rebased on it. Every validation run waits for the coordinator's test slot.

## 1. Black-box tests

- [x] 1.1 A fresh worker without the diff writes `tests/park-blackbox.test.mjs` from the specs and the public interfaces of `vscode/core.js` and `vscode/status-core.js` (request validation for `park`/`grant` including hostile names and extra fields, park decision by turn end, grant prompt is fixed and needs a recorded session, `parked` skipped at start-up, parked cards with queue place and replaced by a live session); verify they fail before implementation and pass after.

## 2. Requests and decisions (core.js)

- [x] 2.1 Accept `park` and `grant` in `validateRequest`; `park` skips the open checks like `close`; `grant` requires a closed tab, a brief and a recorded session id; verify with unit tests in `tests/vscode-core.test.mjs`, hostile names and extra fields included.
- [x] 2.2 Give `closeDecision` the status that may close (`finished` for close, `slot` for park) and verify every turn ending and the no-events case for both actions with unit tests.
- [x] 2.3 Add `grantWorkerArgs` with the fixed grant prompt and `parkedWorkers(teamJson, slotText)` (parked entries with session name and 1-based queue place, undefined on unreadable input); verify with unit tests.

## 3. Session view (status-core.js, sessions-view.js)

- [x] 3.1 Add the `parked` status look and `parkedCards(windows, sessions)` (cards from live window entries, dropped when a live session has the same name, never waiting); verify with unit tests in `tests/status-core.test.mjs`.
- [x] 3.2 Show parked cards in their project group with the pause icon and queue place; left click shows the parked message with "Resume now"; Resume now opens it here or writes `~/.agent-status/resume/<pid>.json` and raises the project's window; verify by the manual VS Code check in 5.2.

## 4. Extension glue and settings (extension.js, package.json)

- [x] 4.1 Handle park requests through the pending-close map with the action on each entry, honour `claudeToolkit.parkQueuedWorkers` (rejection note when off), cancel a pending park on open or grant, and open grant requests with `grantWorkerArgs`; verify with unit tests of the pure parts and the manual check.
- [x] 4.2 Watch `.coord/team.json` and `.coord/test-slot.md`, publish `parked` in the window file (keeping the previous list on unreadable input), receive resume requests after validating the worker name and its `parked` state; verify with the manual check.
- [x] 4.3 Declare `claudeToolkit.parkQueuedWorkers` (boolean, default true, machine scope) in `package.json` and verify `tests/toolkit.test.mjs` pins it.

## 5. Prompts, docs and integration

- [x] 5.1 Prepare the coordinator.md text (Board: `parked` state and the `park`/`grant` request shapes; Test slot: park instead of messaging the place, grant to parked workers, parked not gone, cancelled park) and worker.md text (wait only when nothing else is left; grant prompt check), have the developer apply it, update the README board, colour and settings text and INSTALL.md, and pin the request shapes, the `parked` state and the prompt lines in `tests/toolkit.test.mjs`; verify with `node --test`.
- [x] 5.2 Manual VS Code check with the developer: a queued worker parks after its WAITING turn, its card shows parked with its queue place, a restart does not reopen it, Resume now reopens it, the grant resumes it with the fixed prompt, and parking off leaves it open with a note.

## 6. Test-slot holder look (added by the developer)

- [x] 6.1 Publish the slot holder from `test-slot.md` in the window file (`core.slotHolder`) and show the holder's live card with the play icon and "holds the test slot" over slot wait, working and background only (`status-core.withSlotHolders`); verify with unit tests in `tests/vscode-core.test.mjs` and `tests/status-core.test.mjs` and the README colour table.

## Workflow follow-up

- SDD completion (`node --test`, review, Definition of Done), commit on top of new-chat's commit and push with the developer's approval, archive the change.
- Done message to the coordinator; align the heavy-slot line with the supervisor change when both have landed.

## Progress notes

- 3.2 and 4.1/4.2 are implemented; their VS Code behaviour is confirmed in 5.2.
- First `--check`: three black-box failures, all fixed: a numeric worker name in a window's parked entry was accepted (now string-only), `resumeRequestWorker` crashed on an undefined parked list, and a park of a session that never started a turn now closes like close does (spec and design updated).
- The black-box card shape gained `titled: true`, an interface field the controller's brief omitted.
- 5.2: the developer confirmed scenarios A–F in an Extension Development Host on 2026-12-02 (a hand-typed capitalised queue entry showed no place, as designed: worker names are lowercase).
- Review PASS with five low findings, all corrected in one batch: name rules kept once in status-core.js, `freshChatRequest` renamed `freshRequest`, coordinator skips the place message for a worker that already holds the slot, `native-ui` check scope includes status-core.js, a test string escape fixed.
