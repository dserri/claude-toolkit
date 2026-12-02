# claude-toolkit

Personal Claude Code plugins, laid out as a private plugin marketplace. A proof of concept: it is compatible with the team-shared SDD skill but entirely separate from it, and never changes it. Every toolkit agent carries the `toolkit:` prefix.

## What it does

Three parts, each building on the previous one. **[INSTALL.md](INSTALL.md) is the setup guide** (written so Claude Code can follow it for you).

1. **Claude sessions**: a "Claude sessions" view with the live, colour-coded status of every Claude session on the machine, a status-bar count, `Ctrl+Alt+N` to jump to waiting sessions, click-to-focus across VS Code windows, a `STATUS:` line at the end of every turn, and optionally a plain Claude tab that opens with a folder ("Toolkit: Open Claude here on startup"). Needs only the extension link and the status hooks.
2. **Coordinator**: open a project and a **coordinator** Claude session starts in an editor tab. It reports the team recap from the collab skill, reads the project board and asks what is next. You tell it the goal; it creates the **worker** sessions the job needs, each in its own named tab with a written brief. From then on you talk to each worker in its tab: questions, decisions and approvals stay there. The coordinator keeps the workers aligned (file ownership, sequencing, shared interfaces, cross-area questions), grants the **test slot** so only one worker validates at a time, and closes each worker's tab once its approved commit is made and its last turn has ended; the conversation stays resumable. Workers that still have open work reopen with their conversation the next time you open the project.
3. **Supervisor**: from any window, "Toolkit: Open supervisor" starts a **supervisor** session rooted at the folder holding your projects (`repos/` or `repos/<client>/`). You tell it a goal that spans projects, or an issue in one repository, which it hands off to a new window with a plain Claude tab; it finds the git repositories one or two folders down, agrees with you which ones the goal touches, writes each project's brief and opens that project in its own VS Code window, where its coordinator starts with the brief as its goal. It keeps the projects aligned (shared contracts, order of work), shares one **heavy test slot** among projects with memory-heavy suites, and closes each coordinator when its project is done. It talks only to coordinators and cannot run commands or change anything outside its own board.

| Part | Where |
|---|---|
| Status hooks (session events, `STATUS:` line instruction) and their installer | `status/` |
| `toolkit:coordinator`, `toolkit:worker` and `toolkit:supervisor` agents | `plugins/toolkit/agents/` |
| Start-up hook (collab pull for the coordinator, session records) and the supervisor guard | `plugins/toolkit/hooks/` |
| VS Code extension: session view, plain Claude tab, supervisor, coordinator and worker tabs | `vscode/` |

One project per coordinator; the supervisor coordinates several. Projects open in their own window; same-window projects are planned.

## Coordinator sessions

