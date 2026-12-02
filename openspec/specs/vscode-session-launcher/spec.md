# vscode-session-launcher Specification

## Purpose
Opens the coordinator and its worker sessions as named Claude Code tabs in VS Code, so opening a project is the only step needed to resume work.

## Requirements

### Requirement: Enabling a project

The extension SHALL provide a command that enables the open folder: it records the folder as enabled in the extension's storage on this machine, creates `.coord/`, adds `.coord/` to `.git/info/exclude` when the folder is a Git repository, and starts the coordinator. A folder SHALL start automatically only when it is recorded as enabled on this machine and has `.coord/`; nothing in the repository alone enables it. The extension's settings SHALL be machine-scoped, so a workspace cannot override the Claude executable or the plugin folder.

#### Scenario: Enable a project

- **WHEN** the developer runs "Toolkit: Enable coordinator in this folder"
- **THEN** the folder is recorded as enabled, `.coord/` exists, `.git/info/exclude` lists it once, and the coordinator tab opens

#### Scenario: Folder not enabled

- **WHEN** VS Code opens a folder without `.coord/`, or one never enabled on this machine
- **THEN** the extension opens nothing

#### Scenario: Cloned repository carrying a board

- **WHEN** a repository with a committed `.coord/` folder and a `.vscode/settings.json` setting `claudeToolkit.claudePath` is opened for the first time
- **THEN** no session starts and the workspace value of `claudeToolkit.claudePath` is ignored

### Requirement: Automatic start

When VS Code opens an enabled folder, the extension SHALL open the coordinator in an editor tab named `coordinator`, as a new session with the coordinator agent, and reopen every worker the team list marks active by resuming its session in a tab named after it.

#### Scenario: Morning start

- **WHEN** the developer opens an enabled project with two active workers and one done worker
- **THEN** three tabs open: `coordinator` and the two active workers, and the done worker stays closed

#### Scenario: Worker with a recorded session

- **WHEN** VS Code reopens a project with an active worker whose session is recorded on the board
- **THEN** the worker's tab resumes exactly that session, without a session picker

#### Scenario: Already open

- **WHEN** the coordinator or a worker tab of this window is already open
- **THEN** the extension does not open a second one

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

### Requirement: Session command

Every session SHALL start Claude Code directly, without a shell, with `--plugin-dir` pointing at this repository's plugin, `--permission-mode auto`, `--name` and the role's `--agent`; the worker's opening prompt SHALL be a fixed instruction to read its brief, never text taken from a request.

#### Scenario: No shell interpretation

- **WHEN** any session is opened
- **THEN** the program and its arguments are passed as a list to the terminal, so no character in them is interpreted by a shell

### Requirement: Worker layout

A machine-scoped setting `claudeToolkit.workerLayout` SHALL choose where worker tabs open: `beside` (default) opens them in the column next to the coordinator, `tabs` opens them as tabs in the coordinator's column.

#### Scenario: Default layout

- **WHEN** the setting is not changed
- **THEN** workers open beside the coordinator, as before

#### Scenario: Tabs layout

- **WHEN** the setting is `tabs` and the coordinator requests a worker
- **THEN** the worker opens as a full-width tab in the coordinator's column without taking focus

### Requirement: Plain Claude on startup

The extension SHALL provide "Toolkit: Open Claude here on startup", which records the open folder on this machine for plain mode and opens one Claude tab named `claude`: Claude Code started without agent, plugin or prompt, with session name `<project>-claude`. Whenever VS Code opens a folder recorded for plain mode and not enabled for the coordinator, the extension SHALL open that tab unless one is already open. It SHALL need neither the toolkit plugin nor `.coord/`. The name `claude` SHALL be reserved like `coordinator`, so no coordinator worker can take the plain tab's name or session.

#### Scenario: Colleague without the coordinator

- **WHEN** a developer who never enabled the coordinator runs the command and later reopens the folder
- **THEN** a `claude` tab opens each time, and its session appears in the session view where a click focuses it

