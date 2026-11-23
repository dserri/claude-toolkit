## ADDED Requirements

### Requirement: Coordinator closes done workers

When a worker reports done, the coordinator SHALL check its status, set it `done` in the team list, log it and write a close request for it without asking the developer. When a rejection note says the worker is still active, the coordinator SHALL set it back to `active` and leave its tab to the developer.

#### Scenario: Worker reports done

- **WHEN** a worker sends its done message after its approved commit
- **THEN** the coordinator marks it done and writes `{ "name": "<name>", "action": "close" }` in `requests/<name>.json`

#### Scenario: Close cancelled

- **WHEN** a close request is answered with a note that the worker is still active
- **THEN** the coordinator sets the worker back to `active` and tells the developer in one line
