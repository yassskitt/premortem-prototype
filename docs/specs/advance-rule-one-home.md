# Spec: the backend decides whether Advance is allowed (refactor step 4 of 7)

Issue: none · Depends on: phases-late · Builder: agent · Status: queued

**Summary.** Two places decide whether the facilitator may move on. The `advance` route refuses with "Reveal the votes first" and the like, and the console works out the same refusals again from its state (`roundOn`, `notRevealed`, `tieOpen`, `notReady`) to grey out Advance and show its hint. This step makes the backend the one home for that rule (`one-home-per-decision`): one function decides, the route uses it to refuse, and the console state carries its answer. The console shows what it's told.

**Goal.** Changing when a phase may end means editing one function, and the console can't disagree with the server.

## Acceptance criteria

- [ ] **One rule.** A plain function, `advance_refusal(press_day, showing)` in `views/phases/`, takes no request and returns the refusal text or `None`. It covers every refusal `advance` makes today after parsing: writing time not over, owner not marked, sharing round not over, votes not revealed, tie not broken, not ready to print (`logic-without-transport`).
- [ ] **The route uses it.** `advance` calls `advance_refusal` inside its lock and answers `409 {"error": <text>}`, with the same texts as today.
- [ ] **The console state carries it.** `_console_state` adds `advance: {"allowed": bool, "blocked_by": [text, ...]}` for the live phase. `blocked_by` lists every refusal that applies, in the order the console's hints read today, and `allowed` is true only when it's empty and a next phase exists.
- [ ] **The console reads it.** `PressDayConsole` drives Advance and its hints from `state.advance`. `roundOn`, `notRevealed`, `tieOpen` and the `blockedBy` list are deleted. `notReadyToPrint` stays only for L4's "Go to" target.
- [ ] **`advance` drops below the budget.** With the refusals moved out, its complexity score is 20 or less.
- [ ] **`make check` passes.**

## Edge cases

- **Last phase.** `allowed` is false and `blocked_by` is empty; the console already hides Advance there.
- **Two tabs.** A stale tab still gets the route's `409` if the state changed; the route re-checks under its lock.
- **Looking back.** Advance follows the live phase, as now.

## Out of scope

- **New refusals or different texts.** The rule moves; it doesn't change.
- **L4's detail** (which item and field are missing). That's navigation on the correction view, not the rule.

## Test plan

- Backend: one test per refusal through `advance_refusal`, and console-state tests that `advance.blocked_by` matches what the route would refuse, phase by phase.
- Frontend: console tests that Advance is disabled and shows each hint when `state.advance` says so.
- Outside `make check`: `make demo`.

## Deviations

- (none yet)
