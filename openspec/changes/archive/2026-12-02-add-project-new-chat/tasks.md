# Tasks

## 1. Black-box tests

- [x] 1.1 A fresh worker writes request-derived tests for `newChatTab`, the reserved names in `isWorkerName`, `plainSessionName`/`plainArgs` with a tab name, the kept-chat helpers, `restoreChatArgs`, `promptedSessionId` and `chatWindow` (verify: they run under `node --test`).

## 2. Pure logic

- [x] 2.1 `core.js`: `plainSessionName(folder, name)`, `plainArgs({ projectFolder, name })`, `newChatTab`, reserve `claude-<number>` in `isWorkerName` (verify: `tests/new-chat-blackbox.test.mjs`).
- [x] 2.2 `core.js`: kept-chat helpers (`withChat`, `withChatSession`, `withoutChat`, `keptChats`) and `restoreChatArgs` (verify: `tests/new-chat-blackbox.test.mjs`).
- [x] 2.3 `status-core.js`: `folderName`, `chatWindow`, `promptedSessionId`; `locationLabel` reuses `folderName` (verify: `tests/new-chat-blackbox.test.mjs`).

## 3. VS Code glue

- [x] 3.1 `extension.js`: `startPlain` with a tab name, kept-chat store, restore on activation, forget on close, clear on "Stop opening", new-chat callback passed to the view (verify: manual check in VS Code).
- [x] 3.2 `sessions-view.js`: `claudeToolkit.newChat` command, chat request write and watch, report each plain tab's prompted session ID on refresh (verify: manual check in VS Code).
- [x] 3.3 `package.json`: command, "Toolkit: New chat" (same prefix as the other commands), project-group context menu entry, hidden from the palette (verify: `node --test` and manual check).

## 4. Docs

- [x] 4.1 README: New chat, names, other-window behaviour, kept chats; INSTALL.md only if setup changes (verify: review).
