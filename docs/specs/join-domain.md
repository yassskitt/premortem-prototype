# Spec: split the join route into parsing and rules (refactor step 7 of 8)

Issue: none · Depends on: advance-rule-one-home · Builder: agent · Status: queued

**Summary.** `join` in `views/lifecycle.py` is the backend's most complex function: ruff scores it 18, within budget but the highest in the backend. One body parses the request, reads this browser's session, loads the room, decides between joining, rejoining and refusing, and writes the rows. This step leaves the reading and writing in the route and moves the decision into a function that takes plain values, so who may join can be read and tested on its own (`logic-without-transport`). Nothing a phone sees changes.

**Goal.** A developer reads who may join, rejoin or be refused in one function that never sees HTTP or the database.

## Acceptance criteria

- [ ] **The route reads and writes.** `join` parses the body (its `400`s unchanged), loads the press day and its contributors, and reads this browser's contributor and removed list. Then it acts on the decision: answer with phone state, refuse, call `_rejoin`, or create the contributor and seat.
- [ ] **A function decides.** It takes the browser's current contributor id, the ids this browser was removed from, the room's contributors as plain records (id, name, email, removed), the phase, and the parsed name, email and rejoin code. It returns one of: already here, refuse (status and text), rejoin (which contributor), or create. `_rejoin` keeps its own refusals and writes.
- [ ] **Same answers.** Every status code, error text and session write (`REMOVED_KEY`, `_hold`) is unchanged.
- [ ] **Moves, not changes** (`move-or-change-not-both`). The name-clash race the ledger records stays as it is; step 8 fixes it.
- [ ] **`make check` passes.**

## Edge cases

- **Removed, rejoining, same browser, finished press day, the same email joining twice at once.** Each keeps its current answer. The existing join tests cover them and pass unchanged.

## Out of scope

- **The name-clash race.** Step 8.
- **Other lifecycle routes.** None is near the budget.

## Test plan

- Backend: the existing join tests pass unchanged, and new unit tests call the decision function for each outcome with plain values and no database.
- Review: `git diff --color-moved`.

## Deviations

- (none yet)
