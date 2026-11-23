# Design

## Context

SDD rc.80 rules this change follows (installed `collab/SKILL.md`, `collab/references/collaboration.md` "Approved work" and "Team mailbox", `sdd/references/coordination.md` "Worker handoffs"): the canonical pull is `collab.mjs --collab pull`, and `complete-change.mjs --collab` stays a compatible forwarder; a session-start hook's result is reused instead of pulling twice; under a handoff the controller owns the pull and recap and the worker skips them; with a mailbox, SDD completion requires `collabItem`, a claimed item owned by the session that completes.

## Goals / Non-Goals

**Goals:** the developer's "Split" decision: coordinator owns the pull and recap, each worker owns its task's item because only the worker runs SDD completion and commits.

**Non-Goals:** changing SDD; letting the coordinator write collab items; adding a hook for workers; changing the board files, the extension or the status view.

## Decisions

- **Keep the start-up hook, retarget it.** collab has no hook of its own; its first-turn pull is an instruction. The hook keeps the recap in context before the coordinator's first turn with no model tool call, and the collab skill accepts a hook result. Path: `~/.claude/skills/collab/scripts/collab.mjs`, the managed discovery link the SDD installer creates next to `sdd`. No fallback to the old entry point: rc.80 installs both skills together, and a missing collab skill is reported like a missing script today.
- **Workers own items, not the coordinator.** The rc.80 handoff model gives items to the controller, but here the worker, not the coordinator, runs SDD completion, which refuses mailbox work without a `collabItem` claimed by the completing session. The coordinator still owns the pull and recap and names the item in the brief.
- **Worker skip lives in the prompt.** The global first-turn instruction tells every session to pull; the worker prompt states that it is a handoff worker whose coordinator owns the pull, which is the rc.80 rule. A hook message for workers was rejected as extra machinery for the same instruction.
- **Handoff fields as brief headings.** The coordinator writes the assignment fields as short headings in `brief.md`; `status.md` keeps `State/Summary/Next` (nothing parses it) and adds `Checks` and `Open`.

## Risks / Trade-offs

- [A worker still pulls because the global instruction wins] → the prompt names the rule explicitly; a stray pull is harmless (read-only, recap only).
- [Collab skill not installed while SDD is] → the hook reports the missing script in one line, as before.
