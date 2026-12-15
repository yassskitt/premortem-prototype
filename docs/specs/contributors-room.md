# Spec: test the room (contributors step 1 of 4)

Issue: none · Depends on: owner-home · Builder: agent · Status: built

**Summary.** "Test the room" on the owner home opens the room page (design `04-O-crew` and its Hold variant `04-O-crew--hold-large`). The owner lists who will be in the room: each person's name, their role or team, and how they relate to the owner (reports to me, peer, other team). "Before we go to print" runs checks C1–C4 and gives an estimated session length as the owner types. A room under 4 is Needed. A room of 9 or more is a Hold, which the owner acknowledges with a reason ("Keep 10, book 90 minutes"). "Continue to roles" saves the room. Contributors still join on the day with the code and their email, and need no account.

**Goal.** An owner saves the people who will take part in their pre-mortem, and the app checks the room's size and mix.

## Assumptions

- The owner counts as one of the people: n = listed people + 1, as the design counts it. The estimate is `31 + 4 × n` minutes (55 for 6).
- "Split into two sessions" is cut. The design itself calls splitting an open question. The C3 Hold offers only "Keep 10, book 90 minutes", with its reason field and "Acknowledge".
- Strings not in the design, proposed here: on the owner home, the 04 row reads "{n} people" with a "Done" chip, or a Hold chip at 9 or more, and "Acknowledged holds:" lists "C3 Room of {n}. {reason}". Once the room is saved and the pledge agreed, the Next block reads "Next · Roles" with "Assign roles".
- The standfirst's "They join with a code on the day; no accounts, no email." reads "They join with a code on the day; no accounts." Since `contributors-by-email`, the phone asks for an email, so the design's line would be false.
- `PersonRow` gains an optional `tag` (the design-system README's tag line, e.g. "Owner · goes last"), so this page and the later steps can show it. Each room row places "×" and the relationship choices beside a `PersonRow`.
- Until `contributors-roles` is built, "Continue to roles" saves and goes back to the pre-mortem's home, and "Assign roles" is disabled with "Not open yet in the alpha.".
- The owner's name is the account's `first_name`, the `name` that `GET /api/auth/me/` returns.
- C1, C3 and the estimate have one home: a backend module beside `story.py` (for example `premortems/room.py`) that takes plain values and that the view uses. The page mirrors them only for live hints, and the server's answer wins.

## Acceptance criteria

- [x] **Routes in a table.** `App.tsx`'s chain of `if`s would pass a complexity of 20 with this route, so first, in a move of its own, `App` picks its page from a route table (pattern and component). Then this page's route is added as one entry.
- [x] **Schema.** `RoomMember` in `premortems`: `pre_mortem` (FK, cascade, `related_name="room"`), `name` (`NAME_MAX` from `premortems/models.py`), `team` (60, blank), `relationship` (`reports`, `peer`, `other`) and `position`. `PreMortem` gains `room_saved_at` (null) and `room_hold_reason` (`REASON_MAX`, blank). One new migration.
- [x] **Read.** `GET /api/pre-mortems/<id>/room/` returns `200 {"members": [{id, name, team, relationship}], "hold_reason", "saved_at"}`, in position order. It uses `owner-pledge`'s single ownership check, so the answers are `401` signed out and `404` for another account's pre-mortem.
- [x] **Save.** `PUT /api/pre-mortems/<id>/room/` with `{"members": [{id?, name, team, relationship}], "hold_reason"}` saves the list in one transaction. A member sent with an `id` from this room is updated in place, keeping its id; one sent without an `id` is created; members of this room not sent are deleted. Positions follow the list's order. This way, later references to a member (step 2's skeptic and outsider) survive a save. The check that each `id` is in this room runs inside that transaction, with the pre-mortem's row locked (`select_for_update`); an `id` that isn't is a `400` and nothing changes. The save sets `room_saved_at` and returns the read's body. CSRF is required.
- [x] **Validation, in the view, before anything changes.** Each failure is `400 {"error": "..."}`. The body must be a JSON object. `members` must be a list of at most 30. Each name must be 1–`NAME_MAX` characters after trimming, and no two names may match case-insensitively. A name matching the owner's own name, ignoring case and outer spaces, is refused. `team` must be a string of at most 60 characters. `relationship` must be one of the three values. An `id`, when sent, must be an integer, and the same `id` twice in one request is refused. `hold_reason` must be a string of at most 500 characters. Fewer than 3 members (C1: n < 4) is refused with "Totals need 4 or more answers. Add {k} more." With 8 or more members (C3: n ≥ 9), a trimmed `hold_reason` under 3 characters is refused. With fewer, `hold_reason` is stored as `""`.
- [x] **Progress.** `pre_mortem_json`'s `progress.room` (from `owner-home`) is `null` until the room is first saved, then `{"n", "saved_at", "hold_reason"}`: n counts the owner, `saved_at` is `room_saved_at` and `hold_reason` is `room_hold_reason`.
- [x] **Page.** `/pre-mortems/<id>/room/` (covered by the `/pre-mortems/` routes and tunnel prefix) shows the copy of `docs/design/design-reference/specs/04-O-crew.md`. That covers the site bar "· The contributors · Step 4 of 11", the StepTrack with Room current, "Who holds a piece of this?" and its standfirst, and "Contributors · {n}" with the private-relationship line. The owner's row reads "{name} (you)" and "Owner · goes last". Each person is a PersonRow with "×" (labelled "Remove {name}") and the three relationship choices, labelled "Relationship to you: {name}". It ends with the "Name" and "Role or team" fields with "+ Add" (Enter also adds, and new people start as "Other team"), the estimate, and "Continue to roles".
- [x] **Checks.** C1 Needed under 4 ("Only {n} people", "Totals need 4 or more answers. Add {k} more."). C2 Note at 7–8 ("Likely past 60 minutes. Book 75."). C3 Hold at 9 or more: the Hold variant's copy, with "Estimated session: {est} minutes.", "Why keep everyone?" and "Acknowledge" (enabled at 3 or more characters). C4 Note when more than half the listed people report to the owner ("{r} of {m} report to you. Add a peer or someone from another team."). Passing checks show the design's clear titles.
- [x] **Gate.** "Continue to roles" is the page's only accent-filled control. It is disabled with "Add what's needed" or "Acknowledge the hold" + " to continue." while anything is Needed or a Hold is unacknowledged. With nothing open it shows "The room looks right. Next, name the facilitator, skeptic and outsider." A `400` shows the API's message and keeps the page.
- [x] **Owner home.** "Test the room" is enabled and opens the room page; "Not open yet in the alpha." is gone from it. The 04 row shows the saved count with its chip, and "Edit the room" opens the page prefilled. A room can be saved before the pledge. Until pledged, the side-list label stays "Step 3 of 11 · Owner pledge" and the Next block asks for the pledge, as `owner-home` sets it. Once pledged with a saved room, the side-list label reads "Step 5 of 11 · Roles", the StepTrack's current step is Roles, the Next block shows "Next · Roles" with "Assign roles", and the 05 row's chip becomes "Next".

