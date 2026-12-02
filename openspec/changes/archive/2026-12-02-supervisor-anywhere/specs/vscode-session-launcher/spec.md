# Spec Delta

## ADDED Requirements

### Requirement: Opening the supervisor

"Toolkit: Open supervisor" SHALL open the supervisor tab in the current window, rooted at the machine setting `claudeToolkit.supervisorRoot`, an absolute existing folder; when the setting is empty it SHALL ask for the folder once and save it. First use SHALL create `<root>/.coord/` with `projects.json` (`[]`), `projects/` and `handoffs/`, excluded from Git when the root is a repository. The supervisor SHALL never open on its own.

#### Scenario: Open from a project window

- **WHEN** the developer runs the command in any window with the setting `P:\repos`
- **THEN** a tab named `supervisor` opens there with `P:\repos` as its folder, and `P:\repos\.coord\projects.json` exists

#### Scenario: No root yet

- **WHEN** the setting is empty
- **THEN** a folder picker asks for the root, the choice is saved in the user settings and the tab opens

#### Scenario: Invalid root

- **WHEN** the setting is relative or names a missing folder
- **THEN** nothing opens and a message names the setting

### Requirement: One supervisor per machine

When a live session named `<root>-supervisor` already has a tab, the command SHALL focus that tab, in this window or another, instead of opening a second one.

#### Scenario: Already open elsewhere

- **WHEN** the supervisor tab is open in window A and the developer runs the command in window B
- **THEN** window A shows the supervisor tab and window B opens nothing

### Requirement: Supervisor requests while open

The window holding the supervisor tab SHALL handle `<root>/.coord/requests/`, including files already there, from the moment the tab opens until it closes.

#### Scenario: Tab closed

- **WHEN** the supervisor tab is closed and a request is written
- **THEN** nothing happens until the supervisor opens again, which then handles it

### Requirement: Handoff requests

On `{ "name": "<name>", "action": "handoff" }` in `<root>/.coord/requests/`, the extension SHALL validate the project as for an open request and require `<root>/.coord/handoffs/<name>.md`, then open the folder in a new window, without enabling it, where a plain `claude` tab starts with a fixed prompt naming that note when the window starts within two minutes. The prompt SHALL be built from the validated root and name only.

#### Scenario: Handoff to a repository

- **WHEN** the supervisor requests a handoff to `api` with its note written
- **THEN** a new window opens on `api` with a `claude` tab told to read `<root>/.coord/handoffs/api.md`, and `api` gets no `.coord/`

#### Scenario: Missing note or invalid project

- **WHEN** the note is missing or the project fails validation
- **THEN** nothing opens and `requests/<name>.rejected.md` gives the reason

## MODIFIED Requirements

### Requirement: Supervisor session

The supervisor SHALL start without a shell as `--plugin-dir <plugin>`, `--permission-mode auto`, `--agent toolkit:supervisor`, `--disallowedTools Bash,PowerShell,NotebookEdit,Agent,Workflow,mcp__*` and either `--resume <recorded session ID>` or `--name <root>-supervisor` with a fixed opening prompt, none of it taken from board content. No worker SHALL be named `supervisor`.

#### Scenario: Fixed restriction

- **WHEN** the supervisor tab opens, new or resumed
- **THEN** its arguments carry exactly that disallowed-tools list, whatever the board holds

#### Scenario: Resume

- **WHEN** `<root>/.coord/sessions/<root>-supervisor.id` holds a session ID
- **THEN** the tab resumes that conversation

### Requirement: One role per folder

"Toolkit: Open supervisor" SHALL refuse a root that runs a project coordinator, and enabling a coordinator SHALL be refused in the folder named by `claudeToolkit.supervisorRoot`, each with a message.

#### Scenario: One role per folder

- **WHEN** the root setting names a coordinator project, or the developer enables a coordinator in the root
- **THEN** nothing opens or changes and a message names the setting

### Requirement: Stop opening Claude

"Toolkit: Stop opening Claude here" SHALL remove the open folder from both the plain and the coordinator records on this machine and forget its kept chats, leaving `.coord/` and open tabs untouched.

#### Scenario: Stop

- **WHEN** the developer runs the command and reopens the folder
- **THEN** no Claude tab opens automatically

## REMOVED Requirements

### Requirement: Enabling a supervisor

**Reason**: The supervisor opens from any window with "Toolkit: Open supervisor"; a window on the root is no longer needed.

**Migration**: A root enabled with 1.0.0 keeps its board; set `claudeToolkit.supervisorRoot` to it (or pick it when asked) and run "Toolkit: Open supervisor".

