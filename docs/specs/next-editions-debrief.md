# Spec: the owner's private debrief (next editions step 1 of 4)

Issue: none · Depends on: press-day-names, gaps-10-corrected-edition · Builder: agent · Status: queued

**Summary.** When the corrected edition prints, the owner's home opens their private debrief (design `OwnerDebrief`). It shows the edition as printed, the owner's call, the room's confidence shift, the fixes the owner owns, and the lead. "How freely the room disagreed" gives a few measures, each comparing counts within this one session and never naming anyone. "Three things worth doing this week" includes a question to copy for anyone who didn't say everything. "Next editions" lists the four dates, with one calendar file. At print the record now keeps, for each top item only, the names of the people whose pieces made it, for the owner's edition day. The person decided this. Contributors are told on their phones before the edition prints.

**Goal.** After press day the owner reads, privately, what the room decided and how freely it spoke, and has the next dates in their calendar.

## Assumptions

- Measures are limited to what the record keeps as counts or totals:
  - "Stayed off the record" (`metrics.notes.deleted_unshared`);
  - "Confidence shift" (`totals`, null when too few answered);
  - "Prompt lift", a new count kept at print of notes written after the writing prompt;
  - "Decision movement" (the owner's call and the number of top items with a fix).
- These design measures are cut, each because it needs categorising text or reveals one answer in a small room: "Anyone held back?", "Uncomfortable reasons", "Permission lag" and "New pieces". "Go first next time" is cut with "Permission lag".
- The four dates are: follow-ups by print + 1 day; follow-up edition at print + 14 days; go/no-go at commitment − 14 days; edition day on the edition date. They match `contributors-schedule`'s "Then · next editions" line.
- The phone line telling contributors, proposed here, shown in 10 above the closing questions: "If a piece of yours is behind a top item, {owner first} keeps your name with it, to follow up later. Nobody else sees it."

## Acceptance criteria

- [ ] **Kept at print.** `EditionItem` gains `raised_by`, a JSON list of names. At print it holds the distinct names of the active contributors who wrote the pieces grouped under that top item, in board order. Names of people who only marked "already said" are not kept: who added a +1 stays private. `metrics.notes` gains `after_prompt`, the count of notes written after `prompt_at_seconds_left`. One new migration.
- [ ] **Owner only.** `raised_by` appears only in `GET /api/pre-mortems/<id>/debrief/`. The console, screen, phone, editions and CSV replies refuse it, as the per-surface allow-lists enforce.
- [ ] **Debrief API.** `GET /api/pre-mortems/<id>/debrief/` (owner-only through `owner-pledge`'s check) returns `200` with the edition (call, items with rank, title, fix, accepted, sign, owner_name, raised_by), the totals, the four measures, the off-the-record count, and the four dates. It answers `404 {"error": "not printed yet"}` before print.
- [ ] **Page.** `/pre-mortems/<id>/debrief/` shows the copy of `docs/design/design-reference/specs/OwnerDebrief.md`, minus the cut measures. That covers "· Your debrief", "Only you can open this page", the corrected edition card ("for {owner first} only", "{name} fails", "Plan revised before launch" for a Modify call), "{first}, here's how the room went…", "Your call", "Room confidence", "You own" (items whose `owner_name` matches the owner's account name), "The lead", "How freely the room disagreed" with each measure's value, context, ✓ or Note chip, and reading, and "Each measure compares something inside this one session. Totals only."
- [ ] **Three things.** "Invite what wasn't said." with the count and the copyable question (filled with the day and the decision name) shows only when the off-the-record count is above 0. "Say what changed your mind." always shows. A Copy button reads "✓ Copied" afterwards.
- [ ] **Next editions.** The four dates with their labels; "Download calendar file (.ics)" with four all-day events, each with the debrief's URL; "Copy link to this debrief". "No emails. Add these to your calendar; each links back here."
- [ ] **Owner home.** After print, the home's Next block reads "Next · CTA 5 · Send follow-ups" (button disabled until `next-editions-send`), with "Your debrief" linking here. The StepTrack moves to step 10.
- [ ] **Phone notice.** The Assumptions' line shows in 10 on a press day with a pre-mortem.
- [ ] **Both themes and 360 px.**

## Edge cases

- **Too few answered.** "Room confidence" reads "Not enough answers to show" (the total is null), and its measure is left out.
- **A contributor removed before print.** Their name is not kept.
- **Two contributors with the same name.** Both appear once each in `raised_by`, as the names were.
- **A press day made by hand** has no pre-mortem and no debrief.

## Out of scope

- **Categorising reasons** (people, decision rights) and the measures built on it: they need reading text.
- **Sending anything:** no email.

## Test plan

- **Backend (pytest):** `raised_by` at print for grouped pieces, excluding already-said marks and removed people; `after_prompt`; `raised_by` refused on every other surface; debrief `404` before print, `401`, another owner `404`; the four dates.
- **Frontend (Vitest):** the page from a fixture with and without unshared notes and with a null total; the `.ics` (four VEVENTs, URL); copy buttons; the home after print; the phone notice.
- **Outside `make check`:** on staging, run a short press day from a pre-mortem to print, then open the debrief and import the `.ics`.

## Deviations

- (none yet)
