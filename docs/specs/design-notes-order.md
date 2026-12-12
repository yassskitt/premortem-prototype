# Spec: my notes, most important first

Issue: none · Depends on: none · Builder: agent · Status: built

**Summary.** In Off the record (04) the phone lists a contributor's notes in the order they were written, and nothing says that order matters. The prototype asks for one reason per note, most important first, and gives each note a move-up control, because note 1 is the one the contributor means to share first when the sharing round (05) comes. This pass takes the six phone rows of `docs/design/design-reference/gap-list.md` about that list: the subtitle, the hint, the list's name, the move-up control, and the add-note field's words. The order is the contributor's own: only their phone sees it, and it goes with the notes.

**Goal.** While writing time is open, a contributor can put their notes in order of importance, and in 05 their notes keep those numbers.

**Assumptions**
- The order is a suggestion to the contributor, not a rule: in 05 they still pick any unshared note. "Note 1 is what you'll share first on the record." is kept because 05 lists note 1 first.
- A new note goes to the bottom of the list; moving a note up swaps it with the one above.
- With no notes yet, the field keeps its label "One reason"; from the first note on it reads "Another reason · N so far".
- Edit and Delete stay as they are; only "Move up" is added (the prototype's × is the same action as Delete).

## Acceptance criteria

- [x] **New endpoint** `POST /api/phone/notes/<id>/position/` with body `{"position": n}`, behind the same `_phone_write` guard and CSRF check as the other note writes (no `csrf_exempt`). It moves that note to place `n` (1 is first) among the contributor's own notes and returns the phone state, `200`.
- [x] `400 {"error": "position must be a whole number from 1 to the number of your notes"}` when the body isn't an object, `position` isn't a JSON integer (`true`, `2.0`, `"2"` refused, as `_whole_number` does), or it is below 1 or above the contributor's note count.
- [x] `404` for a note that isn't this contributor's; `409 "Writing time is over"` once `_writing_closed` says so (outside 04 or time up); once printed, `_phone_write` and `_locked` give their existing `409 "The edition has printed."`. The writing check and the move run in one transaction under the press day's lock (`_locked`), so two moves at once, or a move racing the end of writing or a print, give one consistent answer.
- [x] `Note` gets a `position` field in a new, additive migration (the next free number: 0011 today, which `design-confidence-rating` also claims, so whichever lands second takes 0012) that numbers existing notes per seat by `created_at, id`. `Meta.ordering` stays `["created_at", "id"]`, because it also orders the `also_said` lists on the console, screen and board; the phone's own notes are ordered explicitly by `position, id`. A new note gets the seat's highest position plus one. A move renumbers that seat's notes 1..n.
- [x] The phone state's `notes` list comes in that order; `position` is not added to any response (the list's order is the order). Console and shared screen show nothing new.
- [x] **04 · phone:** under the title, "One reason per note. Keep going until time runs out." [line 79]
- [x] **04 · phone:** under the list, while there is at least one note, "Note 1 is what you'll share first on the record." [80]
- [x] **04 · phone:** the list's `aria-label` is "My notes, most important first" (05's lists keep theirs). [81]
- [x] **04 · phone:** each note but the first has a ↑ button (`aria-label` "Move note N up", 44px touch target, secondary variant) beside Edit and Delete, only while writing is open; it calls the endpoint with `position: N - 1`. [82]
- [x] **04 · phone:** the add field is labelled "Another reason · N so far" (N = notes in the list) and the button reads "Add to my notes". [83]
- [x] **04 · phone:** the add field's placeholder is "It failed because…". [84]
- [x] **05 · phone:** notes are numbered in the 04 order, so a note moved to first is "1." in the turn picker and listed first. (Already true of `OnTheRecord`, which numbers `state.notes` by index; tested after a move.)
- [x] **Demo:** one cast member moves a note up during 04 (the note it shares first in 05, so the demo does what the hint says); `test_demo.py` checks that seat's order before 05.
- [x] Lines 79–84 of `gap-list.md` are ticked `[x]`.

## Edge cases

- **Moving to the same place** (or note 1 to 1): `200`, nothing changes.
- **Deleted note:** remaining notes keep their order; the gap closes at the next move.
- **Writing closes mid-tap:** `409`, the list stays as the server has it; Move up buttons disappear with Edit and Delete.
- **After the prompt arrives:** the list, the hint and Move up stay; how the list is grouped and the field's label in that state belong to `design-writing-prompt`.
- **End of 05 and print:** unshared notes are deleted with their position, and at print the session and every note go with it; nothing about order is kept (`keep-only-what-is-needed`). 05 numbers shift once unshared notes are deleted, as today.
- **360 px wide, both themes:** three buttons and the note text wrap without overlap.

## Out of scope

- **Prompt-state rows (lines 86–89):** `design-writing-prompt` owns them, including whether "Since the prompt" / "Earlier" grouping overrides this order.
- **The 05 turn picker (lines 107–112):** 107, 108, 110 and 111 belong to `design-on-the-record-turns`; 109 ("Top unsaid") and 112 to a later PhoneTurn pass.
- **Replacing Edit/Delete with the prototype's single ×:** the app's inline edit has no prototype equivalent to replace it with.
- **Drag to reorder / move down:** the prototype has only move-up; the endpoint takes any position, so these can come later without an API change.

## Test plan

- **Backend (pytest, `test_api.py` beside the note tests):** move to first/last/same; each 400 case; 404 for another's note; 409 after time is up (injected clock) and outside 04; new note lands last after a move; migration backfill order (`test_migrations.py`, whose `LATEST` moves to the new migration); no `position` key in the phone state; console `also_said` order unchanged.
- **Frontend (Vitest, `Phone.test.tsx`):** the four sentences/labels and placeholder; "Another reason · N so far" vs "One reason" with no notes; hint absent with no notes; no Move up on note 1 or after time is up; Move up posts `position: N - 1`. In `Round.test.tsx`, 05 picker numbers follow the given order. Existing tests that find the 04 list by "Your notes" change with it.
- **Outside `make check`:** `make demo` walk at 360 px in both themes.

## Deviations

- **Migration number.** The spec named 0011 or 0012; both were taken by the time this was built (0011 confidence, 0012 correction accepted, 0013 success), so the migration is `0014_note_position`.
- **Lock and the writing check.** `_writing_closed` reads the contributor's press day; the move reattaches the press day `_locked` returns to the contributor before checking, so the check reads the session as it is under the lock.
- **Demo.** Dev moves `d2` (the note they share) to the top. The scripted facilitator now also waits, in 04, until every cast member with a note to move has moved it, so a fast-forward can't leave 04 before the move.
- **Wrapping at 360 px.** A note row and its buttons now wrap (`flex-wrap`), so three buttons fit. The walk at 360 px in both themes (`make demo`) needs the host and wasn't done here.
