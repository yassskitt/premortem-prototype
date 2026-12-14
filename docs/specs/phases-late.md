# Spec: move phases 06b–10 into the registry (refactor step 3 of 7)

Issue: none · Depends on: phases-early · Builder: agent · Status: queued

**Summary.** The last four phases, 06b Putting it together, 07 Choosing the lead, 08 The correction and 10 Corrected edition, move into their own folders under `frontend/src/phases/` and register their views. After this step the three top-level surface files only dispatch. The deferred ledger findings about these phases' tests are closed as they move.

**Goal.** Every phase's views live in its own folder, and the console, phone and screen components only choose which phase to show.

## Acceptance criteria

- [ ] **Four folders.** `phases/06b-putting-it-together/`, `phases/07-choosing-the-lead/`, `phases/08-the-correction/` and `phases/10-corrected-edition/`, each registered in `PHASE_VIEWS`. `Board.tsx`, `Vote.tsx` and `Correction.tsx` move into their phase's folder. 08's L4 check moves out of `liveChecks` into 08's `consoleChecks`.
- [ ] **The top-level files only dispatch.** No phase-code comparison is left in `Console.tsx`, `Phone.tsx` or `SharedScreen.tsx` except where Advance reads the live phase (step 4 removes it).
- [ ] **Moves, not changes**, as in steps 1 and 2.
- [ ] **Tests move with the code.**
- [ ] **Ledger, these phases' `tests-can-fail` items closed, in their own commit.** A test fails if `merge`, `board_item`, `split` or `ask` stop scoping to the facilitator's own press day (a second press day's ids answer `404`). A test fails if the board's update stops being conditional (the other write lands between the read and the update). A test fails if the vote count reads another press day's ballots. A test fails if `_in_room` loses its printed branch (a late joiner let in before print is still `here` after). The ledger entries move to Closed.
- [ ] **`make check` passes.**

## Edge cases

- **Printed press days.** The 10 view shows the edition with no session behind it, as now.
- **Looking back at 06b, 07 or 08.** Read-only, as now.

## Out of scope

- **The three `reuse-before-adding` duplicates** (the vote pluralizer, "Success looks like"). Step 6, so this step stays a pure move.

## Test plan

- Frontend: moved tests pass unchanged.
- Backend: the four new tests, each confirmed to fail with the code it covers changed as the ledger entry describes.
- Outside `make check`: `make demo`.

## Deviations

- (none yet)
