# Spec: move phases 02–04 into the registry (refactor step 2 of 7)

Issue: none · Depends on: phases-registry · Builder: agent · Status: queued

**Summary.** The first three phases, 02 Before we start, 03 The headline and 04 Off the record, move into their own folders under `frontend/src/phases/` and register their console, phone and screen views, as 05 did in step 1. Nothing anyone sees changes.

**Goal.** Everything a phase from 02 to 04 shows on any surface is in that phase's folder.

## Acceptance criteria

- [ ] **Three folders.** `phases/02-before-we-start/`, `phases/03-the-headline/` and `phases/04-off-the-record/` each hold that phase's views, registered in `PHASE_VIEWS`. Among what moves: the console's lobby block, `LobbyClock`, `HeadlineScript`, `HeadlineSequence`, `WritingRules`, `WritingLive`, `RoomTotal` and `Pips`; the phone's `OpeningConfidence`, `OffTheRecord` and `NoteRow`; the screen's `Writing` and its 02 join block.
- [ ] **No 02, 03 or 04 branch is left** in the top-level `Console.tsx`, `Phone.tsx` or `SharedScreen.tsx`, apart from what Advance needs (step 4 removes that) and the phone overlays that `phases-registry` leaves in `Joined`.
- [ ] **Moves, not changes.** As in step 1: bodies unchanged; only imports, props and dispatch lines are edited.
- [ ] **Tests move with the code**, unchanged except for imports and render helpers.
- [ ] **`make check` passes.**

## Edge cases

- **The 02 join code on the screen.** It shows in every phase but 10. The corner join code stays in `SharedScreen`; only 02's large join block moves.
- **Writing time ending while the console shows 04.** The 04 view reads `seconds_left` from the state it's given, as now.

## Out of scope

- **Later phases.** Step 3.
- **Any copy or layout change.** This is a move.

## Test plan

- Frontend: moved tests pass unchanged; `git diff --color-moved` shows moves.
- Outside `make check`: `make demo`.

## Deviations

- (none yet)