## Edge cases

- **The room changes after an acknowledged C3.** If it drops below 9 the reason is cleared. If it stays at 9 or more the reason is kept and shown.
- **Two tabs saving.** The last save wins, in one transaction. A member that one tab deleted and the other still sends by `id` is a `400`, so the stale tab reloads.
- **The same name with different spacing or case.** It is a duplicate, `400`. So is the owner's name in any case.
- **Unpledged pre-mortem.** The room can still be saved. The side list and the Next block still ask for the pledge first, and the 04 row shows the count.

## Out of scope

- **Splitting into two sessions:** the design leaves it open.
- **Contributor emails or invitations:** the design lists people by name only. Contributors give their email when they join on the day.
- **Matching listed people to who joins on press day** (the Lobby's "5/6 here" and "Admit"): this needs the press day, which is created at step 8.
- **Step 2's skeptic and outsider keys:** `contributors-roles` adds them, each with its own `related_name`.

## Test plan

- **Backend (pytest):** read and save as the owner. A re-save keeps the ids of the members it sends. Each `400`, parametrised, changes nothing, including another room's member id, the same id twice, a `hold_reason` of 501 characters or not a string, and the owner's name in another case. C1 and C3 at their boundaries (2/3 members, 7/8 members), the reason cleared below 9, `progress.room` null before the first save and filled after, `401`, another account's `404`, `403` without CSRF, and the replace being atomic (a failure mid-save keeps the old list). The rules module's C1, C3 and estimate tested on plain values.
- **Frontend (Vitest):** the route table still renders every existing page; add, remove and set the relationship; Enter adds; each check at its boundary, C4 at exactly half and just over; the estimate; the gate's three states; acknowledging C3; save and navigate; a `400` shown; the home's 04 row, enabled button, and the side list and Next block pledged and unpledged.
- **Outside `make check`:** on staging, add six people and then ten, against the screenshots. Both themes and 360 px, every control at least 44 px: layout and the device theme can't be measured in jsdom, so this is checked here and left unticked.

## Deviations

- Revised after a fact-check against the code: `App` moves to a route table first; names reuse `NAME_MAX` and the reason `REASON_MAX`, with `hold_reason` checked as a string of at most 500; a duplicate id is a `400` and the id-in-room check runs inside the save's transaction; the owner's name matches ignoring case; `progress.room` is defined; a room may be saved before the pledge, with the side list, Next block and 04/05 chips set for both states; C1, C3 and the estimate have one backend home; the themes-and-widths criterion moved to "Outside `make check`", left unticked.
- Built with these departures. `PersonRow` gained `you` as well as `tag`: the owner's row reads "{name} (you)", and passing that whole string as the name would give the monogram "D(" instead of "DO".
- The owner's row has no second line. The design's "Head of Pricing" has no source, because an account stores no role.
- The site bar is the shared `OwnerBar`, so it has no "Home" link. The StepTrack and the browser's back button lead home, as on the pledge page.
- C3's check row hints "Book 90 minutes and acknowledge." instead of "Split into two sessions, or book 90 and acknowledge.", because splitting is cut. The Hold's one option reads "Keep {n}, book 90 minutes" with the room's own size.
- Server refusals not worded in the spec are proposed here: "You're already in the room as its owner. List the other people.", "{name} is in the room twice.", "A room of {n} is a Hold. Say why you keep everyone, in 3 or more characters." and, for a member id not in this room, "Someone in this list was taken out of the room elsewhere. Reload and try again."
- The 04 row's "Done" chip is the default tag chip, since `Chip` has no Done level. "Edit the room" sits in the row beside it. Acknowledged holds are joined with " · ".
- Outside `make check`: six people and then ten on staging against the screenshots, in both themes and at 360 px, with every control at least 44 px. Not yet checked.
