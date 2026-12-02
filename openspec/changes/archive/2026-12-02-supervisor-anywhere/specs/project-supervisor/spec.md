# Spec Delta

## MODIFIED Requirements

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
