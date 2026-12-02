# session-status Specification

## Purpose
Shows the developer the live state of every interactive Claude Code session, derived only from hook events, so sessions waiting for them are visible at a glance and one click away.

## Requirements

### Requirement: Recording session events

A user-level hook SHALL record, for every interactive session, the events SessionStart, UserPromptSubmit, PreToolUse for `AskUserQuestion`, PermissionRequest, PostToolUse, PostToolUseFailure, Stop and SessionEnd in `~/.agent-status/sessions/<session_id>.jsonl`. It SHALL run asynchronously, print nothing, always exit 0, log its own errors to `~/.agent-status/hook.log`, and skip headless sessions.

#### Scenario: Interactive session

- **WHEN** an interactive session starts, receives a prompt and uses a tool
- **THEN** its file holds those events with their time, prompt id, tool name and the session name from `session_title` (or the folder name)

#### Scenario: Headless session

- **WHEN** a session started with `claude -p` or the SDK fires the same events
- **THEN** nothing is recorded

#### Scenario: Hook failure

- **WHEN** the hook cannot write or receives unreadable input
- **THEN** it exits 0 without output and appends one line to its log

#### Scenario: Session ends

- **WHEN** SessionEnd fires
- **THEN** the session's file is deleted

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

### Requirement: Stale sessions

Session files with no event for longer than a configurable time (default 6 hours) SHALL be removed by the hook when a session starts, and the view SHALL not show them.

#### Scenario: Crashed session

- **WHEN** a session was killed without SessionEnd seven hours ago and another session starts
- **THEN** the old session's file is removed and its card is gone

### Requirement: Hook installation

An installer SHALL back up `~/.claude/settings.json` with a timestamp, add the toolkit's asynchronous hook entries pointing at the clone without changing existing entries, do nothing when they are already present, and remove only its own entries on uninstall.

#### Scenario: Existing hooks kept

- **WHEN** the settings already hold a Stop hook and other keys
- **THEN** after install they are unchanged, a backup exists, and the toolkit entries are added once

### Requirement: Window registry

Each VS Code window running the extension SHALL publish `~/.agent-status/windows/<process id>.json` with its folder and the session names of the tabs it opened, update it whenever such a tab opens or closes, and delete it when the window closes. Entries of windows whose process no longer runs SHALL be ignored.

#### Scenario: Two windows

- **WHEN** one window holds `rehlko-portal-coordinator` and another holds `api-coordinator`
- **THEN** each window's file lists only its own sessions and folder

#### Scenario: Crashed window

- **WHEN** a window's file remains after its process has ended
- **THEN** no window treats its sessions as focusable there

### Requirement: Cross-window focus

Clicking a card whose session is held by another window SHALL bring that window to the front by opening its folder and SHALL ask it, through `~/.agent-status/focus/<process id>.json`, to show the tab; the receiving window SHALL show the tab and delete the request. Requests SHALL carry only a session name, which the receiver matches against its own tabs.

#### Scenario: Session in another window

- **WHEN** the developer clicks the red card of `api-tester`, held by the `api` window
- **THEN** the `api` window comes to the front with the `tester` tab shown

#### Scenario: Session not in any window

- **WHEN** the developer clicks the card of a session started by hand outside the extension's tabs
- **THEN** no window opens and a message says the session is not a toolkit tab

### Requirement: Card location

Each card's tooltip SHALL say where its session runs: in this window, in another window (by folder), or not in a toolkit tab.

#### Scenario: Tooltip

- **WHEN** the developer hovers the card of a session held by the `api` window
- **THEN** the tooltip names the `api` window

### Requirement: One card per session name, in its project

A card's project SHALL be the first project folder recorded for the session, taken from its project root (`CLAUDE_PROJECT_DIR`, else the working folder), so moving into a subfolder does not move the card. When several sessions carry the same session title, only the one with the latest event SHALL be shown; sessions without a title are never merged.

#### Scenario: Agent changes folder

- **WHEN** a coordinator started in `rehlko-portal` runs commands inside `.coord/`
- **THEN** its card stays in the `rehlko-portal` group

#### Scenario: Restarted coordinator

- **WHEN** an earlier `rehlko-portal-coordinator` session was killed by a window reload and a new one started
- **THEN** only the new session's card is shown

