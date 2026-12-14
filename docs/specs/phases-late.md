# Spec: move phases 06b–10 into the registry and shrink the phone and screen (refactor step 5 of 8)

Issue: none · Depends on: phases-early · Builder: agent · Status: queued

**Summary.** The last four phases, 06b Putting it together, 07 Choosing the lead, 08 The correction and 10 Corrected edition, move into their own folders. `Correction.tsx`, which holds parts of both 08 and 10, is split between them. With every phase moved, the phone's and the screen's top components and the two largest frontend test files come within budget, and the deferred findings about these phases' tests are closed.

**Goal.** Every phase's views live in their own folder, and the phone and screen components fit the budget.

## Acceptance criteria

- [ ] **Four folders**, each registered in `PHASE_VIEWS`:
  - `phases/06b-putting-it-together/`: `Board.tsx` and the phone's `Question`;
  - `phases/07-choosing-the-lead/`: `Vote.tsx`;
  - `phases/08-the-correction/`: the 08 parts of `Correction.tsx` (`ScreenCorrection`, `PhoneCorrection`, `ConsoleCorrection` and their helpers), and the L4 check, which leaves `liveChecks` for 08's `consoleChecks`;
  - `phases/10-corrected-edition/`: the 10 parts of `Correction.tsx` (`CALLS`, `RoomTotals`, `Edition`, `HowItWent`, `ConsoleClosingPanel` and their helpers), and the phone's `ClosingQuestions`, `ClosingForm`, `OwnersCallForm` and `SaidEverything`.

  `notReadyToPrint` and any other part used outside its phase moves to a shared module.
- [ ] **The phone's pre-phase screens leave `Joined`.** The owner welcome, the late joiner's catch-up and past editions move, unchanged, into one component beside `Joined`, which chooses between them and the phase view.
- [ ] **Within budget.** `Joined` and `SharedScreen` score 20 or less. `Phone.tsx`, `Console.test.tsx` and `Phone.test.tsx` are under 1,111 lines, their tests having moved into the phase folders. All five leave the exceptions list.
- [ ] **Moves, not changes**, as in steps 3 and 4.
- [ ] **Tests move with the code.**
- [ ] **These phases' `tests-can-fail` findings closed, in their own commit:**
  - a test fails if `merge`, `board_item`, `split` or `ask` stop scoping to the facilitator's own press day (a second press day's ids get `404`);
  - a test fails if the board's update stops being conditional (the other write lands between the read and the update);
  - a test fails if the vote count reads another press day's ballots.

  The ledger entries move to Closed.
- [ ] **`make check` passes, with no exception's cap raised.**

## Edge cases

- **The printed edition.** The phone and the screen show it from the 10 folder with no session behind it, as today.
- **Looking back at 06b, 07 or 08.** Read-only, as today.

## Out of scope

- **`_in_room`'s printed branch.** It's in shared code (`views/common.py`), and the ledger lists it under "Before public release", not as deferred. It stays there.
- **The vote pluralizer and "Success looks like" duplicates.** Step 8.

## Test plan

- Frontend: the moved tests pass; the budget test shows the five exceptions gone.
- Backend: the three new tests, each confirmed to fail with the code changed as its ledger entry describes.
- Outside `make check`: `make demo`.

## Deviations

- (none yet)
