# Spec: the watch list, and L3's and L4's actions (press-day gaps, 08 The correction)

Issue: none · Depends on: gaps-07-choosing-the-lead · Builder: agent · Status: built

**Summary.** This closes the open P2 rows of 08 on the gap list and the two open L3/L4 rows of the live checks. The two items ranked after the top items become the watch list. Each gets a sign to watch but no owner and no fix. The console edits it, the shared screen lists it under the rail, phones show it under the ranked list, and it's kept at print. The L4 banner gains "Accept risk". The L3 banner gains "Close round" in 05 and a line on how much of the correction's time is left. The views live in `phases/08-the-correction/` and `phases/05-on-the-record/`; L3 stays in the shared check list.

**Goal.** The room leaves with the next risks watched as well as the top ones, and the live checks offer the design's actions.

## Assumptions

- **Watch list.** It holds up to two items, the first after the top items in results order with at least one vote. Ranks follow on from the top items, so it's ranks 4–5, or 5–6 after "Carry both". An item gets one sign to watch, as top items do.
- **"Accept risk" on L4 doesn't let a press day print incomplete.** The design's own rule is "Every top-three item needs a fix or accepted risk, an owner and a sign to watch." So the banner's "Accept risk" switches the named item to "Accept the risk", as the toggle on the item does, and focuses its reason field. It's offered only when that item lacks its fix and isn't already accepted. **Decision for the person:** the other reading lets the facilitator print with an item still missing a part. Built that way, `EditionItem` would gain `waived` (the parts missing at print). The edition would show "Printed without {parts}" under the item, and the export's `status` would read `incomplete`. This spec doesn't build that.
- **"Close round" keeps the owner last.** It makes the current pass the last one: the round ends at the end of this pass, after the owner's turn, rather than starting another pass. Closing at once would skip the owner.
- **The correction's minutes.** The correction has its 15-minute budget minus the minutes every earlier phase has run over so far, counted as L3 counts them, and never less than 0. Time saved in a phase doesn't add to it. The line shows only before 08.
- **"Extending takes time from the correction first." and "+2 min" are dropped.** There is no way to extend a phase.
- Copy not in the design, proposed here: "Round closes after this pass."; "Watch list · rank {n}", used when there is one item; "A watch-list item takes only a sign to watch."; and the console's sign field label "Sign to watch: {title}".

## Acceptance criteria

- [x] **Watch-list rule, in one place.** `_watch_items(press_day)` in `views/phases/correction.py` returns the watch list once the top items are settled, and none before.
- [x] **Saving a sign.** `PATCH /api/press-days/<id>/correction/<item>/` accepts a watch-list item:
  - with `{"sign": "…"}`, checked as a top item's sign is;
  - any other field on a watch-list item is `400` "A watch-list item takes only a sign to watch.";
  - an item that is neither top nor watch stays `404`;
  - the existing `409` after 08 applies.
- [x] **State.** Each surface's `correction` gains `watch`: `[{id, rank, title, sign}]`, plus `votes` on the console, and is `[]` when the list is empty. `api.ts`, the fixtures and the per-surface allow-lists gain it. L4 and `_missing` ignore the watch list.
- [x] **Console.** Below the item editor, under "Watch list · ranks {a}–{b}" and "Signs to watch only. No owner, no fix.", each item shows:
  - "{rank} · {title}" and its votes;
  - a saved field labelled "Sign to watch: {title}", with the placeholder "Add a sign to watch…" and a 300 ms save, like the top items' fields.

  Looking back, it's read-only.
- [x] **Shared screen.** Under the rail, a "Watch list" kicker lists each title. The tie caption from `gaps-07` now ends "The lead and two more get a correction; the next two go on the watch list."
- [x] **Phone.** Under the ranked list, "Watch list · no owner" lists "{rank} · {title}" with "Watch: {sign}", or "Sign to watch to come" when there is none.
- [x] **Revote line.** When the revote's losing item is on the watch list, the console's "✓ Revote: …" line adds "{title} moves to the watch list.".
- [x] **Kept at print.**
  - `EditionItem` gains `watch` (bool, default false) in one new migration. At print, `close` writes each watch-list item after the top items with its rank, title, sign and votes, with `fix` and `owner_name` empty.
  - After print, `correction.items` reads the rows with `watch` false and `correction.watch` reads the rest.
  - `_past_edition` and the printed `_correction` branch filter on `watch`, so past editions on phones list top items only, as today.
  - **A change to `record-at-print`:** the record now keeps the watch list too (titles, signs and votes, no names), and `EditionItem`'s docstring says so.