The extension starts every coordinator and worker session with `--plugin-dir <clone>/plugins/toolkit` and `--permission-mode auto` (sessions in the same mode exchange messages without approval prompts). `claude` must be on `PATH`, or set `claudeToolkit.claudePath`; `claudeToolkit.pluginDir` overrides the plugin folder. `claudeToolkit.workerLayout` chooses where worker tabs open: `beside` (default, the column next to the coordinator) or `tabs` (full-width tabs in the coordinator's column). `claudeToolkit.parkQueuedWorkers` (default on) lets the coordinator park workers queued for the test slot; turn it off to keep queued workers open.

## Enable a project

Open the project folder and run "Toolkit: Enable coordinator in this folder". It records the folder as enabled on this machine (in the extension's own storage, never in the repository), creates `.coord/`, adds it to `.git/info/exclude` (never `.gitignore`), and opens the coordinator. From then on the coordinator opens whenever VS Code opens the folder; "Toolkit: Start coordinator" opens it again if you closed it. A repository that carries a `.coord/` folder starts nothing until you enable it yourself, and the extension's settings are machine-scoped, so a workspace cannot change which executable or plugin it runs.

### The board (`.coord/`)

| File | Written by | Contents |
|---|---|---|
| `team.json` | coordinator | `[{ "name", "role", "state": "active" \| "parked" \| "done" }]`; active workers reopen at start-up; parked workers wait in the test-slot queue with their tab closed |
| `workers/<name>/brief.md` | coordinator | the worker's task: objective, collab item, starting state, what it owns, context, work already done, expected output, when to stop and ask |
| `workers/<name>/status.md` | worker | `State`, `Summary`, `Checks`, `Open`, `Next` |
| `requests/<name>.json` | coordinator | `{ "name": "<name>" }` asks the extension to open the worker (`"action": "open"` is accepted too); `{ "name": "<name>", "action": "close" }` closes its tab once its turn has ended as finished, and is cancelled if the worker is still active (it reads the session status, so it relies on the status hooks; without them the tab closes at once); `"action": "park"` closes it the same way once its turn has ended waiting for the test slot, and is cancelled by any other turn end or a new turn, or refused when `claudeToolkit.parkQueuedWorkers` is off; `"action": "grant"` resumes a parked worker's recorded session with a fixed prompt saying it holds the test slot; rejected and cancelled requests leave `<name>.rejected.md` |
| `test-slot.md` | coordinator | `Holder`, `Since`, `Queue`: who holds the test slot, since when, and who waits for it |
| `log.md` | coordinator | decisions, assignments and outcomes |
| `sessions/<session name>.id` | start-up hook | each worker's session ID, so its tab resumes exactly its own conversation, also when the coordinator requests a finished worker again |

Validation is memory-heavy, so a worker asks the coordinator for the test slot before any test suite, build or SDD `--check` or completion run, and releases it when the run ends; the coordinator grants one at a time, queues the rest first come first served and reclaims the slot from a worker that ended or stopped validating. While a worker waits in the queue, the coordinator parks it: its tab closes once its turn has ended waiting, freeing its Claude process, and on the grant its session resumes with a fixed prompt saying it holds the slot. Parked workers are not reopened at start-up. Reading files, Git, OpenSpec commands and single-file lint need no slot.

Sessions are named `<project>-coordinator`, `<project>-<worker>` and `<root>-supervisor` (the project folder name in lowercase, other characters as hyphens); tabs show the short name. Enabled projects need different folder names, or their sessions share names.

## Supervisor

From any VS Code window, run "Toolkit: Open supervisor". The supervisor runs in the folder that holds your projects, the machine setting `claudeToolkit.supervisorRoot` (asked for once when empty). The first open creates `<root>/.coord/` with an empty `projects.json` (excluded from Git only if the root is itself a repository). The `supervisor` tab opens in the current window and resumes its last conversation; if it is already open in another window, that window comes to the front instead. The window that holds the tab acts on the supervisor's requests while the tab is open. The supervisor never opens on its own.

**Handoff.** For an issue that belongs to one repository, the supervisor proposes the repository, writes `<root>/.coord/handoffs/<name>.md` once you confirm, and asks the extension to hand it off: the repository opens in a new VS Code window with a plain Claude tab told to read that note. The project gets no coordinator and no `.coord/`; ask the supervisor for a coordinator when the issue needs workers. If the repository is already open in a window, that window only comes to the front and no tab starts; open a chat there yourself. A handoff is used only by a window that starts within two minutes.

Tell the supervisor the goal. It lists the candidate git repositories one or two folders below the root and agrees with you, for each impacted project, its role, `tests` (`heavy` for big suites, Docker or other memory-heavy runs, otherwise `light`) and `open` (`window`, the default). It then writes the brief and asks the extension to open the project: the extension checks the path (relative, no `..`, one or two levels deep, outside `.coord`, inside the root after resolving links, a git repository), enables the coordinator there as "Enable coordinator" would, writes `<project>/.coord/supervisor.json` and opens the project folder in a new VS Code window, where the coordinator starts, reads its brief and creates its workers. You talk to that coordinator and its workers in their window, with that project's Git view. If the project's window was already open before the project was enabled, run "Toolkit: Start coordinator" in it once.

**Hard block.** The supervisor writes no code, runs no commands and changes nothing outside `<root>/.coord/`, enforced three ways: it starts with `--disallowedTools Bash,PowerShell,NotebookEdit,Agent,Workflow,mcp__*`; its agent allows only Read, Grep, Glob, Write, Edit, ListAgents, SendMessage and ToolSearch; and the plugin's `supervisor-guard.mjs` PreToolUse hook denies its Write and Edit calls outside `<root>/.coord/` (resolving `..` and links). The hook decides only for the supervisor session; for every other session it returns at once. Reading stays open.

**Heavy test slot.** Light projects arbitrate their slot as before. A heavy project's coordinator asks the supervisor for the machine-wide heavy slot before granting its own, and releases it when its own slot falls free; its workers still ask only their coordinator, and while the coordinator waits for the heavy slot they queue and park as for a held slot. Coordinators without a supervisor behave as before.

**Closing.** When a coordinator reports its project done, the supervisor writes a close request; the extension forwards it to the project's own `.coord/requests/coordinator.json`, and the project's window closes the coordinator tab once its turn has ended as finished, refusing while `team.json` still has an active or parked worker or cannot be read (`coordinator.rejected.md` says why). The window stays open. A close request left over when a project window starts is discarded.

### The supervisor board (`<root>/.coord/`)

| File | Written by | Contents |
|---|---|---|
| `projects.json` | supervisor | `[{ "name", "path", "role", "state": "active" \| "done", "tests": "heavy" \| "light", "open": "window" \| "same" }]`; `path` relative to the root, one or two levels; names unique; `same` is rejected until same-window projects exist |
| `projects/<name>/brief.md` | supervisor | the project's brief for its coordinator: objective, dependencies, context, expected output, when to stop and ask |
| `handoffs/<name>.md` | supervisor | the handoff note a plain Claude session reads in the project: issue, where to look, notes |
| `requests/<name>.json` | supervisor | `{ "name": "<name>" }` opens the project (`"action": "open"` too); `{ "name": "<name>", "action": "close" }` closes its coordinator; `{ "name": "<name>", "action": "handoff" }` opens the project in a new window with a plain Claude tab reading its handoff note; rejected requests leave `<name>.rejected.md` |
| `sessions/<root prefix>-supervisor.id` | start-up hook | the supervisor's session ID, so its tab resumes the conversation |
| `test-slot.md` | supervisor | `Holder`, `Since`, `Queue` of the heavy slot, by project |
| `log.md` | supervisor | decisions, assignments and outcomes |
| `<project>/.coord/supervisor.json` | extension | `{ "project", "supervisor", "root", "brief", "tests" }`: tells the coordinator who supervises it, where its brief is and its test weight |
| `<project>/.coord/requests/coordinator.json` | extension | `{ "name": "coordinator" }` opens the coordinator tab, `{ "name": "coordinator", "action": "close" }` closes it |

## Session status

The "Claude sessions" view (its own icon in the Activity Bar, the same in every window; drag it elsewhere once if you prefer) and the status-bar item show every interactive Claude Code session on this machine, toolkit or not. Clicking the status-bar item (`🔔 2 waiting`) shows the session waiting longest; `Ctrl+Alt+N` ("Toolkit: Next waiting session") cycles through the waiting sessions in urgency order; both reach tabs in other windows like a card click does.

Warm colours mean the session needs you, from most to least urgent; cool colours mean it is progressing on its own, from most to least active.

| Colour | Status | Set by |
|---|---|---|
| red | waiting for permission / waiting for your answer | `PermissionRequest`; `AskUserQuestion`, or a turn ending with `STATUS: QUESTION` (coordinator and worker) or a final `?` |
| orange | possibly stuck | working with no event for `claudeToolkit.stuckMinutes` (default 15; read-only tools such as Read and Grep record no event) |
| yellow | finished, needs review | any other end of turn |
| green | working | a prompt or a tool result |
| blue | working in background | the turn ended while background tasks (a dev server, a long command) still run; the card shows how many |
| purple | waiting for the test slot | a worker's turn ending with `STATUS: WAITING`: it is queued for the coordinator's test slot and resumes on the grant |
| purple, play icon | holds the test slot | the worker named as `Holder` in the project's `test-slot.md`, while it validates (shown instead of slot wait, working or background; a warm status still wins) |
| purple, pause icon | parked for the test slot | a queued worker whose tab the coordinator closed to save memory; the card stays under its project with its queue place (published by the project's window) until its session runs again; clicking it offers "Resume now" |
| grey | idle | session started, no prompt yet |

Cards are grouped by project folder (each group shows how many of its sessions wait). Drag sessions within their project, and projects among projects, to arrange the view; your order is kept in every window and wins over urgency, while sessions and projects you never placed follow yours sorted by urgency (longest waiting first). "Move up" / "Move down" in a card's or project's context menu (also Shift+F10 from the keyboard) do the same without dragging. "Toolkit: Reset session order" returns to automatic sorting. Cards show the time in that status, the last tool used ("after Bash"; only finished tool calls are recorded) or the tool asking for permission, and the last line of the last message. Click a card to focus its tab, in any VS Code window: each window lists the session tabs it opened in `~/.agent-status/windows/<pid>.json`, and a click on a session held by another window brings that window to the front (by opening its folder) and asks it, through `~/.agent-status/focus/<pid>.json`, to show the tab. A card's tooltip says where its session runs; a session started by hand outside the toolkit's tabs only gets a message. Hide a card with its eye icon until the session's next event; closing a tab hides its card too. A session whose Claude process has ended (tab, terminal or window closed, crash) disappears from the view, hidden group included; sessions recorded before the hook stored process ids fall back to the 6-hour cleanup. Hidden cards are listed in the collapsed "Hidden" group at the bottom of the view, where the eye button shows one again; hiding is remembered across reloads.

The hooks are installed with `node <clone>/status/install.mjs` (see [INSTALL.md](INSTALL.md)); it backs up `~/.claude/settings.json` first and adds only its own entries, and `--uninstall` removes them. A small synchronous start-up hook (`status/turn-status-hook.mjs`) asks every interactive session to end each turn with `STATUS: QUESTION` or `STATUS: DONE`. "Toolkit: Open Claude here on startup" opens a plain `claude` tab (session `<project>-claude`, no agent, plugin or prompt) whenever the folder opens; "Toolkit: Stop opening Claude here" turns off both the plain tab and the coordinator for the folder, and forgets its kept chats.

"Toolkit: New chat" in a project group's context menu opens another plain tab in that project, named after the first free of `claude`, `claude-2`, `claude-3`… (session `<project>-<tab name>`; these names are reserved, so no worker can take them). It works without the plugin or the coordinator. The chat opens in the window that has the project's folder open, preferring this one: another window comes to the front and opens the chat through `~/.agent-status/chat/<pid>.json` (a request older than a minute is ignored); when no window has the folder open, a message asks to open it first. Every plain tab still open when the window closes, the startup `claude` tab included, is kept per folder (VS Code workspace storage) with the last session it ran that had a prompt, also after `/resume` or `/clear`, and reopens with the folder, resuming that session; a tab that never had a prompt (Claude saves no conversation before the first one), or whose session the status hooks never recorded, reopens with a new conversation. Closing a tab, or `/exit`, forgets it.

The event hook (`status/status-hook.mjs`) runs asynchronously, so sessions never wait for it, and appends one line per event to `~/.agent-status/sessions/<session_id>.jsonl`; errors go to `~/.agent-status/hook.log`. It deletes a session's file at `SessionEnd` and leaves a `<session_id>.ended` marker so late background events cannot bring the session back (a new start or resume clears it), and, when a session starts, removes files and markers idle for more than 6 hours (`STALE_HOURS` at the top of the script). Headless sessions (`claude -p`, SDK, SDD's reviewer) are skipped by the observed but undocumented `CLAUDE_CODE_ENTRYPOINT=sdk-*` value; `tests/status-entrypoint.e2e.mjs` checks it against the installed CLI. A denied permission stays red until the turn ends, because Claude Code fires no event for a denial. To keep hooks light, no event is recorded after read-only tools (Read, Grep, Glob, LS, todo updates, tool search); if one of them asks for permission (for example a file outside the project), the card stays red after you grant it until the session's next command, edit or end of turn.

## Plugin delivery

The organization's managed Claude Code policy currently allows only the official Anthropic marketplace, so the plugin is loaded from the clone with `--plugin-dir` (the extension does it; by hand: `claude --plugin-dir <clone>/plugins/toolkit`). Update with `git pull`, then reload VS Code.

**Versions.** The toolkit has one version, `version` in `vscode/package.json`, with its notes in [vscode/CHANGELOG.md](vscode/CHANGELOG.md) (also the extension's Changelog tab in VS Code). After a reload, the extension says once which version is loaded, with a "What's new" button, and the "Claude sessions" view shows it next to its title. Releases are tagged `v<version>`.

Once an admin allows the marketplace:

```
claude plugin marketplace add dserri/claude-toolkit
claude plugin install toolkit@claude-toolkit
```

and enable auto-update for `claude-toolkit` in `/plugin` → Marketplaces. The plugin declares no version of its own, so every pushed commit reaches the sessions; the toolkit version above names the releases.

## Roll back

Delete the extension link (`dserri.claude-toolkit`, or `dserri.claude-toolkit-0.0.1` if made before 1.0.0) and reload VS Code; remove a project's `.coord/` folder if you no longer want its board. Sessions started by hand work as before.

## Develop

```
node --test
node --test tests/coordinator.e2e.mjs tests/supervisor.e2e.mjs tests/status-entrypoint.e2e.mjs
```

The first runs the unit, hook, installer and `claude plugin validate` tests (`claude` must be on `PATH`). The second starts real headless sessions with a model call. Tab behaviour and the session view in VS Code are verified by hand.