### Requirement: Ended sessions stay ended

After SessionEnd, later events of the same session SHALL NOT recreate its card; the ended marker SHALL be removed with the other stale files.

#### Scenario: Late event after the end

- **WHEN** a Stop of a session is recorded after its SessionEnd
- **THEN** no card for that session appears

### Requirement: Jump to the waiting session

Clicking the status-bar item SHALL focus the most urgent waiting session (longest waiting first), in this or another window as a card click does; with no session waiting it SHALL open the sessions view.

#### Scenario: Sessions waiting

- **WHEN** two sessions wait and the developer clicks the status-bar item
- **THEN** the one waiting longest is focused

#### Scenario: Nothing waiting

- **WHEN** no session waits and the developer clicks the status-bar item
- **THEN** the sessions view opens

### Requirement: Next waiting session

A command "Toolkit: Next waiting session", bound by default to `Ctrl+Alt+N`, SHALL focus the waiting sessions one after another in urgency order, starting again from the first after the last; with none waiting it SHALL show a short message.

#### Scenario: Cycling

- **WHEN** three sessions wait and the developer presses the shortcut three times
- **THEN** each of the three is focused once, in urgency order

### Requirement: Fixed view placement

"Claude sessions" SHALL live in its own Activity Bar container, so it appears in the same place in every window.

#### Scenario: Two windows

- **WHEN** the developer switches between two VS Code windows
- **THEN** both show the "Claude sessions" container under the same Activity Bar icon

### Requirement: Safe registry and focus files

Window registry files SHALL be removed by the name of the file read, including unreadable ones; registry files and focus requests SHALL be written to a temporary file and renamed into place, so a reader never sees a partial file.

#### Scenario: Unreadable registry file

- **WHEN** a window file cannot be parsed
- **THEN** the next reader deletes that file and no other

### Requirement: Turn status instruction for every session

The status installer SHALL register a synchronous SessionStart hook that adds to every interactive session's context the instruction to end each turn with a final line `STATUS: QUESTION` when the developer's answer is needed and `STATUS: DONE` otherwise. Headless sessions SHALL receive nothing. Uninstall SHALL remove it with the other status hooks.

#### Scenario: Interactive session

- **WHEN** an interactive session starts, resumes, or is cleared or compacted, with the status hooks installed
- **THEN** its context holds the status-line instruction

#### Scenario: Headless session

- **WHEN** a `claude -p` or SDK session starts
- **THEN** the hook prints nothing and exits 0

### Requirement: Hidden group

Sessions hidden by the developer or by closing their tab SHALL be listed in a "Hidden" group after all project groups, collapsed by default, labelled with their count and ordered by latest event first, and SHALL NOT count in the status-bar waiting count. Each entry SHALL offer "Show again", which returns the session to its project group. The group SHALL not appear when nothing is hidden.

#### Scenario: Mistaken hide

- **WHEN** the developer hides a card by mistake
- **THEN** it appears in the collapsed "Hidden (1)" group, and "Show again" puts it back in its project group

#### Scenario: Closed tab

- **WHEN** the developer closes a session's tab
- **THEN** its card leaves the project group and is listed only in the collapsed hidden group

#### Scenario: New activity

- **WHEN** a hidden session records a new event
- **THEN** it returns to its project group by itself

### Requirement: Persistent hiding

Hidden sessions SHALL be stored in the extension's storage on this machine, so a window reload keeps them hidden; entries of sessions that no longer have a session file, or that recorded a newer event, SHALL be dropped.

#### Scenario: Reload

- **WHEN** the developer hides a card and reloads the window
- **THEN** the card stays in the hidden group

### Requirement: Manual order

The developer SHALL be able to drag a session onto another session of the same project to place it before that session, or onto its own project to place it last, and drag a project onto another project to place it before. Drops across projects or onto the hidden group SHALL change nothing. The resulting order SHALL be stored per machine, shared by all windows, and SHALL take precedence over urgency; sessions and projects never placed SHALL follow the placed ones in urgency order. "Toolkit: Reset session order" SHALL clear it. "Move up" and "Move down" in the context menu of a session or project SHALL make the same moves without dragging. A reorder SHALL keep the placement of items not currently displayed, and sessions without a title SHALL be ordered individually.

