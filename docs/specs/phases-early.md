# Spec: move phases 02–04 into the registry (refactor step 4 of 8)

Issue: none · Depends on: phases-registry · Builder: agent · Status: built

**Summary.** The first three phases, 02 Before we start, 03 The headline and 04 Off the record, move into their own folders and register their views, as 05 did in step 3. Nothing anyone sees changes.

**Goal.** What a phase from 02 to 04 shows in each surface's main area lives in that phase's folder.

## Acceptance criteria

- [x] **Three folders.** `phases/02-before-we-start/`, `phases/03-the-headline/` and `phases/04-off-the-record/`, each registered in `PHASE_VIEWS`. What moves, with the constants only it uses:
  - Console main column. 02: the whole 02 block (join code, decision name, story, the success line, the read-aloud script, `LobbyClock`, `VALUES_SEALED` and `WHO_NOT_WHAT`) and the "unsealed" Hold paragraph, with `BEFORE_WE_START_SCRIPT`. 03: `HeadlineScript`, `HeadlineSequence`, `SequenceStep` and `CUE`. 04: `WritingRules`, `WritingLive`, `Pips`, `sinceLine`, the look-back "Notes written" block, `COUNTS_ONLY`, `REPLIES_LOCKED` and `NOTES_SO_FAR`.
  - Phone. 02: the brief with `OpeningConfidence`, `BRIEF_KICKER`, `SAVED_PRIVACY`, `OFF_THE_RECORD_KICKER` and `ONLY_YOU_SEE_THIS`. 03: the 03 view. 04: `OffTheRecord`, `NoteRow`, `ONE_REASON_PER_NOTE`, `NOTE_ONE_FIRST`, `STILL_OFF_THE_RECORD`, `WHAT_DID_WE_DO` and `promptLength`.
  - Screen. 02: the join block, with `RATE_PRIVATELY`, `JOIN_ON_YOUR_PHONE` and `NO_ACCOUNT_NAME_AND_EMAIL`. 03: the headline. 04: `Writing` and `ALONE_IN_SILENCE`.
  - The phone's and the screen's own `SUCCESS_LOOKS_LIKE` copies move with their 02 views. Each constant keeps its name, and whether it's exported.
- [x] **Shared parts get shared homes**, outside the phase folders, so the import test passes:
  - `JoinQr`, `onPublicAddress` and `LAPTOP_HOSTS` move to `frontend/src/joinQr.tsx`. The screen's `JoinCorner` stays and imports them from there.
  - The console's `SUCCESS_LOOKS_LIKE` moves to `ui/` and is exported from `ui/index.ts`. The create form and the 02 console view both import it.
  - `CONFIDENCE_START` moves to `ui/ConfidenceRating.tsx`, exported. 02's `OpeningConfidence` and the phone's `ClosingForm` (10, step 5) import it.
  - `list` moves from `Correction.tsx` to `frontend/src/words.ts`. 02 and `Correction.tsx` import it.
- [x] **What stays, by design.** These rules span phases and stay in the top-level files: the console sidebar (the 02 confidence count, `RoomTotal`, and marking the owner during `OWNER_PHASES`), L1's hint, Advance with `writingOverCaption` (step 6), the phone's pre-phase screens (step 5), the screen's masthead date with `BEFORE_WE_START_LINE`, its lobby layout for 02 and 10, and the corner join code, which shows in every phase but 02 and 10.
- [x] **Moves, not changes**, as in step 3. The 02 view reads "the lobby" (`!lookingBack && live === "02"`) as `!readOnly`; 03's sequence and 04's live view likewise.
- [x] **Tests move with the code.** A test moves when all it asserts is in a moved view. A test that also asserts what stays (the sidebar, Advance, the banner, the track) stays. So do the tests that span phases: `Console.test.tsx`'s "in 02/04 the console has none of 03's lines" and "looking back shows each finished phase read-only", and `Phone.test.tsx`'s "in 02/04 the phone has none of 03's lines".
  - A fixture or helper that moved and staying tests both use moves into `testApi.ts`, renamed so it clashes with nothing: `ANA` and `BEN` (`Console.test.tsx`) become `CONSOLE_ANA` and `CONSOLE_BEN`, its `consoleApi` becomes `consoleServer`, and its `WRITING` becomes `CONSOLE_WRITING`. `Phone.test.tsx`'s `JOINED` and `phoneApi` become `JOINED_PHONE` and `joinPhoneApi`. `SharedScreen.test.tsx`'s `ROOM` and `screenApi` become `SCREEN_ROOM` and `roomScreenApi`. Other shared helpers and copy constants (`mainColumn`, `lookBack`, `CUE`, `VALUES_SEALED` and the like) move under their own names, which no other test file uses.
  - What only one side uses stays local, unchanged.
- [x] **`make check` passes, with no exception's cap raised.** An exception that comes within budget leaves the list now, as the budget test requires. `Phone.test.tsx` is expected to; `Console.test.tsx`, `Joined` and `SharedScreen` leave if they come within budget.

## Edge cases

- **Writing time ending while the console shows 04.** The 04 view reads `seconds_left` from the state it's given, as today.
- **02 with no join code on the screen.** The main area shows nothing, as today.

## Out of scope

- **Later phases.** Step 5.
- **Any copy or layout change.** The three "Success looks like" copies stay three until step 8.
- **Merging test helpers that only look alike**, such as `joinPhoneApi` and `testApi.ts`'s `phoneApi`.

## Test plan

- Frontend: moved tests pass; `git diff --color-moved` shows moves.
- Outside `make check`: `make demo`.

## Deviations

- **The spec was revised after a fact-check.** It now names every constant that moves, moves the whole console 02 block, gives `JoinQr`, `onPublicAddress`, `LAPTOP_HOSTS`, the console's `SUCCESS_LOOKS_LIKE`, `CONFIDENCE_START` and `list` shared homes, names the test fixtures that move into `testApi.ts`, keeps the cross-phase tests where they are, and expects `Phone.test.tsx`'s exception to leave.
- **One test file per surface in each new folder.** The spec didn't say how a phase's tests are laid out. 05 keeps one file, but the phone's and the screen's 04 tests each have a local `WRITING`, and one file would have made them clash. So each of 02, 03 and 04 has `Console.test.tsx`, `Phone.test.tsx` and `Screen.test.tsx`, and every local keeps its name.
- **Where the shared parts landed.** The console's `SUCCESS_LOOKS_LIKE` is in `ui/copy.ts`. `CONFIDENCE_START` is also re-exported from `ui/index.ts`, so the phone imports it from `ui` like the rest. The registry entries are `BEFORE_WE_START`, `THE_HEADLINE` and `OFF_THE_RECORD_PHASE`, because `OFF_THE_RECORD` already names the writing instruction in `headline.ts`.
- **Test copy shared by moved and staying tests** moved into `testApi.ts` under its own name: `BEFORE_WE_START_SCRIPT`, `VALUES_SEALED`, `WHO_NOT_WHAT`, `COUNTS_ONLY`, `REPLIES_LOCKED`, `CUE`, `STANDBY` and `NOTES_DELETED`. `mainColumn` and `lookBack` stayed in `Console.test.tsx`, because no moved test uses them. The phone's "clock above the story" test isn't named here, but it asserts only the 02 brief, so it moved too.
- **Caps lowered to today's figures:** `PressDayConsole` 65, `Joined` 32, `SharedScreen` 23 and `Console.test.tsx` 1205 lines. `Phone.test.tsx` left the list.
- **Not run: `make demo`.** The test plan's check outside `make check` needs the host. This build ran in a cloud session without one.
