# Spec: split the join route into parsing and rules (refactor step 7 of 8)

Issue: none · Depends on: advance-rule-one-home · Builder: agent · Status: built

**Summary.** `join` in `views/lifecycle.py` is the backend's most complex function: ruff scores it 18, within budget but the highest in the backend. One body parses the request, reads this browser's session, loads the room, decides between joining, rejoining and refusing, and writes the rows. This step leaves the reading and writing in the route and moves the decision into a function that takes plain values, so who may join can be read and tested on its own (`logic-without-transport`). Nothing a phone sees changes.

**Goal.** A developer reads who may join, rejoin or be refused in one function that never sees HTTP or the database.

## Acceptance criteria

- [x] **The route reads and writes.** `join` parses the body (its `400`s unchanged), loads the press day and its contributors, and reads this browser's contributor and removed list. Then it acts on the decision: answer with phone state, refuse, call `_rejoin`, or create the contributor and seat.
- [x] **A function decides.** It takes the browser's current contributor id, the ids this browser was removed from, the room's contributors as plain records (id, name, email, removed), the phase, and the parsed name, email and rejoin code. It returns one of: already here, refuse, rejoin (which contributor), or create. `_rejoin` keeps its own refusals and writes.
- [x] **A refusal says when the session write comes.** Today the route writes `request.session[REMOVED_KEY]` after some refusals are checked and before others. A refusal carries its status, its text, `needs_rejoin_code` (true only for the taken-email answer) and `remembers_removed`: true when the route writes `REMOVED_KEY` before answering. It's false for the removed browser, the removed email, the unknown email and the taken email, and true for the name clash and the finished press day. Rejoin and create always write it first and already here never does, as today.
- [x] **Same answers.** Every status code, error text and session write (`REMOVED_KEY`, `_hold`) is unchanged, and happens in the same order. The `IntegrityError` answer stays in the route.
- [x] **Moves, not changes** (`move-or-change-not-both`). The name-clash race the ledger records stays as it is; step 8 fixes it.
- [x] **`make check` passes.**

## Edge cases

- **Removed, rejoining, same browser, finished press day, the same email joining twice at once.** Each keeps its current answer. The existing join tests cover them and pass unchanged.

## Out of scope

- **The name-clash race.** Step 8.
- **Other lifecycle routes.** None is near the budget.

## Test plan

- Backend: the existing join tests pass unchanged, and new unit tests call the decision function for each outcome with plain values and no database, asserting `remembers_removed` for each refusal.
- Review: `git diff --color-moved`.

## Deviations

- **The spec was revised after a fact-check.** The route writes `REMOVED_KEY` between refusals, so each refusal now carries `remembers_removed`, and the taken-email refusal carries `needs_rejoin_code`, keeping every session write where it is.
- **The decision function also takes the press day's id.** The spec lists its inputs without it, but the removed-browser refusal asks whether this press day is among the ones the browser was removed from, which needs the id. The route folds a removed current contributor's press day into the removed list before calling, as it did before, and passes that merged list. "Already here" is decided as the current contributor's id being among the room's contributors.
- **The room's contributors load before the first decision.** Today they load after the removed-browser and already-here checks. The spec has the route load them before deciding, which adds one query on those two answers and changes none.
- **One route test added.** No existing test noticed if the route wrote `REMOVED_KEY` before every refusal, or after none. `test_a_refusal_stores_the_removed_list_only_after_the_email_checks` proves the session write's place for the taken email, the name clash and the finished press day. The existing join tests are unchanged.
