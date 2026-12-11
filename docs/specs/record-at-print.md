# Spec: keep the record, delete the session at print (step 3 of 4)

Issue: none · Depends on: live-session-tables · Builder: agent · Status: queued

**Summary.** When the corrected edition prints, everything people typed or chose is deleted: notes, questions, the board, ballots and private answers. The press day keeps:
- the edition: the owner's call, the top items with their fixes and owners, and the room totals;
- who took part;
- counts of how the session went.

The room screen and phones keep showing the edition. A removed person can't see it. The facilitator sees the edition, the contributor list, and a "How it went" panel. Built on step 2's `Session` and `Seat` tables.

**Goal.** Once the edition prints, no one's notes, votes or answers remain, and the facilitator can still see what was decided and how the session went.

## Acceptance criteria

- [ ] **Phase log.** `PressDay` gains `phase_log`, a JSON list of `{"phase": code, "started_at": ISO time}`.
  - Creating a press day writes the 02 entry.
  - Each successful `advance` appends one, under `_locked`, in the same transaction as the phase change.
  - Times come from an explicit `timezone.now()` call, so the test `clock` fixture controls them.
- [ ] **New `EditionItem`**: press_day, rank, title, fix, sign, owner_name, votes.
- [ ] **`printed` becomes `printed_at`.** `PressDay.printed` is replaced by a nullable `printed_at`, and `PressDay` gains `metrics`. Both are in a new migration, which first deletes every existing press day as step 2's does: one printed before this step would keep its session, and would have no phase log. Like step 2's, it also deletes every Django session row: after print a phone is found by its contributor id alone, so no browser may hold an id from before. Staging and production hold mock data.
- [ ] **At print.** `close` still locks the press day, refuses outside 10 with `409`, and refuses a second print with its existing message. In one transaction it:
  1. computes `totals`, as today;
  2. writes one `EditionItem` per top item in settled order, with rank 1 the lead and `votes` the item's total;
  3. computes `metrics`;
  4. sets `printed_at` from `timezone.now()`;
  5. deletes the `Session`.

  Afterwards that press day has no `Session`, `Seat`, `Note`, `Question`, `BoardItem`, `Ballot`, `Vote` or `OwnerReply` row. The `Contributor` rows and `PressDay.owner` remain.
- [ ] **Metrics.** Only counts and durations: no names, no text, and no one person's answer.
  - `people`: joined, joined_late, removed.
  - `notes`: shared, deleted_unshared (the sum of `Seat.deleted_notes`), already_said.
  - `board`: items, questions_asked, questions_answered.
  - `ballots`: ballots cast.
  - `phases`: `{phase, name, budget_minutes, seconds}` for each phase-log entry. Each phase runs until the next entry; 10 runs until `printed_at`.

  Confidence stays in `totals`, under `MIN_FOR_TOTAL`.
- [ ] **After print, every surface reads the record.** The console, screen and phone states keep their keys:
  - `phase` is 10.
  - `closing` keeps its surface's keys, with `printed: true` and `call` and `totals` set. Its counts and flags (`confidence_in`, `said_of`, `call_made`, the phone's `confidence_sealed` and `said_sealed`, and the like) are null, because the seats they come from are gone.
  - `correction.items` comes from `EditionItem`: id, title, fix, owner and sign, with `pieces` and `missing` empty and the console's `owner_id` null. `correction.working` is null.
  - Live-only keys are null or empty: `join_code`, `rejoin_code`, `round`, `board`, `vote`, notes, question, `over_time`, and the top-level `confidence_sealed` and `confidence_expected`. `here` counts the contributors who weren't removed.
  - The console gains `metrics` (null before print) and `votes` on each item.
  - After print, the console's `contributors` lists everyone, with name, `joined_late` and `removed`. The seat-backed keys (`late_acknowledged`, `locked`, `notes`, `notes_written`) are null. Before print the list is unchanged: active contributors only.
  - Summaries and the console state gain `printed_at`.
