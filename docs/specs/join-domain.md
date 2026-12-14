# Spec: split the join route into parsing and rules (refactor step 5 of 7)

Issue: none · Depends on: advance-rule-one-home · Builder: agent · Status: queued

**Summary.** `join` in `views/lifecycle.py` is the backend's most complex function, with a complexity score near 30. One body parses the request, reads this browser's session, decides between joining, rejoining and refusing, and writes the rows. This step leaves parsing and the session in the route and moves the decision into a plain function, so the rules can be read and tested on their own. Nothing a phone sees changes.

**Goal.** A developer reads who may join, rejoin or is refused in one function that never sees HTTP.

## Acceptance criteria

- [ ] **Route parses; a function decides.** `join` parses and validates the body (`400`s unchanged), looks up the press day, and reads this browser's contributor and removed list. A function in `views/` that takes plain values (the press day, the parsed name, email and rejoin code, the browser's current contributor and removed ids) returns what to do: answer with phone state, refuse with a status and text, rejoin a holder, or create a contributor (`logic-without-transport`).
- [ ] **Same answers.** Every status code and error text `join` gives today is unchanged, and so are the session writes (`REMOVED_KEY`, `_hold`).
- [ ] **Moves, not changes** (`move-or-change-not-both`). The name-clash race the ledger records stays as it is; step 6 fixes it.
- [ ] **`join` and the new function each score 20 or less.**
- [ ] **`make check` passes.**

## Edge cases

- **Removed, rejoining, same browser, finished press day, same email joining twice at once.** Each keeps its current answer; existing tests in `test_api.py` cover them and pass unchanged.

## Out of scope

- **The name-clash race.** Step 6.
- **Other lifecycle routes.** None is over the budget.

## Test plan

- Backend: the existing join tests pass unchanged; new unit tests call the decision function directly for each outcome.
- Review: `git diff --color-moved`.

## Deviations

- (none yet)
