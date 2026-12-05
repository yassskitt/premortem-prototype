# Spec: the facilitator looks back at earlier phases

**Summary.** On the console, the facilitator can go back to any phase the press day has already finished and see it, read-only: the join code and story, the headline, how many notes each person wrote, the sharing round, the board, the vote results, the fixes. While looking back the main column has no controls that change anything, and no Advance. A "Back to live" control returns to the current phase. The shared screen and phones stay on the live phase. Nothing can be changed in a past phase: the press day still only moves forward.

**Goal.** A facilitator can look at what happened in an earlier phase without being able to change it or the room's place in the press day.

## Acceptance criteria

- [x] **Going back.** In the console's phase strip, each finished phase (state `done`) is a button named for its phase, e.g. "Look back at 05 On the record". Pressing it shows that phase in the main column. The current phase, later phases and 01 aren't buttons. 10 is the last phase, so it is never looked back at. `PhaseStrip` gains two optional props: `onSelect(num)`, which makes `done` phases buttons, and `viewing` (a phase code), whose `<li>` gets `aria-current="page"`. The live phase's `<li>` keeps `aria-current="step"`. Without the props it renders as today.
- [x] **Previous and next.** The main column has a "Previous phase" button whenever an earlier finished phase exists, and while looking back a "Next phase" button, which moves to the next phase and stops at the live one. The viewed phase is stored as a phase code, so this works by code. Neither button changes the press day.
- [x] **It says it is a look back.** While looking back, the main column shows "Looking back · read-only · as the press day is now", the past phase's code and name as its title, and a "Back to live: <code> <name>" button.
- [x] **Read-only, Advance above all.** While looking back, the main column renders no input, checkbox or button that writes. Advance matters most: it posts the *live* phase's code, so a visible Advance in a look back would move the room on. The other controls that go are Next speaker and Owner replied (05), and the board's select checkboxes, merge, keep separate, retitle and ask forms (06b). In 08 the fields, the "Show X on the screen" buttons and the "On the screen and phones" marker go too, since the screen has moved on. `ConsoleBoard` and `ConsoleCorrection` take a `readOnly` prop. Read-only 08 shows each item's fix, owner and sign with the existing `Fixes` display. `Sharing` (private to `Console.tsx`) takes `readOnly` too. A past 07 is always revealed and settled, so `ConsoleVotePanel` already renders only `<Results>` and needs no prop.
- [x] **Main column follows the viewed phase; sidebar follows the live one.** In `Console.tsx` the main column's data (the 02 and 03 blocks, the 04 block, `round`, `board`, `vote`, `correction`) is chosen by the viewed phase. The sidebar's logic is still chosen by the live phase: `ownerNeeded`, `notReady`, Mark owner and the 02 "Confidence sealed" line. The sidebar keeps showing and acting on the live press day while looking back. That covers the here count, public address, live checks, and people in the room with Remove and New rejoin code.
- [x] **What each past phase shows**, from the console state as it is now (no snapshot is kept, see Out of scope):
  - 02: the join code, decision name and story.
  - 03: the headline as read aloud.
  - 04: for each person still in the room, how many notes they wrote, with no timer and no prompt. Anyone who joined after 04 shows "Joined later" rather than 0.
  - 05: the turn order and what is on the record, with "Everyone has passed".
  - 06b: the board, its items, pieces and questions with their answers.
  - 07: the revealed results.
  - 08: the top items with their fixes, owners and signs.
- [x] **One backend field.** Each contributor in the console state gains `notes_written`. It is notes kept plus `deleted_notes`, so the count doesn't drop when unshared notes are deleted at the end of 05. It is `null` for someone who joined after 04. The existing `notes` field is unchanged. No new endpoint, and nothing new on the screen or phone state.
- [x] **Live updates continue.** The console keeps polling while looking back (until a 4xx, as today). If the live phase changes underneath (another console tab advances), the look back stays on its phase, and "Back to live" names the new live phase.

## Edge cases

- **In 02, nothing to look back at.** No phase is `done`: no strip buttons, no Previous phase.
- **Reload while looking back.** The look back is console state only, not in the URL: a reload opens the live phase.
- **Another tab or a stale page writes to a past phase.** Every phase-scoped write is refused outside its phase, with `409` (after any `400` for bad input). This spec adds nothing to that path.
- **Remove while looking back.** Removing someone from the sidebar takes them out of the past 04 list and 05's turn order, though their pieces stay on the record. It can also unset the owner and close their open questions, as today.
- **Permissions.** Only the press day's facilitator sees the console. The screen and phones get nothing new.

## Out of scope

- **Showing a phase exactly as it was when it ended.** The console state is current, so past phases leave out anyone removed since: from 04's list and 05's turn order. Snapshots would need new storage per phase, which the request doesn't need. The look back is labelled "as the press day is now".
- **Moving the screen or phones back.** The person chose console only (2026-12-05).
- **Going back to edit, or moving the press day's phase backwards.** The request rules it out.
- **Looking ahead to later phases.** There is nothing to see yet.

## Test plan

- Backend (`pressday/test_api.py`): `notes_written` counts kept and deleted notes, still counts after 05 deletes unshared notes, and is `null` for someone who joined in 05.
- Frontend (`Console.test.tsx`): from a console state in 08 with all earlier data filled:
  - the strip shows a button for each of 02–07 and none for 08 or 10;
  - pressing each button shows that phase's content from the list above;
  - in each past phase, no button, textbox or checkbox is in the main column; in particular Advance is absent;
  - past 04 shows `notes_written`, and "Joined later" for `null`;
  - "Back to live" returns to 08 with its controls;
  - Previous phase and Next phase step through phases and stop at the live one;
  - in 02, there are no look-back buttons;
  - the sidebar's Remove and New rejoin code are still present while looking back;
  - a polled state with a new live phase keeps the look back and updates the "Back to live" label.
- Frontend (`ui/PhaseStrip.test.tsx`): with `onSelect`, `done` phases are buttons that call it with their code; without it, there are no buttons.
- Frontend component tests (`Board.test.tsx`, `Correction.test.tsx`): read-only `ConsoleBoard` and `ConsoleCorrection` render their content and no input, checkbox or button. Read-only `Sharing` is covered through `PressDayConsole` in `Console.test.tsx`.
- Backend, guards: the existing "refused outside <phase>" tests in `test_api.py`, `test_round.py`, `test_board.py`, `test_vote.py` and `test_correction.py` keep past phases unwritable. Most test only before the phase, but each guard is a single `phase != X` check, so those tests reach it. No new guard tests.
- Outside `make check`: none needed. A walk-through on `make dev` (10-second writing time) to 08, then looking back at each phase, is a useful extra check.

## Deviations

- The test plan put the `notes_written` backend test in `pressday/test_api.py`. It is in `pressday/test_round.py` instead, because that file's `Room` fixture already has notes written in 04 and a sharing round to end. `test_api.py` adds `notes_written` to the list of fields a state endpoint may carry, which its privacy test needs.
