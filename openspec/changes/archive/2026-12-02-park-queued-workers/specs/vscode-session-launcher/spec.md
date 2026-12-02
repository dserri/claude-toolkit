## ADDED Requirements

### Requirement: Park requests

On `{ "name": "<name>", "action": "park" }` the extension SHALL close that worker's tab, ending its Claude process, once its current turn has ended waiting for the test slot, or at once when its session has ended or has not started a turn. If that turn ends any other way or a new turn starts, it SHALL cancel the park and leave a rejection note. A park for a tab that is not open SHALL do nothing.

#### Scenario: Worker already waiting for the slot

- **WHEN** a park request arrives for a worker whose last turn ended with `STATUS: WAITING`
- **THEN** its tab closes and its session stays resumable

#### Scenario: Turn still running

- **WHEN** a park request arrives while the worker's turn is running and that turn then ends with `STATUS: WAITING`
- **THEN** the tab closes only after the turn has ended

#### Scenario: Worker needs the developer or has other work

- **WHEN** after a park request the worker's turn ends with a question, as finished or with background tasks, or the developer starts a new turn
- **THEN** the tab stays open and a rejection note says the worker is not only waiting for the test slot

#### Scenario: Reopened before parking

- **WHEN** an open or grant request for a worker arrives while its park is pending
- **THEN** the pending park is cancelled

### Requirement: Parking switch

A machine-scoped setting `claudeToolkit.parkQueuedWorkers`, on by default, SHALL control parking. When it is off, the extension SHALL reject every park request with a note saying parking is switched off and leave the tab open.

#### Scenario: Parking switched off

- **WHEN** the setting is off and the coordinator writes a park request
- **THEN** no tab closes and `requests/<name>.rejected.md` says parking is off

### Requirement: Grant requests

On `{ "name": "<name>", "action": "grant" }` the extension SHALL resume the worker's recorded session in its tab with a fixed prompt saying that the coordinator granted it the test slot while it was parked, that it checks `.coord/test-slot.md` names it as holder and continues the validation it was waiting for. It SHALL reject a grant whose worker tab is already open, that has no brief or no recorded session.

#### Scenario: Parked worker granted

- **WHEN** the coordinator writes a grant request for a parked worker with a recorded session
- **THEN** a tab named after the worker resumes that session with the fixed grant prompt, never with text taken from the request

#### Scenario: Worker already running

- **WHEN** a grant request names a worker whose tab is open
- **THEN** nothing opens and a rejection note says to send the grant by message

#### Scenario: No recorded session

- **WHEN** a grant request names a worker without a recorded session
- **THEN** nothing opens and a rejection note says so

### Requirement: Parked workers stay closed at start-up

When VS Code opens an enabled project, the extension SHALL NOT reopen workers the team list marks `parked`; only `active` workers reopen.

#### Scenario: Restart while a worker is parked

- **WHEN** VS Code restarts while one worker is `active` and another `parked`
- **THEN** only the active worker's tab reopens, and the parked one stays closed until its grant or an early resume

### Requirement: Early resume of a parked worker

The extension SHALL offer to resume a parked worker early from its card in the session view. Resuming early SHALL reopen the worker's recorded session in its tab with no prompt, in the window that holds its project, and SHALL NOT change the board.

#### Scenario: Developer resumes a parked worker

- **WHEN** the developer chooses "Resume now" on a parked worker of the project open in this window
- **THEN** its tab resumes its recorded session with no prompt, and it stays `parked` and queued on the board

#### Scenario: Project in another window

- **WHEN** the developer chooses "Resume now" on a parked worker whose project is open in another window
- **THEN** that window comes to the front and resumes the worker there
