# Spec: practice, schedule press day, and the facilitator home (contributors step 4 of 4)

Issue: none · Depends on: contributors-invite · Builder: agent · Status: queued

**Summary.** After accepting, the facilitator gets a five-minute practice run on example data (design `06-F-practice`). It shows the four moments where their voice matters. They then confirm the setup, or skip practice, which shows the owner a Note (F2). Once the facilitator has confirmed, the owner picks the date, start time and length (design `07-O-schedule`, checks S1–S3) and locks press day. They can copy a line for the room and download an `.ics` file. The facilitator's home (design `07-F-home`) lists what they're facilitating, and the scheduled date. The live press day itself is still created at step 8 (proofs), as the person decided, so "Open proofs" isn't available yet.

**Goal.** Owner and facilitator agree a press day, and both see it on their homes.

## Assumptions

- Times are stored as typed, a date and a start time with no time zone. The label "Pacific time" is replaced with the browser's zone name from `Intl.DateTimeFormat().resolvedOptions().timeZone`.
- The time budget is step 1's `31 + 4 × n`. With 9 or more people and C3 acknowledged, it is 90.
- "Copy for the room" copies the design's text with this pre-mortem's values: "Pre-mortem: {name, first letter lower-cased}", newline, "{Thu, Dec 3}, {10:00am}–{11:00am} ({60} min) · {facilitator first word} is facilitating", newline, "We'll imagine it's {edition month} and the {name, lower-cased first letter} failed, then put the pieces together before we commit on {Jan 15}. Bring your phone. No account or prep needed." Times use the design's 12-hour form everywhere ("10:00–11:00am").
- The server's "today" is UTC (`TIME_ZONE = "UTC"`), while the date is typed in the owner's zone. So the page refuses past dates by the browser's date, and the server only refuses dates more than one day before its own today.
- On the facilitator home, "Open proofs" and "Test the shared screen" are disabled with "Not open yet in the alpha.", because both need the press day that step 8 creates.
- After sign-in, an account with no pre-mortems of its own but an accepted invite goes to `/facilitating/` instead of `/console/`.

## Acceptance criteria

