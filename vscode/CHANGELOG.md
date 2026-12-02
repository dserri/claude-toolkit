# Changelog

Each release of the toolkit (this extension, the plugin and the status hooks) gets a version here. After `git pull`, reload VS Code: the extension shows the new version once, and the "Claude sessions" view shows it next to its title.

## 1.1.0 - 2026-12-02

- Supervisor from any window: "Toolkit: Open supervisor" opens the supervisor tab in the current window, rooted at the new machine setting `claudeToolkit.supervisorRoot` (asked for once). Only one supervisor runs: a second open brings its window to the front. It resumes its last conversation.
- Handoff: for an issue in one repository the supervisor writes a note and the repository opens in a new window with a plain Claude tab that reads it; no coordinator unless you ask.
- Removed "Toolkit: Enable supervisor in this folder" and the supervisor autostart in a root window. A root enabled with 1.0.0 keeps its board: open it with the new command.

## 1.0.0 - 2026-12-02

First versioned release.

- Claude sessions view: live, colour-coded status of every Claude session, status-bar count, `Ctrl+Alt+N` for the next waiting session, click to focus a session in any window, `STATUS:` line at the end of every turn.
- Plain Claude tabs: open Claude with a folder, more chats from a project group with "New chat", kept across restarts.
- Coordinator: creates and briefs worker sessions in their own tabs, grants the test slot one validation at a time, parks queued workers and resumes them on the grant, closes done workers once their turn ends.
- Supervisor: runs from a folder holding several projects, briefs and opens each project's coordinator in its own window, shares a machine-wide heavy test slot and closes coordinators when their project is done; it cannot run commands or write outside its own board.
- Update notice: after a reload the extension says which version is loaded, with a link to this changelog.
