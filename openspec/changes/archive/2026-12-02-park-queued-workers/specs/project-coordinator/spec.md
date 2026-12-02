## ADDED Requirements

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
