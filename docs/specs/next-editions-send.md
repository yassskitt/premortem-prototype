# Spec: send follow-ups (next editions step 2 of 4)

Issue: none · Depends on: next-editions-debrief · Builder: agent · Status: queued

**Summary.** The day after press day, the owner closes the loop (design `10-O-send`, step 10, CTA 5). The page offers three messages to paste wherever the team talks: "Thank the room", "Share what you decided" and "Hand off the fixes". Each is written from the edition, and the page counts how many have been copied. Nothing is sent. "Done" records that follow-ups went out. If that hasn't happened by the next day, the owner's home shows a Note (K1).

**Goal.** An owner sends the room a thank-you, the decision and each fix's hand-off within a day of press day.

## Assumptions

- Messages are built from the record, not the prototype's samples:
  - **Thank the room.** "Thank you for {yesterday's|Thursday's} pre-mortem on {name, first letter lower-cased}. You brought {shared pieces} pieces, and {top items with a fix} of them changed the plan. I know some weren't easy to say about my own plan. I'm glad you did."
  - **Share what you decided.** The call and each top item, its fix (or "accepted risk: {reason}") and its owner, in plain words.
  - **Hand off the fixes.** One paragraph per fix owner other than the owner, with their item and its sign to watch.
- "To: everyone who was there ({n})" counts the contributors kept on the record. Hand-off's "To:" names the fix owners, as the edition does.
- K1 is due at the end of the press date + 1 (the date `next-editions-debrief` shows), in the server's date.
- "Other than the owner" compares a fix's `owner_name` with the marked owner contributor's join name, case-insensitively, as the debrief's "You own" does.
- Strings not in the design, proposed here: the K1 Note "Follow-ups not sent yet", "Nothing to hand off: you own every fix.", and "Sent {date}".

## Acceptance criteria

- [ ] **Schema.** `PreMortem` gains `follow_ups_sent_at` (null). One new migration.
- [ ] **API.** `POST /api/pre-mortems/<id>/follow-ups/` sets `follow_ups_sent_at` if it is null and returns the debrief body. It answers `409` before print. Owner-only, CSRF.
- [ ] **Page.** `/pre-mortems/<id>/follow-ups/` shows the copy of `docs/design/design-reference/specs/10-O-send.md`: "· Next editions · Step 10 of 11", "Send follow-ups · CTA 5 · by {Fri Dec 4}", "Close the loop while the room remembers.", "Three messages to paste where your team talks. Nothing is sent from here.", the three blocks (title, "To:", the why line, the message in a CopyBlock), "{k} of 3 copied", "Next editions" with the three remaining dates, "Download .ics" (one file with all three) with "One calendar file with all three. Each links back here.", "Done" (the page's only accent control), and "Not sent by {Dec 4}? Your home shows a Note (K1). The thank-you names people only by role in the plan, never who added a +1."
- [ ] **No names beyond the edition.** The three messages use only the decision's name, counts, the call, and each top item's title, fix, sign and fix owner; watch-list items appear in the decision message as "Watching: {sign}". `raised_by` is never used here.
- [ ] **Owner home.** The debrief's "Send follow-ups" is enabled. Once Done, the step-10 row reads "Sent {Dec 4}" ✓ and Next moves to "Follow-up edition · {Dec 17}". Past the due date without Done, the home shows a K1 Note "Follow-ups not sent yet".
- [ ] **Both themes and 360 px.**

## Edge cases

- **No fix owners other than the owner.** "Hand off the fixes" is replaced by "Nothing to hand off: you own every fix." and the count reads "of 2".
- **An accepted risk** appears as "accepted risk" in the decision message, and gets no hand-off.
- **Done twice.** The first time is kept.

## Out of scope

- **Sending through email or chat:** nothing is sent.
- **Tracking which message was copied, across devices:** the count is the page's own.

## Test plan

- **Backend (pytest):** Done sets once, `409` before print, owner-only, CSRF; K1 due computation.
- **Frontend (Vitest):** each message from a fixture (counts, accepted risk, no hand-offs); the copied count; the `.ics`; the home's K1 Note and sent state.
- **Outside `make check`:** on staging after a printed press day, copy each message into a chat app and check its line breaks.

## Deviations

- (none yet)
