# Spec: fixes the refactor left for after the moves (refactor step 8 of 8)

Issue: none · Depends on: join-domain · Builder: agent · Status: queued

**Summary.** Steps 2–7 only moved code, so three findings in the moved code were left for later. This step fixes them. Two people joining at the same moment with the same new name can both get in. "Success looks like" and the vote count's wording are each written out three times.

**Goal.** A name can't be taken twice in one room, and each repeated piece of copy has one home.

## Acceptance criteria

- [ ] **Name clash decided under the lock.** In `join`, the name-clash check and the creation of the contributor run inside one `_locked` press day (`decide-inside-the-lock`). Of two joins with one new name under different emails, one gets in and the other gets the `400`. If the press day prints in between, `_locked`'s `Printed` is answered with `409` "This press day has finished.", the answer a join to a finished press day gets today.
- [ ] **One "Success looks like".** A `SuccessLine` component in `ui/` renders the dim kicker and the story line. The 02 views on all three surfaces use it, and one `SUCCESS_LOOKS_LIKE` constant in `ui/` replaces the three, the console's create-form label included.
- [ ] **One vote count.** `voteCount` moves from `Vote.tsx` to `ui/`, and `VoteBars.tsx`, `VoteStepper.tsx` and every current importer use it.
- [ ] **The three ledger entries move to Closed.**
- [ ] **`make check` passes.**

## Edge cases

- **Same name, different case.** Still a clash, as today.
- **A removed contributor's name.** Still free to take, as today.

## Out of scope

- **Other deferred ledger items.** Their triggers haven't fired.

## Test plan

- Backend: a test where the other join lands between the clash check and the create, which fails without the lock; a test for a print landing before the lock.
- Frontend: the existing surface tests pass, plus a `SuccessLine` test.

## Deviations

- (none yet)
