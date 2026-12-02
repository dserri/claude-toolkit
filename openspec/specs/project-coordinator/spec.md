# project-coordinator Specification

## Purpose
Lets the developer run a project through one coordinator Claude session that creates, briefs and follows worker sessions, keeping shared state on a file board in the project.

## Requirements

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

### Requirement: Session names

Session names SHALL be `<project>-coordinator` and `<project>-<worker>`, where `<project>` is the project folder name in lowercase with other characters as hyphens and `<worker>` is lowercase letters, digits and hyphens, at most 40 characters, so they are unique on the machine as long as enabled projects have different folder names. Tabs show the short name.

#### Scenario: Two projects open at once

- **WHEN** two enabled projects each have a coordinator and a worker named `tester`
- **THEN** their sessions are reachable separately by SendMessage

### Requirement: Worker session record

When a worker, coordinator or supervisor session starts or is resumed in a folder that has `.coord/`, the plugin SHALL record its session ID in `.coord/sessions/<session name>.id`, replacing any earlier record for that name. Session names that do not match the session name pattern SHALL be ignored.

#### Scenario: Worker starts or resumes

- **WHEN** a session running as the worker agent with session name `<project>-tester` starts or is resumed in an enabled project
- **THEN** `.coord/sessions/<project>-tester.id` holds that session's ID

#### Scenario: Coordinator starts

- **WHEN** the coordinator session `<project>-coordinator` starts in an enabled project
- **THEN** `.coord/sessions/<project>-coordinator.id` holds that session's ID, and the team recap is still added

#### Scenario: Supervisor starts

- **WHEN** the supervisor session `<root>-supervisor` starts in a root that has `.coord/`
- **THEN** `<root>/.coord/sessions/<root>-supervisor.id` holds that session's ID and no team recap is added

#### Scenario: Unsafe or unrelated sessions

- **WHEN** the session is not a worker, coordinator or supervisor, the folder has no `.coord/`, or the session name contains characters outside lowercase letters, digits and hyphens
- **THEN** no record is written

### Requirement: Startup team recap

When a coordinator session starts (not when one is resumed), the plugin SHALL run the collab skill's team-mailbox pull for the project and add its recap to the coordinator's context; for other sessions it SHALL do nothing. A failed pull SHALL be reported in one line without stopping the session.

#### Scenario: Project with a team mailbox

- **WHEN** the coordinator starts in a project whose collab pull returns a recap
- **THEN** the recap is in the coordinator's context and the coordinator reports it first, without running the pull again

#### Scenario: Worker or plain session

- **WHEN** a worker or a session without the coordinator agent starts
- **THEN** the hook runs no pull and adds nothing

#### Scenario: SDD missing or failing

- **WHEN** the collab skill script is absent or the pull fails
- **THEN** the coordinator's context says the pull failed and why, in one line, and the session continues

### Requirement: Turn status line

The coordinator and worker agents SHALL end every turn with a final line `STATUS: QUESTION` when they need the developer's answer, and `STATUS: DONE` otherwise. A worker that ends its turn to wait for the test slot SHALL use `STATUS: WAITING` instead.

#### Scenario: Agent asks the developer

- **WHEN** a coordinator or worker ends its turn with a question for the developer
- **THEN** its last line is `STATUS: QUESTION`

#### Scenario: Agent finishes a turn

- **WHEN** a coordinator or worker ends its turn without needing the developer
- **THEN** its last line is `STATUS: DONE`

#### Scenario: Worker waits for the test slot

- **WHEN** a worker has asked for the test slot and ends its turn until the grant arrives
- **THEN** its last line is `STATUS: WAITING`

### Requirement: Coordinator owns the team pull

The coordinator SHALL run the collab pull at start-up and when the developer gives a new goal, and relay its recap. It SHALL name the collab item covering a task, if any, in that worker's brief, and SHALL write nothing to the collab store itself.

#### Scenario: Goal comes from a collab item

- **WHEN** the developer asks for work that a collab item covers
- **THEN** the coordinator pulls, relays the recap and writes the item's id in the worker's brief

#### Scenario: Worker reports done

- **WHEN** a worker reports its task done
- **THEN** the coordinator closes it on the board and tells the developer without running the pull

### Requirement: Worker owns its collab item

A worker SHALL skip the first-turn collab pull and recap, which the coordinator owns. In a project with a team mailbox it SHALL keep its task's collab item current under the collab skill's approved-work rules, using the item its brief names: claimed before editing, blocked when stopping, fixed or done with the commit.

