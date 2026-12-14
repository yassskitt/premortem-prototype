# Spec: the phase registry, piloted on On the record (refactor step 3 of 8)

Issue: none · Depends on: split-backend-tests · Builder: agent · Status: built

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

- **Handed over before building: the spec can't be built as written.** A check of the spec against the code found two problems.
  - **The screen's no-names test can't cover 05.** That test is `test_screen_shows_the_room_without_names` in `backend/pressday/test_press_days.py`, a backend test, while the test plan calls it a frontend test. From 05 on, the screen shows speakers by name under `round`, so a no-names assertion in 05 fails against correct code. The ledger entry it closes asks only for 02, 03 and 04. Someone needs to decide whether 05 drops out or gets a narrower rule, for example "names appear only under `round`".
  - **The shared test fixtures clash.** `ANA` and `BEN` mean different things in `Console.test.tsx` (console contributors, Ana not the owner) and in `Round.test.tsx` (turn-order entries, Ana the owner). `testApi.ts` already exports `consoleApi` and `phoneApi`, and `Console.test.tsx` and `Phone.test.tsx` define their own incompatible versions. There are also three different local `screenApi` helpers, in `SharedScreen.test.tsx`, `Correction.test.tsx` and `Vote.test.tsx`. Moving them all into `testApi.ts` for every file to import means choosing new names or merging them, which the spec doesn't settle.
  - **Smaller points to settle in the same edit:**
    - Check keys today are per row (`L1-<id>`, `locked-<id>`), so the fixed order needs a separate kind on each row.
    - "Joined as" is written in each phone branch rather than shared.
    - `Pieces`, `ALSO_SAID_LEGEND`, `NO_REPLIES`, `ALSO_SAID_KEY`, the phone's `Act` type and its 05 strings must move with 05 to avoid an import cycle.
    - Nothing enforces "folders don't import each other" yet.
    - `Round.test.tsx` also holds tests that aren't about 05: the owner check in 04, the owner fixed from 05, and L3.
- `Status: built` was set when the spec was claimed. Only the `_move_on` test is built (`test_a_contributor_removed_while_another_speaks_never_gets_the_turn`); it fails with the `removed=False` filter deleted.
