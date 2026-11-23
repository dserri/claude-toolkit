## MODIFIED Requirements

### Requirement: Coordinator role

The plugin SHALL provide a `coordinator` agent that sets up workers (brief, ownership split, tab request), keeps the project aligned across workers (overlapping files, sequencing, shared interfaces, conflicts), arbitrates the test slot and closes done workers. It SHALL NOT edit project files outside `.coord/` and SHALL NOT relay a worker's questions to the developer except cross-area ones.

#### Scenario: Developer gives a goal

- **WHEN** the developer tells the coordinator what is needed
- **THEN** the coordinator decides the workers needed, writes each brief and a worker request on the board without waiting for approval, and tells the developer which workers it created and why

#### Scenario: Coordinator stays out of the code

- **WHEN** a goal requires a code change
- **THEN** the coordinator assigns it to a worker instead of editing project files itself

#### Scenario: Developer asks about a worker's task

- **WHEN** the developer asks the coordinator about a task a worker owns
- **THEN** the coordinator reads that worker's `status.md` and points the developer to the worker's tab instead of relaying questions or answers

#### Scenario: Worker needs another area

- **WHEN** a worker asks for files, decisions or information owned by another worker or outside its brief
- **THEN** the coordinator answers from its own reading or the owning worker, or asks the developer when the decision spans areas, and sends the answer to the worker

### Requirement: Worker role

The plugin SHALL provide a `worker` agent that reads its brief, does the task with the project's normal workflow (SDD included) and records its status on the board. The developer SHALL be its primary contact in its own tab. It SHALL message the coordinator only when done, for a cross-area need, for a scope change that affects other workers or the plan, and for the test slot.

#### Scenario: Done worker gets new work

- **WHEN** the coordinator gives new work to a worker marked done
- **THEN** it appends a dated section to that worker's brief, sets it active and requests it, so the worker's existing session continues instead of a new one starting

#### Scenario: Worker finishes

- **WHEN** a worker's task is complete and its commit has been made with the developer's approval
- **THEN** it sets its status to done and sends the coordinator one line with the state, the commit and the collab item

#### Scenario: Worker needs the developer

- **WHEN** a worker needs a question, decision or unblock the developer can give
- **THEN** it asks in its own tab, ending the turn with `STATUS: QUESTION`, and sends the coordinator nothing

#### Scenario: Developer talks to a worker directly

- **WHEN** the developer types in a worker's tab
- **THEN** the worker follows the developer, and tells the coordinator only when the developer changed its scope in a way that affects other workers or the plan

### Requirement: Project board

Shared state SHALL live in `<project>/.coord/`: the team list with each worker's name, role and state, one folder per worker with its brief and status, the test slot record and the coordinator's log. `.coord/` SHALL be excluded from Git through `.git/info/exclude`, never `.gitignore`.

#### Scenario: Board survives restarts

- **WHEN** VS Code is closed and the project is opened the next day
- **THEN** the team list, briefs, statuses, test slot record and log are as they were left

#### Scenario: Board stays out of Git

- **WHEN** a project is enabled
- **THEN** `git status` shows no `.coord/` file and no tracked file is modified

### Requirement: Coordinator owns the team pull

The coordinator SHALL run the collab pull at start-up and when the developer gives a new goal, and relay its recap. It SHALL name the collab item covering a task, if any, in that worker's brief, and SHALL write nothing to the collab store itself.

#### Scenario: Goal comes from a collab item

- **WHEN** the developer asks for work that a collab item covers
- **THEN** the coordinator pulls, relays the recap and writes the item's id in the worker's brief

#### Scenario: Worker reports done

- **WHEN** a worker reports its task done
- **THEN** the coordinator closes it on the board and tells the developer without running the pull

### Requirement: Handoff brief and return

Each brief SHALL state the objective and acceptance, starting commit, owned paths and allowed actions, context to use or avoid, work already done, expected output and when to stop and ask. The worker's status SHALL state the observed result, checks run and where their evidence is, findings, and unfinished work; its done message SHALL name the state, the commit and the collab item.

#### Scenario: Coordinator writes a brief

- **WHEN** the coordinator creates a worker
- **THEN** the brief contains each assignment field, with the collab item when one covers the task

#### Scenario: Worker stops or finishes

- **WHEN** a worker finishes or stops
- **THEN** its status names the result, the checks and their evidence, findings and any unfinished work

## ADDED Requirements

### Requirement: Worker holds the test slot to validate

A worker SHALL ask the coordinator for the test slot by message and wait for the grant before any validation run: a test suite, a build, or SDD `--check` or completion. It SHALL release the slot by message as soon as that run ends, and ask again for any later run. Reading files or output, Git and OpenSpec commands, SDD snapshot, template and confirm, and linting or formatting a single file need no slot.

#### Scenario: Worker is ready to validate

- **WHEN** a worker reaches a validation run without the slot
- **THEN** it messages the coordinator for the slot, records the wait in its status and runs nothing until the grant arrives

#### Scenario: Validation ends

- **WHEN** a worker's validation run passes, fails or is abandoned
- **THEN** it messages the coordinator to release the slot before doing anything else

### Requirement: Coordinator arbitrates the test slot

The coordinator SHALL grant the test slot to one worker at a time, queue other requests first come first served, grant the next on release and record holder, grant time and queue in `.coord/test-slot.md`. It SHALL decide on its own, asking the developer only to order a queue when that order matters to them, and SHALL follow priorities the developer states.

#### Scenario: Slot is free

- **WHEN** a worker asks for the slot and no one holds it
- **THEN** the coordinator records the worker as holder and messages it the grant

#### Scenario: Slot is held

- **WHEN** a worker asks while another holds the slot
- **THEN** the coordinator appends it to the queue and grants it in order after releases

#### Scenario: Holder is gone

- **WHEN** the holder's session has ended, or its status says neither that it is validating nor that it is waiting for the slot
- **THEN** the coordinator reclaims the slot and grants it to the next in queue
