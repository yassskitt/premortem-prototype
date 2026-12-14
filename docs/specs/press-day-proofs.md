# Spec: proofs, and opening the room from the pre-mortem (press day step 1 of 3)

Issue: none · Depends on: contributors-schedule · Builder: agent · Status: queued

**Summary.** On press day the facilitator's home turns "Open proofs" on, as step 8 of the owner's journey (design `08-F-preflight`). Proofs is one last look: what prep checked, the holds the owner acknowledged with their reasons, the planned order on the record (owner last, with the skeptic and outsider tags shown only here), and three lines from practice. "Open the shared screen on the projector" creates the press day from the pre-mortem, so the room gets exactly the story the owner prepared, and opens the screen with the join code. "Open the room" then goes to the console. This is the link `contributors-schedule` left for step 8. A facilitator can still create a press day by hand on `/console/`, as the demo does.

**Goal.** A facilitator opens a press day that carries the owner's prepared story, without typing it again.

## Assumptions

- "Opens 30 minutes before start" is checked in the browser against the typed start time, as `contributors-schedule` stores times without a zone. The server only refuses dates more than one day from its own date, either way.
- "On the record · order locked" reads "On the record · planned order". The real order is fixed on entering 05 from who is in the room (slice 4). Strings not in the design, proposed here: "Planned from your room. Whoever joins sets the final order, owner last."
- The pre-mortem's story maps onto the press day's fields this way: `decision_name` ← `name`, `story` ← `decision`, `success` ← `success`, `edition_date` ← `edition_date`. The design's "9 of 9 · locked" reads "8 of 8 · locked", as the story has 8 checks (D8 cut in `owner-story-draft`).
- "Thu Dec 3 · 9:34am · starts in 26 min" uses the browser's clock against the typed start.

## Acceptance criteria

- [ ] **Schema.** `PressDay` gains `pre_mortem` (FK to `PreMortem`, null, `SET_NULL`, one press day per pre-mortem by a conditional `UniqueConstraint`), `facilitator_name` (150, blank) and `expected` (null, the room's n at creation). One new migration.
- [ ] **Create from the pre-mortem.** `POST /api/facilitating/<id>/press-day/` (using `contributors-invite`'s facilitator-access helper) creates the press day and its `Session` as the console's create does, from the pre-mortem's fields per Assumptions. `facilitator` is the signed-in account, `facilitator_name` is the invite's name, and `expected` is n. It answers `201 {"press_day": id, "screen_url"}`. If one already exists, it answers `200` with the same body and creates nothing; two racing calls make one, and the loser's `IntegrityError` is answered `200`. Each refusal is a `400`: no locked schedule, a date more than one day from today, R1 or R2 Needed, or the facilitator not confirmed. CSRF is required.
- [ ] **Facilitator detail.** `GET /api/facilitating/<id>/` adds `press_day: {id, screen_url, phase} | null`.
- [ ] **Proofs page.** `/facilitating/<id>/proofs/` shows the copy of `docs/design/design-reference/specs/08-F-preflight.md` with the Assumptions' changes. That covers:
  - the site bar "· Press day · Step 8 of 11";
  - the join code with "not open" before creation;
  - the facilitator's PersonRow tagged "Facilitator · not a contributor";
  - "One last look before we print." and its standfirst;
  - "Before we go to print · from prep" with "{k} needed · {h} open holds" (both 0 when prep passed), and "Ack'd holds" listing each acknowledged Hold (D6, C3, R3, R4, S2, S3) with its reason, or "None…";
  - the planned order, with the tags;
  - "Room check" with its two buttons;
  - "From your practice run" with three lines;
  - "Your journey" (The story · locked, Owner pledge · Agreed {date}, The room, Skeptic + outsider, Facilitator · practice done or skipped, the schedule).
- [ ] **Room check.** "Open the shared screen on the projector" calls the create and opens the screen URL in a new tab. "Open the room" is disabled with "Connect the shared screen first. It shows the join code." until the press day exists. After that it is the page's only accent control, captioned "Shows the join code on the shared screen. Phones can join from here on.", and goes to `/press-days/<press_day>/`.
- [ ] **Facilitator home.** "Open proofs" is enabled from 30 minutes before the start (browser clock), and the page's "Run the session" block shows "Opens 30 minutes before start: {Dec 3, 9:30am}." until then. Once the press day exists, the session's line reads "Press day open" with "Go to the console".
- [ ] **Console.** A press day made from a pre-mortem appears in the facilitator's `/console/` list like any other, and runs as any other does.
- [ ] **Both themes and 360 px.**

## Edge cases

- **Opened twice, or from two tabs.** One press day. The second answer is `200`.
- **The owner edits the story after the press day exists.** The press day keeps what it was created with, as "locked" says. The owner home shows the story as locked from then on (step 2).
- **The facilitator is replaced after the press day exists.** The new facilitator's access is refused for that press day's console (it belongs to its `facilitator`), and the owner home names the old one. This is accepted as rare; the owner can ask the old facilitator to run it.
- **A press day made by hand on `/console/`.** It has no pre-mortem and no `expected`, and behaves as today.

## Out of scope

- **Phase 06a (AI) and 09 (the other ending):** the person deferred both.
- **Pause / +1 min and other P3 rows:** P3 rows stay on the gap list.

## Test plan

- **Backend (pytest):** create maps every field; idempotent and racing creates; each `400`; another facilitator `404`; signed out `401`; CSRF; the detail's `press_day`; a hand-made press day unchanged.
- **Frontend (Vitest):** proofs strings from a fixture with and without holds; the two buttons' states; the 30-minute gate with a patched clock; the facilitator home's open state.
- **Outside `make check`:** on staging, from a scheduled pre-mortem, open proofs, the screen and the room, and join from a phone.

## Deviations

- (none yet)
