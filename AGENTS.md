# claude-toolkit

Private Claude Code plugin marketplace (`claude-toolkit`) with one plugin, `toolkit`, and a companion VS Code extension: a personal proof of concept for a project coordinator that creates and follows worker sessions, and a supervisor that does the same with project coordinators across several projects. See [README.md](README.md) for setup, daily use and the board format.

## Layout

| Path | Contents |
|---|---|
| `.claude-plugin/marketplace.json` | Marketplace catalogue; plugins are listed by relative `source` |
| `plugins/toolkit/.claude-plugin/plugin.json` | Plugin manifest; no `version`, so each pushed commit reaches the sessions (releases are named by the toolkit version, see Rules) |
| `plugins/toolkit/agents/` | `coordinator`, `worker` and `supervisor` agents; their prompts define the board protocols |
| `plugins/toolkit/hooks/` | SessionStart hook (collab team-mailbox pull for the coordinator only, session records for coordinators, workers and the supervisor) and `supervisor-guard.mjs` (PreToolUse, denies the supervisor's writes outside `<root>/.coord/`) |
| `vscode/` | VS Code extension, plain CommonJS with no dependencies or build: `core.js` and `status-core.js` (pure logic, tested), `extension.js` and `sessions-view.js` (VS Code glue) |
| `status/` | Session status: `status-hook.mjs` (user-level async hook for every interactive session, writes `~/.agent-status/sessions/*.jsonl`), `turn-status-hook.mjs` (sync start-up hook adding the `STATUS:` line instruction) and `install.mjs` (adds/removes their entries in `~/.claude/settings.json` after a backup) |
| `vscode/CHANGELOG.md` | Release notes, newest first, one `## <version> - <date>` entry per release; shown in the extension's Changelog tab and by the update notice |
| `INSTALL.md` | Team setup guide, written for Claude Code to follow; keep it in step with the installer, the commands and the settings |
| `tests/` | `node --test` (unit, hooks, installer, `claude plugin validate`); `tests/*.e2e.mjs` start real headless sessions (coordinator hook context, supervisor hard block, status entrypoint) |
| `openspec/` | OpenSpec specs and changes |

## Rules

- Compatible with SDD, separate from it: never change SDD files, rules, skills or agents, never name a skill or agent `sdd`, and use SDD only through its documented commands (the hook runs the collab skill's `collab.mjs --collab pull` and nothing else). Collab follows SDD's worker-handoff split: the coordinator owns the pull and recap and writes no items; each worker skips the first-turn pull and owns its task's collab item, because only the worker runs SDD completion and commits. Briefs and the worker's status follow the handoff assignment and return fields. Everything is written in English, like SDD.
- The board formats (project board and supervisor board) live in three places that must agree: the agent prompts, `vscode/core.js` and the README tables. `tests/toolkit.test.mjs` pins the shared paths and the request shapes.
- The supervisor's hard block has three parts that must stay together: the fixed `--disallowedTools` in `core.supervisorArgs`, the `tools` allowlist in `supervisor.md` and `supervisor-guard.mjs`. The guard must stay fast and decide only for `agent_type` `toolkit:supervisor`; every other session gets no output. Project paths from `projects.json` are validated (relative, no `..`, depth 1 or 2, outside `.coord`, inside the root after resolving links, a git repository) before any file is written or window opened.
- The extension starts Claude without a shell (`shellPath` plus `shellArgs`) and only with validated worker names; never build a command line from request content. Project windows open through `vscode.openFolder` with a validated path, never a shell.
- The organization's managed policy blocks non-official marketplaces, so sessions load this clone with `--plugin-dir`: every saved file, committed or not, is live in the next session, and the extension after a VS Code reload.
- The status hook runs on every tool call of every session: it must stay asynchronous, print nothing, always exit 0 and log its errors to `~/.agent-status/hook.log`. The status rules live only in `vscode/status-core.js`; the hook just records events. The `STATUS:` instruction text exists in the worker, coordinator and supervisor prompts and in `turn-status-hook.mjs`; `tests/turn-status-hook.test.mjs` keeps them identical. The session view and the plain Claude tab must work without the plugin; only the coordinator needs it.
- Releases: the toolkit has one version, `version` in `vscode/package.json`. Every pushed commit that changes the toolkit bumps it (patch for fixes, minor for features, major for breaking changes to the boards or the setup) and adds its entry at the top of `vscode/CHANGELOG.md`; tag the release commit `v<version>`. `tests/toolkit.test.mjs` checks that the version has the newest changelog entry. The plugin keeps no `version` of its own.
- Run `node --test` before committing.
- `.gitattributes` keeps LF line endings so checkouts on Windows stay byte-identical.
