## MODIFIED Requirements

### Requirement: Status rules

The status SHALL be computed from the session's events: idle after SessionStart; working after UserPromptSubmit, PostToolUse or PostToolUseFailure; waiting for permission after PermissionRequest; waiting for an answer after PreToolUse of `AskUserQuestion`; the turn end status after Stop; possibly stuck when working without events for longer than a configurable threshold (default 15 minutes). Events of a turn that has already stopped, or of an earlier turn, SHALL NOT change the status.

#### Scenario: Out-of-order events

- **WHEN** a PostToolUse of a turn is recorded after that turn's Stop
- **THEN** the status stays as the Stop set it

#### Scenario: Permission answered

- **WHEN** the developer grants a pending permission and the tool runs
- **THEN** the status returns from waiting for permission to working

#### Scenario: Long tool run

- **WHEN** a session records no event for longer than the threshold while working
- **THEN** it shows as possibly stuck, with the last tool used ("after <tool>") and the time since its last event

### Requirement: Sessions view

The VS Code extension SHALL show a "Claude sessions" view and a status-bar count of sessions waiting for the developer. Each card SHALL show the session name, the status in its colour, the time in that status, the last line of the last message, the tool asking for permission while waiting for one, and, while working or possibly stuck, the last tool used, labelled "after <tool>" because only finished tool calls are recorded. Cards SHALL be grouped by project folder, each group showing how many of its sessions wait and the colour of its most urgent session; groups SHALL be sorted by their most urgent session, and cards inside a group with waiting sessions first, longest-waiting first.

#### Scenario: Developer is needed

- **WHEN** one session waits for permission and two are working
- **THEN** the waiting session is the first card of its group, coloured red, its group is first, and the status bar shows one waiting

#### Scenario: Several projects

- **WHEN** sessions run in `rehlko-portal` and `api`
- **THEN** the view shows one group per project, each holding only its own sessions

#### Scenario: Focus a tab

- **WHEN** the developer clicks a card whose session runs in a tab of this window opened by the extension
- **THEN** that tab is shown and focused; for other sessions the card says the session is in another window or was started by hand

#### Scenario: Tab closed

- **WHEN** the developer closes a tab the extension opened, so its session ends without SessionEnd
- **THEN** that session's card disappears from this window until the session records a new event

#### Scenario: Hide a card

- **WHEN** the developer hides a card
- **THEN** it disappears from this view until the session records a new event

## ADDED Requirements

### Requirement: Turn end status

After Stop the status SHALL be waiting for an answer when the last message's final line is `STATUS: QUESTION` or, without a status line, the message ends with a question mark; waiting for the test slot when that final line is `STATUS: WAITING`; and finished otherwise, unless background tasks still run.

#### Scenario: Question line

- **WHEN** a turn ends with the final line `STATUS: QUESTION`
- **THEN** the session is waiting for an answer

#### Scenario: No status line

- **WHEN** a turn ends without a status line and its message ends with a question mark
- **THEN** the session is waiting for an answer

#### Scenario: Done line

- **WHEN** a turn ends with `STATUS: DONE` and no background task runs
- **THEN** the session is finished

### Requirement: Status colours

Each status SHALL have its own colour: red waiting for permission or for an answer, orange possibly stuck, yellow finished, green working, blue working in background, purple waiting for the test slot, grey idle. Warm colours mark sessions that need the developer and cool colours sessions that progress on their own.

#### Scenario: Stuck session

- **WHEN** a working session passes the stuck threshold
- **THEN** its card is orange

#### Scenario: Queued worker

- **WHEN** a session is waiting for the test slot
- **THEN** its card is purple

### Requirement: Test slot wait

A session waiting for the test slot SHALL be sorted with working sessions. It SHALL NOT count as waiting for the developer, SHALL NOT become possibly stuck, and SHALL take precedence over background tasks of the same turn. The hook SHALL record the status line with the Stop event and leave the rule to the view.

#### Scenario: Worker queued for the slot

- **WHEN** a worker ends its turn with `STATUS: WAITING` while a background task runs
- **THEN** its card shows "waiting for the test slot", and the status-bar waiting count does not include it

#### Scenario: Grant arrives

- **WHEN** the coordinator's grant starts a new turn in that worker
- **THEN** the card shows working again
