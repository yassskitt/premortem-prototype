# Spec: the owner's private debrief (next editions step 1 of 4)

Issue: none · Depends on: press-day-names, gaps-10-corrected-edition · Builder: agent · Status: built

**Summary.** When the corrected edition prints, the owner's home opens their private debrief (design `OwnerDebrief`). It shows the edition as printed, the owner's call, the room's confidence shift, the fixes the owner owns, and the lead. "How freely the room disagreed" gives a few measures, each comparing counts within this one session and never naming anyone. "Three things worth doing this week" includes a question to copy for anyone who didn't say everything. "Next editions" lists the four dates, with one calendar file. At print the record now keeps, for each top item only, the names of the people whose pieces made it, for the owner's edition day. The person decided this. Contributors are told on their phones before the edition prints.

**Goal.** After press day the owner reads, privately, what the room decided and how freely it spoke, and has the next dates in their calendar.

## Assumptions

- Measures are limited to what the record keeps as counts or totals:
  - "Stayed off the record" (`metrics.notes.deleted_unshared`);
  - "Confidence shift" (`totals`, null when too few answered);
  - "Prompt lift", a new count of notes written after the writing prompt;
  - "New pieces" (`gaps-10-corrected-edition`'s `metrics.new_voices`, null under the minimum);
  - "Decision movement" (the owner's call and the number of top items with a fix).
- These design measures are cut, each because it needs categorising text or reveals one answer in a small room: "Anyone held back?", "Uncomfortable reasons" and "Permission lag". "Go first next time" is cut with "Permission lag".
- The four dates count from the locked press date (`contributors-schedule`'s `press_date`), not the print time, so they match its "Then · next editions" line in every time zone: follow-ups by press date + 1 day; follow-up edition at press date + 14 days; go/no-go at commitment − 14 days; edition day on the edition date.
- "You own" and "the lead" compare each item's `owner_name` with the name the owner joined press day with (the marked owner contributor's `name`), case-insensitively, as the correction filled `owner_name` from join names.
- Strings not in the design, proposed here: "Next · CTA 5 · Send follow-ups" on the home; "Watching" over watch-list items. "Room confidence" with a null total reads the app's `TOO_FEW`, "Too few answers to show".
- The phone line telling contributors, proposed here, shown in 10 above the closing questions: "If a piece of yours is behind a top item, {owner first} keeps your name with it, to follow up later. Nobody else sees it."

## Acceptance criteria

- [x] **Kept at print.** `EditionItem` gains `raised_by`, a JSON list of contributor ids. Contributors are kept at print (`record-at-print`), so each id still names one person, even where two share a name. For top items only, not watch-list rows, it holds the distinct active contributors who wrote the pieces grouped under that item, in board order. People who only marked "already said" are not kept: who added a +1 stays private. One new migration.
- [x] **Prompt lift.** When 04 ends, before any note can be deleted, the count of notes created after the prompt (writing start + `WRITING_SECONDS` − `prompt_at_seconds_left`) is stored on the `Session`. At print it is copied to `metrics.notes.after_prompt`.
- [x] **Owner only.** `raised_by`, and the names it resolves to, appear only in `GET /api/pre-mortems/<id>/debrief/` and step 4's edition-day reply. The console, screen, phone and editions replies don't carry them. The CSV is built from the console state, so it never sees them either. Backend tests assert their absence from each of those replies.
- [x] **Debrief API.** `GET /api/pre-mortems/<id>/debrief/` (owner-only through `owner-pledge`'s check) returns `200` with the edition: the call, and items with rank, title, fix, accepted, sign, owner_name, `watch`, and `raised_by` as `[{id, name}]`. It also returns the totals, the measures, the off-the-record count and the four dates. It answers `409 {"error": "not printed yet"}` before print, as steps 2–4 do.
- [x] **Page.** `/pre-mortems/<id>/debrief/` shows the copy of `docs/design/design-reference/specs/OwnerDebrief.md`, minus the cut measures. That covers "· Your debrief", "Only you can open this page", the corrected edition card ("for {owner first} only", "{name} fails", "Plan revised before launch" for a Modify call), "{first}, here's how the room went…", "Your call", "Room confidence", "You own" (top items the owner owns, per Assumptions), "The lead", watch-list items under "Watching", "How freely the room disagreed" with each measure's value, context, ✓ or Note chip, and reading, and "Each measure compares something inside this one session. Totals only."
- [x] **Three things.** "Invite what wasn't said." with the count and the copyable question (filled with the day and the decision name) shows only when the off-the-record count is above 0. "Say what changed your mind." always shows. A Copy button reads "✓ Copied" afterwards.
- [x] **Next editions.** The four dates with their labels; "Download calendar file (.ics)" with four all-day events, each with a `UID`, a `DTSTAMP` and the debrief's URL; "Copy link to this debrief". "No emails. Add these to your calendar; each links back here."
- [x] **Owner home.** After print, the home's Next block reads "Next · CTA 5 · Send follow-ups" (button disabled until `next-editions-send`), with "Your debrief" linking here. The StepTrack moves to step 10.
- [x] **Phone notice.** The phone state gains `keeps_authors` (true for a press day with a pre-mortem; allowed in the phone's key allow-list), and the Assumptions' line shows in 10 when it is true.
- [ ] **Both themes and 360 px.**

## Edge cases

- **Too few answered.** "Room confidence" reads "Too few answers to show" (the total is null), and its measure is left out.
- **A contributor removed before print.** They are not kept in `raised_by`.
- **Two contributors with the same name** (possible only through the name-clash race in the ledger): two ids, two entries.
- **A press day made by hand** has no pre-mortem and no debrief.

## Out of scope

- **Categorising reasons** (people, decision rights) and the measures built on it: they need reading text.
- **Sending anything:** no email.

## Test plan

- **Backend (pytest):** `raised_by` at print for grouped pieces, excluding already-said marks, removed people and watch rows; `after_prompt` including notes later deleted unshared; `raised_by` absent from every other surface; debrief `409` before print, `401`, another owner `404`; the four dates from the press date.
- **Frontend (Vitest):** the page from a fixture with and without unshared notes, with a null total, and with watch items; the `.ics` (four VEVENTs, each with UID, DTSTAMP and URL); copy buttons; the home after print; the phone notice.
- **Outside `make check`:** on staging, run a short press day from a pre-mortem to print, then open the debrief and import the `.ics`.

## Deviations

- **Prompt lift** counts the notes written from the prompt on that still exist when 04 ends. Contributors can delete their own notes while writing is open, so "before any note can be deleted" doesn't hold; a note deleted during 04 isn't counted. Notes deleted unshared after the sharing round are counted, as the test plan asks.
- **`raised_by` is kept only for a press day opened from a pre-mortem**, the same press days whose phones get `keeps_authors`. A press day made by hand has no debrief and its contributors aren't told, so its top items keep an empty list.
- **Two contributors with the same name**: joining now refuses a name already in the room, so the tests make the clash by renaming in the database. Each id is still its own entry.
- **Owner home.** After print the home shows `OwnerPressDay`'s printed branch rather than `HomeMain`'s Next block, so the Next block was added there and the "not open yet" placeholders were removed. "The StepTrack moves to step 10" is read as step 10 of 11, "Send" (`ownerSteps(9)`), as in `10-O-send.md`. The pre-mortem list row reads "Step 10 of 11 · Send follow-ups" after print, so the list matches the StepTrack.
- **Owner's name.** With no contributor marked as the owner any more, "You own" and "for {owner first}" use the account's first name.
- **Headline.** "Plan revised before launch" shows for every call, as the printed edition on every other surface already shows it.
- **Copy not in the design, for states it doesn't show:**
  - each measure's reading when it reads the other way;
  - "You own" as "The lead + N", "N items" or "None";
  - "No call" when no call was made;
  - "Question to send" over the copyable question;
  - "Back to your home" under the `409`.
  - "Say what changed your mind." reads "name the piece that changed the plan", because the record doesn't keep which piece did.
- **The correction list** marks the owner's own items "You" without the design's "· check on Dec 15". The item's fix text can run to 280 characters, too long for that column.
- **Three things** shows one or two items under the design's heading, as "Go first next time." is cut.
- **The record API** adds `id` to each item, for the follow-up and go/no-go saves in later steps. It also adds `decision_name`, `press_date`, `owner_name` and `measures.plan_changes`. `measures.after_prompt` is null for a record printed before the count was kept, and Prompt lift is then left out.
- **Not built:** the design's "Open the full session record" link and its "Opened from the link on your phone at close" line. The owner has no session record page, and the debrief opens from the home.
- **Both themes and 360 px** is unticked because `make check` can't see it. Screenshots of the page at 360 px and 900 px in light and dark showed no horizontal scroll, and the colours come only from the tokens. To prove it, open the page on staging at 360 px in each theme.
