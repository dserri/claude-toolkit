# Proposal

## Why

SDD 0.3.0-rc.80 moved team collaboration into its own `collab` skill, whose canonical pull is `collab/scripts/collab.mjs --collab pull`, and defined who owns the pull and collab items when a controller hands work to workers. The toolkit still calls the old `sdd/.../complete-change.mjs` entry point, and its workers pull on their own first turn with no rule on who claims and closes items, so a project with a team mailbox gets repeated recaps and unowned items.

## What Changes

- The coordinator's start-up hook runs the collab skill's pull (`~/.claude/skills/collab/scripts/collab.mjs`) instead of SDD's compatibility entry point; its messages name the collab pull.
- The coordinator owns the team pull and recap: at start-up (hook) and at task boundaries (a new goal from the developer, a worker reporting done), and it names the collab item, if any, in the worker's brief. It writes nothing to the collab store itself.
- Each worker skips the first-turn pull and recap, and owns the collab item of its task under the collab skill's approved-work rules: claim before editing, `blocked` when stopping, `fixed`/`done` with the commit, and the item as `collabItem` in SDD completion.
- Briefs follow SDD's worker-handoff assignment fields, and the worker's status and final report follow its return fields.
- Documentation drops the outdated SDD notes (entry point, flashing windows fixed in rc.80).

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `project-coordinator`: start-up recap uses the collab pull; coordinator pulls at task boundaries; workers skip the pull and own their collab item; briefs and reports follow the handoff fields.

## Impact

`plugins/toolkit/hooks/session-start.mjs`, `plugins/toolkit/agents/coordinator.md`, `plugins/toolkit/agents/worker.md`, tests (`session-start-hook`, `coordinator-blackbox`, `coordinator.e2e`, `toolkit`), `AGENTS.md`, `README.md`, `INSTALL.md`. Requires SDD 0.3.0-rc.80 or later with the collab skill installed; nothing in SDD changes.
