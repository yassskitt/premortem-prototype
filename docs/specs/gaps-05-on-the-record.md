# Spec: passes in a row, and the round's end (press-day gaps, 05 On the record)

Issue: none · Depends on: gaps-04-off-the-record · Builder: agent · Status: built

**Summary.** Three P2 rows of the design review are still open for 05, all on the console (`RoundRobin`). The design counts "Passes in a row N/6 · round ends at 6" under the turn, and closes the round with "The round is complete." The app's round doesn't end that way. It ends after a whole pass, from the first person in the order, in which nobody shared, so a count of passes in a row would be wrong whenever someone shared mid-pass. This spec makes the round end the way the design, and the app's own "Replies stay locked until everyone passes in a row.", say: when everyone still in the order has passed in a row. The third row, the turn button's label, keeps today's behaviour and closes as decided.

**Goal.** The facilitator sees how close the round is to its end, and the round ends when everyone has passed in a row.

## Assumptions

- **"Record reason · next" (line 92) is not adopted. "Next speaker" stays.** In the app a piece goes on the record when the speaker taps "Share this one" on their phone, and the console only moves the turn on. The label would claim the console records the reason. Making that true would move the choice of what goes on the record from the speaker to the facilitator, against the phone's promise "On your turn, choose what goes on the record." The row closes with that note.
- **A turn that ends without a share counts as a pass.** That covers passing on the phone, "Pass" on the console, and being skipped with no note left to share. A share sets the count to 0.
- **N is the number of people in the order who haven't been removed.** A removed person is skipped without counting. The order is fixed when the round starts, as today, so N never grows. When the round ends, the count and N are frozen on the `Session` (`round_ends_at` is stored then), so a removal in a later phase doesn't change the look-back panel. With everyone in the order removed, N is 0 and the round ends at once; `_move_on` checks `count >= N` before it looks for the next speaker.
- **The count and pips are ink, not accent.** Accent stays for the next action. The prototype's filled pips and count are accent.
- "Discussion and clarifying questions are now unlocked." is kept as the design has it. Clarifying questions are asked in 06b, which is the next step.

## Acceptance criteria

- [x] **Schema.** `Session` gains `passes_in_a_row` (small positive integer, default 0) and loses `pass_shared`, in one new migration. The migration records why dropping it is safe: it matters only inside a live round, and a round in progress at deploy starts its count at 0, which can only make it longer.
- [x] **The rule, in `views/phases/round.py`.** `_start_round` sets the count to 0. A share (`turn` with a note) sets it to 0. A pass (`turn` without one, or `turn_next` before the speaker chose) adds 1. `_move_on` adds 1 for each person it skips with nothing to share. It skips removed people without counting them, and ends the round (no speaker) as soon as the count reaches N. A pass still begins when the order wraps (`pass_number` + 1), whatever was shared. `ROUND_FIELDS` follows.
- [x] **Console state.** The console's `round` gains `passes_in_a_row` and `round_ends_at` (N). The screen's and phone's `round` don't. The backend tests' shared `ROUND_FIELDS` set is split per surface, so the console's list names the two and the screen's and phone's lists refuse them.
- [x] **The status panel.** In `phases/05-on-the-record/`, under the turn card, "Passes in a row" with "{k}/{N} · round ends at {N}" (k in bold) and N pips, k of them filled. The pips are `aria-hidden`; the text carries the count. It shows while the round is on and when looking back.
- [x] **Round complete.** When the round is over, the console's "Everyone has passed" becomes a status block: the title "The round is complete." and "Everyone passed in a row. Discussion and clarifying questions are now unlocked." The panel then reads "{N}/{N}".
- [x] **Line 92.** "Next speaker" and "Pass" are unchanged.
- [x] **Demo.** The paced and fast-forward demo rounds still end. `test_demo.py` asserts that the console's `passes_in_a_row` equals `round_ends_at` once the round is over.
- [x] **The gap list.** Lines 94 and 98 are ticked `[x]`. Line 92 is ticked with the note "Kept “Next speaker”: the speaker puts a piece on the record from their phone."
- [ ] **Both themes and 360 px.**
- [x] **`make check` passes, within the complexity budget.**

