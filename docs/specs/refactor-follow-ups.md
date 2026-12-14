# Spec: fixes the refactor left for after the moves (refactor step 8 of 8)

Issue: none · Depends on: join-domain · Builder: agent · Status: built

**Summary.** Steps 2–7 moved code, and step 6 changed only Advance's refusal texts and blocked style, so three findings in the moved code were left for later. This step fixes them. Two people joining at the same moment with the same new name can both get in. "Success looks like" is written out four times, and the vote count's wording three.

**Goal.** A name can't be taken twice in one room, and each repeated piece of copy has one home.

## Acceptance criteria

- [x] **Name clash decided under the lock.** In `join`, the name-clash check and the creation of the contributor run inside one `_locked` press day (`decide-inside-the-lock`). Of two joins with one new name under different emails, one gets in and the other gets the `400`.
- [x] **A print before the lock is refused like any other write.** `join` catches `_locked`'s `Printed` in the route and answers `409` with `PRINTED_ERROR` ("The edition has printed.", `views/common.py`), the answer every other refused write gets.
- [x] **One "Success looks like".** A `SuccessLine` component in `ui/` renders the kicker and the success line. It takes a `tone`: `dim` by default, for the 02 views on all three surfaces, and `ink` for `Account.tsx`'s story preview. Each place keeps its markup and classes. The `SUCCESS_LOOKS_LIKE` constant already in `ui/` (step 4) replaces the phone's and the screen's 02 copies and `Account.tsx`'s written-out kicker; the console's create-form label keeps using it.
- [x] **One vote count.** `voteCount` is already in `ui/` (step 5). `VoteBars.tsx` and `VoteStepper.tsx` drop their own copies (`votes`, `votesWord`) and use it.
- [x] **The three ledger entries move to Closed.**
- [x] **`make check` passes.**

## Edge cases

- **Same name, different case.** Still a clash, as today.
- **A removed contributor's name.** Still free to take, as today.
- **A join to a press day already in 10.** Still `409` "This press day has finished.", as today. Only a print that lands before the lock gets `PRINTED_ERROR`.

## Out of scope

- **Other deferred ledger items.** Their triggers haven't fired.

## Test plan

- Backend: a test where the other join lands between the clash check and the create, which fails without the lock; a test for a print landing before the lock, answered with `PRINTED_ERROR`.
- Frontend: the existing surface and `Account` tests pass, plus a `SuccessLine` test for both tones.

## Deviations

- **The spec was revised after a fact-check.** `voteCount` is already shared after step 5, so only the `ui/` copies change. `SuccessLine` also covers `Account.tsx`'s fourth copy through `tone`. A print before the lock now gets `PRINTED_ERROR`, not "This press day has finished.". The summary no longer says steps 2–7 only moved code.
- **`SuccessLine`'s paragraph class follows its tone.** The spec has each place keep its markup and classes with only a `tone` prop. The 02 views wrap the line in `<p className="story">`, `Account.tsx` in a plain `<p>` inside its `account-success` div, so `dim` renders the `story` class and `ink` none. `Account.tsx` keeps its div around the component.