- [ ] **Phones after print.** `_this_browsers_contributor` accepts the contributor id alone once the press day has printed, because the seat's rejoin code is gone. A phone holding a contributor who wasn't removed gets the edition. A removed one still gets `{"removed": true}`. The screen is still found by its token.
- [ ] **Writes after print get `409 {"error": "The edition has printed."}`**, except a second `close`.
  - Facilitator writes: one guard in `access.py` for every non-GET route on a printed press day.
  - Phone writes: one guard in `_phone_write`, after the removed check, before any body is read.
  - Races with `close`, which deletes the seats:
    - `closing`: when its conditional update matches nothing, it checks for print before reading the seat back, so a write that loses the race gets this `409`, not a 500.
    - Remove, acknowledge, acknowledging an owner reply and New rejoin code are allowed in 10: they take `_locked` and re-check `printed_at` inside the lock before touching the session or a seat.
    - `owners_call` updates and re-reads `PressDay`, which survives print, so a losing call keeps its existing `409`.
- [ ] **Joining a printed press day** is `404`, because its join code no longer exists.
- [ ] **Console after print.**
  - Hidden: the phase strip's look-back buttons and Previous phase (the earlier phases' data is gone), the phone link and join code, Remove, New rejoin code, the late-join Acknowledge button, and the locked chips.
  - The sidebar lists every contributor and marks removed ones.
  - A "How it went" panel beside the edition shows the counts. It also has a table of phases with time taken against budget, where a phase at least a minute over is marked "+N min", the threshold and wording of today's overrun chip.
  - Each edition item shows its votes.
  - The press-day list shows "Printed <date>".
- [ ] **Phone after print.** It shows the edition, whatever `?code=` the URL holds, with a "Join another press day" link to the join form. Neither the rejoin code nor the lost-connection hint that quotes it is shown.
- [ ] **Types.** `api.ts` makes these nullable: `join_code`, `rejoin_code`, the `ConsoleClosing` and `PhoneClosing` counts and flags, the console contributor's seat-backed keys, `owner_id`, `working`, `confidence_sealed` and `confidence_expected`. It adds `printed_at`, `metrics`, `votes` and `removed`.

## Edge cases

- **No top items.** A press day nobody voted in goes from 08 to 10 with none, so its edition has no items. That is normal.
- **A browser moved off its place by a rejoin.** Before print it gets `moved`, as today. After print it sees the edition: both browsers belonged to the same person.
- **Concurrency.** `close` reads the metrics inside its lock, before the delete. A `phase_log` append happens only after `advance`'s conditional update succeeds.
- **Privacy.** The state-privacy test in `test_api.py` checks one shared allow-list, `STATE_FIELDS`, and its walk stops at 05. It becomes a per-surface allow-list, and the after-print walk in `test_correction.py` checks it, refusing `metrics` and `votes` everywhere but the console.

## Out of scope

- **Looking back after print.** The data is deleted by design (decided 10 Dec 2026).
- **Emails, and past editions on phones.** That's step 4.
- **Metrics across press days, or before print.** Neither was asked for.

## Test plan

- Backend (`test_correction.py`):
  - the phase log at create, on advance, and none on a refused advance;
  - `close` writes `EditionItem`s in order with their votes, and the metrics from a fixture room, with seconds under `clock`;
  - every live row is deleted;
  - the console, screen and phone states after print;
  - a removed phone gets no edition;
  - `409` on facilitator and phone writes after print, with a second `close` keeping its message;
  - a `closing` answer after print gets `409`, not 500, and Remove, acknowledge, acknowledging an owner reply and New rejoin code racing `close` get `409`;
  - the after-print privacy walk;
  - the existing after-print assertions that the phone's `confidence_sealed` and `said_sealed` are True change to null.
- Backend (`test_demo.py`): its checks on pieces and `deleted_notes` move to before `close`, or read the metrics, because both are gone after print.
- Backend (`test_api.py`): join after print is `404`; summaries carry `printed_at`.
- Frontend:
  - `Console.test.tsx`: a printed console has no look-back, Previous phase, phone link, Remove or New rejoin code; it shows removed contributors marked, "How it went" with an overrun marked, and votes on items; the list shows "Printed <date>".
  - `Phone.test.tsx`: a printed phone shows the edition with no rejoin code, even with another `?code=` in the URL.
- Outside `make check`: run `make demo` and watch the edition print on the screen, a phone and the console.

## Deviations

- (none yet)
