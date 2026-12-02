# Spec Delta

## ADDED Requirements

### Requirement: Enabling a supervisor

"Toolkit: Enable supervisor in this folder" SHALL record the open folder as a supervisor root on this machine, create `.coord/` with `projects.json` (`[]`) and `projects/`, exclude `.coord/` from Git when the folder is a git repository, and open the supervisor. A folder SHALL start the supervisor automatically only when recorded on this machine and holding `.coord/projects.json`; the supervisor takes precedence over the coordinator and the plain tab.

#### Scenario: Enable a root

- **WHEN** the developer runs the command in `repos/`
- **THEN** `.coord/projects.json` exists and a tab named `supervisor` opens, and it opens again whenever VS Code opens that folder

#### Scenario: Root not a git repository

- **WHEN** the root has no Git repository
- **THEN** the supervisor is enabled and nothing is excluded

### Requirement: One role per folder

Enabling the supervisor in a coordinator project, or a coordinator in a supervisor root, SHALL be refused with a message, and "Open Claude here on startup" SHALL not open a plain tab in either.

#### Scenario: One role per folder

- **WHEN** the developer enables the supervisor in a folder that runs a coordinator, or the coordinator in a supervisor root
- **THEN** nothing changes and a message names the folder's current role

### Requirement: Supervisor session

The supervisor SHALL start without a shell as `--plugin-dir <plugin>`, `--permission-mode auto`, `--agent toolkit:supervisor`, `--disallowedTools Bash,PowerShell,NotebookEdit,Agent,Workflow,mcp__*`, `--name <root>-supervisor` and a fixed opening prompt, none of it taken from board content. No worker SHALL be named `supervisor`.

#### Scenario: Fixed restriction

- **WHEN** the supervisor tab opens
- **THEN** its arguments carry exactly that disallowed-tools list, whatever the board holds

### Requirement: Project open requests

On `{ "name": "<name>" }` in `<root>/.coord/requests/`, the extension SHALL validate the one `projects.json` entry of that name (path relative, no `..`, depth 1 or 2, outside the root board `.coord`, inside the root after resolving links, a git repository; `tests`, `open`, brief), enable the project, write `<project>/.coord/supervisor.json` and a coordinator open request, and open the folder in a new VS Code window. Anything else SHALL be rejected with a note.

#### Scenario: Open in a new window

- **WHEN** the supervisor requests project `api` with `open: "window"`
- **THEN** `api` is enabled, its `supervisor.json` names the supervisor session, the brief and `tests`, and a new window opens on it where the coordinator starts

#### Scenario: Hostile or invalid project

- **WHEN** the entry's path is absolute, contains `..`, points into the root board, leaves the root or enters the board through a link, is deeper than 2, is not a git repository, or its name appears twice in `projects.json`
- **THEN** nothing is enabled or opened and `requests/<name>.rejected.md` gives the reason

#### Scenario: Same-window project

- **WHEN** the entry has `open: "same"`
- **THEN** the request is rejected with a note that same-window projects are not supported yet

### Requirement: Project close requests

On `{ "name": "<name>", "action": "close" }` in the root's requests, the extension SHALL validate the project as for opening and write `{ "name": "coordinator", "action": "close" }` into the project's `.coord/requests/coordinator.json`, leaving the project window open.

#### Scenario: Close forwarded

- **WHEN** the supervisor requests closing project `api`
- **THEN** `api/.coord/requests/coordinator.json` holds the close request

### Requirement: Coordinator requests

In an enabled project, `requests/coordinator.json` SHALL accept `{ "name": "coordinator" }`, which opens the coordinator tab unless it is open, and `{ "name": "coordinator", "action": "close" }`, which closes the coordinator tab under the worker close rules and additionally rejects while `team.json` has an active or parked worker or cannot be read. Any other action SHALL be rejected with a note. A close request left over when the window starts SHALL be discarded.

#### Scenario: Coordinator done

- **WHEN** a close arrives, no worker is active and the coordinator's turn ends as finished
- **THEN** its tab closes and the window stays open

#### Scenario: Workers still active

- **WHEN** a close arrives while `team.json` has an active or parked worker
- **THEN** the tab stays open and `requests/coordinator.rejected.md` says so

#### Scenario: Leftover close at start-up

- **WHEN** the project window opens with a coordinator close request already on the board
- **THEN** the request is removed and the coordinator tab opens normally

## MODIFIED Requirements

### Requirement: Stop opening Claude

"Toolkit: Stop opening Claude here" SHALL remove the open folder from the plain, the coordinator and the supervisor records on this machine and forget its kept chats, leaving `.coord/` and open tabs untouched.

#### Scenario: Stop

- **WHEN** the developer runs the command and reopens the folder
- **THEN** no Claude tab opens automatically
