# Design

## Context

See proposal.md for motivation. Relevant current state:

- Requests: `core.validateRequest` accepts `{ name }` or `{ name, action: open | close }`; `extension.js` opens tabs, or keeps a pending close per session name checked every 2 s by `core.closeDecision`, which closes on a turn that ends as finished and cancels on a question, slot wait, background tasks or a new prompt.
- A worker waiting for the slot ends its turn with `STATUS: WAITING`; the status hook records `waits: true` on that Stop and `status-core` shows it as `slot` (purple).
- When a Claude process ends, the status hook deletes the session's events file at SessionEnd and the view drops sessions whose pid is gone (`dropEnded`). A closed worker therefore leaves nothing in `~/.agent-status/sessions/`: a parked card must come from the board, not from status files.
- Each window publishes `~/.agent-status/windows/<pid>.json` (`pid`, `folder`, `sessions`, `pids`) and every window's view reads all of them. Cross-window actions go through small request files (`focus/<pid>.json`; new-chat adds `chat/<pid>.json`).
- This change is implemented on top of the new-chat change, which touches the same files.

## Goals / Non-Goals

**Goals:** free a queued worker's process while it waits, resume it with the slot on the grant, keep it visible, never cut off a turn or a worker that still needs the developer.

**Non-Goals:** parking workers for any reason other than the test-slot queue; parking the coordinator; changing the status hooks; a parked card for projects not open in any window (their coordinator is not running either, so no grant can happen).

## Decisions

- **Two new request actions.** `park` and `grant`, beside `open` and `close`; the request shape stays `{ name, action }` with nothing else, so existing coordinators and tests keep working. Chosen with the developer over a `reason` field on close/open, which would make every request carry two optional fields.
- **Park decision reuses the close rule.** `closeDecision` gains the status that may close: `finished` for close, `slot` for park. A Stop with `waits` closes a park; a Stop that asks, finishes or leaves background tasks cancels it, as does a new prompt. Working, stuck or permission wait; no events (session ended) or an idle session that never started a turn closes, as for close. Pending parks share the pending-close map and timer, with the action stored on the entry so the note names the right reason. An open or grant request deletes a pending entry, as open already does for close.
- **No queue-place message when parking.** The coordinator writes the park request instead of messaging the queued worker its place: a message would start a new turn in the worker and cancel the park. The place is visible in `test-slot.md` and on the card. If the park is cancelled or switched off, the coordinator sends the place then.
- **Grant prompt is fixed.** `grantWorkerArgs` builds `--resume <recorded id> … --agent toolkit:worker` plus a constant prompt; it requires a recorded session id (validated UUID) and rejects otherwise, because resuming by name could pick another session. The brief check applies like open.
- **`parked` lives in `team.json`.** Chosen with the developer over a separate file: one coordinator-written record, `activeWorkers` already filters on `active`, so start-up skips parked workers with no code change in that path. A parked worker whose park was cancelled goes back to `active` (coordinator rule, like a cancelled close).
- **Parked cards are published by the project's window.** The window that opened the project reads `.coord/team.json` and `.coord/test-slot.md` (pure `core.parkedWorkers(teamJson, slotText)` → `[{ name, sessionName, place }]`), watches both files, and adds `parked` to its window file. Every view builds parked cards from the live window entries (`status-core.parkedCards(windows, sessions)`), dropping any whose session name has a live session. This keeps board reading inside the window that owns the board and costs other windows nothing new to read. Alternative: each view reads every project's board directly; rejected because a view does not know other projects' paths except through the registry and would duplicate the watchers.
- **Card look.** A `parked` entry in `STATUS` (purple like the slot wait, rank with the cool statuses, not waiting) with a `debug-pause` icon instead of the filled circle; description `parked for the test slot · 2nd in queue`. No duration: nothing records when parking happened, and inventing one adds state.
- **Slot holder look.** The project's window also publishes `holder` (the holder's session name from `test-slot.md`, via pure `core.slotHolder`) in its window file; `status-core.withSlotHolders` turns the matching live, titled session from `slot`, `working` or `background` into `testing` (play icon, purple). Needed because the grant arrives as a cross-session message, whose turn the status hook does not record, so the holder kept its slot-wait look. Warm statuses are not overridden, so a holder that needs the developer still shows it.
- **Left click.** Shows an information message with "Resume now", chosen with the developer. Resume now in the project's window calls `resumeWorkerArgs` (no prompt) through `openTab`; in another window it writes `~/.agent-status/resume/<pid>.json` with `{ worker, at }` and raises that window like a focus request; the receiver validates the worker name, checks that it is `parked` on its own board and opens it. Request content only ever names a worker that the receiver validates; it never reaches a command line.
- **Switch-off is a VS Code setting.** `claudeToolkit.parkQueuedWorkers` (boolean, default true, machine scope). Checked when a park request arrives; rejected with a note so the coordinator, which cannot read VS Code settings, learns it from the existing rejection channel. Chosen with the developer over a board flag.
- **Worker readiness is the worker's rule.** The extension can only see turn boundaries (the status hook records nothing during a long Bash command), so whether a worker still has actions to run is its own responsibility: it ends a turn with `STATUS: WAITING` only when waiting is all that is left. The park decision then only adds the turn-end guarantee.

## Risks / Trade-offs

- [The grant arrives while the park is still pending] → the grant request cancels the pending park and is rejected because the tab is open; the coordinator then messages the grant (spec: grant rejected).
- [The developer resumes a parked worker early and VS Code restarts] → it is still `parked`, so it does not reopen automatically; its card shows parked and offers resume again. Accepted: the coordinator resumes it on the grant.
- [Heavy-slot projects (supervisor, not landed yet)] → a worker waiting for the supervisor's heavy slot waits for the coordinator's grant the same way and can be parked by the same rule; the coordinator prompt line for that case is added when the supervisor change and this one meet, coordinated by the coordinator.
- [Status hooks not installed] → no events means the park closes at once, as close already does; the README notes the hooks dependency.
- [`team.json` or `test-slot.md` unreadable or being written] → `parkedWorkers` returns the previous list on a parse error, so a half-written file never empties or invents parked cards.

## Migration Plan

None: existing boards have no `parked` entries, and old request shapes keep their meaning. Rollback is reverting the commit; any worker left `parked` is then neither reopened nor shown until the coordinator sets it `active`.