- [ ] **Schema.** `FacilitatorInvite` gains `practice` (`""`, `done` or `skipped`) and `confirmed_at` (null). `PreMortem` gains `press_date` (null), `press_start` (time, null), `press_minutes` (null) and `gap_reason` and `length_reason` (500, blank). One new migration.
- [ ] **Facilitator API.** These use step 3's access helper: `GET /api/facilitating/` lists `{id, name, owner, press_date, press_start, press_minutes, n, confirmed}`. `GET /api/facilitating/<id>/` returns the story, room, tags, holds and schedule. `POST /api/facilitating/<id>/practice/` takes `{"practice": "done"|"skipped"}` and records it; a later `done` replaces `skipped` (Redo practice). `POST /api/facilitating/<id>/confirm/` takes `{"confirm": true}` and sets `confirmed_at` if it's null. Each returns the detail, and any other value is a `400`. Another account's id is `404`, signed out is `401`, and CSRF is required.
- [ ] **Practice page.** `/facilitating/<id>/practice/` shows the copy of `docs/design/design-reference/specs/06-F-practice.md`: "Four moments where your voice matters.", the four steps with their "Say" lines and "What you'll see" (example data from the design, with the story's name, owner and edition date filled in), "← Back" and "Next →", then "✓ Practice done", "Confirm the setup with {owner first}.", the three setting tiles, the checkbox "I've read the story and these settings work for me.", and, once it is ticked, "{owner first} sees you're confirmed, and scheduling opens for you both." with "Pick a date with {owner first}" (the only accent control), as the design shows them. Finishing records `done`. "Skip practice" records `skipped` and leads to the confirm step. "Pick a date" confirms and goes to `/facilitating/`.
- [ ] **Schedule API.** `PUT /api/pre-mortems/<id>/schedule/` takes `{date, start, minutes, gap_reason, length_reason}`. Each check is a `400`, in the view, before anything changes. The facilitator must have accepted and confirmed (F1: "Scheduling opens once {name} accepts and confirms the story."). R1 and R2 must not be Needed. The date must be `YYYY-MM-DD` and not more than one day before the server's today. The start must be `HH:MM`. Minutes must be one of 45, 60, 75 or 90. A date on or after the commitment date is refused (S1). Under 14 days before commitment needs a `gap_reason` of 3 or more characters (S2). Minutes under the budget need a `length_reason` (S3). CSRF is required. A second save moves the date.
- [ ] **Schedule page.** `/pre-mortems/<id>/schedule/` shows the copy of `docs/design/design-reference/specs/07-O-schedule.md` with the Assumptions' changes. That covers the site bar "· Step 7 of 11", "When is press day?", "{facilitator first} · ✓ confirmed, practice done" (or "practice skipped" with F2 as a Note), Date, Start time, the four lengths with their sublabels and the budget line, "Tell the room" with "Copy for the room", "Download .ics" (an `.ics` built in the browser) and "Nothing is sent. …", S1–S3 with Acknowledge, "Lock press day", "Then · next editions" with the dates worked out, and "Locks the date for you and {first}. You can move it later." or "Resolve the checks above to lock it."
- [ ] **Owner home.** Once confirmed, "Schedule press day" is enabled, the side list reads "Step 7 of 11 · Schedule" and the StepTrack's current step is Schedule. Once locked, they read "Step 8 of 11 · Proofs" and Proofs, the 07 row reads "{Thu, Dec 3} · {10:00am}" ✓, and the Next block shows "Press day locked" with the date and "Move the date". Holds list S2 and S3 with their reasons, and F2 as a Note when practice was skipped.
- [ ] **Facilitator home.** `/facilitating/` shows the copy of `docs/design/design-reference/specs/07-F-home.md` per session. That covers "Sessions you're facilitating · {k}", the name, "For {owner}", "✓ Press day scheduled" or "Not scheduled yet", the date, the booked/needed/count/days line, the days-to-go countdown, the proofs preview rows, "On press day", "Redo practice", and the disabled "Open proofs". With none: "Sessions you're facilitating · 0" and "When an owner invites you, open their link."
- [ ] **Routes.** `urls.py` gains the `api/facilitating/` paths. The page route and the tunnel prefixes came with step 3.
- [ ] **Both themes and 360 px.**

## Edge cases

- **The facilitator is replaced after scheduling.** The date stays on the pre-mortem. Scheduling is refused again until the new facilitator confirms.
- **The room grows after scheduling, so the budget rises.** S3 shows again on the schedule page and on the home, and the locked date stands until saved again.
- **The commitment date is edited to before the locked date.** S1 shows Needed on the home.

## Out of scope

- **Creating the live press day, proofs and "Run the session"** (step 8, `08-F-preflight`): the person chose to link the press day at proofs.
- **Sending the calendar invite:** nothing is sent. The `.ics` is downloaded.
- **Time zones beyond the browser's label:** the owner and facilitator agree the time between themselves.

## Test plan

- **Backend (pytest):** practice done, skipped and redone; confirm, including the first time kept; the date one day before the server's today accepted, and two days before refused; F1 refused before confirmation; S1–S3 at their boundaries (13/14 days; budget −1 and exact); C3's 90; R2 reappearing; access for a replaced facilitator; `401`, `404`, `403` without CSRF; tunnel `404`s.
- **Frontend (Vitest):** practice steps, Back, skip and confirm; the schedule checks and gate; the room line; the `.ics` content (DTSTART, DURATION, SUMMARY); next-editions dates; the owner home's scheduled state; the facilitator home with and without sessions; the sign-in redirect.
- **Outside `make check`:** on staging, the whole walk from roles to a locked press day with a second browser as the facilitator, and the `.ics` opened in a calendar app.

## Deviations

- (none yet)
