# Tasks

Plan approved by the developer on 2026-11-23 (validation boundary as proposed; revisit if memory still runs low).

## 1. Agent prompts

- [x] 1.1 Worker prompt: developer as primary contact, messages to the coordinator limited to done, cross-area, scope change and test slot; test slot request, wait, release and the validation boundary; done only after the approved commit; description updated; `STATUS:` line unchanged; verify with pin tests in `tests/toolkit.test.mjs`
- [x] 1.2 Coordinator prompt: setup, alignment, test slot arbitration (`test-slot.md` format, queue, reclaim, developer priority) and closing; no relay except cross-area, point to the worker's tab; pull at start-up and new goal only; description updated; `STATUS:` line unchanged; verify with pin tests in `tests/toolkit.test.mjs` (board paths include `test-slot.md`, no pull on done)

## 2. Documentation

- [x] 2.1 README (coordinator description, board table row for `test-slot.md`) and INSTALL.md Part 2 describe the new model; `AGENTS.md` collab rule checked; verify wording against the prompts
