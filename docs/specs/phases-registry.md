# Spec: the phase registry, piloted on On the record (refactor step 3 of 8)

Issue: none · Depends on: split-backend-tests · Builder: agent · Status: queued

**Summary.** The console, the phone and the shared screen each decide what to show with a chain of phase-code checks inside one large component (`PressDayConsole`, Phone's `Joined`, `SharedScreen`). Those are the repo's top hotspots and three of its budget exceptions. This step adds a registry with one entry per phase, naming what each surface shows, and moves the first phase, 05 On the record, into its own folder. Nothing anyone sees changes. Steps 4 and 5 move the other phases.

**Goal.** A developer finds everything one phase shows, on all three surfaces, in one folder.

## Acceptance criteria

- [ ] **Registry.** `frontend/src/phases/index.ts` exports `PHASE_VIEWS`, keyed by phase code. An entry may give `Console`, `Phone` and `Screen` views and `consoleChecks`. The props are typed once in `phases/types.ts`:
  - console view: `id`, the console state, `act` and `readOnly` (true while looking back);
  - `consoleChecks`: `id`, the console state and `act`, run for the live phase;
  - phone view: the joined phone state, `act`, and `chrome`, the shared pieces each phone branch places today (the lost-connection line, the alert, the footer and "Joined as"), so each view keeps its own order;
  - screen view: the screen state.
- [ ] **Dispatch.** The console shows the view of the phase being shown, live or looked back at. The phone and the screen show the live phase's view. A phase with no entry renders what it renders today.
- [ ] **Check order kept.** Every check row carries a key from one fixed order, `owner, L4, locked, L1, L2, L3`, and `liveChecks` sorts by it, so the banner shows the same first check wherever a phase's checks come from.
- [ ] **05 lives in `frontend/src/phases/05-on-the-record/`:** the console's `Sharing` and its L2 owner-reply checks, the phone's `OnTheRecord`, `YourTurn` and `AlreadySaidPicker`, and the screen's `OnTheRecord`. What stays: the 05 parts of Advance (step 6 moves them) and L3, which isn't specific to 05.
- [ ] **Folders don't import each other.** A phase folder imports from `ui/`, `api.ts` and other shared modules, never from another phase's folder.
- [ ] **Moves, not changes** (`move-or-change-not-both`). Moved bodies keep their logic; the only edits are imports, reading what they need from the props above, and the dispatch.
- [ ] **Tests move with the code.** 05's tests move into its folder. Fixtures and render helpers they share with other tests (`ANA`, `BEN`, `JOINED`, the console, phone and screen API stubs) move into `testApi.ts`, and every test file imports them from there.
- [ ] **05's deferred `tests-can-fail` findings closed, in their own commit:**
  - a console test fails if "Choosing a note…" and "[name] passed" are swapped;
  - a backend test fails if `_move_on` (`views/phases/round.py`) stops skipping removed contributors;
  - the screen's no-names test runs in 02, 03, 04 and 05.

  The ledger entries move to Closed.
- [ ] **`make check` passes, with no exception's cap raised.** An exception that comes within budget in this step leaves the list now, as the budget test requires.

## Edge cases

- **Looking back at 05 from a later phase.** The console renders the 05 view read-only, as today.
- **The phone's pre-phase screens** (the owner welcome, a late joiner's catch-up, past editions) stay in `Joined` for now. Step 5 handles them.

## Out of scope

- **Other phases.** Steps 4 and 5.
- **Backend routes.** They stay in `views/actions.py` and `views/lifecycle.py`. `views/phases/` already holds each phase's rules.

## Test plan

- Frontend: the moved tests pass; one new console test for the turn status lines; the screen's no-names test is parametrized over 02–05.
- Backend: the `_move_on` test, confirmed to fail with the filter deleted.
- Review: `git diff --color-moved`.
- Outside `make check`: `make demo` plays a press day through.

## Deviations

- (none yet)
