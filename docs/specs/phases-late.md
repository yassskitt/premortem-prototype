# Spec: move phases 06b–10 into the registry and shrink the phone and screen (refactor step 5 of 8)

Issue: none · Depends on: phases-early · Builder: agent · Status: built

**Summary.** The last four phases, 06b Putting it together, 07 Choosing the lead, 08 The correction and 10 Corrected edition, move into their own folders. `Correction.tsx`, which holds parts of both 08 and 10, is split between them. With every phase moved, the phone's and the screen's top components come within budget, and the deferred findings about these phases' tests are closed.

**Goal.** Every phase's views live in their own folder, and the phone and screen components fit the budget.

## Acceptance criteria

- [x] **Four folders**, each registered in `PHASE_VIEWS`:
  - `phases/06b-putting-it-together/`: `Board.tsx` and the phone's `Question`;
  - `phases/07-choosing-the-lead/`: `Vote.tsx`;
  - `phases/08-the-correction/`: the 08 parts of `Correction.tsx` (`ScreenCorrection`, `PhoneCorrection`, `ConsoleCorrection` and their helpers), and the L4 check, which leaves `liveChecks` for 08's `consoleChecks`;
  - `phases/10-corrected-edition/`: `HowItWent`, `ConsoleClosingPanel` and their helpers, and the phone's `ClosingQuestions`, `ClosingForm`, `OwnersCallForm` and `SaidEverything`.
- [x] **Shared parts get shared homes**, outside the phase folders:
  - `frontend/src/edition.tsx`: `Edition` and what it renders (`RoomTotals`, `Fixes`, `textLabel`, `FIX_LABEL`, `REASON_LABEL`, `CALLS` and their constants). `PastEditionView`, the phone's printed branch, the screen's printed edition, 08 and 10 import from it. `CALLS` goes with `Edition` because `Edition` reads it; 10's `OwnersCallForm` imports it from there.
  - `voteCount` moves from `Vote.tsx` to `ui/`, exported from `ui/index.ts`, for 07, 08 and `Edition`.
  - `notReadyToPrint`, `READY_HINT` and their helpers go to `frontend/src/readiness.ts`, for 08's L4 and Advance (until step 6).
- [x] **The views get what they use.** Step 5 extends `phases/types.ts`:
  - the console view gains `boardAct`: it returns a boolean, and on a `409` reloads with `consoleState(id).then(replace)` while keeping the error, as `PressDayConsole`'s does today;
  - `consoleChecks` gains `goTo(item, field)`, which sets `PressDayConsole`'s `viewing` and `focusField`, for L4's button.
- [x] **Dispatch keeps its data checks.** The phone and the screen show 07, 08 and 10 only with `state.vote`, `state.correction` or `state.closing` set, as today. A registered view whose data is null renders the generic fallback.
- [x] **The phone's pre-phase screens leave `Joined`.** The owner welcome, the late joiner's catch-up and past editions move, unchanged, into one component beside `Joined`, which chooses between them and the phase view.
- [x] **Within budget.** Going into this step the list holds `PressDayConsole`, and whichever of `Joined`, `SharedScreen` and `Console.test.tsx` step 4 didn't remove. After it, `Joined` and `SharedScreen` score 20 or less and `Console.test.tsx` is under 1,111 lines; each leaves the list. `PressDayConsole` stays for step 6.
- [x] **Moves, not changes**, as in steps 3 and 4.
- [x] **Tests move with the code.** `Board.test.tsx`, `Vote.test.tsx` and `Correction.test.tsx` move to their folders; `Correction.test.tsx` splits between 08 and 10. `Console.test.tsx`'s 06b–10 tests move too, by step 4's rule. `Phone.test.tsx` has none; its printed and past-edition tests stay.
  - `Correction.test.tsx`'s fixtures both halves use move into `testApi.ts`, named apart from `Board.test.tsx`'s and `Vote.test.tsx`'s `HIRED`, `TESTED` and `BENS_PHONE` and the other `ROOM`s: `ROOM` becomes `CONSOLE_ROOM`, `item()` becomes `correctionItem()`, `HIRED`, `TESTED` and `LATE` become `ITEM_HIRED`, `ITEM_TESTED` and `ITEM_LATE`, `SCREEN` and `screenApi` become `SCREEN_IN_08` and `visitScreen`, and `BENS_PHONE` becomes `BENS_PHONE_IN_08`. `sent` keeps its name.
- [x] **These phases' `tests-can-fail` findings closed, in their own commit:**
  - a test fails if `merge`, `board_item`, `split` or `ask` (`views/actions.py`) stop scoping to the facilitator's own press day (a second press day's ids get `404`);
  - a test fails if the board's update in `_take_version` (`views/phases/board.py`) stops being conditional (the other write lands between the read and the update);
  - a test fails if `_ballots` (`views/phases/vote.py`) reads another press day's ballots.

  The ledger entries move to Closed, with their paths corrected.
