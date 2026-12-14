# Spec: test your decision (the story draft)

Issue: none · Depends on: owner-pitch · Builder: agent · Status: built

**Summary.** "Test your decision" opens the story form (design `02-O-decision` and its two variants): the decision's name, the failure headline it makes, the decision in one sentence, what success looks like, the commitment and edition dates, and where the decision is now. A "Before we go to print" panel checks the first three criteria as the owner types (checks D0–D7) and holds "Save the story" until nothing is Needed and any Hold is acknowledged. No account yet: the draft stays in this browser. The AI's suggested wording (D8) is cut for now, so the panel counts 8 checks, not 9.

**Goal.** Without an account, an owner writes a story that passes D0–D7 and moves on to save it.

## Assumptions

- The draft is kept in `localStorage` under one key, written on every change, so a reload or a return from `/account/` restores it. Nothing is sent to the server here.
- Field limits: name 40 (the design's counter), sentence 300, success 500, reason 500 characters, enforced by `maxLength`.
- "Today" is the browser's local date. Check D7's 14 days and D4's "past" use it.
- "+3 months" clamps to the month's last day (Nov 30 → Feb 28), where the prototype's date arithmetic rolls over into March.
- The D6 box is the Hold variant's (two choices), with the main design's "Saved with the draft and shown to your facilitator." under the reason; the main design's single "Already committed. Why go ahead?" field is not shown as well.
- Status options carry the main design's sub-labels ("Options still open", "Written, not approved", "Not started", "Announced or underway").
- In the Hold variant, "Test how you'll carry it out" rewrites the sentence to "Roll out " plus the sentence with its first letter lowercased (unchanged if it already starts "Roll out"), and counts as acknowledging D6 with the reason "Testing how it's carried out."
- Until `owner-account` is built, `/account/` shows the pitch (the app's fallback for unbuilt routes, from `owner-pitch`).

## Acceptance criteria

- [x] **Route and frame.** `/story/` renders the form (route and tunnel entry from `owner-pitch`). Site bar: "Pre-Mortem · The story · Step 2 of 11", "No account yet", "Sign in" (to `/sign-in/`). A new `StepTrack` in `frontend/src/ui` (per `docs/design/advance-edition/components/StepTrack/README.md`) shows the 11 owner steps with Pitch done and Decision current.
- [x] **Copy.** Every string in `docs/design/design-reference/specs/02-O-decision.md`'s Copy section appears, except the D8 block ("Suggested edit · AI", its sentence, "Use this wording", "Keep mine"), the prototype's sample values ("Usage-based pricing launch", "Launch usage-based pricing"), and "Already committed. Why go ahead?" (see Assumptions); "… of 9" reads "n of 8". The form starts empty, showing the design's placeholders.
- [x] **Criteria strip.** Under the intro, six columns 1–6 ("Not committed", "Concrete", "Time to act" marked "Checked here" in accent; "Right room", "Neutral facilitator", "Owner goes last" marked "Later", dimmed), as the source's `crit`.
- [x] **Headline preview.** A paper box with "The Advance Edition", the edition date as `formatEditionDay` in `frontend/src/headline.ts` gives it ("April 1, 2027"; "[edition date]" when empty), the Headline "{name} fails" ("[name] fails" when empty), the sentence in italic with one final full stop ("[the decision, in one sentence]" when empty), and "Contributors see this before they write. Locked once the session starts."
- [x] **Checks.** The panel lists D0–D7 with the levels, titles and hints of the prototype's `list` in `source/02-O-decision.dc.html`: D0–D4 Needed until filled (D4 also Needed when the commitment date is today or past); D5 "—" until both dates exist, Needed when the edition date is on or before the commitment date; D6 Hold when status is Committed until acknowledged, then "Ack’d" with "Your reason: …"; D7 Note "Commitment in n days" / "Tight. Schedule this week." under 14 days, else "n days to act". Clear rows show ✓. The count is ✓ + Ack'd + Note rows "of 8".
- [x] **Gate.** "Save the story" is the page's only accent-filled control and is disabled while any row is Needed or an unacknowledged Hold. Under it, in Fraunces italic: "Add 1 needed item" / "Add n needed items", joined with "and acknowledge 1 hold" (or "Acknowledge 1 hold" alone), then " to continue."; when open, "Ready. Next, save it to an account." Then "Your answers stay in this browser until you save." Saving navigates to `/account/`.
- [x] **Edition date.** "Use +3 months" is always shown; it sets the edition date to the commitment date plus three calendar months (see Assumptions) and does nothing without a commitment date.
- [x] **D5 variant (`02-O-decision--block-dates`).** When D5 is Needed, the edition field shows its copy: "The edition date is before you commit.", the sentence naming both dates, a Today / Edition / Commit line, "Set edition date to {commit + 3 months}" and "Swap the dates". When D4 is Needed for a past date, the commitment field says "That date has passed. If you've already committed, choose Committed above."
- [x] **D6 variant (`02-O-decision--hold-committed`).** Choosing Committed opens the Hold box with its copy: "Test how you'll carry it out" (see Assumptions) or "Keep it as it is" with "Why go ahead?" and "Acknowledge", enabled once the trimmed reason is 3 or more characters long. Leaving Committed clears the acknowledgement.
- [ ] **Both themes and 360 px**, every control at least 44 px; the status options are a radio group.

## Edge cases

- Fields of spaces only count as empty; values are trimmed in the checks, not in the field.
- Corrupt or old-shaped `localStorage` data: ignored, the form starts empty.
- Clearing the commitment date sets D5 back to "—".
- Two tabs: the last one to write wins; no merging.

## Out of scope

- **D8, the AI suggested edit:** cut by the person; no AI connection exists.
- **Saving to the server:** `owner-account` does it with account creation.
- **Editing a saved story:** `owner-home`.

## Test plan

- **Frontend (Vitest):** each check's every level with the date rules (today fixed with fake timers); the count; the gate text for 0/1/2 needed with and without a hold; Save disabled and enabled; "Use +3 months" across a month end (Nov 30 → Feb 28); swap and set-edition actions; both Hold paths; draft restored from `localStorage` and corrupt data ignored; StepTrack marks done/current.
- **Backend (pytest):** none beyond the routes covered in `owner-pitch`.
- **Outside `make check`:** the form on staging in both themes at 360 px, compared with the three screenshots.

## Deviations

- **Both themes and 360 px** stays unticked: jsdom can't measure layout or the device theme. Tests prove every button and link is an `ae-btn`, `.site-link`, a status or hold option (min-height 60px) or "Use +3 months" (min-height `--touch-min`), and that the statuses are a radio group; the reflow at 360 px and both themes are checked on staging against the three screenshots.
- **"Ack’d"**: the spec writes it with the curly apostrophe of the design, while the shared `Chip` said "Ack'd". The `Chip` now uses the design's "Ack’d" everywhere.
- **"—" level**: D5 and D7 have a "—" state that `Chip` and `CheckRow` had no level for; both gain a `wait` level that shows "—", styled as ✓ is.
- **D7 with no future commitment date** shows "—" "Time to act" / "Needs a commitment date.", as the prototype's `list` does; the criterion lists only its Note and ✓ states.
- **"e.g. Testing the rollout, not the decision"** belonged to the main design's reason field, which isn't shown; it is the placeholder of the Hold box's "Why go ahead?" field instead.
- **The Hold box** appears under the checks while D6 is an unacknowledged Hold, as in the main design. "Why go ahead?", "Acknowledge" and the facilitator note appear once "Keep it as it is" is chosen.
- **D5 dates**: the Today / Edition / Commit line uses short dates ("Apr 1"), the sentence long dates without the year ("April 1"), and "Set edition date to …" a short date with the year ("Jul 30, 2027"), as the block-dates variant shows them.
- **One final full stop**: every trailing full stop is replaced by one ("x.." reads "x."), where the prototype stripped only one.
- **"Sign in"** links to `/sign-in/`, which shows the pitch until `owner-sign-in` is built, as `/account/` does.
