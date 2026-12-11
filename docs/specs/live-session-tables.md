# Spec: move the live session out of PressDay (step 2 of 4)

Issue: none · Depends on: views-package · Builder: agent · Status: queued

**Summary.** The tables change shape, but nothing anyone sees changes. Everything about a press day that only matters while it runs moves into a new `Session`: the join code, the phase, the sharing round, the board, the vote. Each contributor's private, live answers move into a new `Seat`. `PressDay` and `Contributor` keep what the printed record will need. The migration deletes every existing press day, since staging and production hold only mock data. Step 3 then deletes the session at print.

**Goal.** Everything the room types or chooses hangs off one `Session` row, so deleting that row later removes all of it.

## Acceptance criteria

- [ ] **`PressDay` keeps** facilitator, decision_name, edition_date, story, created_at, screen_token, owner (FK `Contributor`, set null), owners_call, printed and totals.
- [ ] **New `Session`**, one-to-one with `PressDay` and cascading, holds:
  - join_code (unique);
  - phase, phase_started_at, writing_started_at;
  - turn_order, speaker_index, pass_number, turn_number, pass_shared, turn_chosen, current_piece;
  - board_version, revealed, top_items, working_item.

  These are the same columns with the same types and defaults as today. `new_join_code` checks `Session` for clashes.
- [ ] **`Contributor` keeps** press_day, name, joined_phase, removed and joined_at.
- [ ] **New `Seat`**, one-to-one with `Contributor` and with a FK to `Session`, both cascading, holds rejoin_code, wrong_rejoin_codes, late_acknowledged, confidence, closing_confidence, said_everything and deleted_notes. The `locked` property moves to `Seat` with `wrong_rejoin_codes`. Removing someone sets only `Contributor.removed`, and their seat stays.
- [ ] **Re-parented.**
  - `OwnerReply` and `BoardItem` point at `Session` instead of `PressDay`.
  - `Note.contributor` becomes `Note.seat`, and `Ballot.contributor` becomes `Ballot.seat` (still one-to-one).
  - `BoardItem.fix_owner` stays a set-null pointer to `Contributor`.
  - `turn_order` keeps contributor ids.

  So deleting a `Session` cascades to every seat, note, question, board item, ballot, vote and owner reply.
- [ ] **`code_from_migration` goes**, with the code and tests that read it. With no data carried across, there's nothing for it to mark.
- [ ] **Created together.** Creating a press day creates its `Session` in the same transaction. A join creates the `Contributor` and its `Seat` in the same transaction.
- [ ] **Locking unchanged in effect.** `_locked` still takes the write lock on the `PressDay` row, through a no-op update of a column that stays on `PressDay`.
- [ ] **Every conditional update keeps its condition.** Where its columns now sit on two tables, it filters across the relation:
  - `owner` updates `PressDay` filtered on `session__phase`;
  - `owners_call` updates `PressDay` filtered on `session__phase`;
  - `confidence` and `closing` update `Seat` filtered on `session__phase` and `session__press_day__printed`;
  - the rejoin updates `Seat` filtered on its `rejoin_code`;
  - the phase and version updates filter `Session`.
- [ ] **Migration.** One new migration, `0008`, first deletes every `PressDay` (everything under it goes with it), then changes the schema. It also deletes every row of Django's session table, signing out facilitators and forgetting every phone. A rebuilt table can give old ids to new rows, and a browser still holding an old contributor id must not land on someone else's place. Applied migrations are not edited.
- [ ] **No API change.** Every route takes and returns exactly what it does today, ids included. Ids in the API stay contributor ids, and seat ids never appear. Wherever a note leads to a person (`speaker_id`, `_move_on`, the already-said check), it goes through `seat.contributor_id`.
- [ ] **`make check` passes.** `make demo` plays a press day through.

## Edge cases

- **Concurrent writes.** Every race the suite covers today still resolves the same way, because the lock row and the conditional updates' outcomes are unchanged.
- **Removed contributor.** Their seat, notes and answers stay until the session goes, so `_totals` still counts them, as today.
- **A database with press days in it.** The migration deletes them. That is safe only because staging and production hold mock data (decided 11 Dec 2026).

## Out of scope

- **Deleting anything at print, `EditionItem`, metrics.** That's step 3.
- **Emails.** That's step 4.
- **Seat ids in `turn_order`.** The architecture doc's design used seat ids. Contributor ids are equivalent, because the two are one-to-one, and they keep the API unchanged.

## Test plan

- Backend: the existing suite passes. No assertion on a response changes. Tests change only where they build or read rows directly, or read a moved field (`press_day.phase` becomes `press_day.session.phase`, `contributor.confidence` becomes `contributor.seat.confidence`). That happens in `test_api.py`, `test_vote.py`, `test_round.py`, `test_demo.py`, `test_correction.py` and `test_board.py`. It includes the race tests that simulate the other writer by updating a moved column. The three `code_from_migration` tests in `test_api.py` are deleted.
- Backend, ids: Seats and Contributors are created together, so their ids match in tests and a leaked seat id would pass unnoticed. A fixture offsets the seat id sequence (SQLite's `sqlite_sequence`) so the two differ. The round, board and vote tests use it, so a seat id in place of a contributor id fails.
- Backend: `test_migrations.py` is replaced by one test. It migrates to 0007, creates a press day with a contributor, migrates to 0008, and checks that no press day is left and a new one can be created.
- Backend: a new test deletes a `Session` and checks that no seat, note, question, board item, ballot, vote or owner reply is left, while the `PressDay` and `Contributor` rows remain.
- Frontend: untouched.
- Outside `make check`: `make demo`.

## Deviations

- (none yet)
