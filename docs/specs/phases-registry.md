# Spec: the phase registry, piloted on On the record (refactor step 3 of 8)

Issue: none · Depends on: split-backend-tests · Builder: agent · Status: built

**Summary.** The console, the phone and the shared screen each decide what to show with a chain of phase-code checks inside one large component (`PressDayConsole`, Phone's `Joined`, `SharedScreen`). Those are the repo's top hotspots and three of its budget exceptions. This step adds a registry with one entry per phase, naming what each surface shows, and moves the first phase, 05 On the record, into its own folder. Nothing anyone sees changes. Steps 4 and 5 move the other phases.

**Goal.** A developer finds everything one phase shows, on all three surfaces, in one folder.

## Acceptance criteria

- [x] **Registry.** `frontend/src/phases/index.ts` exports `PHASE_VIEWS`, keyed by phase code. An entry may give `Console`, `Phone` and `Screen` views and `consoleChecks`. The props are typed once in `phases/types.ts`, which also holds the phone's `Act` type:
  - console view: `id`, the console state, `act` and `readOnly` (true while looking back);
  - `consoleChecks`: `id`, the console state and `act`, run for the live phase;
  - phone view: the joined phone state, `act`, and `chrome`. `chrome` holds the pieces `Joined` builds once and each phone branch places: the lost-connection line, the alert, the footer and the "Joined as" line, which `Joined` builds once in place of repeating it in each branch. Each view places them in its own order;
  - screen view: the screen state.
- [x] **Dispatch.** The console shows the view of the phase being shown, live or looked back at. The phone and the screen show the live phase's view. A phase with no entry renders what it renders today.
- [x] **Check order kept.** Every check row carries a `kind` from one fixed order, `owner, L4, locked, L1, L2, L3`, beside its per-row React key (`L1-<id>`, `locked-<id>`), and `liveChecks` sorts by `kind`. The banner then shows the same first check wherever a phase's checks come from.
- [x] **05 lives in `frontend/src/phases/05-on-the-record/`.** This covers:
  - the console's `Sharing` and its L2 owner-reply checks;
  - the phone's `OnTheRecord`, `YourTurn` and `AlreadySaidPicker`;
  - the screen's `OnTheRecord`;
  - what only those use: `Pieces`, `ALSO_SAID_LEGEND` and `NO_REPLIES` (console), `LISTEN`, `OWNER_HEARS`, `OWNER_REPLIES_LATER` and `SHARE_MOST_IMPORTANT` (phone), and `ALSO_SAID_KEY` (screen);
  - the `Phase 05 · On the record` kicker of the phone's 05 branch and the `On the record · pass n` kicker of the screen's.

  What stays: the 05 parts of Advance (step 6 moves them) and L3, which isn't specific to 05.
- [x] **Imports point one way.** A phase folder imports from `ui/`, `api.ts`, `phases/types.ts` and other shared modules. It never imports from another phase's folder, or from `Console.tsx`, `Phone.tsx` or `SharedScreen.tsx`, which import the registry. A frontend test reads each app file under `phases/<folder>/` and fails on such an import. Test files are exempt, because a moved test still renders through `PressDayConsole`, `Phone` or `SharedScreen`, as it does today.
- [x] **Moves, not changes** (`move-or-change-not-both`). Moved bodies keep their logic; the only edits are imports, reading what they need from the props above, and the dispatch.
- [x] **Tests move with the code.** `Round.test.tsx`'s tests of 05's views (the phone, the screen, the console's `Sharing` and L2) move into the 05 folder. Its four tests of what stays stay in `Round.test.tsx`: the owner Needed in 04, the owner fixed from 05, and L3's two.
  - A fixture or helper that both files then use moves into `testApi.ts`: the `round()` builder, `PERSON`, and the turn-order entries for Ana, Ben and Cy.
  - Each takes a name that no test file uses for something else. `ANA` and `BEN` already mean console contributors in `Console.test.tsx`, so the turn-order entries are named `ORDER_ANA`, `ORDER_BEN` and `ORDER_CY`.
  - The other files' local helpers stay as they are, because merging them is a change, not a move. That means `Console.test.tsx`'s `ANA`, `BEN` and `consoleApi`, `Phone.test.tsx`'s `JOINED` and `phoneApi`, and the `screenApi` helpers in `SharedScreen.test.tsx`, `Correction.test.tsx` and `Vote.test.tsx`.
- [x] **Three deferred `tests-can-fail` findings closed, in their own commit:**
  - a console test fails if "Choosing a note…" and "[name] passed" are swapped;
  - a backend test fails if `_move_on` (`views/phases/round.py`) stops skipping removed contributors;
  - the backend's `test_screen_shows_the_room_without_names` (`test_press_days.py`) runs in 02, 03 and 04, as its ledger entry asks. 05 is left out because the screen names speakers on the record from 05.

  The three ledger entries move to Closed.
- [x] **`make check` passes, with no exception's cap raised.** An exception that comes within budget in this step leaves the list now, as the budget test requires. `Phone.tsx`'s line count and `liveChecks`' complexity are expected to.

## Edge cases

- **Looking back at 05 from a later phase.** The console renders the 05 view read-only, as today.
- **The phone's screens before a phase** stay in `Joined` for now: moved, removed, the printed edition, waiting to be let in, a late joiner's catch-up, the owner welcome and past editions. Step 5 handles them.

## Out of scope

- **Other phases.** Steps 4 and 5.
- **Backend routes.** They stay in `views/actions.py` and `views/lifecycle.py`. `views/phases/` already holds each phase's rules.
- **Merging the test files' local helpers** into `testApi.ts`. They differ in shape, so merging them is a change of its own.

## Test plan

- Frontend: the moved tests pass; one new console test for the turn status lines; the import test, confirmed to fail with a phase file importing `Console.tsx`.
- Backend: the `_move_on` test, confirmed to fail with the filter deleted; the no-names test parametrized over 02–04.
- Review: `git diff --color-moved`.
- Outside `make check`: `make demo` plays a press day through.

## Deviations

- **The spec was revised after the first build attempt stopped.** A check against the code found two problems:
  - the no-names criterion asked for 05, where the screen correctly names speakers;
  - "move the shared fixtures into `testApi.ts`" clashed with differently shaped fixtures of the same names.

  The criteria above now settle both, and the smaller points the check raised.
- **Names in `phases/types.ts`.** The two `act` types are `ConsoleAct` and `PhoneAct`; `Phone.tsx` imports `PhoneAct` as its `Act`. The check order sits there too: `CHECK_ORDER`, `CheckKind`, `Check` and `byCheckOrder`.
- **Where 05's checks go.** `liveChecks` appends the live phase's checks after its own, then sorts. The sort is what puts L2 before L3, so the existing test "in 05 an owner reply comes before over time" fails without it.
- **Where the phone dispatches.** After the screens that come before a phase (moved, removed, printed, waiting, catch-up, owner welcome), ahead of the 02 branch.
- **The screen's generic heading.** It still names "05" in its list of phases with their own view. That list goes when steps 4 and 5 register the rest.
- **Caps.** `PressDayConsole` (81 → 80) and `SharedScreen` (31 → 30) come down to their new figures. `Joined` stays at 37, since one branch left and one dispatch came in.
- **The three findings' commits.** The `_move_on` test landed in the first attempt's commit, a719e18; the other two and the ledger landed together, in 8bd6f78.
- **Not run:** `make demo`, which is outside `make check`. A cloud session has no host to play it on.
