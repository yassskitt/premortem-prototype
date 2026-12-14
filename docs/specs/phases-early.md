# Spec: move phases 02–04 into the registry (refactor step 4 of 8)

Issue: none · Depends on: phases-registry · Builder: agent · Status: queued

**Summary.** The first three phases, 02 Before we start, 03 The headline and 04 Off the record, move into their own folders and register their views, as 05 did in step 3. Nothing anyone sees changes.

**Goal.** What a phase from 02 to 04 shows in each surface's main area lives in that phase's folder.

## Acceptance criteria

- [ ] **Three folders.** `phases/02-before-we-start/`, `phases/03-the-headline/` and `phases/04-off-the-record/`, each registered in `PHASE_VIEWS`. What moves:
  - Console main column: the lobby block with `LobbyClock` and the "unsealed" hold paragraph (02); `HeadlineScript` and `HeadlineSequence` (03); `WritingRules`, `WritingLive`, `Pips` and the look-back "Notes written" block (04).
  - Phone: the 02 brief with `OpeningConfidence`; the 03 view; `OffTheRecord` and `NoteRow` (04).
  - Screen: the 02 join block, the 03 headline and `Writing` (04).
- [ ] **What stays, by design.** These rules span phases and stay in the top-level files: the console sidebar (the 02 confidence count, `RoomTotal`, and marking the owner during `OWNER_PHASES`), L1's hint, Advance (step 6), the phone's pre-phase screens (step 5), the screen's masthead date and its lobby layout for 02 and 10, and the corner join code, which shows in every phase but 02 and 10.
- [ ] **`list` gets a shared home.** The lobby uses `list` from `Correction.tsx`. It moves to a shared module outside the phase folders, so 02 doesn't import from 08.
- [ ] **Moves, not changes**, as in step 3.
- [ ] **Tests move with the code.**
- [ ] **`make check` passes, with no exception's cap raised.** An exception that comes within budget in this step leaves the list now, as the budget test requires.

## Edge cases

- **Writing time ending while the console shows 04.** The 04 view reads `seconds_left` from the state it's given, as today.

## Out of scope

- **Later phases.** Step 5.
- **Any copy or layout change.**

## Test plan

- Frontend: moved tests pass; `git diff --color-moved` shows moves.
- Outside `make check`: `make demo`.

## Deviations

- (none yet)