#### Scenario: Reorder sessions

- **WHEN** the developer drags `portal-docs` onto `portal-tester` in the `rehlko-portal` group
- **THEN** `portal-docs` is shown just before `portal-tester` and stays there when statuses change

#### Scenario: Reorder projects

- **WHEN** the developer drags the `api` project onto `rehlko-portal`
- **THEN** `api` is shown before `rehlko-portal` in every window

#### Scenario: Cross-project drop

- **WHEN** the developer drops a `rehlko-portal` session onto an `api` session
- **THEN** nothing moves

#### Scenario: New session

- **WHEN** a new session starts in a project whose sessions were placed by hand
- **THEN** it appears after the placed sessions

#### Scenario: Reset

- **WHEN** the developer runs "Toolkit: Reset session order"
- **THEN** projects and sessions are sorted by urgency again

### Requirement: Robust hidden state

Storage writes for hidden state and order SHALL report a failure to the developer instead of failing silently. A session file that cannot be read or holds no events SHALL NOT be treated as new activity. The hidden group SHALL be labelled "Hidden (n)".

#### Scenario: Unreadable file

- **WHEN** a hidden session's file cannot be read during a refresh
- **THEN** it stays hidden

### Requirement: Tab identity follows the Claude process

The status hook SHALL record the Claude process id with the session's events. Each window SHALL publish the process ids of the tabs it opened, and a card SHALL be linked to a tab by process id, falling back to the session name when either id is unknown. When several sessions report the same process id, only the one with the latest event SHALL be shown.

#### Scenario: Resume inside a tab

- **WHEN** the developer runs `/resume` in the plain `claude` tab and picks a chat named `test-chat`
- **THEN** the `<project>-claude` card disappears, the `test-chat` card says "in this window", and clicking it focuses that tab

#### Scenario: Clear inside a tab

- **WHEN** the developer runs `/clear` in a worker tab
- **THEN** only the new session's card is shown for that tab

#### Scenario: Plain tab follows its chat

- **WHEN** the plain `claude` tab is the active tab and its Claude process now runs a session with another name (after `/resume` or a rename)
- **THEN** the tab is renamed to that session's name; coordinator and worker tabs keep their names, which the extension uses to track them

#### Scenario: Unknown process

- **WHEN** a session's events carry no process id (recorded before this change)
- **THEN** it is linked by name as before

### Requirement: Ended sessions disappear

A session whose recorded Claude process id is not running SHALL NOT be shown, neither in its project group nor in the hidden group. Sessions without a recorded process id SHALL keep the existing 6-hour rule.

#### Scenario: Terminal closed

- **WHEN** the developer closes a terminal running a Claude session, without `/exit`
- **THEN** its card disappears at the next refresh

#### Scenario: Closed tab

- **WHEN** the developer closes a toolkit tab
- **THEN** its session is not listed in the hidden group once its process has ended

### Requirement: Order pruning

Stored session order SHALL drop keys of untitled sessions (`id:<id>`) whose session no longer exists, and keep titled names, so placements of named sessions survive restarts.

#### Scenario: Hand-started session ends

- **WHEN** a placed hand-started session ends and the developer reorders that project
- **THEN** its `id:` key is no longer stored

### Requirement: Plain tab rename respects the developer

The plain tab SHALL be renamed only when the session running in its Claude process differs from the last session name applied to it and from the tab's own default session (`<project>-claude`, so a fresh tab stays `claude`), and SHALL NOT take `coordinator`, `claude` or the name of another open tab of the window.

#### Scenario: Manual name kept

- **WHEN** the developer renames the plain tab by hand while the same session keeps running
- **THEN** the tab keeps the developer's name

#### Scenario: New chat

- **WHEN** the developer then runs `/resume` and picks another chat
- **THEN** the tab takes the new chat's name

#### Scenario: Reserved or taken name

- **WHEN** the resumed chat is named `coordinator`, `claude` or like another open tab
- **THEN** the plain tab keeps its current name

### Requirement: Project folder on every platform

