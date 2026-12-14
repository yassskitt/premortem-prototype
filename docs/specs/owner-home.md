# Spec: the owner home

Issue: none · Depends on: owner-sign-in, owner-pledge · Builder: agent · Status: queued

**Summary.** After the pledge, and after every sign-in, the owner lands on their home (design `03-O-home`): their pre-mortems down the side, the current one's name and decision, the 11-step track, the next step ("Test the room"), a timeline from today to the edition date, "Before we go to print · by step", and the story with "Edit". From here the owner can edit the story, start another pre-mortem, or sign out. The room step itself (04) isn't built yet, so its button says so.

**Goal.** A signed-in owner sees where each pre-mortem stands, edits a story, and starts a new one.

## Assumptions

- Strings not in the design, proposed here: "Not open yet in the alpha." (under a disabled "Test the room" until step 04 is built); "Sign out" (a text button under the owner's name; the design shows none); for an unpledged pre-mortem, "Next · Owner pledge", "Agree to the pledge" and "Not agreed"; for a committed one, "Acknowledged holds: D6 Already committed. {reason}".
- The owner's name comes from `GET /api/auth/me/`'s `name`; the PersonRow is `owner-pledge`'s.
- `/home/` shows the newest pre-mortem; `/pre-mortems/<id>/` shows a given one.
- The Decision row re-runs checks D0–D7 with today's date, so a commitment date that has since passed shows as Needed.

## Acceptance criteria

- [ ] **Create while signed in.** `POST /api/pre-mortems/` with the `story` object `owner-account` defines returns `201 {"pre_mortem": {...}}`; `PUT /api/pre-mortems/<id>/` with the same object updates the owner's own and returns `200 {"pre_mortem": {...}}`, keeping `pledged_at`. Both validate exactly as sign-up's story does, through the same function, with the same `400`s; signed out `401`; another's id `404`; CSRF required.
- [ ] **Story form, signed in.** On `/story/` (new) and `/pre-mortems/<id>/edit/` (prefilled from the API), the site bar shows the owner's PersonRow, not "No account yet · Sign in". "Save the story" posts or puts directly: a new one goes to its pledge page, an edit back to `/pre-mortems/<id>/`. The new-story draft key in `localStorage` is cleared on success; edits aren't written to it.
- [ ] **Page.** `/home/`, `/pre-mortems/<id>/` and `/pre-mortems/<id>/edit/` use the routes and tunnel entries from `owner-pitch`. The first two show the copy of `docs/design/design-reference/specs/03-O-home.md` from the pre-mortem's data: site bar "Pre-Mortem · Home" and PersonRow with "Owner" and "Sign out"; "Your pre-mortems" listing each (current one marked), with "Step 4 of 11 · The room" when pledged and "Step 3 of 11 · Owner pledge" (linking to the pledge page) when not; "+ New pre-mortem" to `/story/` with an empty draft; a kicker with "✓ Story ready" when D0–D7 have nothing Needed and "✓ Pledge agreed" when pledged, joined by " · ", leaving out the part that isn't true; name and decision; StepTrack with Pitch and Decision done, then Account current when unpledged, or Account done and Room current when pledged.
- [ ] **Next.** "Next · CTA 2 · The contributors", "Test the room", "4–6 people who know the plan, with at least one likely to disagree.", with the button per Assumptions. A pre-mortem not yet pledged shows instead "Next · Owner pledge" and an enabled accent button "Agree to the pledge" to its pledge page. Either way one accent-styled control.
- [ ] **Timeline.** Today's date "Today" with "n days to commitment"; "By {commitment − 14 days}" "Press day" "At least 14 days before you commit"; commitment date "Commitment" "When it becomes hard to undo"; edition date "Edition date" "The date the story is printed for". Dates as "Jan 15, 2027".
- [ ] **By step.** 02 Decision "n of 8" with ✓ when nothing is Needed or a Note, a Note chip when D7 is a Note, and a Needed chip linking to Edit when anything is Needed; 03 Account + pledge "Agreed {date}" (as "Agreed Oct 16") ✓ or "Not agreed" with a Needed chip; 04 The room "Not started" with a "Next" chip; 05 Roles "Not started", 06 Facilitator "Not invited", 07 Schedule "Not set", each with a "Later" chip. Then "Acknowledged holds: none." or, for a committed decision, "Acknowledged holds: D6 Already committed. {reason}"
- [ ] **The story.** "The story", "Edit" (to `/pre-mortems/<id>/edit/`), "Success looks like" and the text, Commitment, Edition date and Status.
- [ ] **Sign out** calls `POST /api/auth/sign-out/` and goes to `/`. Signed out on any of these pages: goes to `/sign-in/`. An account with no pre-mortems on `/home/`: goes to `/story/`.
- [ ] **Both themes and 360 px**; the side list stacks above the content at narrow widths.

## Edge cases

- Another account's id in `/pre-mortems/<id>/`: "not found" and a link to `/home/`.
- Commitment under 14 days away: the press-day date is before today; the timeline shows it as it is, and D7's Note shows in the Decision row.
- Editing so that D6 becomes a Hold without a reason: refused by the form's gate as on `/story/`, and by the API.

## Out of scope

- **Steps 04–11** (room, roles, facilitator, schedule, proofs, press day link, send, next editions): later pages of the design.
- **Deleting a pre-mortem:** not in the design.

## Test plan

- **Backend (pytest):** create and update with every validation case shared with sign-up (one parametrised table run against all three endpoints); update keeps `pledged_at`; other's id `404`; `401`; `403` without CSRF.
- **Frontend (Vitest):** home strings from a fixture; pledged and unpledged variants; timeline dates including the 14-day subtraction; by-step rows including a passed commitment; holds line both ways; sign out; redirects; story form signed in posts and puts.
- **Outside `make check`:** on staging, a full walk from the pitch to home and a second pre-mortem, in both themes at 360 px.

## Deviations

- (none yet)
