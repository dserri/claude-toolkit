## MODIFIED Requirements

### Requirement: Worker requests

The extension SHALL open a worker when the coordinator writes an open request on the board (`{ "name": "<name>" }`, optionally with `"action": "open"`), and SHALL reject a request whose worker name is invalid, already open or has no brief, or whose content has any other shape, leaving a rejection note for the coordinator.

#### Scenario: Valid request

- **WHEN** the coordinator writes a request for worker `tester` with a brief
- **THEN** a tab named `tester` opens with a new worker session named `<project>-tester` that starts by reading its brief

#### Scenario: Request for a worker that already had a session

- **WHEN** the coordinator requests a worker whose session is recorded on the board, after appending a section to its brief
- **THEN** the tab resumes that session, with its earlier conversation, and tells it to read the newest section of its brief; no second session with that name is created

#### Scenario: Request still being written

- **WHEN** VS Code reports a request file whose content is not yet complete JSON
- **THEN** the extension leaves it in place and handles it when the write completes; at start-up, an unreadable leftover request is rejected

#### Scenario: Hostile request

- **WHEN** a request carries a name with path separators, quotes, spaces or shell metacharacters, or a brief path outside `.coord/`
- **THEN** no terminal opens and the request is answered with a rejection note

#### Scenario: Unknown action

- **WHEN** a request carries an action other than `open` or `close`, or any other field
- **THEN** nothing opens or closes and the request is answered with a rejection note

## ADDED Requirements

### Requirement: Close requests

On `{ "name": "<name>", "action": "close" }` the extension SHALL close that worker's tab, ending its Claude process, once the worker's current turn has ended as finished, or at once when its session has ended or is idle. If that turn ends any other way or a new turn starts, it SHALL cancel the close and leave a rejection note. A close for a tab that is not open SHALL do nothing.

#### Scenario: Worker already finished

- **WHEN** a close request arrives for a worker whose last turn ended as finished
- **THEN** its tab closes and its session stays resumable by a later open request

#### Scenario: Last turn still running

- **WHEN** a close request arrives while the worker's turn is still running and that turn then ends as finished
- **THEN** the tab closes only after the turn has ended

#### Scenario: Worker still active

- **WHEN** after a close request the worker's turn ends with a question, waiting for the test slot or with background tasks, or the developer starts a new turn
- **THEN** the tab stays open and a rejection note says the worker is still active

#### Scenario: Tab not open

- **WHEN** a close request names a worker whose tab is not open in this window
- **THEN** nothing happens and no rejection note is written

#### Scenario: Reopened before closing

- **WHEN** an open request for a worker arrives while its close is pending
- **THEN** the pending close is cancelled and the tab stays open
