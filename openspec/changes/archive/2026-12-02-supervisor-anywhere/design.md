# Design

## Root and tab

- `claudeToolkit.supervisorRoot` is machine-scoped. The command validates it (absolute, an existing folder) before anything runs; when empty, a folder picker asks once and saves the choice to the user settings.
- The tab is the existing `supervisor` tab (`core.supervisorArgs`, cwd = root), so the hard block is unchanged: the guard derives the board from the session's cwd.
- First use creates `<root>/.coord/` with `projects.json` `[]`, `projects/` and `handoffs/`, and excludes `.coord/` from Git when the root is a repository (as Part A's enable did).

## One supervisor

The session view already knows every live session and which window holds its tab, and can ask another window to focus a tab (`focus/<pid>.json`). The command looks for a live session named `<root prefix>-supervisor`: if it is in this window, it focuses the tab; in another window, it sends that window a focus request; otherwise it opens the tab. No lock file.

## Resume

`session-start.mjs` records `toolkit:supervisor` sessions like coordinators and workers, in `<cwd>/.coord/sessions/<session name>.id`. `core.supervisorArgs` takes the recorded ID: with one it resumes (`--resume <id>` plus the same fixed flags, `--disallowedTools` included); without one it starts new with the fixed prompt.

## Requests while open

Opening the tab starts a watcher on `<root>/.coord/requests/` (and handles files already there); closing the tab disposes it. Requests written while no supervisor tab is open wait until the next open.

## Handoff

- Request `{ "name": "<name>", "action": "handoff" }`, validated like an open request (the `projects.json` entry, path rules, git repository) plus `<root>/.coord/handoffs/<name>.md` must exist. The project is not enabled and gets no `.coord/`.
- The extension stores the pending handoff under its own global-state key per folder (`pendingHandoff:<folder key>` → `{ notePath, at }`), so windows never rewrite a shared list, and opens the folder in a new window. That window, on activation, reads and removes its folder's key and, when the entry is at most two minutes old, opens the `claude` chat with the fixed prompt `Read the handoff note at <note path> and work on the issue it describes with me.` The note path is built from the validated root and name, never from request or note content.
- A handoff to a folder already open in a window: VS Code focuses that window and activation does not rerun, so no tab starts and the entry expires after two minutes; the supervisor tells the developer. Accepted limit.

## One role per folder

The supervisor root and a coordinator project stay separate folders: "Toolkit: Open supervisor" refuses a root that runs a coordinator, and "Enable coordinator" refuses the configured root, so one `.coord/requests/` is never read by both handlers.

## Removed

`claudeToolkit.enableSupervisor`, the `supervisorFolders` record and `startMode`'s supervisor branch go. Stored `supervisorFolders` values are ignored. A Part A root keeps its board and opens with the new command.

## Version

1.1.0: minor, because the removed command only existed in 1.0.0 for one day and boards are unchanged.
