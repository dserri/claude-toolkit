# Design

## Context

The board is plain files that only the agents read, except `team.json`, `requests/` and `sessions/`, which the extension reads (`vscode/core.js`). See proposal.md for motivation.

## Goals / Non-Goals

**Goals:** a worker-to-developer conversation in the worker's tab; a coordinator limited to setup, alignment, test slot and closing; one validation run at a time across the project.

**Non-Goals:** extension changes (automatic close is Part 2); enforcing the slot technically (it is a prompt protocol); changing SDD or the collab skill.

## Decisions

- **Slot record `.coord/test-slot.md`, coordinator-only writer.** Three lines: `Holder: <name> | none`, `Since: <ISO time> | -`, `Queue: <name>, <name> | none`. A single writer avoids races; workers learn the grant by message, not by reading the file. Markdown over JSON because nothing parses it and it matches `status.md`. Alternative rejected: a lock file each worker creates, which needs atomic creation and stale-lock handling in every prompt.
- **Boundary of "validation".** Covered: any command that runs a test suite or a build, and SDD `complete-change.mjs --check` or completion (they run the checks and the review). Not covered: reading files or output, Git commands, OpenSpec CLI, SDD `--snapshot`, `--template` and `--confirm`, and linting or formatting a single file. The boundary follows memory cost: suites, builds and the reviewer are heavy, the rest is a single short process.
- **Holding across one run.** The slot covers one validation run, including SDD completion's after-review checks; the worker releases it when the run ends (passed, failed, abandoned) and asks again for a correction round, so others are not starved by a fix loop.
- **Waiting.** The worker sends the request, records in `status.md` that it waits for the slot, and ends its turn; the grant arrives as a message. While holding, `Next:` says it is validating, which is what the coordinator checks before reclaiming.
- **Reclaim.** When a request arrives or the developer asks while the slot is held, the coordinator checks the holder with ListAgents and its `status.md`; a missing session, or a status that says neither validating nor waiting for the slot, frees the slot (a just-granted holder still shows the wait) and the next in queue gets it. No timer: the coordinator only acts on turns.
- **Cross-area questions.** The coordinator answers from its reading or the owning worker, and asks the developer only when the decision spans areas; same-area questions never reach it.
- **Done means committed.** `State: done` after the approved commit, so Part 2 can close done workers without losing uncommitted work.

## Risks / Trade-offs

- [A worker forgets to release] → the coordinator reclaims when the status no longer says validating or the session ended.
- [Coordinator busy in a long turn delays a grant] → its turns are short by design now that it relays nothing; the worker waits idle rather than validating unsafely.
- [Developer asks the coordinator about a worker's task] → it points to the tab and may summarize `status.md`, without relaying.