- [x] **`make check` passes, with no exception's cap raised.**

## Edge cases

- **The printed edition.** The phone's printed branch and the screen show it through the shared `Edition`, with no session behind it, as today.
- **Looking back at 06b, 07 or 08.** Read-only, as today.

## Out of scope

- **`_in_room`'s printed branch.** It's in shared code (`views/common.py`), and the ledger lists it under "Before public release", not as deferred. It stays there.
- **Moving backend tests.** So the ledger entry on `conftest.py` and the room test modules importing each other isn't triggered here.
- **The vote pluralizer copies in `ui/` and "Success looks like".** Step 8.

## Test plan

- Frontend: the moved tests pass; the budget test shows the exceptions gone.
- Backend: the three new tests, each confirmed to fail with the code changed as its ledger entry describes.
- Outside `make check`: `make demo`.

## Deviations

- **The spec was revised after a fact-check.** It now names the shared homes (`edition.tsx`, `readiness.ts`, `voteCount` in `ui/`), adds `boardAct` and `goTo` to the props, keeps the dispatch's data checks, names the fixtures that move from `Correction.tsx`'s tests, states which exceptions remain, drops the claim that `Phone.test.tsx` tests 06b–10, corrects the backend paths, and leaves the `conftest.py` entry out of scope. `CALLS` moves with `Edition`, not with 10, because `Edition` reads it.
- **What the fact-check found.** `Vote.test.tsx` has no `HIRED` or `TESTED`, and neither it nor `Board.test.tsx` has a `ROOM`; the renames were made anyway. The ledger's board and ballot entries named `views.py`; they now name `views/actions.py`, `views/phases/board.py` and `views/phases/vote.py`. The vote pluralizer entry, out of scope here, now names `voteCount` in `ui/copy.ts` in place of `Vote.tsx`.
- **The screen's data checks.** The screen has no view for 10: as before, it shows the printed edition whenever the press day has printed, and the phase's name in 10 before that. 06b keeps its board check inside its view, which draws nothing without a board, as today. On the screen, 07 and 08 with no vote or correction now show the phase's name, as the spec asks, where before they showed nothing; a new `SharedScreen.test.tsx` test proves it. The phone's and the screen's checks live in one place, `hasPhaseData` in `phases/index.ts`. The views behind it pass the vote, correction or closing on with `!`.
- **The console's data checks.** The console has no fallback beyond the phase's title, which it always shows, so each console view draws nothing when its data is null, as the console did.
- **The pre-phase component is `InThePressDay`**, beside `Joined` in `Phone.tsx`. It holds past editions, the printed edition, the waiting list, the catch-up, the owner's welcome and the phase view, in today's order. The printed edition's "Your editions" button opens the editions list, so that list has to be chosen before the printed edition. `Joined` keeps the polling, the writes, the tab title, and the moved and removed screens. Inside `InThePressDay` the place is never moved or removed, so `useEditions` and the welcome's reset no longer check for either. As a result, a phone that opens on a moved or removed place no longer fetches its editions list, which it never showed.
- **Layout.** Each new folder has `Console.tsx`, `Phone.tsx` and `Screen.tsx` (10 has no screen view), and an `index.ts` that registers `PUTTING_IT_TOGETHER`, `CHOOSING_THE_LEAD`, `THE_CORRECTION` and `CORRECTED_EDITION`. `Board.tsx`, `Vote.tsx` and 08's `Correction.tsx` keep their names. 10's console parts are in `Closing.tsx`. L4 is `notReadyChecks` in 08's `Console.tsx`. `Fixes` is exported from `edition.tsx`, because 08's views draw it too. `voteCount` is in `ui/copy.ts`.
- **Tests.** `Correction.test.tsx` split into 08's `Correction.test.tsx` and 10's `Closing.test.tsx`. Two `Console.test.tsx` tests moved, because each asserts only a moved view: "from 10, looking back at 08…" went to 08, and "a printed console shows how it went…" went to 10. They took `inEight`, `printedState`, `mainColumn`, `lookBack` and `writingControls` into `testApi.ts` under those names, since staying tests use them too; no other test file uses those names. `Board.test.tsx` and `Vote.test.tsx` now import the shared `sent` in place of their identical local copies. `Console.test.tsx` is 1,024 lines.
- **Caps:** `PressDayConsole` lowered to its figure of 55. `Joined` (8), `SharedScreen` (18) and `Console.test.tsx` left the lists.
- **Not run: `make demo`.** The test plan's check outside `make check` needs the host, and this build ran in a cloud session without one.
