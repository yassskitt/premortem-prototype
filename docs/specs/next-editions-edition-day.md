# Spec: edition day (next editions step 4 of 4)

Issue: none · Depends on: next-editions-checkins · Builder: agent · Status: queued

**Summary.** On the edition date the story was printed for, the owner compares it with what happened. Four designs make it up: `CheckInEmail` (the front page, here a page and not an email), `CheckIn`, `FollowUp` and `FollowUpDone`. They mark each sign to watch, note anything nobody predicted, and see who raised the pieces behind the signs that came true. Then they copy a note to each of those people and a credit line for the team update. Finishing closes the pre-mortem. Names come only from the record's `raised_by`, which the owner alone sees. Nothing is sent.

**Goal.** On edition day the owner records what came true and thanks the people who said it.

## Assumptions

- `CheckInEmail` is the edition-day front page at `/pre-mortems/<id>/edition-day/`, since nothing is emailed. Its "Copy a link for them" (asking two people to answer) is cut: it would give a second person access to an owner-only page.
- **The follow-up note differs from the design's draft.** The design quotes the person's own piece, but print deletes piece text, so the app can't. The draft reads instead: "Hi {first word}, in {Month}'s pre-mortem you raised the risk: "{item title}". {It happened.|It partly happened.} {what happened, as the owner typed it}". The design's thank/ask/credit options add their lines ("Thank you for saying it early.", "What would you watch for next time?" and "I'd like to credit you in the team update. OK?"). The owner edits it freely, and it isn't stored, as the design says.
- Watch-list signs have no `raised_by`, so one marked "It happened" credits nobody. Its row shows "From the watch list" (proposed here).
- "Credit in update" defaults to off for each person. The team-update line names only those turned on.
- The design's "Off the record, still gone" panel uses `metrics.notes.deleted_unshared`. "Re-send the open question" copies the debrief's question.

## Acceptance criteria

- [ ] **Schema.** `PreMortem` gains `edition_day_summary` (1000, blank), `unpredicted` (JSON list of up to 10 strings of up to 280 characters) and `closed_at` (null). Sign statuses use `SignCheck` with `stage=edition_day` from step 3. One new migration.
- [ ] **API.** `PUT /api/pre-mortems/<id>/edition-day/` takes `{"signs": {item_id: yes|partly|no|early}, "unpredicted": [...], "summary"}` and returns the edition-day body. `POST /api/pre-mortems/<id>/edition-day/finish/` sets `closed_at` once. `GET /api/pre-mortems/<id>/edition-day/` returns the signs, statuses, `unpredicted`, `summary`, and `people`: one entry per contributor id in `raised_by` of the top items marked `yes` or `partly`, each with their name and items. Validation is in the view, each failure a `400`. `409` before print, and `409` for saves after `closed_at`. Owner-only; CSRF.
- [ ] **Front page.** `/pre-mortems/<id>/edition-day/` shows the copy of `docs/design/design-reference/specs/CheckInEmail.md` without "Copy a link for them". That covers "It's {Apr 1}, {first}.", "How does the story compare?", "Printed in advance, {December 3}", "{name} fails", "Today is the date it was written for…", "In {December} the room set {k} signs to watch… About 3 minutes. At the end you'll see who raised each one, with notes to copy.", the three-date strip with ✓ for saved check-ins, the signs by item with their fix owners, "Start edition day", "Not ready? Remind me in a week (.ics)", and "Nothing is emailed…".
- [ ] **Each sign.** Step 2 (`CheckIn.md`) shows the three-step rail, "How does the story compare with what happened?", each sign with "It happened", "Partly", "Not seen" and "Too early", and "On the record from {names}" once marked yes or partly, captioned "Authors… Who added a +1 stays private." without "and those who accepted a suggested edit", as there is no 06a. It also shows "Anything go wrong that nobody wrote down?" with the unpredicted list (the field placeholder "e.g. A partner integration double-counted usage"), the "Edition day summary" field, "{k} signs still unanswered. You can come back to them.", and "Follow up with people".
- [ ] **Follow up.** Step 3 (`FollowUp.md`) shows "They put it on the record. It showed up.", "{k} people raised pieces that came true, at least partly…", each person with their item(s), a draft note in an editable CopyBlock ("Copying marks {first} as followed up; the note itself isn't stored."), "Credit in update", "Pieces that haven't shown up (yet)" with "Thank them anyway", "Off the record, still gone." with its count, "Copy for team update", "{j} of {k} followed up", and "Finish edition day".
- [ ] **Done.** After finishing, `FollowUpDone.md`'s page shows "Edition day saved. The story is closed.", the status counts, "Notes to the people who said it" with "Copy all as one document", "For your team update", "For the project record" (the dated list of signs and statuses), "That was the last edition.", "Back to your debrief" and "Start a new pre-mortem".
- [ ] **Owner home.** The pre-mortem shows "Closed {Apr 1}" in the side list, and its StepTrack is complete.
- [ ] **Both themes and 360 px.**

## Edge cases

- **No sign came true.** Step 3 shows only "Pieces that haven't shown up (yet)" and the off-the-record panel.
- **One contributor in `raised_by` for two items.** One person, with both items. Two people with the same name stay two entries.
- **Coming back after closing.** The pages are read-only, and the done page shows.

## Out of scope

- **"Copy a link for them":** it would open owner-only names to others.
- **Storing the notes:** the design says they aren't stored.
- **"Accepted a suggested edit" credit:** there is no 06a.

## Test plan

- **Backend (pytest):** saves and their `400`s; `people` drawn only from yes/partly items' `raised_by`; finish once; `409` after close and before print; owner-only; CSRF; `raised_by` still refused elsewhere.
- **Frontend (Vitest):** each of the four pages from fixtures; sign statuses reveal names; drafts; credit toggles and the team-update line; the done page's copy-all; read-only after close.
- **Outside `make check`:** on `make dev`, after a printed press day, set the pre-mortem's edition date to today in the Django shell and walk all four pages.

## Deviations

- (none yet)
