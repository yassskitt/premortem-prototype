# Spec: the follow-up edition and go/no-go (next editions step 3 of 4)

Issue: none · Depends on: next-editions-send · Builder: agent · Status: queued

**Summary.** Two short check-ins come before the commitment date. Two weeks after press day, the follow-up edition (design `11-O-checkin-14`) asks where each fix stands: done, under way or not started. It offers a nudge to copy for each fix owner. Two weeks before the commitment, go/no-go (design `11-O-checkin-gonogo`) asks the owner several things: which signs to watch they can already see, which fixes go in, and the call for the commitment (proceed as modified, modify further, or pause), with a note. It then builds a message to tell the room. Both are saved privately to the pre-mortem's record.

**Goal.** The owner checks the fixes are moving and makes the go/no-go call with what the room predicted in front of them.

## Assumptions

- A "sign to watch" is a printed edition item's `sign`, one per item: top items and the watch-list items `gaps-08-the-correction` keeps at print (`watch`). Fixes are only the top items that aren't accepted risks; watch-list items have no fix or owner.
- Go/no-go asks about every sign with Happened / Partly / Not seen, plus "Too early to tell · edition day". The design splits signs into "you can check now" and "only after launch" by hand-written sample data. The app can't tell the two apart, so the owner picks "Too early" instead.
- The follow-up nudge fills the design's sentence: "Hi {fix owner first word}, checking on the fix you own from the pre-mortem: {fix}. Anything blocking it? {go/no-go date} is our go/no-go." Accepted risks get no nudge.
- The "Tell the room" message is built from the call, the fixes marked Done ("in place") and the note. It credits pieces, not people, so `raised_by` is never used here.
- Strings not in the design, proposed here: the home rows "Follow-up edition · Saved {date}" and "Due {date}", and "No fixes to check: every top item was an accepted risk."
- Either check-in can be opened early. Each page shows its due date, and the home marks the one that is due.

## Acceptance criteria

- [ ] **Schema.** `FixStatus` (`pre_mortem` FK, `edition_item` FK, `stage`: `follow_up` or `gonogo`, `status`: `done`, `under_way` or `not_started`, `updated_at`; unique per item and stage, so go/no-go never overwrites the follow-up edition's answer). `SignCheck` (`pre_mortem`, `edition_item`, `stage`: `gonogo` or `edition_day`, `status`: `yes`, `partly`, `no` or `early`; unique per item and stage). `PreMortem` gains `follow_up_saved_at`, `gonogo_call` (`go`, `modify` or `pause`, blank), `gonogo_note` (1000, blank) and `gonogo_saved_at`. One new migration.
- [ ] **Follow-up API.** `PUT /api/pre-mortems/<id>/follow-up-edition/` takes `{"fixes": {item_id: status}}` for every top item of this pre-mortem's edition that isn't an accepted risk, and no watch-list item. It sets the statuses, sets `follow_up_saved_at`, and returns them. Each refusal is a `400`: an item not in this edition, a missing item, or an unknown status. `409` before print; owner-only; CSRF.
- [ ] **Go/no-go API.** `PUT /api/pre-mortems/<id>/go-no-go/` takes `{"signs": {item_id: status}, "fixes": {item_id: status}, "call", "note"}`. `call` is required and must be one of the three, the note can be at most 1,000 characters, and the item checks are as above; each failure is a `400`. `signs` covers every item, watch list included; `fixes` covers the follow-up's items. It sets the `gonogo` rows and `gonogo_saved_at`, and a later save replaces them. `409` before print; owner-only; CSRF.
- [ ] **Follow-up page.** `/pre-mortems/<id>/follow-up-edition/` shows the copy of `docs/design/design-reference/specs/11-O-checkin-14.md`: the three-date strip with this one current, "Follow-up edition · +14 days", "Two weeks on. Are the fixes moving?", "Mark where each of the {k} stands. About two minutes.", each fix with "Owner: {name}", its nudge in a CopyBlock, and the three statuses, "Save this edition", and the watch-list line when there is one.
- [ ] **Go/no-go page.** `/pre-mortems/<id>/go-no-go/` shows the copy of `11-O-checkin-gonogo.md` with the Assumptions' change. That covers "✓ {Dec 17} · follow-up edition" when saved, "Go/no-go · two weeks before you commit", "Two weeks to {Jan 15}. Still go?", the signs with their four statuses, "The correction · what goes in on {Jan 15}" with "{Dec 17}: {status}" (the `follow_up` stage's answer, or "not saved") and "Tap a status to change it…", "Anything else that changed because of the pre-mortem?", "Your call for {Jan 15}" with the three calls and their sublines, the note, "Save go/no-go" (disabled with "Pick a call to save."), "Saved privately to your record. Next: {Apr 1}, edition day.", and "Tell the room" with the built message, "Copy message" and "✓ Copied".
- [ ] **Owner home.** The step-11 rows read "Follow-up edition · Saved {date}" or "Due {date}", and "Go/no-go · {call}" or "Due {date}". Next points at whichever is due first and unsaved.
- [ ] **Both themes and 360 px.**

## Edge cases

- **Every item is an accepted risk.** The follow-up shows "No fixes to check: every top item was an accepted risk." and saves with an empty map.
- **The commitment date has passed.** Go/no-go still saves, and the home shows it as late.
- **"Pause".** It is saved as the call; moving the commitment date stays on the story's Edit, which press day locked (`press-day-owner`). Pause doesn't unlock it.

## Out of scope

- **Editing the plan from go/no-go:** the design only records the call.
- **Reminders:** nothing is sent; the debrief's `.ics` has the dates.

## Test plan

- **Backend (pytest):** each save and its `400`s, including another edition's item and a watch-list item sent as a fix; go/no-go leaving the follow-up stage's statuses intact; replace on re-save; `409` before print; owner-only; CSRF.
- **Frontend (Vitest):** both pages from fixtures; the nudge text; accepted risks skipped; the gate on the call; the message from the call, Done fixes and note; the home's rows.
- **Outside `make check`:** on staging after a printed press day, save both check-ins and copy the message.

## Deviations

- (none yet)
