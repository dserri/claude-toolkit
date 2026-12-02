# Proposal

## Why

Today a project gets at most one plain Claude tab, opened at startup or by command. The developer wants to start another conversation in a project straight from the Claude Sessions view, including for projects open in other VS Code windows, and a teammate without the coordinator must be able to do the same.

## What Changes

- A **New chat** entry on the right-click menu of a project group in the Claude Sessions view.
- It opens a plain Claude tab (no agent, plugin or prompt) in that project, set up like the existing `claude` tab: tracked by the view, click-to-focus, title rename and status.
- Several chats per project, kept across VS Code restarts (every plain tab still open when the window closes reopens and resumes its conversation, or starts a new one when it never had a prompt): the first free of `claude`, `claude-2`, `claude-3`... with session `<project>-<tab name>`; `claude-<number>` becomes a reserved name that workers cannot take.
- When the project is open in another VS Code window, the chat opens in that window, which is brought to the front, through a per-window request file like the existing focus request. When no window has the project open, a message says so.

## Capabilities

### New Capabilities

### Modified Capabilities

- `vscode-session-launcher`: adds the New chat entry, chat naming and reserved names, the cross-window chat request and kept chats; "Stop opening Claude here" also forgets kept chats.

## Impact

- `vscode/core.js`, `vscode/status-core.js`, `vscode/sessions-view.js`, `vscode/extension.js`, `vscode/package.json`.
- New request directory `~/.agent-status/chat/`.
- Tests in `tests/new-chat-blackbox.test.mjs` and `tests/toolkit.test.mjs`; the README Claude Sessions section and INSTALL.md.
- No change to the plugin, hooks, agent prompts or installer.
