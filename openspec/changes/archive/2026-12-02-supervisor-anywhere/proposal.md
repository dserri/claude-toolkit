# Proposal: supervisor from any window, with handoffs

## Why

Part A runs the supervisor in a VS Code window opened on the root folder, so the developer keeps a whole window open just for one chat. The planned launcher (Part A2) needs the same thing: a tab rooted at `P:\repos` from any window. The developer chose to merge both into one supervisor tab (2026-12-02).

## What Changes

- New machine setting `claudeToolkit.supervisorRoot` and command "Toolkit: Open supervisor": the supervisor tab opens in the current window, rooted at that folder, created on first use (`<root>/.coord/`). Without the setting the command asks for the folder once and saves it.
- One supervisor per machine: when its session already runs in another window, the command focuses that tab instead of opening a second one.
- Reopening resumes the last supervisor conversation, like workers: the start-up hook also records the supervisor's session ID in `<root>/.coord/sessions/`.
- The window holding the supervisor tab handles `<root>/.coord/requests/` while the tab is open, then stops.
- Handoff (the launcher's job): for an issue in one repository the supervisor writes `<root>/.coord/handoffs/<name>.md` and requests `{ "name": "<name>", "action": "handoff" }`; the extension opens the repository in a new window with a plain Claude tab whose fixed prompt reads that note. A coordinator opens only when the developer asks, through the existing open request with a brief.
- **BREAKING**: "Toolkit: Enable supervisor in this folder" and the supervisor autostart in a root window are removed; the one-role rule now compares the configured root with coordinator projects. A root enabled with Part A keeps its board; open it with the new command.
- Version 1.1.0 with its changelog entry.

## Capabilities

### New Capabilities

none

### Modified Capabilities

- `project-supervisor`: supervisor role (handoffs), board (`handoffs/`, `sessions/`).
- `vscode-session-launcher`: enabling a supervisor removed, one role per folder based on the root setting; supervisor session (setting, command, single instance, resume, request watching while open); handoff requests; Stop opening no longer mentions the supervisor.
- `project-coordinator`: the session record also covers the supervisor.

## Impact

`vscode/core.js`, `extension.js`, `sessions-view.js` (focus a running session by name), `package.json`, `CHANGELOG.md`; `plugins/toolkit/agents/supervisor.md` and `hooks/session-start.mjs` (drafts the developer applies); README, INSTALL.md, AGENTS.md; tests.
