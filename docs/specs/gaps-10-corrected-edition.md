# Spec: the owner's decision, the totals deck, the export and ending (press-day gaps, 10 Corrected edition)

Issue: none · Depends on: gaps-08-the-correction · Builder: agent · Status: built

**Summary.** The open P2 rows of 10. The owner's calls become Proceed, Modify and Reconsider, made on the owner's own phone screen and changeable until print. The console gains "Private ratings · totals only" with the confidence shift, the "Said everything?" average and "New voices"; the shared screen gains the totals deck and the owner's-call panel. After print the facilitator exports a CSV of the record and ends the session for everyone. Views live in `phases/10-corrected-edition/`.

**Goal.** The room sees the owner's decision and its totals as the design shows them, and the facilitator leaves with a CSV of exactly what the record keeps (top items, and the watch list `gaps-08-the-correction` adds to it).

## Assumptions

- **Calls.** `CALLS` becomes `proceed` "Proceed" ("Go ahead as planned, with these fixes"), `modify` "Modify" ("Change the plan before committing") and `reconsider` "Reconsider" ("Step back; the plan needs rethinking"), PhoneOwnerDecide's lines. Stored values map go→proceed, hold→modify, rethink→reconsider; "Hold" isn't quite "Modify", but staging and production hold mock data.
- **The call can change until print** ("Change your call"). The console still sees only whether it's made: "Recorded", not "Recorded · modify".
- **Sealing sentence, made true:** totals are computed at print, so it reads "Totals stay sealed until the edition prints. You never see individual answers."
- **"Before from 5 (Jo joined late) · after from 6"** becomes "Before and after from {n}": both cover the same people, and naming a late joiner singles them out.
- **New voices** = of the non-owner contributors in 05's turn order, how many shared a piece the owner didn't mark "already said" with a note of their own. Computed at print into `metrics`, console only; null under `MIN_FOR_TOTAL` or with no owner.
- **The export is built in the browser** from the printed console state, so the API stays JSON and **the CSV holds only what `record-at-print` keeps**. One row per kept item (top items, then watch list), not per reason: reasons, authors and "already said" marks are deleted at print.
- **Columns, after the word list.**
  - Dropped, not kept: `reason_id`, `text`, `author`, `source`, `accepted_by`, `already_said`.
  - Item: `group`, `votes`, `rank`, `status` (`in_correction` or `watch_list`; `ai_accepted` is dropped, as with no AI phase it never occurs), `accepted_risk` (new, so `fix` reads as a reason), `fix`, `fix_owner`, `sign_to_watch` (word list, for `warning_signs`).
  - Session, on every row: `date` (printed), `plan`, `success`, `edition_date`, `plan_owner`, `decision`, `confidence_before`, `confidence_after`, `said_everything_average`. No facilitator column: a press day has no facilitator display name until `press-day-proofs` adds `facilitator_name`, which then adds the column. Columns are named apart (`fix_owner`, `plan_owner`) where the design repeats "owner".
- **Names.** Only the owner's and fix owners', both kept today; never the owner-only author names `next-editions-debrief` will keep.
- **Ending.** Afterwards the console goes to the press-day list, where the edition and export stay, and the screen shows "This press day has ended." above the printed edition. Phones are unchanged: a printed phone keeps its edition and "Your editions" (`contributors-by-email`, `record-at-print`). Ending isn't gated on exporting, which stays available.
- Copy not in the design: "Before and after from {n}", "One row per item · {n} rows", "{name} records this on their phone.", "No owner to decide", "This press day has ended.", `premortem_{id}_{printed date}.csv`.

## Acceptance criteria

- [x] **Calls.** In one new migration, `owners_call` widens to 10 characters and a data step maps the stored values. `POST /api/phone/owners-call/` accepts only the new values (`400` otherwise). It answers `201` for a first call and `200` for a changed one. It answers `409` outside 10 or after print, keeping the conditional update. `demo.py` uses `modify`.
- [x] **The owner's screen.** In 10 before print, the owner's phone shows "Your call · {name}", "Having heard every piece, what's your call?", the top items with owners under "The correction · owners", the three choices, "On the record: shown on the shared screen and in the export." (`CALL_ON_THE_RECORD`) and "Record my call", enabled once one is chosen. Recorded: "✓ Your call, on the record", "Next: two private questions, like everyone else." and "Change your call", above the closing questions.
- [x] **Totals.**
  - At print, `totals.confidence` gains `of`, the number covered, and `shift`, after minus before as an integer. `totals.said_everything` gains `asked`, that question's `said_of` at print.
  - `metrics` gains `new_voices` (`{raised, of}` or null).
  - In the same migration, a data step adds these keys to every printed record: `of: null`, `asked: null` and `new_voices: null`, and `shift` from before and after on the 100 scale, null on the old 5 scale.
- [x] **Console, before print.**
  - "The owner's decision" reads "Recorded" or "Waiting for {owner}…", with "{owner} records this on their phone.", or "No owner to decide".
  - "Private ratings · totals only" reads "{in}/{of} in" per question, with the sealing sentence.
