# project-supervisor Specification

## Purpose

Lets the developer run work that spans several projects through one supervisor session, which briefs and follows each project's coordinator, keeps the projects aligned and shares one heavy test slot across them.

## Requirements

### Requirement: Supervisor role

The plugin SHALL provide a `supervisor` agent rooted at a folder holding several projects. It SHALL find candidate git repositories at depth 1 or 2 and agree the impacted projects with the developer. For a cross-project goal it SHALL agree each project's `tests` and `open`, then write its brief and an open request; for an issue in one repository it SHALL confirm the repository, then write a handoff note and a handoff request. It SHALL talk only to coordinators, never to workers.

#### Scenario: Developer gives a cross-project goal

- **WHEN** the developer tells the supervisor a goal
- **THEN** it lists candidate projects, agrees the impacted ones with their `tests` and `open` values, and only then writes `projects.json`, each brief and each open request

#### Scenario: Developer describes an issue in one repository

- **WHEN** the developer describes an issue that belongs to one repository and confirms the repository the supervisor proposes
- **THEN** the supervisor writes its `projects.json` entry, `handoffs/<name>.md` and a handoff request, and opens no coordinator unless the developer asks for one

#### Scenario: Worker needs another project

- **WHEN** a worker needs something from another project
- **THEN** the request goes worker → its coordinator → supervisor → the other coordinator, and the supervisor never messages a worker

### Requirement: Supervisor board

Supervisor state SHALL live in `<root>/.coord/`: `projects.json` (`[{ name, path, role, state, tests, open }]`, `path` relative to the root), `projects/<name>/brief.md`, `handoffs/<name>.md`, `requests/<name>.json`, `sessions/`, `test-slot.md` and `log.md`. When the root is a git repository, `.coord/` SHALL be excluded through `.git/info/exclude`.

#### Scenario: Board shape

- **WHEN** the supervisor adds a project
- **THEN** its entry carries a unique lowercase name, a relative path, a one-line role, `state` `active` or `done`, `tests` and `open`

### Requirement: Supervisor hard block

The supervisor SHALL NOT run commands or change anything outside `<root>/.coord/`. Its launch SHALL disallow Bash, PowerShell, NotebookEdit, Agent, Workflow and every MCP tool; its agent SHALL allow only Read, Grep, Glob, Write, Edit, ListAgents, SendMessage and ToolSearch; a plugin PreToolUse hook SHALL deny its Write and Edit outside `<root>/.coord/`. Reading stays open. Other sessions SHALL be unaffected.

#### Scenario: Write outside the board

- **WHEN** the supervisor tries to write a file in a project or at `<root>/x`, directly or through `..` or a link
- **THEN** the hook denies the call and nothing is written

#### Scenario: Write on the board

- **WHEN** the supervisor writes `<root>/.coord/log.md`
- **THEN** the write is allowed

#### Scenario: Command

- **WHEN** the supervisor tries to run Bash or PowerShell
- **THEN** the tool is unavailable

#### Scenario: Other sessions

- **WHEN** a coordinator, worker or plain session writes any file
- **THEN** the hook adds no decision

### Requirement: Supervised coordinator

When `<project>/.coord/supervisor.json` exists, the coordinator SHALL treat the brief it names as its goal, report done and cross-project needs to the supervisor session it names, and keep the developer's direct instructions first. Without that file the coordinator SHALL behave as without a supervisor.

#### Scenario: Coordinator starts under a supervisor

- **WHEN** a coordinator starts in a project the supervisor opened
- **THEN** it reads the brief named in `supervisor.json`, plans its workers from it and tells the developer what it created

#### Scenario: Project work done

- **WHEN** all of a supervised project's workers are done
- **THEN** the coordinator sends the supervisor one done line naming the commits

### Requirement: Heavy test slot

The supervisor SHALL hold one machine-wide heavy slot in `<root>/.coord/test-slot.md` (`Holder`, `Since`, `Queue`), granted to one heavy project's coordinator at a time, first come first served. A heavy project's coordinator SHALL obtain it before granting its own slot and release it when its own slot falls free. Light projects SHALL arbitrate locally only. Workers SHALL still ask only their coordinator.

#### Scenario: Two heavy projects

- **WHEN** coordinators of two heavy projects ask for the heavy slot
- **THEN** the supervisor grants one, queues the other and grants it after the release

#### Scenario: Holder gone

- **WHEN** the heavy slot's holder session has ended
- **THEN** the supervisor reclaims the slot and grants the next in queue

#### Scenario: Waiting for the heavy slot

- **WHEN** a heavy project's worker asks for a free local slot while the coordinator waits for the supervisor's grant
- **THEN** the coordinator queues and parks that worker as for a held slot, and grants the first in its queue when the heavy slot arrives

#### Scenario: Light project

- **WHEN** a worker of a light project asks its coordinator for the slot
- **THEN** the coordinator grants it locally without asking the supervisor

### Requirement: Closing coordinators

The supervisor SHALL close a project's coordinator, with a close request, only after the coordinator reported done and set the project `done` in `projects.json`. When a rejection note says the coordinator or its workers are still active, it SHALL set the project back to `active` and tell the developer.

#### Scenario: Project done

- **WHEN** a coordinator reports done
- **THEN** the supervisor marks the project done and writes `{ "name": "<project>", "action": "close" }`

#### Scenario: Close rejected

- **WHEN** a rejection note says the coordinator is still active
- **THEN** the supervisor sets the project back to `active` and tells the developer in one line
