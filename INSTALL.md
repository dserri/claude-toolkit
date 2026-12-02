# Installing claude-toolkit

Instructions for a developer, or for Claude Code acting for one. Follow the steps in order, run the verification at the end of each step, and stop and report if a step fails. Do not change anything not listed here.

There are three parts. Install **Part 1** for the session view; add **Part 2** only if you want the coordinator workflow, and **Part 3** only if you also want the supervisor.

| Part | What you get | Needs |
|---|---|---|
| 1. Claude sessions | "Claude sessions" view with colour-coded status of every Claude session, status-bar count, `Ctrl+Alt+N` to jump to waiting sessions, click to focus a session in any VS Code window, `STATUS:` line in every session, optional automatic Claude tab when a folder opens | VS Code extension link + status hooks |
| 2. Coordinator | A coordinator session per project that creates and briefs worker sessions | Part 1 + enabling the coordinator per folder |
| 3. Supervisor | A supervisor session in a folder holding several projects, opening and briefing each project's coordinator in its own window | Part 2 + "Toolkit: Open supervisor" with the `supervisorRoot` setting |

## Prerequisites

Check each one and stop if it is missing:

- VS Code: `code --version`
- Claude Code CLI on `PATH`: `claude --version`
- Node.js 20 or newer: `node --version`
- Git, with read access to `github.com/dserri/claude-toolkit` (private: ask its owner for access): `git ls-remote https://github.com/dserri/claude-toolkit.git`

## Part 1: Claude sessions

### 1.1 Clone

Clone into a stable folder; the hooks and the extension point at it, so do not move it afterwards. Below, `<clone>` is that absolute path.

```
git clone https://github.com/dserri/claude-toolkit.git <clone>
```

Verify: `<clone>/vscode/package.json` and `<clone>/status/install.mjs` exist.

### 1.2 Link the VS Code extension

Windows (PowerShell):

```
New-Item -ItemType Junction -Path "$env:USERPROFILE\.vscode\extensions\dserri.claude-toolkit" -Target "<clone>\vscode"
```

macOS / Linux:

```
ln -s "<clone>/vscode" ~/.vscode/extensions/dserri.claude-toolkit
```

Verify: `code --list-extensions --show-versions` lists `dserri.claude-toolkit@<version>`, the `version` in `<clone>/vscode/package.json`. A link made before 1.0.0 is named `dserri.claude-toolkit-0.0.1`; it keeps working and needs no change.

### 1.3 Install the status hooks

```
node <clone>/status/install.mjs
```

It backs up `~/.claude/settings.json` (printing the backup path) and adds only its own hook entries; existing settings and hooks stay unchanged. Running it again changes nothing.

Verify: `~/.claude/settings.json` has entries running `status-hook.mjs` (marked `"async": true`) for `SessionStart`, `UserPromptSubmit`, `PreToolUse`, `PermissionRequest`, `PostToolUse`, `PostToolUseFailure`, `Stop`, `SessionEnd`, and one `SessionStart` entry running `turn-status-hook.mjs`.

### 1.4 Reload VS Code

In every open VS Code window: Command Palette → "Developer: Reload Window". Claude sessions already running are not tracked until restarted; new ones are.

Verify, with the developer:
- The Activity Bar (left icon strip) shows a "Claude sessions" icon (three stacked bars). To place it under the Explorer, drag it there once; VS Code remembers the order for all windows.
- The status bar shows `none waiting` or `N waiting`.
- A new Claude session (`claude` in a terminal) appears as a card within seconds and ends its turns with `STATUS: DONE` or `STATUS: QUESTION`.

### 1.5 Optional: open Claude automatically in a folder

Open the project folder, then Command Palette → "Toolkit: Open Claude here on startup". A `claude` tab opens now and every time VS Code opens that folder. To start another conversation, right-click the project in the "Claude sessions" view → "Toolkit: New chat" (tabs `claude-2`, `claude-3`…). Chat tabs still open when VS Code closes reopen with the folder and continue their conversation (a tab that never got a prompt starts a new one); a tab you close is forgotten. To switch to an earlier conversation, use `/resume`. "Toolkit: Stop opening Claude here" turns it off.

## Part 2: Coordinator (optional)

Requires Part 1. In the project folder: Command Palette → "Toolkit: Enable coordinator in this folder". It records the folder on this machine, creates `.coord/` (excluded from Git through `.git/info/exclude`) and opens a `coordinator` tab. From then on the coordinator opens with the folder; tell it the goal and it creates worker tabs, then talk to each worker in its own tab; the coordinator keeps them aligned, hands out the test slot one validation at a time and closes them when done. The team recap needs SDD 0.3.0-rc.80 or later with its `collab` skill (`~/.claude/skills/collab`); without it the coordinator says the pull failed and carries on. See README.md for how it works. Sessions load the toolkit plugin from the clone automatically; no plugin install is needed.

## Part 3: Supervisor (optional)

Requires Part 2. In any VS Code window: Command Palette → "Toolkit: Open supervisor". The first time, pick the folder that holds your projects (for example `P:\repos` or `P:\repos\<client>`); it is saved as the machine setting `claudeToolkit.supervisorRoot`. The command creates `<root>/.coord/projects.json` and opens a `supervisor` tab in the current window. Tell it the goal; it proposes the impacted projects, and for each you agree `tests` (`heavy` or `light`) and `open` (`window`). Each agreed project opens in a new VS Code window with its coordinator. For an issue in one repository it hands off instead: the repository opens in a new window with a plain Claude tab that reads the supervisor's note.

Verify: the `supervisor` tab answers with a summary of an empty board, and asking it to run a shell command is refused. See README.md for the hard block and the board.

## Settings

All machine-scoped, under `claudeToolkit.` in VS Code settings:

| Setting | Default | Meaning |
|---|---|---|
| `workerLayout` | `beside` | Coordinator workers open beside the coordinator, or `tabs` for full-width tabs |
| `parkQueuedWorkers` | `true` | The coordinator closes workers waiting in the test-slot queue and resumes them on the grant; `false` keeps them open |
| `stuckMinutes` | `15` | Minutes without events before a working session shows as possibly stuck (read-only tool calls such as Read or Grep produce no events) |
| `claudePath` | `claude` from `PATH` | Claude Code executable |
| `pluginDir` | `<clone>/plugins/toolkit` | Toolkit plugin folder (coordinator, workers and supervisor) |
| `supervisorRoot` | empty | Folder holding your projects, where the supervisor runs; empty: "Toolkit: Open supervisor" asks for it once |

## Updating

```
git -C <clone> pull
node <clone>/status/install.mjs
```

Re-running the installer after a pull is required whenever the hook entries change; it replaces only the toolkit's own entries.

Then reload VS Code windows. The extension shows once which version is now loaded, with a "What's new" button for `vscode/CHANGELOG.md`; the "Claude sessions" view shows the version next to its title.

## Uninstalling

```
node <clone>/status/install.mjs --uninstall
```

Then delete the extension link (`~/.vscode/extensions/dserri.claude-toolkit`, or `dserri.claude-toolkit-0.0.1` for a link made before 1.0.0), reload VS Code, and optionally delete `~/.agent-status/`. "Toolkit: Stop opening Claude here" before uninstalling removes a folder's automatic start.

## Troubleshooting

- **No cards appear:** the session was started before the hooks were installed (restart it), or the folder's workspace trust was not accepted (Claude Code runs hooks only in trusted folders). Hook errors are logged to `~/.agent-status/hook.log`.
- **Headless sessions** (`claude -p`, SDK, SDD's reviewer) are skipped on purpose.