#### Scenario: Worker starts

- **WHEN** a worker session starts
- **THEN** it does not run the collab pull or relay a recap

#### Scenario: Brief names a collab item

- **WHEN** a worker's brief names a collab item in a project with a team mailbox
- **THEN** the worker claims it before editing, passes it to SDD completion and closes it with the commit

### Requirement: Handoff brief and return

Each brief SHALL state the objective and acceptance, starting commit, owned paths and allowed actions, context to use or avoid, work already done, expected output and when to stop and ask. The worker's status SHALL state the observed result, checks run and where their evidence is, findings, and unfinished work; its done message SHALL name the state, the commit and the collab item.

#### Scenario: Coordinator writes a brief

- **WHEN** the coordinator creates a worker
- **THEN** the brief contains each assignment field, with the collab item when one covers the task

#### Scenario: Worker stops or finishes

- **WHEN** a worker finishes or stops
- **THEN** its status names the result, the checks and their evidence, findings and any unfinished work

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

### Requirement: Coordinator closes done workers

When a worker reports done, the coordinator SHALL check its status, set it `done` in the team list, log it and write a close request for it without asking the developer. When a rejection note says the worker is still active, the coordinator SHALL set it back to `active` and leave its tab to the developer.

#### Scenario: Worker reports done

- **WHEN** a worker sends its done message after its approved commit
- **THEN** the coordinator marks it done and writes `{ "name": "<name>", "action": "close" }` in `requests/<name>.json`

#### Scenario: Close cancelled

- **WHEN** a close request is answered with a note that the worker is still active
- **THEN** the coordinator sets the worker back to `active` and tells the developer in one line

### Requirement: Parked team state

The team list SHALL allow the states `active`, `parked` and `done`. `parked` SHALL mean the worker is queued for the test slot and its tab is closed or about to close; the coordinator SHALL remain the only writer of the team list.

#### Scenario: Worker parked

- **WHEN** the coordinator parks a queued worker
- **THEN** its team entry has state `parked` until the grant, a cancelled park or the developer's early resume settles it

### Requirement: Coordinator parks queued workers

When a worker asks for the test slot while another holds it, the coordinator SHALL append it to the queue, set it `parked` and write a park request instead of messaging its place. When a rejection note cancels the park, the coordinator SHALL set it back to `active` and message it its place in the queue.

#### Scenario: Slot held

- **WHEN** a worker asks for the slot while another worker holds it
- **THEN** the coordinator queues it, sets it `parked` and writes `{ "name": "<name>", "action": "park" }` in `requests/<name>.json`

#### Scenario: Park cancelled or switched off

- **WHEN** a park request is answered with a rejection note
- **THEN** the coordinator sets the worker back to `active` and messages it its place in the queue

### Requirement: Coordinator resumes parked workers on the grant

When the slot passes to a `parked` worker, the coordinator SHALL record it as holder, set it `active` and, if its session is not running, write a grant request; if its session is running (resumed early), it SHALL message the grant. A parked worker SHALL NOT count as gone while it waits in the queue, and a resumed holder SHALL have a minute to appear before the coordinator treats it as gone.

#### Scenario: Grant to a parked worker

- **WHEN** the holder releases the slot and the next in queue is parked with no running session
- **THEN** the coordinator records it as holder, sets it `active` and writes `{ "name": "<name>", "action": "grant" }`

#### Scenario: Parked worker resumed early

- **WHEN** the slot passes to a parked worker the developer has already resumed
- **THEN** the coordinator sets it `active` and messages it the grant

#### Scenario: Grant request rejected

- **WHEN** a grant request is answered with a rejection note
- **THEN** the coordinator messages the grant if the worker is running, and otherwise tells the developer in one line

### Requirement: Worker is ready to be parked

A worker SHALL end a turn with `STATUS: WAITING` only when waiting for the test slot is all that is left: no question for the developer, no unfinished edits or commands it is about to run, and its status recording the wait. Resumed with the grant prompt, it SHALL check that `.coord/test-slot.md` names it as holder before validating.

#### Scenario: Worker waits for the slot

- **WHEN** a worker has asked for the slot and ends its turn
- **THEN** its status records the wait and nothing else remains to do before the grant

#### Scenario: Worker resumed with the grant

- **WHEN** a parked worker's session is resumed with the grant prompt
- **THEN** it checks that `.coord/test-slot.md` names it as holder, sets `Next:` to validating and runs its validation