The hook SHALL take the project folder name as the last segment of the project path split on both `/` and `\`, so the same result holds on Windows, macOS and Linux.

#### Scenario: Windows path on macOS or Linux

- **WHEN** the hook receives `C:\repos\rehlko-portal` on a POSIX system
- **THEN** the folder name is `rehlko-portal`

### Requirement: Order pruning keeps unreadable sessions

Pruning the stored order SHALL treat sessions whose files are present but unreadable as existing.

#### Scenario: Briefly unreadable file

- **WHEN** the developer reorders a project while a placed hand-started session's file cannot be read
- **THEN** that session keeps its placement

### Requirement: No hook for read-only tools

The installer SHALL register the PostToolUse and PostToolUseFailure status hooks with a matcher that excludes the read-only tools `Read`, `Grep`, `Glob`, `LS`, `NotebookRead`, `TodoWrite`, `TodoRead` and `ToolSearch`, and re-running it SHALL update an existing install's matchers. The default "possibly stuck" threshold SHALL be 15 minutes.

#### Scenario: Reading files

- **WHEN** a session reads, greps and globs files
- **THEN** no status hook process starts for those calls

#### Scenario: Permission answered

- **WHEN** the developer grants a permission for a Bash, Edit, Write, web or MCP tool and it runs
- **THEN** the card returns from waiting for permission to working, as before

#### Scenario: Permission for a read-only tool

- **WHEN** a read-only tool such as Read asks for permission (for example outside the project) and the developer grants it
- **THEN** the card stays waiting for permission until the session's next recorded event (another tool, a new permission, the end of the turn); this delay is the accepted cost of not running the hook after read-only tools

#### Scenario: Upgrade

- **WHEN** the installer runs on a machine with the previous status hooks
- **THEN** the toolkit's entries carry the new matchers and no entry is duplicated

### Requirement: Background work

When a turn ends while background tasks are running and the agent does not ask the developer anything, the session SHALL show "working in background" with the number of running tasks, in its own colour, sorted with working sessions and never as possibly stuck. A turn ending with a question SHALL still show waiting for an answer.

#### Scenario: Background server

- **WHEN** a session starts a dev server in the background and ends its turn
- **THEN** its card shows "working in background · 1 task" instead of finished

#### Scenario: Task completes

- **WHEN** the background task finishes and Claude starts a new turn that ends with no running tasks
- **THEN** the card shows finished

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

### Requirement: Parked workers in the sessions view

The sessions view SHALL list every worker marked `parked` in the team list of a project open in any VS Code window, under that project's group, with a distinct parked icon, the label "parked for the test slot" and its place in the test-slot queue, although its process has ended. A parked card SHALL disappear once a live session with the same session name is listed, and SHALL never count as waiting for the developer.

#### Scenario: Worker parked

- **WHEN** a worker is `parked` and second in the queue in `.coord/test-slot.md`
- **THEN** its card shows under its project as parked, 2nd in queue, with no live session behind it

#### Scenario: Parked worker resumed

- **WHEN** a parked worker's session starts again, by the grant or by an early resume
- **THEN** its parked card is replaced by its live session card

#### Scenario: Parked but not queued

- **WHEN** a worker is `parked` but not listed in the queue
- **THEN** its card shows as parked without a queue place

### Requirement: Test-slot holder in the sessions view

The sessions view SHALL show the live session of the worker named as holder in the `.coord/test-slot.md` of a project open in any VS Code window with a play icon and the label "holds the test slot" instead of waiting for the test slot, working or working in background. A question, a permission request, possibly stuck or finished SHALL keep their own status. The holder SHALL never count as waiting for the developer.

#### Scenario: Worker granted the slot

- **WHEN** the coordinator records a worker as holder and the worker's card shows waiting for the test slot or working
- **THEN** its card shows the play icon and "holds the test slot", in purple

#### Scenario: Holder needs the developer

- **WHEN** the holder asks the developer a question
- **THEN** its card shows waiting for your answer in red, as for any session

### Requirement: Left click on a parked worker

Clicking a parked card SHALL show that the worker is parked and its queue place, with a "Resume now" choice that resumes it early.

#### Scenario: Developer clicks a parked card

- **WHEN** the developer clicks a parked worker's card
- **THEN** a message says it is parked, its queue place and that it resumes on the grant, offering "Resume now"