#### Scenario: Coordinator folder

- **WHEN** a folder is enabled for both the coordinator and plain mode
- **THEN** only the coordinator starts

### Requirement: Stop opening Claude

"Toolkit: Stop opening Claude here" SHALL remove the open folder from the plain, the coordinator and the supervisor records on this machine and forget its kept chats, leaving `.coord/` and open tabs untouched.

#### Scenario: Stop

- **WHEN** the developer runs the command and reopens the folder
- **THEN** no Claude tab opens automatically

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

### Requirement: New chat from the session view

The right-click menu of a project group in the Claude Sessions view SHALL offer "New chat", which opens a plain Claude tab in that project: Claude Code started without agent, plugin or prompt, with the project folder as working directory. The tab SHALL behave like the startup `claude` tab: its card appears in the project group, a click shows it, its title follows a session rename. It SHALL need neither the plugin nor `.coord/`.

#### Scenario: Teammate without the coordinator

- **WHEN** a developer who never enabled the coordinator chooses New chat on the `api` group, whose folder is open in this window
- **THEN** a new Claude tab opens in this window in the `api` folder and its card appears under `api`

### Requirement: Chat tab names

Each chat SHALL take the first tab name among `claude`, `claude-2`, `claude-3`... that is neither an open tab name in the window nor the tab name of a chat the window still holds, and the session name `<project>-<tab name>`. Names `claude-<number>` SHALL be reserved like `claude`, so no worker can take them.

#### Scenario: Second chat

- **WHEN** the `claude` tab of project `api` is open and the developer chooses New chat on `api`
- **THEN** a tab `claude-2` opens with session `api-claude-2`

#### Scenario: Renamed chat keeps its name taken

- **WHEN** the `claude-2` tab has been renamed after its session title and the developer chooses New chat
- **THEN** the new tab is not `claude-2`

#### Scenario: Reserved worker name

- **WHEN** a coordinator request asks to open a worker named `claude-2`
- **THEN** the request is rejected

### Requirement: New chat in the project's window

The chat SHALL open in the window whose folder name matches the project, preferring this one. For another window, the extension SHALL raise it by opening its folder and ask it to open the chat through `~/.agent-status/chat/<pid>.json`, which that window SHALL delete, acting only on a request at most a minute old. When no window has the project open, no tab SHALL open and a message SHALL say so.

#### Scenario: Project in another window

- **WHEN** the developer chooses New chat on the `api` group from the `web` window while `api` is open in another window
- **THEN** the `api` window comes to the front with a new chat tab

#### Scenario: Project not open

- **WHEN** the developer chooses New chat on a group whose folder no VS Code window has open
- **THEN** no tab opens and a message asks to open the project folder first

### Requirement: Chats survive a restart

The extension SHALL remember, per folder, every plain Claude tab still open when the window closes, the startup `claude` tab and New chat tabs alike, with the ID of the last session it ran that had a prompt. When the folder opens again it SHALL reopen each tab with its name and resume that session, or start a new conversation under the same name when none had a prompt. A tab the developer closed, or whose Claude exited, SHALL be forgotten.

#### Scenario: Restart with two chats

- **WHEN** the `claude` and `claude-2` tabs are open, each after a prompt, and VS Code restarts
- **THEN** both tabs reopen, each continuing its own conversation

#### Scenario: Unused startup tab

- **WHEN** the startup `claude` tab never received a prompt and VS Code restarts
- **THEN** the `claude` tab reopens with a new conversation

#### Scenario: Closed chat

- **WHEN** the developer closes the `claude-2` tab and later restarts VS Code
- **THEN** `claude-2` does not reopen

#### Scenario: Chat switched with resume

- **WHEN** the developer runs `/resume` in `claude-2`, picks another conversation, sends a prompt in it, and restarts VS Code
- **THEN** `claude-2` reopens on the conversation it last ran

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
