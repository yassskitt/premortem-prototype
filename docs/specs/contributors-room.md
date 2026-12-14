# Spec: test the room (contributors step 1 of 4)

Issue: none · Depends on: owner-home · Builder: agent · Status: queued

**Summary.** "Test the room" on the owner home opens the room page (design `04-O-crew` and its Hold variant `04-O-crew--hold-large`). The owner lists who will be in the room: each person's name, their role or team, and how they relate to the owner (reports to me, peer, other team). "Before we go to print" runs checks C1–C4 and gives an estimated session length as the owner types. A room under 4 is Needed. A room of 9 or more is a Hold, which the owner acknowledges with a reason ("Keep 10, book 90 minutes"). "Continue to roles" saves the room. Contributors still join on the day with the code and their email, and need no account.

**Goal.** An owner saves the people who will take part in their pre-mortem, and the app checks the room's size and mix.

## Assumptions

- The owner counts as one of the people: n = listed people + 1, as the design counts it. The estimate is `31 + 4 × n` minutes (55 for 6).
- "Split into two sessions" is cut. The design itself calls splitting an open question. The C3 Hold offers only "Keep 10, book 90 minutes", with its reason field and "Acknowledge".
- Strings not in the design, proposed here: on the owner home, the 04 row reads "{n} people" with ✓, a Needed chip or a Hold chip, and "Acknowledged holds:" lists "C3 Room of {n}. {reason}".
- The standfirst's "They join with a code on the day; no accounts, no email." reads "They join with a code on the day; no accounts." Since `contributors-by-email`, the phone asks for an email, so the design's line would be false.
- `PersonRow` gains an optional `tag` (the design-system README's tag line, e.g. "Owner · goes last"), so this page and the later steps can show it. Each room row places "×" and the relationship choices beside a `PersonRow`.
- Until `contributors-roles` is built, "Continue to roles" saves and goes back to the pre-mortem's home.

## Acceptance criteria

- [ ] **Schema.** `RoomMember` in `premortems`: `pre_mortem` (FK, cascade, `related_name="room"`), `name` (40), `team` (60, blank), `relationship` (`reports`, `peer`, `other`) and `position`. `PreMortem` gains `room_saved_at` (null) and `room_hold_reason` (500, blank). One new migration.
- [ ] **Read.** `GET /api/pre-mortems/<id>/room/` returns `200 {"members": [{id, name, team, relationship}], "hold_reason", "saved_at"}`, in position order. It uses `owner-pledge`'s single ownership check, so the answers are `401` signed out and `404` for another account's pre-mortem.
- [ ] **Save.** `PUT /api/pre-mortems/<id>/room/` with `{"members": [{id?, name, team, relationship}], "hold_reason"}` saves the list in one transaction. A member sent with an `id` from this room is updated in place, keeping its id; one sent without an `id` is created; members of this room not sent are deleted. Positions follow the list's order. This way, later references to a member (step 2's skeptic and outsider) survive a save. An `id` that isn't in this room is a `400`. The save sets `room_saved_at` and returns the read's body. CSRF is required.
- [ ] **Validation, in the view, before anything changes.** Each failure is `400 {"error": "..."}`. The body must be a JSON object. `members` must be a list of at most 30. Each name must be 1–40 characters after trimming, and no two names may match case-insensitively. A name matching the owner's own name is refused. `team` must be a string of at most 60 characters. `relationship` must be one of the three values. Fewer than 3 members (C1: n < 4) is refused with "Totals need 4 or more answers. Add {k} more." With 8 or more members (C3: n ≥ 9), a trimmed `hold_reason` under 3 characters is refused. With fewer, `hold_reason` is stored as `""`.
- [ ] **Page.** `/pre-mortems/<id>/room/` (covered by the `/pre-mortems/` routes and tunnel prefix) shows the copy of `docs/design/design-reference/specs/04-O-crew.md`. That covers the site bar "· The contributors · Step 4 of 11", the StepTrack with Room current, "Who holds a piece of this?" and its standfirst, and "Contributors · {n}" with the private-relationship line. The owner's row reads "{name} (you)" and "Owner · goes last". Each person is a PersonRow with "×" (labelled "Remove {name}") and the three relationship choices, labelled "Relationship to you: {name}". It ends with the "Name" and "Role or team" fields with "+ Add" (Enter also adds, and new people start as "Other team"), the estimate, and "Continue to roles".
- [ ] **Checks.** C1 Needed under 4 ("Only {n} people", "Totals need 4 or more answers. Add {k} more."). C2 Note at 7–8 ("Likely past 60 minutes. Book 75."). C3 Hold at 9 or more: the Hold variant's copy, with "Estimated session: {est} minutes.", "Why keep everyone?" and "Acknowledge" (enabled at 3 or more characters). C4 Note when more than half the listed people report to the owner ("{r} of {m} report to you. Add a peer or someone from another team."). Passing checks show the design's clear titles.
- [ ] **Gate.** "Continue to roles" is the page's only accent-filled control. It is disabled with "Add what's needed" or "Acknowledge the hold" + " to continue." while anything is Needed or a Hold is unacknowledged. With nothing open it shows "The room looks right. Next, name the facilitator, skeptic and outsider."
- [ ] **Owner home.** "Test the room" is enabled and opens the room page; "Not open yet in the alpha." is gone. The 04 row shows the saved count with its chip, and "Edit the room" opens the page prefilled. Once a room is saved, the pre-mortem's side-list label reads "Step 5 of 11 · Roles".
- [ ] **Both themes and 360 px**, every control at least 44 px.

## Edge cases

- **The room changes after an acknowledged C3.** If it drops below 9 the reason is cleared. If it stays at 9 or more the reason is kept and shown.
- **Two tabs saving.** The last save wins, in one transaction. A member that one tab deleted and the other still sends by `id` is a `400`, so the stale tab reloads.
- **The same name with different spacing or case.** It is a duplicate, `400`.
- **Unpledged pre-mortem.** The room can still be saved. The home's Next block still asks for the pledge first, as `owner-home` sets it.

## Out of scope

- **Splitting into two sessions:** the design leaves it open.
- **Contributor emails or invitations:** the design lists people by name only. Contributors give their email when they join on the day.
- **Matching listed people to who joins on press day** (the Lobby's "5/6 here" and "Admit"): this needs the press day, which is created at step 8.

## Test plan

- **Backend (pytest):** read and save as the owner. A re-save keeps the ids of the members it sends. Each `400`, parametrised, changes nothing, including another room's member id. C1 and C3 at their boundaries (2/3 members, 7/8 members), the reason cleared below 9, `401`, another account's `404`, `403` without CSRF, and the replace being atomic (a failure mid-save keeps the old list).
- **Frontend (Vitest):** add, remove and set the relationship; Enter adds; each check at its boundary, C4 at exactly half and just over; the estimate; the gate's three states; acknowledging C3; save and navigate; the home's 04 row and enabled button.
- **Outside `make check`:** on staging, add six people and then ten, in both themes at 360 px, against the screenshots.

## Deviations

- (none yet)
