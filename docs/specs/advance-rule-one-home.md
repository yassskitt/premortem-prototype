# Spec: the backend decides whether Advance is allowed (refactor step 6 of 8)

Issue: none · Depends on: phases-late · Builder: agent · Status: built

**Summary.** Two places decide whether the facilitator may move on. The `advance` route refuses ("Reveal the votes first" and the like), and the console works out the same refusals again (`roundOn`, `notRevealed`, `tieOpen`, `notReady`) to grey out Advance and give its hint. This step gives the rule one home in the backend (`one-home-per-decision`), and the console shows what it's told. The console's top component comes within budget, which empties the exceptions lists, and they're deleted. Two visible changes: the route's refusals lose their final full stop, so they match the hints, and a blocked Advance is secondary in 04, 07 and 08, as it already is in 05.

**Goal.** Changing when a phase may end means editing one function, and the console can't disagree with the server.

## Acceptance criteria

- [x] **One rule.** `advance_refusals(press_day, showing)` in `views/phases/advance.py` takes no request and returns a list of refusal texts, empty when the phase may end. It covers every refusal `advance` makes after parsing and the last-phase check: writing time not over, owner not marked, sharing round not over, votes not revealed, tie not broken, not ready to print. The texts are the console's current hints, without a full stop (`logic-without-transport`).
- [x] **The route uses it.** `advance` calls it under its lock and answers `409` with the first refusal. The writing-time check moves under the lock with the rest. "this is the last phase" and "the press day has already moved on" are unchanged.
- [x] **The console state carries it.** `_console_state` adds `advance: {"allowed": bool, "blocked_by": [text, ...]}` for the live phase, with `allowed` true only when `blocked_by` is empty and a next phase exists. `ConsoleState` in `api.ts` gains the field. `consoleData` in `testApi.ts` defaults it to `{ allowed: true, blocked_by: [] }`, 02's real value, and doesn't work it out from the other fields; a test that needs Advance blocked sets it.
- [x] **The console reads it.** Advance's disabled state, its hints, its button style (secondary while `blocked_by` isn't empty, primary otherwise) and L3's hint and "Move on" button all read `state.advance`. `roundOn`, `notRevealed`, `tieOpen`, `notReady` and `blockedBy` are deleted. `notReadyToPrint` stays for L4's "Go to" target.
- [x] **What Advance shows moves into the registry.** Each entry may give three fields, and a phase without them shows what other phases show today:
  - `advanceLabel`: the button's text ("Show the headline →" in 02, "Go on the record" in 04, "Put it together" in 05; otherwise "Advance to [code] [name]");
  - `advanceCaption(state)`: the line under the button (04's `writingOverCaption`, which moves to the 04 folder);
  - `advanceNextKicker`: true in 05, for the dim "Next · [code] [name]" kicker above it.
- [x] **Where Advance shows is unchanged.** It's hidden in 03, on the last phase and while looking back, as today. In 03, L3 has no "Move on" button, as today.
- [x] **Within budget.** The console's sidebar and Advance bar move out of `PressDayConsole` into components of their own, so it scores 20 or less.
- [x] **The exceptions lists go.** With both lists in `frontend/src/budget.ts` empty, `COMPLEXITY_EXCEPTIONS` and `FILE_LINE_EXCEPTIONS` are deleted, with the exception logic in `overBudget` and its test in `budget.test.ts`. The backend's empty `FILE_LINE_EXCEPTIONS` in `config/test_budget.py` goes the same way, with the exception logic in `over_budget` and its test. Every figure is then held to the limit alone.
- [x] **`make check` passes.** Tests that assert the old full stops or the old primary style change to the new ones.

## Edge cases

- **Last phase.** `allowed` is false and `blocked_by` is empty; Advance is hidden there, as today.
- **A stale tab.** It still gets the route's `409`, because the route re-checks under its lock.
- **Looking back.** Advance follows the live phase, as today.

## Out of scope

- **New refusals.** The rule moves; only the full stops and the blocked style change.
- **L4's detail** (which item and field are missing). That's navigation on the correction view.

## Test plan

- Backend: one test per refusal through `advance_refusals`, and a test per phase that `advance.blocked_by` matches what the route refuses.
- Frontend: console tests that Advance is disabled, styled and hinted from `state.advance`, and that the budget test still fails a function or file over the limit.
- Outside `make check`: `make demo`.

## Deviations

- **The spec was revised after a fact-check.** It now records the secondary blocked button in 04, 07 and 08 as a second visible change, keeps L3 without "Move on" in 03, targets `PressDayConsole` alone for complexity (`liveChecks` came within budget in step 3), deletes both budgets' exception lists and logic, names the module (`views/phases/advance.py`), splits Advance's registry fields into `advanceLabel`, `advanceCaption` and `advanceNextKicker`, and sets `consoleData`'s default `advance`.
- **A third component left `PressDayConsole`.** With the sidebar and the Advance bar moved out it still scored 24, so the Previous phase, Next phase and Back to live buttons moved into `LookBackActions` as well; it now scores 20 or less. The buttons do what they did.
- **`advance_refusals` is empty for a phase the press day isn't in**, one it has left or one it hasn't reached. The route then refuses with "the press day has already moved on", as before, so a stale or mistaken request's answer is unchanged.
- **In 03 `advance.allowed` is true**, as the backend has no refusal there; the console still hides Advance and L3's "Move on" in 03 by phase, as before.
