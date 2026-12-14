# Spec: fixes the refactor left for after the moves (refactor step 6 of 7)

Issue: none · Depends on: join-domain · Builder: agent · Status: queued

**Summary.** Steps 1–5 only moved code, so three findings in the moved code were left for later. This step fixes them: two people joining at the same moment with the same new name can both get in, and two pieces of copy are each written out three times.

**Goal.** A name can't be taken twice in one room, and each repeated piece of copy has one home.

## Acceptance criteria

- [ ] **Name clash checked under the lock.** In `join`, the "Someone here already has that name" check and the contributor's creation run inside one lock on the press day (`decide-inside-the-lock`), so of two joins with one new name under different emails, one gets in and the other gets the `400`.
- [ ] **One "Success looks like".** A `SuccessLine` component in `frontend/src/ui/` renders the dim kicker and the story line. The console, phone and screen import it, and the three `SUCCESS_LOOKS_LIKE` constants become one.
- [ ] **One vote pluralizer.** One exported helper replaces the copies in `VoteBars.tsx`, `VoteStepper.tsx` and `Vote.tsx`.
- [ ] **The three ledger entries move to Closed.**
- [ ] **`make check` passes.**

## Edge cases

- **Same name, different case.** Still a clash (`casefold`), as now.
- **A removed contributor's name.** Still free to take, as now.

## Out of scope

- **Other deferred ledger items.** Their triggers haven't fired.

## Test plan

- Backend: a test that runs the clash check and the create with the other join landing between them, and fails without the lock.
- Frontend: existing tests for the three surfaces pass; a `SuccessLine` test.

## Deviations

- (none yet)
