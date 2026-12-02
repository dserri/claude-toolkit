## ADDED Requirements

### Requirement: Parked workers in the sessions view

The sessions view SHALL list every worker marked `parked` in the team list of a project open in any VS Code window, under that project's group, with a distinct parked icon, the label "parked for the test slot" and its place in the test-slot queue, although its process has ended. A parked card SHALL disappear once a live session with the same session name is listed, and SHALL never count as waiting for the developer.

#### Scenario: Worker parked

- **WHEN** a worker is `parked` and second in the queue in `.coord/test-slot.md`
- **THEN** its card shows under its project as parked, 2nd in queue, with no live session behind it

#### Scenario: Parked worker resumed

- **WHEN** a parked worker's session starts again, by the grant or by an early resume
- **THEN** its parked card is replaced by its live session card

#### Scenario: Parked but not queued

- **WHEN** a worker is `parked` but not listed in the queue
- **THEN** its card shows as parked without a queue place

### Requirement: Test-slot holder in the sessions view

The sessions view SHALL show the live session of the worker named as holder in the `.coord/test-slot.md` of a project open in any VS Code window with a play icon and the label "holds the test slot" instead of waiting for the test slot, working or working in background. A question, a permission request, possibly stuck or finished SHALL keep their own status. The holder SHALL never count as waiting for the developer.

#### Scenario: Worker granted the slot

- **WHEN** the coordinator records a worker as holder and the worker's card shows waiting for the test slot or working
- **THEN** its card shows the play icon and "holds the test slot", in purple

#### Scenario: Holder needs the developer

- **WHEN** the holder asks the developer a question
- **THEN** its card shows waiting for your answer in red, as for any session

### Requirement: Left click on a parked worker

Clicking a parked card SHALL show that the worker is parked and its queue place, with a "Resume now" choice that resumes it early.

#### Scenario: Developer clicks a parked card

- **WHEN** the developer clicks a parked worker's card
- **THEN** a message says it is parked, its queue place and that it resumes on the grant, offering "Resume now"