- [x] **L4 "Accept risk".** When the first incomplete item lacks its fix and isn't accepted, the banner shows "Accept risk" beside "Go to {n}". It sends `{"accepted": true}` for that item, as the toggle does, and focuses its reason field. The banner then reads "needs a reason to accept the risk".
- [x] **L3 "Close round".**
  - `POST /api/press-days/<id>/round/close/` (CSRF, no body) sets a new `Session.last_pass` (bool, in the same migration). `_move_on` then ends the round at the end of the current pass instead of starting another.
  - It answers `409` outside 05, once the round is over, or when it's already set. It runs under `_locked`.
  - A round closed this way ends without everyone passing in a row, so `gaps-05`'s complete block reads "The round is closed." and "Discussion and clarifying questions are now unlocked." (proposed here), and its panel shows the frozen count, not "{N}/{N}".
  - The L3 banner in 05 shows "Close round" while the round is on and `last_pass` is false, and "Round closes after this pass." once it's set. "Move on" shows as today, when Advance is allowed.
- [x] **L3 correction line.** `over_time` gains `correction_minutes` (`{left, of}`) before 08, and null from 08 on. The banner adds "The correction has {left} of {of} minutes left if you close now." It's computed from `phase_log` and the clock (`time-is-injectable`).
- [x] **The gap list.** Rows 164, 167, 170, 200 and 201 are ticked, each with a note of what was built.
- [x] **Demo.** `demo.py`'s facilitator writes a sign for one watch-list item. `test_demo.py` finds it on the printed edition's `watch`.
- [x] **`make check` passes**, within the complexity budget.

## Edge cases

- **Fewer than four voted items.** The watch list is short or empty, and its heading is hidden when it's empty.
- **"Carry both" took the fourth item.** The watch list starts at rank 5.
- **A tie inside the watch list.** Results order (board order among equals) decides, with no tie-break, because the watch list gets no fix.
- **"Close round" when nobody else has notes.** `_move_on` ends the round as it would anyway.
- **Accept risk raced by a fix save in another tab.** Each save names one field, so both land, as today.

## Out of scope

- **P3 rows stay on the gap list**, the live checks' heading lede among them.
- **Printing with an incomplete item:** a decision for the person (see Assumptions).
- **Extending a phase, and a session length:** the app has neither.
- **The watch list on the printed edition's page** ("Watching:", the "Watch list" rail): these are P3 rows.

## Test plan

- Backend: `_watch_items` with 0–6 voted items and after a carry; a watch-list sign save, each `400`/`404`, locked after 08; `watch` in each state with console-only votes (privacy walk); print writes the watch rows and after-print states split them; the round ending after the owner's turn with `last_pass`, and each `409`; `correction_minutes` under `clock` with earlier overruns, never below 0, null in 08.
- Frontend (Vitest, fake timers): the console's watch list saving after 300 ms and read-only looking back; the screen's and phone's watch lists; L4's "Accept risk" only when the fix is missing, and its request; L3's "Close round", its after-state and the correction line.
- Outside `make check`: `make demo`.

## Deviations

- **The watch list in 07, decided by the person.** The revote line is drawn in live 07, where `correction` is still null. So each surface's `vote` gains `watch` too: the same `[{id, rank, title}]` from `_watch_items` once the top items are settled, `[]` before, and `null` when there is no vote state. It comes with its allow-list entries. The console's revote line reads it there.
- **The console's round names `last_pass`.** The criteria name `Session.last_pass` but no state key, so the console's `round` gains `last_pass` (console only, with its allow-list entry). It drives "Close round", "Round closes after this pass." and the closed block in 05.
- **"The round is closed." whenever the facilitator closed it.** If everyone happens to pass in a row on the last pass anyway, the block still reads "The round is closed.", since the facilitator did close it. The count then reads full, as it was reached.
- **The allow-lists.** The spec's "privacy walk" is the per-surface allow-list check: `PRINTED_FIELDS` in `test_closing.py` gains `watch` and `rank`, and `test_confidence.py`'s console round fields gain `last_pass`. The live lists for 02–04 carry no `vote` or `correction`, so they are unchanged.
- **The demo's watch sign** is a new scenario field, `watch_sign`, which fast-forward writes on the first watch-list item once the top items are complete.
