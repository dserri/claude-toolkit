# Design

## Context

The extension watches `.coord/requests/*.json` and opens worker tabs through `core.validateRequest` and `openTab`; it tracks the tabs it opened by session name. A worker's session ID is in `.coord/sessions/<session name>.id`, and its events in `~/.agent-status/sessions/<id>.jsonl`, which `status-core.js` turns into a status. See proposal.md for motivation.

## Goals / Non-Goals

**Goals:** close a done worker's tab without cutting off its last turn and without closing one that still has work.

**Non-Goals:** closing the coordinator or plain tabs; a timeout; changing how sessions are recorded or statuses computed; multi-window coordination (a close request is handled by the window that watches the project, like open requests).

## Decisions

- **Request shape.** `{ name }` or `{ name, action }` with action `open` or `close`, nothing else; the name must still match the file name. Backward compatible with existing coordinators. Close requests skip the "already open" and brief checks, which only make sense for opening.
- **Decision rule, pure in `core.js`.** `closeDecision({ events, requestedAt, now })` returns `close`, `wait` or `cancel`. It looks for the first turn boundary after the request: a Stop that ends as finished closes; a Stop that asks, waits for the slot or leaves background tasks cancels; a new UserPromptSubmit cancels. With no boundary yet, the current status from `status-core.sessionState` decides: no events (session ended or never recorded), idle or finished close; working, possibly stuck or waiting for permission wait (the turn is still running); a question, slot wait or background cancel. Scanning events rather than polling the status decides by the first turn end after the request. The status hook compacts the events file when a new turn starts, so if a finished turn and a new prompt both fall between two checks, the Stop is gone and the new prompt cancels the close: the tab stays open with a note, the safe side.
- **Unreadable status means wait.** Only a missing events file (`ENOENT`, the hook deletes it when the session ends) counts as no events; any other read failure leaves the decision at wait, so an I/O error can never close a tab mid-turn.
- **Deferral in `extension.js`.** Pending closes are kept per session name (`<project>-<name>`, so per project) with their tab and request time, checked every 2 seconds while any is pending and on each new request. A tab that has exited is dropped silently. `dispose()` ends the terminal and its Claude process; the existing close handler cleans the tab map.
- **Cancellation note.** A cancelled close writes `requests/<name>.rejected.md` with the reason, the same channel as rejected open requests, so the coordinator needs nothing new to read it.
- **Safety.** The session ID comes only from the board record and is validated by the existing UUID check before it becomes a path; request content never reaches a command line or a path beyond the validated worker name.

## Risks / Trade-offs

- [Status hook not installed, so no events] → treated as "session ended" and the tab closes at once; acceptable because the coordinator only asks after the worker reported done, but noted in the README.
- [The developer types in the tab right after the request] → the new turn cancels the close, which is the intended outcome.
- [Interval runs while a close is pending] → only while pending, cleared when the set empties.
- [A cancelled close is only a rejection note; nothing messages the coordinator] → it sees the note the next time it reads `requests/`, as for rejected open requests; until then `team.json` says done.
