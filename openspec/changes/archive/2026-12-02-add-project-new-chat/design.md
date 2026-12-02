# Design

## Context

Groups in the Claude Sessions view are keyed by the project folder's name (the status hook records only the last path segment), so the full path has to come from the window registry `~/.agent-status/windows/<pid>.json`, which already holds each live window's folder. The startup plain tab (`startPlain`) is opened through `openTab` with role `plain`, which tracks it in `tabsBySession` and `plainTabs`; everything the view does for plain tabs (focus, rename, hide on close) follows from that tracking.

## Goals / Non-Goals

- Goals: several plain chats per project from the view; same tab behaviour as the startup tab; works for projects open in other windows.
- Non-goals: chats for projects no window has open.

## Decisions

### Resolve the project through the window registry

`status-core.chatWindow(project, ownPid, windows)` returns this window when its folder name matches, otherwise the first other live window that matches, otherwise none. Matching uses the folder-name rule of the status hook (last segment, either separator), shared with `locationLabel`.

Alternative: record the full path in the status events. Rejected: it changes `status/` (out of scope) and would only help for projects no window has open, where opening a chat in an unrelated window is not wanted anyway.

### Other window: request file (chosen with the developer)

- **Request to that window (chosen).** Write `~/.agent-status/chat/<pid>.json` and raise the window with `vscode.openFolder(folder, { forceNewWindow: true })`, exactly like the focus request. The chat lives in its project's window, so the IDE integration (open files, diffs) refers to the right workspace. Cost: one more watched file per window; a window running an older extension only comes to the front.
- Open here with `cwd` set to the other project: no messaging, but the chat is bound to the wrong workspace.
- Only raise the window: simplest, but two steps for the developer.

The request carries no names or paths, only its time (`{ "at": <ms> }`): the receiver opens a chat in its own folder, so nothing from the file reaches a command line. The receiver deletes the file and acts only on a request at most a minute old (`status-core.freshChatRequest`); each window also deletes its own request file when it starts. A file left by a window on an older extension, or for a process id since reused, therefore never opens a chat.

### Security and data boundaries

- Cross-process trigger: any local process able to write `~/.agent-status/chat/<pid>.json` can make that window open a plain chat in its own folder, the same trust level as the existing focus request (the user's own home directory). It cannot choose the folder, the name or any argument.
- Command lines: chat tabs start Claude without a shell, with `--name <project>-<claude|claude-N>` or `--resume <UUID>`; both values pass `isChatName` and the session-ID pattern before use, also when read back from storage.
- Coordinator contract: `isWorkerName` now rejects `claude-<number>`; a coordinator request for such a worker is rejected like `claude`. No existing worker name is affected unless it used that pattern; such a worker in `team.json` would no longer reopen at start-up, accepted because coordinators name workers by their task and none uses that pattern.
- Stored data: `workspaceState.openChats` (per folder, VS Code storage, never in the repository) holds `{ name, sessionId }` only; entries are validated on every read and dropped when invalid. "Stop opening Claude here" clears it; uninstalling the extension leaves it with VS Code's workspace storage. `~/.agent-status/chat/` holds at most one short-lived file per window and is removed with `~/.agent-status/` on uninstall.
- Rollout: no migration. Older windows ignore the chat directory and only come to the front; their leftover file is deleted by the next window with that process id or ignored once older than a minute.

### Names

`core.newChatTab(projectFolder, isTaken)` walks `claude`, `claude-2`, ... and returns the first `{ name, sessionName }` the caller does not report as taken. The extension reports a name as taken with the existing `core.tabAlreadyOpen` check (open tab names plus the tracked terminal of that session), so a renamed `claude-2` tab still holds its slot. `plainSessionName` and `plainArgs` take the tab name, defaulting to `claude`, so the startup tab is unchanged. `isWorkerName` rejects `claude-<number>`, so a worker session can never collide with a chat session.

### Opening

`startPlain` takes the tab name; `registerSessionsView` receives a callback that picks the name and opens the chat in the window's folder, used by both the menu entry and the chat request. No shell: `terminalOptions` with `shellPath`/`shellArgs` as today.

### Kept chats (added at the developer's request: mainly for users without the coordinator)

- **Store:** `context.workspaceState` key `openChats`, a list of `{ name, sessionId }` for this folder. Pure helpers in `core.js` add, update, remove and validate entries (`name` must be `claude` or `claude-<number>`, `sessionId` a session UUID); invalid entries are dropped, so nothing unvalidated reaches the command line.
- **Add:** whenever a plain tab opens (startup tab, New chat, restore).
- **Session ID:** the view already maps each tab's process ID to its terminal and each session's events to a process ID; on refresh it reports the session each plain tab runs once that session has had a prompt (`status-core.promptedSessionId`: a session never leaves `idle` before its first prompt), and the extension stores it when it changed. A `/resume` or `/clear` followed by a prompt therefore moves the record to the newest session. Claude saves a conversation only after its first prompt, so recording an unused session would make the restore resume a conversation that does not exist; Claude would exit and the startup tab would be lost (found in the developer's manual check). This needs the status hooks, as the view does.
- **Forget:** on `onDidCloseTerminal`, when the exit reason is `User` (tab closed) or `Process` (Claude exited); a window shutdown (`Shutdown`) or no event keeps the entry. "Stop opening Claude here" clears the list.
- **Restore:** on activation, before the startup mode runs, every kept chat reopens with `--resume <session ID>`, or as a new conversation under its name (`--name <project>-<tab name>`) when no prompted session was recorded (`core.restoreChatArgs`); the startup `claude` tab is then already open and not opened fresh. Restore runs whatever the startup mode, so chats in a coordinator folder come back too.
- Alternative: rely on VS Code's terminal persistence. Rejected: the toolkit's tabs are transient on purpose (a revived terminal would run a stale command line and lose tracking).

## Risks / Trade-offs

- [The exit reason on window close is not `Shutdown` on some platform] → chats would be forgotten instead of kept; covered by the manual restart check.
- [No status hooks] → no session is recorded and every kept tab reopens with a new conversation; earlier ones stay reachable with `/resume`.
- [`/resume` to another conversation without a prompt before the restart] → the tab reopens on the last prompted conversation.
- [Two open folders with the same name] → groups already merge them; the chat opens in this window if it matches, else the first match. Same limitation as the existing grouping.
- [Target window runs an older extension] → it comes to the front without a chat; the developer uses New chat there.
