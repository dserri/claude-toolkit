## MODIFIED Requirements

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

## ADDED Requirements

### Requirement: Coordinator owns the team pull

The coordinator SHALL run the collab pull at each task boundary (a new goal from the developer, a worker reporting done) and relay its recap. It SHALL name the collab item covering a task, if any, in that worker's brief, and SHALL write nothing to the collab store itself.

#### Scenario: Goal comes from a collab item

- **WHEN** the developer asks for work that a collab item covers
- **THEN** the coordinator pulls, relays the recap and writes the item's id in the worker's brief

#### Scenario: Worker reports done

- **WHEN** a worker reports its task done
- **THEN** the coordinator pulls again and relays the recap before reporting to the developer

### Requirement: Worker owns its collab item

A worker SHALL skip the first-turn collab pull and recap, which the coordinator owns. In a project with a team mailbox it SHALL keep its task's collab item current under the collab skill's approved-work rules, using the item its brief names: claimed before editing, blocked when stopping, fixed or done with the commit.

#### Scenario: Worker starts

- **WHEN** a worker session starts
- **THEN** it does not run the collab pull or relay a recap

#### Scenario: Brief names a collab item

- **WHEN** a worker's brief names a collab item in a project with a team mailbox
- **THEN** the worker claims it before editing, passes it to SDD completion and closes it with the commit

### Requirement: Handoff brief and return

Each brief SHALL state the objective and acceptance, starting commit, owned paths and allowed actions, context to use or avoid, work already done, expected output and when to stop and ask. The worker's status and done report SHALL state the observed result, checks run and where their evidence is, findings, and unfinished work.

#### Scenario: Coordinator writes a brief

- **WHEN** the coordinator creates a worker
- **THEN** the brief contains each assignment field, with the collab item when one covers the task

#### Scenario: Worker stops or finishes

- **WHEN** a worker finishes or stops
- **THEN** its status and message name the result, the checks and their evidence, findings and any unfinished work
