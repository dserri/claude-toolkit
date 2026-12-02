## ADDED Requirements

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

## MODIFIED Requirements

### Requirement: Stop opening Claude

"Toolkit: Stop opening Claude here" SHALL remove the open folder from both the plain and the coordinator records on this machine and forget its kept chats, leaving `.coord/` and open tabs untouched.

#### Scenario: Stop

- **WHEN** the developer runs the command and reopens the folder
- **THEN** no Claude tab opens automatically
