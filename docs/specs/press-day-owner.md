# Spec: the owner on press day (press day step 2 of 3)

Issue: none · Depends on: press-day-proofs · Builder: agent · Status: built

**Summary.** On press day the owner is a contributor. Their laptop home goes quiet (design `08-O-today`): it says they join on their phone with the same code as everyone else, that they can't see the console or anyone's progress, that their answers are private too, and repeats their pledge. The debrief is locked until the edition prints. When the owner joins with the email their account uses, the press day marks them as its owner at once. The facilitator no longer has to, and they see the owner's welcome (design `08-P-owner-join`, which the phone mostly has already) with the planned order on the record.

**Goal.** The owner knows what press day asks of them, and is recognised as the owner when they join.

## Assumptions

- Recognition compares the joining email with the pre-mortem owner's username (lower-cased emails, per `owner-account`). It applies only to a press day made from a pre-mortem, only while no owner is marked, and only in `OWNER_PHASES`. The facilitator can still mark someone else with the existing `owner` endpoint, as today.
- An email typed by someone else is the risk `contributors-by-email` already accepted: emails are not confirmed. Here it would make that person the owner, and the facilitator corrects it with the existing marking. This is recorded in the ledger's Accepted risk alongside the earlier entry.
- **The story locks when the press day is created (a rule change).** From then on, the story, room, roles and schedule are read-only, and they stay so after print, as printed. This overrides `contributors-schedule`'s "You can move it later." and "Move the date" once proofs has created the press day; before that they still work.
- Strings not in the design, proposed here: the console hint "Recognised by their account email."; the lock's error "Press day has started; the story is locked."; on the owner home after print, until `next-editions-debrief` is built, "Press day is printed. Your debrief opens here." with the debrief disabled ("Not open yet in the alpha.").

## Acceptance criteria

- [x] **Recognised on join.** `POST /api/join/` to a press day with a `pre_mortem`, whose email equals that pre-mortem's owner's username and with no owner marked during `OWNER_PHASES`, sets `press_day.owner` to the new contributor, with the same conditional update as the `owner` endpoint. A rejoin by that email keeps the marking. A late joiner, who needs letting in (`_waiting`), is marked only once let in, since the `owner` endpoint refuses a waiting contributor.
- [x] **Facilitator sees it.** The console's existing owner marking shows the recognised owner, and its hint reads "Recognised by their account email." The facilitator can change it as today.
- [x] **Phone welcome.** The existing `OwnerWelcome` gains the design's missing parts: "Contributors see you've agreed. Replies stay locked while others are on the record." under the pledge, and "Order on the record", listing the room's planned order from the pre-mortem's room list with "You" last. The order reaches the phone as `owner_order` (a list of names), only in the marked owner's own phone state in 02, and is added to the phone's key allow-list. A press day without a pre-mortem shows the welcome as today, without the order.
- [x] **Owner home, press day.** From the moment the press day exists until it prints, `/home/` and `/pre-mortems/<id>/` show the copy of `docs/design/design-reference/specs/08-O-today.md`. That covers "Press day · today {10:00 AM}", "Today you're one of the contributors.", "{facilitator first} runs press day. You join on your phone with the same code as everyone else, write your own pieces, and go last.", "What changes for you today" with its three items, "Your pledge, agreed {Oct 16}" with the two promises and its caption, "After press day", "Your private debrief opens here as soon as {facilitator first} closes press day.", "Debrief · locked until close", and "Where this plan is" with Press day current. The story's Edit and the room, roles and schedule pages are read-only from the press day's creation, per Assumptions (their saves answer `409 {"error": "Press day has started; the story is locked."}`).
- [x] **No progress leaks.** The owner's pre-mortem endpoints return nothing about the press day but whether it exists and whether it has printed. No phase, no counts, no names.
- [x] **After print.** The home shows the Assumptions' line until the debrief exists.
- [ ] **Both themes and 360 px.**

## Edge cases

- **The owner joins before the facilitator opens the room.** They can't: the join code only exists once the press day is created, as today.
- **The owner joins after 04.** Advance can't leave 04 without an owner marked ("Mark the owner first."), so someone else is already marked. The owner joins as an ordinary contributor, as today.
- **Two contributors with the owner's email.** Not possible: one place per email per press day (`contributors-by-email`).
- **The owner was removed and rejoins.** `403` by email, as today. Removing them already clears the marking (`_remove`).

## Out of scope

- **The debrief itself:** `next-editions-debrief`.
- **Showing the owner's progress on their laptop:** the design says the laptop goes quiet.

## Test plan

- **Backend (pytest):** marked on join by the owner's email, case-insensitively; not marked for another email, for a press day without a pre-mortem, when an owner is already marked, or after 04; a late owner marked once let in; locked saves `409` from creation and after print; `owner_order` only on the owner's own phone; the owner endpoints expose no phase or counts.
- **Frontend (Vitest):** the welcome's added strings and order, with and without a pre-mortem; the owner home's press-day and printed states; read-only pages.
- **Outside `make check`:** on staging, the owner joins from a phone with their account email and sees the welcome; the console shows them marked.

## Deviations

- **Facilitator sees it:** the console had no owner hint to reword. "Recognised by their account email." is new, shown beside the recognised contributor's row while the owner can still be marked (02-04). The console state gains `recognised_owner`, the id of the active contributor whose email is the pre-mortem owner's account, or null. The line then shows only where it is true, and it stays when the facilitator marks someone else.
- **Recognised on join:** the conditional update is the `owner` endpoint's, plus `owner__isnull=True`, so a join never replaces an owner the facilitator already marked. A late joiner is recognised in the let-in action (`_acknowledge`), under the same conditions.
- **No progress leaks:** the owner's pre-mortem had no press day field. It now carries `press_day`: `{"printed": bool}` once a press day is opened from it, else `null`.
- **Owner home, press day:** the read-only pages show the lock's error, "Press day has started; the story is locked.", as a line above the form, with every control disabled. While live, the site bar reads "Press day · today {10:00 AM}". Once printed, it reads "Press day".
- **After print:** the disabled debrief is a button labelled "Debrief", which the spec doesn't name.
- **Both themes and 360 px:** left unticked. The new styles take every colour from the tokens (checked by `styles.test.ts`). The layout was checked outside `make check`, with Playwright screenshots at 360 px, light and dark: the owner's home live and printed, a read-only page and the phone welcome, against a stubbed API, with no horizontal scroll.
- **Outside `make check`:** the staging check in the test plan, the owner joining from a phone with their account email, still needs a person.
