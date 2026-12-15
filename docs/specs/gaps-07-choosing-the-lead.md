# Spec: the vote count, the tie-break choices and the phone's heading (press-day gaps, 07 Choosing the lead)

Issue: none · Depends on: gaps-06b-putting-it-together · Builder: agent · Status: built

**Summary.** The open P2 rows of 07. The console's vote count becomes the big "N of M locked in". A two-item tie gets the design's choices instead of dropdowns: "Carry both" takes a third-place pair into the correction (four top items), "Quick revote" asks each phone for one vote between the two. The shared screen captions an open tie, and the phone's ballot asks "Which sank it most?". Views in `phases/07-choosing-the-lead/`, rules in `views/phases/vote.py`.

**Goal.** The facilitator settles a two-way tie the way the design does, and the room can see what's happening while they do.

## Assumptions

- **Which ties.** `_standing` ties only the lead or across third place. The design's choices are "between the two", so only exactly two tied items get them: a third-place pair gets "Carry both" and "Quick revote"; a lead pair (both top items already) gets "Quick revote" and today's chooser. Three or more keep today's chooser.
- **One revote per press day.** If it ties too, the facilitator settles as if there'd been none.
- **The revote is shown, not automatic:** "Show the revote", like "Reveal the votes", which also covers someone removed while owing one.
- **No session-length estimate** ("est. 61–64 of 60 min"): the app has none. "adds ~6 min" stays as the design's figure.
- **"Kitt" becomes "the facilitator":** there's no facilitator display name.
- **Watch-list clauses** ("the next two go on the watch list", "… moves to the watch list.") arrive with `gaps-08-the-correction`.
- Copy not in the design: "Tie for the lead", "The revote tied too. You decide.", "Show the revote", the screen captions for a lead tie and for three or more, "Quick revote on phones · {in} of {of} in", and the phone's revote screen (kicker "Quick revote · {name}", title "Which one goes in?", a button per item, then "✓ Revote in" and "Nobody sees your revote; only the two counts are shown."), and "The lead and three more" on the correction's rail.

## Acceptance criteria

- [x] **Votes in.** Until the reveal, the console shows the kicker "Votes in" and "{in} of {of} locked in" as a large numeral in place of the `VoteBars` count line. The names of who has voted stay as they are.
- [x] **Tie rule, in one place.** `_tie(press_day)` in `views/phases/vote.py` takes no request. It returns null until the votes are revealed, once the top items are settled, and when no place is tied, so no surface learns a count before the reveal. When two places are tied at once (a lead pair and a third-place pair), it returns the lead's tie first; the third-place tie follows once the lead is settled. Otherwise it returns `{place: "lead" | "third", items: [id, ...], votes: n, carry: bool, revote: bool}`:
  - `carry` is true for a pair at third place;
  - `revote` is true for any pair, while no revote has been held.
- [x] **Carry both.** `POST /api/press-days/<id>/carry/` (CSRF) sets the top items to the settled places followed by both tied items in board order, giving four. It answers `409` when `carry` is false or the phase isn't 07. It answers `409` "There is no tie to break." when the tie was settled in between, using the same conditional update as `tie_break`.
- [x] **Quick revote, started.** `POST /api/press-days/<id>/revote/` (CSRF) opens a revote between the pair. `Session` gains `revote_items` (JSON, null) and `revote_shown` (bool). It answers `409` when `revote` is false. Opening it under `_locked` checks the tie again.
- [x] **Quick revote, cast.** `POST /api/phone/revote/` takes `{"item": id}`:
`409` when no revote is open or it's shown (checked first); then `400 {"error": ...}` unless `item` is one of the pair; a second from the same phone `409` "Your revote is already in.". A new `RevoteVote` (`seat` one-to-one, `item`, both cascade) is created under `_locked`, a unique-seat `IntegrityError` giving that `409`. It hangs off `Session`, so print deletes it. One new migration.
- [x] **Quick revote, shown.** `POST /api/press-days/<id>/revote/show/` (CSRF) answers `409` "Not everyone has revoted." while anyone in the room owes a revote; who owes follows `_owing`'s rule. Under the lock it sets `revote_shown`. If one item has more votes, the tied places are filled winner first and the top items are settled. If the vote is even, the top items stay unsettled and `_tie` is offered again, now without `revote`.
- [x] **States.** Each surface's `vote` key gains `tie` (`_tie`'s value, or null) and `revote`, keeping both keys in every state (`shape-is-stable`):
  - console `revote`: `{items, in, of, shown, counts}`, with `counts` (`{id: n}`) null until shown;
  - phone `revote`: `{items: [{id, title}], mine}`, `mine` being its own choice or null;
  - screen `revote`: `{in, of}`.

  No surface gets a revote count before it is shown. `api.ts`, the fixtures in `testApi.ts` and the per-surface allow-lists gain the keys.
