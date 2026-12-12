# Spec: the correction, one item at a time, with "Accept the risk"

Issue: none · Depends on: none · Builder: agent · Status: queued

**Summary.** In 08 the console lists every top item with three text fields, and readiness shows only as a Live-checks line. The prototype works one item at a time: a "Fix it / Accept the risk" choice, owner and signs-to-watch fields with their helpers, "← Previous / Next item →", and a "Before we go to print" panel counting complete items. The shared screen adds a rail of the top items marked Done, Now or Next, and the phone lists them all instead of only the one being worked on. Accepting a risk is new: the item then needs a reason instead of a fix, and the printed edition says the risk was accepted.

**Goal.** In the correction, the facilitator can step through the top items, record each as a fix or an accepted risk, and see at a glance what still blocks printing, while the room sees where it is in the list.

## Assumptions

- An accepted risk still needs its reason, a named owner and a sign to watch, as the panel's sentence says; the gate's three parts stay, and the first is met by a fix or a reason.
- The fix and the reason share one text (`BoardItem.fix`), as the prototype's one `text` does; switching the choice keeps what was typed.
- One sign to watch per item, as today: "Signs to watch" is a heading over the existing field, not a list with Add and ×.
- The rail's heading follows the count: "The lead and two more", "The lead and one more", "The lead".
- Done, Now, Next: the working item is Now; any other item is Done when it needs nothing, else Next.

## Acceptance criteria

- [ ] **Model.** `BoardItem` and `EditionItem` gain `accepted` (boolean, default false) in one new, additive migration; no rows are deleted.
- [ ] **Write.** `PATCH /api/press-days/<id>/correction/<item_id>/` also accepts exactly `{"accepted": true|false}`; anything but a JSON boolean is `400`, and `CORRECTION_ERROR` names `accepted` among the fields. Phase, top-item and lock checks are the existing ones (`404`, `409`).
- [ ] **Gate.** `_missing` is unchanged: `"fix"` means the fix, or the reason when accepted. The advance from 08 is refused with "Not ready to print." exactly when it is today, whether an item is a fix or an accepted risk. `notReadyToPrint` names "a reason to accept the risk" instead of "a fix" for an accepted item; if `design-live-checks-banner` has landed, its L4 hint reads "Every top item needs a fix or an accepted risk, an owner and a sign to watch." and its "Go to N" first makes N the working item.
- [ ] **Read.** Every correction item, on console, screen and phone, carries `accepted`, before and after print (`shape-is-stable`).
- [ ] **Print.** `_print_edition_items` copies `accepted`; the printed edition shows "Why we accept this risk" over an accepted item's text and "What we'll do differently" over a fix.
- [ ] **Console, live 08 (lines 160, 161, 163, 165).** Only the working item's editor shows: rank kicker ("The lead" or "No. N") with its votes, title, pieces; a `radiogroup` "Response" with "Fix it" and "Accept the risk" (`aria-checked`); the text field labelled "What we'll do differently" with placeholder "A concrete change to the plan, not “communicate better”", or "Why we accept this risk" with "e.g. Preventing it costs more than it would if it happened, because…"; "Owner" with placeholder "Choose a named owner…" and "One person, not a team."; heading "Signs to watch" over the sign field, placeholder "We'd know it's happening when…". "← Previous" and "Next item →" set the working item through the existing `PUT …/correction/working/`, each disabled at its end; the "Show … on the screen" buttons go. All are secondary buttons, 44px tall, so Advance stays the one accent action.
- [ ] **Console, readiness (line 166).** Beside the editor: "Before we go to print", "N/T top items complete" (T = number of top items), one row per item "rank · title" with "✓"/"○" before "Fix" (or "Risk accepted"), "Owner" and "Sign to watch", then "The corrected edition prints only when each top item has a fix or an accepted risk, a named owner and a sign to watch." The L4 live check stays where it is (sidebar line or banner).
- [ ] **Looking back at 08:** every item read-only as today, with the labels above; no toggle, navigation or panel.
- [ ] **Shared screen (lines 167, 168).** The working item's text under "What we'll do differently" (or "Why we accept this risk"), "Owner", and "Early signs" showing the sign or, if none, "What would tell us early that this is happening anyway?". A rail, `aria-label="Corrections in order"`, headed per the assumption, lists each top item in order with "The lead"/"No. N", title, "Owner · name" when set, and its Done/Now/Next tag.
- [ ] **Phone (line 170).** "A fix and an owner on each." then every top item in order with the same tag, title, text (labelled as on the screen), owner, and its sign or "No sign to watch yet. What would tell us early?". The read-only line stays.
- [ ] **Demo.** One scenario correction in `demo.py` is an accepted risk with a reason; `test_demo.py` asserts the printed edition keeps it accepted.
- [ ] Lines 160, 161, 163, 165, 166 and 168 are ticked in `gap-list.md`; 167 and 170 stay open with a note that the watch list is left.

## Edge cases

- **Bad `accepted`** (`"true"`, `1`, `null`, with another key): `400`. After print: refused as any correction write is today.
- **One or two top items:** "N/1", "N/2"; Previous and Next both disabled with one. **No top items:** "Nothing to correct", no panel, no rail.
- **Two consoles toggling at once:** last write wins, as for the other fields.
- **Switching to accept with a fix typed:** the text stays and now counts as the reason.
- **360px wide, both themes:** the panel stacks under the editor; the rail under the working item.

## Out of scope

- **Watch list (line 164; the watch parts of 167 and 170):** the correction carries only the top items (`_top_items`, at most `TOP_ITEMS` = 3), and the write refuses any other item with `404`. Signs on ranks 4–5 need new rules (which items, who writes, whether they gate or print), so it gets its own spec.
- **Several signs per item (Add, ×):** the edition holds one sign; a list changes the record.
- **"[ / ] switch item" shortcut, "Synced" line, "Next · 10" block and the other-ending preview:** not in the slice; 09 is `slice-9-the-other-ending`.
- **L4's own "Accept risk" action (line 201):** accepting is done in the editor; the check keeps "Go to N".
- **Owner as a select:** the free-text field with in-room suggestions stays, so an owner outside the room can be named.

## Test plan

- **Backend (pytest, `test_correction.py`):** the `accepted` write and each bad value; gate refuses and allows the same in both modes; `accepted` on every surface before print and in the edition after (added to `_EDITION` in `test_correction.py`); migration in `test_migrations.py`; `test_demo.py` as above.
- **Frontend (Vitest):** `Correction.test.tsx` for the toggle, labels, placeholders, Previous/Next calls and disabled ends, the panel's count and rows, `notReadyToPrint` wording, look-back; `SharedScreen.test.tsx` for labels, rail and tags; `Phone.test.tsx` for the list.
- **Outside `make check`:** `make demo` at 360px in both themes: stacking, 44px targets, one accent action.

## Deviations

- (none yet)