## Edge cases

- **Someone shares after a run of passes.** The count drops to 0, and the round needs N more passes from there, across the pass boundary if need be.
- **Nobody has anything to share at the start.** Everyone is skipped, the count reaches N, and the round is over at once, as today.
- **Someone is removed mid-round.** N drops. If the count already meets the new N, the round ends at the next move-on. Removing the speaker moves the turn on, as today.
- **A late joiner let in during the round** isn't in the order, as today, so N doesn't change.
- **Facilitator's "Pass" and the speaker's tap at once.** The existing turn-number check refuses the later one, so a turn adds at most 1.
- **One person in the order.** N is 1. Their first pass, or being skipped, ends the round.

## Out of scope

- **Round status metrics, the cross-talk flag, the "No replies yet" footer, "Top unsaid" qualifiers, the recorded-with-your-name line, adding notes during the round, "Up next" and "shared · +n" on the owner's notes, and the owner's note to self (lines 96, 97, 106, 109, 112, 117, 121, 122):** P3 rows stay on the gap list.
- **ShareTurn, PhoneTurn, PhoneWait and PhoneOwnerTurn:** they have no open P2 rows.
- **The Hold "The round is still open. It ends when all six pass in a row." by Advance:** not an open row. Advance's hint stays "The sharing round isn't over", from `advance_refusals`.
- **"Opens Suggested edits · AI on the shared screen.":** phase 06a isn't being built.

## Test plan

- **Backend (pytest, the round tests):** a share resets the count, and phone and console passes add to it. Skips add, removed people don't. The round ends at exactly N in a row, across a pass boundary, after a mid-pass share (where the old rule would have gone on). It ends at once when nobody has notes. Removing someone lowers N and can end the round. `pass_number` still counts wraps. The console carries the two keys and the screen and phone don't. A migration test covers the new column and the dropped one.
- **Frontend (Vitest), in the 05 folder:** the panel's text and filled pips at 0, mid-way and N. The complete block replaces "Everyone has passed" when `over`, and it shows when looking back. "Next speaker" is unchanged.
- **Outside `make check`:** `make demo` through 05 in both themes at 360 and 1440 px.

## Deviations

- **Schema:** the migration also adds `round_ends_at` (nullable), the frozen N the Assumptions describe; the Schema line names only `passes_in_a_row`. While the round is on, the console's `round_ends_at` is the live count of people still in the order.
- **The count at the end is clamped to N.** A pass already counted stays counted when that person is removed later, so the count could read past N (a speaker passes, then someone else is removed before Next). When the round ends, the count is set to N, so the panel always reads "{N}/{N}". The same carry-over means a removal can end the round one pass sooner than a strict "everyone still here passed" would; the spec's removal edge case accepts that.
- **Existing tests:** `test_a_note_already_on_the_record_cannot_be_shared` assumed the old end rule (it would now end the round first) and was rewritten to reach Ana's second turn by a share; `test_next_before_the_speaker_chose_counts_as_a_pass` checked `pass_shared` and now checks the count.
- **The per-surface key set** the spec calls the backend tests' shared `ROUND_FIELDS` lives in `test_confidence.py`; it is now a dict keyed by surface.
- **The design's `RoundRobin`** is the app's `Sharing` in `phases/05-on-the-record/Console.tsx`; the console's round type is `ConsoleRound` in `api.ts`.
- **Both themes and 360 px:** left unticked because `make check` can't prove it. On `make demo TO=06b`, looking back at 05 was checked at 360 and 1440 px in light and dark: the round-complete block and "6/6 · round ends at 6" with six ink pips. The page's 374 px scroll width at 360 px comes from the phase strip and is the same on 04's look-back, so it predates this change.
