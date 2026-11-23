## MODIFIED Requirements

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
