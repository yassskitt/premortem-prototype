# Spec: the phase registry, piloted on On the record (refactor step 1 of 7)

Issue: none · Depends on: none · Builder: agent · Status: queued

**Summary.** The console, the phone and the shared screen each decide what to show with a chain of phase-code checks inside one large component (`PressDayConsole`, Phone's `Joined`, `SharedScreen`). Every new phase adds a branch to all three, and those files are the repo's top hotspots. This step adds a registry, one entry per phase, that names each surface's view, and moves the first phase, 05 On the record, into its own folder. Nothing anyone sees changes. Steps 2 and 3 move the other phases the same way.

**Goal.** A developer finds everything one phase shows, on all three surfaces, in one folder, and adds a phase by adding a registry entry.

## Acceptance criteria

- [ ] **Registry.** `frontend/src/phases/index.ts` exports `PHASE_VIEWS`, keyed by phase code. Each entry may give `Console`, `Phone` and `Screen` components and `consoleChecks`, a function returning that phase's console check rows (the shape `liveChecks` builds today). The props are typed once in `frontend/src/phases/types.ts`: the console view takes the console state, `act` and `readOnly`; the phone view takes the joined phone state and `act`; the screen view takes the screen state.
- [ ] **Dispatch.** `PressDayConsole` renders `PHASE_VIEWS[phaseShown.code]?.Console` with `readOnly` set while looking back. `Joined` renders `PHASE_VIEWS[state.phase.code]?.Phone`, and `SharedScreen` renders `PHASE_VIEWS[state.phase.code]?.Screen`. A phase with no entry renders what it renders today.
- [ ] **Pilot: 05 lives in `frontend/src/phases/05-on-the-record/`.** `Console.tsx`, `Phone.tsx` and `Screen.tsx` there hold the 05 parts that are now in `Console.tsx` (`Sharing` and the L2 owner-reply checks from `liveChecks`), `Phone.tsx` (`OnTheRecord`, `YourTurn`, `AlreadySaidPicker`) and `SharedScreen.tsx` (`OnTheRecord`). No 05 branch is left in the three top-level files.
- [ ] **Moves, not changes** (`move-or-change-not-both`). Moved functions keep their bodies. The only edits are imports, the props each view now receives, and the dispatch lines.
- [ ] **Tests move with the code.** The 05 tests in `Console.test.tsx`, `Phone.test.tsx`, `SharedScreen.test.tsx` and `Round.test.tsx` move into the 05 folder, unchanged except for imports and the render helper they call.
- [ ] **Ledger, 05's `tests-can-fail` items closed, in their own commit.** A console test fails if "Choosing a note…" and "[name] passed" are swapped. A backend test in `test_round.py` fails if `_move_on` stops excluding removed contributors (remove Ana while Ben speaks, press Next, Ana never gets the turn). A test fails if any phase's value in `BUDGET_MINUTES` is wrong (parametrized over every phase). The ledger entries move to Closed.
- [ ] **`make check` passes.**

## Edge cases

- **Looking back at 05 from a later phase.** The console renders the 05 view read-only, as it does today.
- **A phase code the registry lacks** (any phase until steps 2 and 3 land). It falls through to the existing branches.
- **Phone overlays that aren't one phase.** The owner welcome and the late joiner's catch-up stay in `Joined`; they sit in front of whichever phase is live.

## Out of scope

- **Phases 02, 03, 04, 06b, 07, 08 and 10.** Steps 2 and 3, so this step stays small enough to check as a move.
- **Where the Advance rule lives.** Step 4 moves it to the backend; until then the console keeps `blockedBy`.
- **Backend views.** They're already split by phase (`views/phases/`).

## Test plan

- Frontend: the moved tests pass unchanged; one new console test for the turn status lines; `make check` covers the rest.
- Backend: the two new tests (`_move_on`, every phase's budget), each confirmed to fail with the line it covers deleted.
- Review: `git diff --color-moved` shows the 05 code as moved, not rewritten.
- Outside `make check`: `make demo` plays a press day through, as a smoke test of every surface.

## Deviations

- (none yet)
