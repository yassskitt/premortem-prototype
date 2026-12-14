# Spec: the backend decides whether Advance is allowed (refactor step 6 of 8)

Issue: none · Depends on: phases-late · Builder: agent · Status: queued

**Summary.** Two places decide whether the facilitator may move on. The `advance` route refuses ("Reveal the votes first" and the like), and the console works out the same refusals again (`roundOn`, `notRevealed`, `tieOpen`, `notReady`) to grey out Advance and give its hint. This step gives the rule one home in the backend (`one-home-per-decision`), and the console shows what it's told. The console's top component and its check list come within budget, which empties the exceptions list. One visible change: the route's refusals lose their final full stop, so they match the hints.

**Goal.** Changing when a phase may end means editing one function, and the console can't disagree with the server.

## Acceptance criteria

- [ ] **One rule.** `advance_refusals(press_day, showing)` in `views/phases/` takes no request and returns a list of refusal texts, empty when the phase may end. It covers every refusal `advance` makes after parsing: writing time not over, owner not marked, sharing round not over, votes not revealed, tie not broken, not ready to print. The texts are the console's current hints, without a full stop (`logic-without-transport`).
- [ ] **The route uses it.** `advance` calls it under its lock and answers `409` with the first refusal. The writing-time check moves under the lock with the rest.
- [ ] **The console state carries it.** `_console_state` adds `advance: {"allowed": bool, "blocked_by": [text, ...]}` for the live phase, with `allowed` true only when `blocked_by` is empty and a next phase exists. `ConsoleState` in `api.ts` and the console fixture in `testApi.ts` gain the field.
- [ ] **The console reads it.** Advance's disabled state, its hints, its button style (secondary while blocked, primary otherwise, which is today's `roundOn` case) and the L3 "Move on" check all read `state.advance`. `roundOn`, `notRevealed`, `tieOpen` and `blockedBy` are deleted. `notReadyToPrint` stays for L4's "Go to" target. Advance's per-phase label and caption move into the registry as each entry's `advanceLabel`.
- [ ] **Within budget.** The console's sidebar and Advance bar move out of `PressDayConsole` into components of their own, so `PressDayConsole` and `liveChecks` each score 20 or less. The exceptions list is empty and is deleted.
- [ ] **`make check` passes.** Tests that assert the old full stops change to the new texts.

## Edge cases

- **Last phase.** `allowed` is false and `blocked_by` is empty; Advance is hidden there, as today.
- **A stale tab.** It still gets the route's `409`, because the route re-checks under its lock.
- **Looking back.** Advance follows the live phase, as today.

## Out of scope

- **New refusals.** The rule moves; only the full stops change.
- **L4's detail** (which item and field are missing). That's navigation on the correction view.

## Test plan

- Backend: one test per refusal through `advance_refusals`, and a test per phase that `advance.blocked_by` matches what the route refuses.
- Frontend: console tests that Advance is disabled, styled and hinted from `state.advance`.
- Outside `make check`: `make demo`.

## Deviations

- (none yet)