- [x] **Console tie panel.** While `tie` is set, the console shows a Hold with "Tie at third place" or "Tie for the lead", and "“{A}” and “{B}” both have {n} votes. You decide." Under it:
  - "Carry both" with "Correct 4 items · adds ~6 min", when `carry` is true;
  - "Quick revote" with "1 vote each, between the two · ~30 sec", when `revote` is true;
  - today's chooser, whenever `carry` is false.

  While the revote runs, it shows "Revote on phones · hidden until all {of} vote" and "Show the revote", which is enabled when `in` equals `of`. Once shown, it shows "✓ Revote: {winner} {a} – {b}." or "The revote tied too. You decide.". Advance stays blocked by the existing "tie not broken" refusal until the top items settle.
- [x] **Four top items downstream.** The correction's rail kicker has a fourth entry, "The lead and three more". Readiness reads "N/4 top items complete".
- [x] **Shared screen caption.** Under the revealed results, while `tie` is set, the screen shows:
  - for a pair at third place: "Tie at 3rd" and "The facilitator will carry both forward or call a quick revote. The lead and two more get a correction.";
  - for a pair tied for the lead: "Tie for the lead" and "The facilitator will call a quick revote or choose.";
  - for any other tie: "The facilitator will choose.";
  - during a revote: "Quick revote on phones · {in} of {of} in".
- [x] **Phone.** The ballot's title reads "Which sank it most?". While a revote is open and the phone owes one, it shows the revote screen in place of its results.
- [x] **The gap list.** Rows 146, 150, 152 and 156 are ticked, each with a note of what was built.
- [x] **Demo.** `demo.py`'s cast votes so that two items tie at third place, and the facilitator settles it with a quick revote. `test_demo.py` reaches the settled top items.
- [x] **`make check` passes**, within the complexity budget.

## Edge cases

- **Removed while owing a revote:** no longer owed; a cast revote stays counted, as with ballots.
- **A late joiner let in during the revote** owes one and gets the revote screen.
- **Two tabs.** Of "Carry both" and the chooser the first wins, the other gets `409` "There is no tie to break."; a second "Quick revote" gets `409`.
- **Looking back at 07.** The tie panel shows its outcome read-only, with no controls.

## Out of scope

- **P3 rows stay on the gap list** (avatar row, panel heading, gate text, screen headline, phone capsule, budget line, locked copy, submit label).
- **Choices for ties of three or more:** the design shows only a pair. These keep today's chooser.
- **Time estimates against a session length:** the app has none.

## Test plan

- Backend (`test_vote.py`): `_tie` null before the reveal on every surface; two ties at once, lead first; `_tie` for a third-place pair, a lead pair, three-way, and after a revote; carry (four items, `409` when not offered, two at once); revote open, cast, each `400`/`409`, a double cast through the lock, show too early, a winner, an even revote, a removed contributor owing; no revote count in any state before shown (privacy walk); print deletes `RevoteVote`.
- Frontend (Vitest, 07 folder): the numeral; each tie-panel combination; the revote's running, shown and tied states; the screen captions and revote line; the phone's heading and revote screen; the rail at four items.
- Outside `make check`: `make demo`, watching the revote on phones and the screen.

## Deviations

- **Two ties at once.** The spec has no field for a partly settled top list. A won revote's places are worked out from its counts (`_places` in `views/phases/vote.py`), so after a lead revote the third-place tie follows with no new column. With a lead pair, today's chooser still settles every place in one go, as before.
- **While a revote runs, Carry both and the chooser answer `409` "Wait for the revote."** The spec leaves this open. Settling while phones are revoting would leave a revote that can never be shown.
- **The phone's and the screen's `revote` are null once it is shown.** The spec gives their keys but not when they apply. Only the console keeps it, to show the outcome.
- **Ties of three or more get the Hold too.** Its line reads "… all have {n} votes. You decide." The spec's copy names a pair.
- **Allow-lists.** `STATE_FIELDS` covers only 02-05 and printed states, where `vote` is null, so it gained nothing. The privacy walk is `test_no_surface_carries_a_revote_count_before_it_is_shown`, and the backend tests are in `test_tie.py`, not `test_vote.py`.
- **Looking back at 07** shows the revote's outcome with no controls. A carry leaves no outcome line, only the four top items in the results.
- **Demo.** Morgan's third vote moves from a2 to e1, so a2 and e1 tie at 3. Each cast member gets a revote choice, and a2 wins 4-2.
