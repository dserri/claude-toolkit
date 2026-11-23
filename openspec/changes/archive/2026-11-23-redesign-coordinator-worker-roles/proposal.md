# Proposal

## Why

Every worker question, decision and progress report goes through the coordinator, which relays it to the developer and back: the developer waits on two sessions for one answer and the coordinator's context fills with traffic it adds nothing to. Meanwhile parallel workers run SDD validation at the same time, exhaust memory and stall each other, and nothing coordinates them.

## What Changes

- **BREAKING (agent behaviour)**: the developer is each worker's primary contact. Questions, decisions, progress and blocks the developer can answer stay in the worker's own tab (`STATUS: QUESTION`). A worker messages `<prefix>-coordinator` only when done (one line), for a cross-area need, for a scope change that affects other workers or the plan, and for the test slot.
- The coordinator sets up workers (brief, ownership split, tab request), keeps the project aligned (overlapping files, sequencing, shared interfaces, conflicts between parallel workers), arbitrates the test slot and closes done workers. It no longer relays questions except cross-area ones, points the developer to a worker's tab when asked about its task, and reads `status.md` on demand.
- The coordinator's collab pull runs at start-up and when the developer gives a new goal; the pull when a worker reports done is dropped. Workers keep owning their collab item.
- New test slot: a worker asks the coordinator before any validation run (test suite, build, SDD `--check` or completion) and waits for the grant, then releases it when the run ends. The coordinator grants one at a time, queues first-come first-served, records holder and queue in `.coord/test-slot.md`, reclaims a slot whose holder has ended or is neither validating nor waiting for it, and asks the developer only to order a queue when that order matters to them.
- A worker sets `State: done` only after its task is complete and its commit has been made with the developer's approval.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `project-coordinator`: coordinator and worker roles, worker reporting, the board (test slot record), the coordinator's pull boundaries, the done/return rules; new test-slot requirement.

## Impact

`plugins/toolkit/agents/coordinator.md`, `plugins/toolkit/agents/worker.md`, `tests/toolkit.test.mjs`, `README.md`, `INSTALL.md`. No change to the extension, hooks, status scripts or SDD; the extension ignores `test-slot.md`. Closing done workers automatically is a later change.
