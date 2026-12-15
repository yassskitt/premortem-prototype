# Spec: proofs, and opening the room from the pre-mortem (press day step 1 of 3)

Issue: none · Depends on: contributors-schedule · Builder: agent · Status: built

**Summary.** On press day the facilitator's home turns "Open proofs" on, as step 8 of the owner's journey (design `08-F-preflight`). Proofs is one last look: what prep checked, the holds the owner acknowledged with their reasons, the planned order on the record (owner last, with the skeptic and outsider tags shown only here), and three lines from practice. "Open the shared screen on the projector" creates the press day from the pre-mortem, so the room gets exactly the story the owner prepared, and opens the screen with the join code. "Open the room" then goes to the console. This is the link `contributors-schedule` left for step 8. A facilitator can still create a press day by hand on `/console/`, as the demo does.

**Goal.** A facilitator opens a press day that carries the owner's prepared story, without typing it again.

## Assumptions

- "Opens 30 minutes before start" is checked in the browser against the typed start time, as `contributors-schedule` stores times without a zone. The server only refuses dates more than one day from its own date, either way.
- "On the record · order locked" reads "On the record · planned order". The real order is fixed on entering 05 from who is in the room (slice 4). Strings not in the design, proposed here: "Planned from your room. Whoever joins sets the final order, owner last."
- The pre-mortem's story maps onto the press day's fields this way: `decision_name` ← `name`, `story` ← `decision`, `success` ← `success`, `edition_date` ← `edition_date`. The design's "9 of 9 · locked" reads "8 of 8 · locked", as the story has 8 checks (D8 cut in `owner-story-draft`).
- "Thu Dec 3 · 9:34am · starts in 26 min" uses the browser's clock against the typed start.

## Acceptance criteria

- [x] **Schema.** `PressDay` gains `pre_mortem` (FK to `PreMortem`, null, `SET_NULL`, one press day per pre-mortem by a conditional `UniqueConstraint`), and `facilitator_name` (150, blank). One new migration.
- [x] **Create from the pre-mortem.** `POST /api/facilitating/<id>/press-day/` (using `contributors-invite`'s facilitator-access helper) creates the press day and its `Session` as the console's create does, from the pre-mortem's fields per Assumptions. `facilitator` is the signed-in account, and `facilitator_name` is the invite's name. It answers `201 {"press_day": id, "screen_url"}`. If one already exists, it answers `200` with the same body and creates nothing; two racing calls make one, and the loser's `IntegrityError` is answered `200`. Each refusal is a `400`: no locked schedule, a date more than one day from today, the facilitator not confirmed, or any prep check now Needed (the story's D0–D7 rerun with today's date, C1, R1, R2, S1). CSRF is required.
- [x] **Facilitator detail.** `GET /api/facilitating/<id>/` adds `press_day: {id, screen_url, phase} | null`.
- [x] **Proofs page.** `/facilitating/<id>/proofs/` shows the copy of `docs/design/design-reference/specs/08-F-preflight.md` with the Assumptions' changes. That covers:
  - the site bar "· Press day · Step 8 of 11";
  - the join code with "not open" before creation;
  - the facilitator's PersonRow tagged "Facilitator · not a contributor";
  - "One last look before we print." and its standfirst;
  - "Before we go to print · from prep" with "{k} needed · {h} open holds" (both 0 when prep passed), and "Ack'd holds" listing each acknowledged Hold (D6, C3, R3, R4, S2, S3) with its reason, or "None…";
  - the planned order, with the tags;
  - "Room check" with its two buttons;
  - "From your practice run" with three lines;
  - "Your journey" (The story · locked, Owner pledge · Agreed {date}, The room, Skeptic + outsider, Facilitator · practice done or skipped, the schedule).
- [x] **Room check.** "Open the shared screen on the projector" calls the create and opens the screen URL in a new tab. "Open the room" is disabled with "Connect the shared screen first. It shows the join code." until the press day exists. After that it is the page's only accent control, captioned "Shows the join code on the shared screen. Phones can join from here on.", and goes to `/press-days/<press_day>/`.
- [x] **Facilitator home.** "Open proofs" is enabled from 30 minutes before the start (browser clock), and the page's "Run the session" block shows "Opens 30 minutes before start: {Dec 3, 9:30am}." until then. Once the press day exists, the session's line reads "Press day open" with "Go to the console" (strings proposed here).
- [x] **Console.** A press day made from a pre-mortem appears in the facilitator's `/console/` list like any other, and runs as any other does.
- [ ] **Both themes and 360 px.**

## Edge cases

- **Opened twice, or from two tabs.** One press day. The second answer is `200`.
- **The owner edits the story after the press day exists.** The press day keeps what it was created with, as "locked" says. The owner home shows the story as locked from then on (step 2).
- **The owner tries to replace the facilitator after the press day exists.** Refused: `press-day-owner` locks roles from the press day's creation.
- **A press day made by hand on `/console/`.** It has no pre-mortem, and behaves as today.

## Out of scope

- **Phase 06a (AI) and 09 (the other ending):** the person deferred both.
- **Pause / +1 min and other P3 rows:** P3 rows stay on the gap list.

## Test plan

- **Backend (pytest):** create maps every field; idempotent and racing creates; each `400`; another facilitator `404`; signed out `401`; CSRF; the detail's `press_day`; a hand-made press day unchanged.
- **Frontend (Vitest):** proofs strings from a fixture with and without holds; the two buttons' states; the 30-minute gate with a patched clock; the facilitator home's open state.
- **Outside `make check`:** on staging, from a scheduled pre-mortem, open proofs, the screen and the room, and join from a phone.

## Deviations

- **D0–D7 rerun.** Only the story's date checks can change after it is saved (saving refuses the rest), so the create reruns them as the server knows them: once the commitment date is no longer ahead, D4 is Needed and the refusal names it.
- **Facilitator detail.** Besides `press_day`, the detail gains what the proofs page shows and had no source for: `needed` (the checks the create reruns), `open_holds` (S2 and S3 failing without a reason), `pledged_at`, `facilitator_name`, and `press_day.join_code` (null, like `phase`, once printed).
- **Join code.** The bar shows the app's 6-character code, not the design's "PM-4F2K" form, which nothing issues.
- **"Ack'd holds".** "…would show here with their reason…" in place of "her reason": the owner's pronouns aren't known.
- **"Your journey"** is the step track's name, as on the owner's pages; the journey's rows sit under "Before we go to print · from prep", as the design draws them.
- **Room check.** The design's three status rows above the buttons (console, shared screen, session clock) are not in its copy list or this spec, and are not built. Before the press day exists, "Open the room" is a disabled secondary button, so the accent appears only once it is usable.
- **Refusal strings** are proposed here: "Press day isn't scheduled yet.", "Press day is {date}. The room opens on the day.", "Confirm the setup before opening the room." and "Prep has {ids} Needed. The owner fixes it before the room opens."
- **Replacing the facilitator after opening** is refused only once `press-day-owner` is built. Until then the replaced facilitator loses the pre-mortem (404) and keeps the press day on their console.
- **Both themes and 360 px** stays unticked: checked by screenshots of the proofs page at 1440 px light and 360 px dark, with no horizontal scroll, not by a test in `make check`.
- The facilitator's API calls moved from `api.ts` to `facilitatingApi.ts`, in a commit of their own, to keep `api.ts` under the line budget.