- [x] **Console, after print.**
  - "Private ratings · totals only": "Confidence" "{before}% → {after}%", "{−/+}{n} pts", "Before and after from {n}"; "Said everything?" "{average} / 5", "“Did you say everything you wanted to say?” · average of {of}"; "New voices" "{raised} / {of}", "Contributors who raised a reason the owner hadn't". A null total reads `TOO_FEW`; a null caption is left out.
  - The edition's call reads "The owner's decision" with the call's label and line.
- [x] **Export.** After print, the console shows "CSV export · preview", "One row per item · {n} rows" and the column names, and "Export CSV" as the accent action, downloading the file built as in Assumptions. RFC 4180 quoting; a cell starting `=`, `+`, `-` or `@` gets a leading `'`; a null total is an empty cell.
- [x] **The privacy walk reaches 10.** `test_api.py`'s live key walk (or its split successor) stops at 05 today. It is extended through 06b, 07, 08 and 10 before print, so the keys these gap specs add are checked on every surface.
- [x] **The gap list.** Rows 171–174, 176–178 and 181–183 (Close, ShareClose, PhoneOwnerDecide P2) are ticked, each with a note of what was built.
- [x] **End session for everyone.**
  - `POST /api/press-days/<id>/end/` (CSRF) sets a new `PressDay.ended_at` (same migration); `409` "Print the corrected edition first." before print, `409` "This press day has ended." twice. It uses the printing decorator, as `close` does, past the after-print guard.
  - Every state gains `ended_at`. After end the screen shows "This press day has ended." above the edition. The phone's lookup is unchanged, so its edition and editions list stay, as `contributors-by-email` requires.
- [x] **Shared screen, after print.**
  - "The room · totals only" deck: "{before} → {after}" with "Confidence, before and after", then "{average} / 5" with "Did you say everything you wanted to?". Under it, "{of} of {asked} answered. Individual answers aren't shown or exported." (the count is left out when `asked` is null).
  - An owner's-call panel: "{owner}'s call", or "The owner's call" when there's no owner, then the label and line, then "Off the record, now gone." and "Unshared notes have been deleted."
  - `closing` gains `owner_name` on every surface (null before print or with no owner), and the allow-lists name it.
- [x] **`make check` passes**, within the complexity budget.

## Edge cases

- **No call made.** The edition and panel read "The owner hasn't made the call", and `decision` is empty.
- **No items.** The CSV has a header row only, and the preview reads "One row per item · 0 rows".
- **Owner removed after calling.** The call stands, as today. Their name is gone from `owner_name` because `owner` is unset.
- **Changing the call as print lands.** The conditional update refuses it with `409`.
- **An old printed record.** Null keys drop their captions; 5-scale confidence shows no shift.

## Out of scope

- **P3 rows stay on the gap list** (export-privacy paragraph, masthead, "On this page", ShareClose's dateline, "Watching:", "Next editions", thank-you).
- **The facilitator recording the call:** no P2 row asks for it.
- **The design's AI note and AI rows:** phase 06a isn't being built.
- **Per-reason rows:** reasons are deleted at print (`record-at-print`).

## Test plan

- Backend: the call mapping; first and changed calls, old values `400`, `409` after print; `of`, `shift`, `asked`, `new_voices` at boundaries (three people, no owner, an owner "already said" mark); the data step; end's `409`s, `ended_at`, a printed phone still served with its edition and editions list after end; the privacy walk with `owner_name`, `new_voices` console-only.
- Frontend: the owner's screen (choose, record, change); the ratings header before and after print; the CSV's header, rows, quoting, formula guard and empty totals; the preview; End; the screen's deck and panel with `TOO_FEW` and null captions.
- Outside `make check`: `make demo`, then open the CSV in a spreadsheet.

## Deviations

- **The walk's file.** `test_api.py` was split; the live key walk is in `test_confidence.py`, and it now runs through 06b, 07, 08 and 10 before print, with each phase's added keys listed there.
- **The screen's views.** The shared screen had no phase-10 view, so one was added in `phases/10-corrected-edition/Screen.tsx`: the phase's name before print, and after it the totals deck and the owner's-call panel, drawn under the edition. On the screen the edition leaves out its own call line and "The room" totals, which the deck and the panel now show; the console's and phones' editions keep them.
- **The owner's screen.** Until the call is recorded, the owner's phone shows the decision screen alone; once recorded, the status and "Change your call" sit above the closing questions. The phone learns only that a call is made, not which, so "Change your call" starts from no choice.
- **"One row per item · 1 row".** The preview says "row" for one item, not "1 rows"; "0 rows" and more read as written.
- **Old "Said everything?" totals.** A record printed when "Said everything?" was a yes or no has no average, so the screen's deck and the console show "{yes} of {of} said yes", as the edition already did, not `TOO_FEW`.
- **The shift.** It is after minus before of the rounded percents the room is shown, so "71 → 52" always reads "−19 pts".
- **The CSV's date.** `date` is the printed date in UTC, as `printed_at` gives it; the file name uses the same date.
