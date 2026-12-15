# Spec: what comes next, and ending writing early (press-day gaps, 04 Off the record)

Issue: none · Depends on: refactor-follow-ups · Builder: agent · Status: built

**Summary.** Two P2 rows of the design review are still open for the console in 04 (`Write`). Above "Go on the record", the design shows "Next · 05 On the record" with the turn order the round will start with, the owner last. It also lets the facilitator end writing once the prompt is out, with a Hold that says how much prompt time would be cut. Today Advance is refused until writing time is over, so the Hold would describe something that can't happen. This spec changes that rule: from the prompt on, the facilitator may move on early.

**Goal.** In 04 the facilitator sees who will speak in what order, and can end writing after the prompt, warned by how much it cuts.

## Assumptions

- **Ending early is allowed only from the prompt on** (`seconds_left <= prompt_at_seconds_left`). Before the prompt, Advance is still refused with today's "Writing time isn't over", so every contributor always gets the "what did we do" prompt. The design shows only the prompt state.
- **The Hold is a warning, not a step to acknowledge.** In the prototype "Go on the record" stays live beside it. No reason is asked.
- **The order comes from the server.** The rule ("everyone in the room now, in join order, with the owner moved last") already lives in `_start_round`. The console doesn't work it out again (`one-home-per-decision`), which is why `design-writing-prompt` deferred this row.
- **The list shows the order the round would start with now.** Someone who joins, is let in or is removed before Advance changes it, and the round fixes it at Advance, as today.
- The time in the Hold is `m:ss`, as the console's other clocks are (`formatCountdown`).

## Acceptance criteria

- [x] **One order rule.** `_start_round`'s order moves into a helper in `views/phases/round.py` that takes the press day and returns the contributor ids in turn order. `_start_round` uses it, unchanged in effect.
- [x] **Console state.** `_console_state` gains `next_order`: in live 04, `[{"id", "name", "owner"}]` from that helper (with no owner marked yet, the people in join order, no owner row). It is `null` in every other phase and once printed (`shape-is-stable`). The console's allow-list in the backend tests names it. The screen and phone states don't change, so the screen's no-names rule in 02–04 holds.
- [x] **The rule.** In `advance_refusals` the writing refusal applies only while `seconds_left > prompt_at_seconds_left`. From the prompt on, 04 may end with time left, provided the owner is marked (that refusal stays). `state.advance` follows, so the console needs no rule of its own.
- [x] **No note after the end.** The phone's note writes that call `_writing_closed` (add, edit and delete; moving a note already does) make that check inside `_locked` (`decide-inside-the-lock`). A write that loses the race to Advance gets today's `409` "Writing time is over", and nothing lands in 05.
- [x] **The Next block.** In live 04, the Advance bar shows the "Next · 05 On the record" kicker, as 05 shows its own "Next · …" kicker today. Under it, from `phases/04-off-the-record/` through the registry, comes a numbered list of `next_order`: each person's number and name, and "owner · last every pass" beside the owner. The list's accessible name is "Next · 05 On the record". Which phases show the kicker and what sits above the button are set in their registry entries.
- [x] **The Hold.** While `state.advance.allowed` and `seconds_left > 0`, a paper box above the button shows a Hold chip and "{m:ss} left in the prompt. Ending now cuts the “what did we do” time short." It goes when time runs out. "Go on the record" is then enabled and primary, and the caption under it stays.
- [x] **Demo.** Fast-forward ends 04 as soon as the prompt is out and every cast member has written all their notes, rather than waiting for the clock. A `test_demo.py` test shows the press day reaches 05 with writing time left.
- [x] **The gap list.** Lines 69 and 71 are ticked `[x]` in `docs/design/design-reference/gap-list.md`.
- [ ] **Both themes and 360 px.** The list wraps, buttons stay 44 px.
- [x] **`make check` passes, within the complexity budget.**

## Edge cases

- **Owner not marked.** The list has no owner row. Advance stays disabled with "Mark the owner first", and the Hold doesn't show.
- **Ending at the prompt moment.** At `seconds_left == prompt_at_seconds_left` Advance is allowed. The Hold reads the whole prompt length.
- **A stale tab.** The route re-checks under its lock. A tab that still shows the Hold after time ran out moves on as it would at the natural end.
- **A late joiner let in during 04.** They join the list at the next poll, before the owner.
- **A note half-typed on a phone when writing ends.** It's lost, as at the natural end. The Hold is the warning.
- **Looking back at 04.** No list, no Hold, no Advance, as today.

## Out of scope

- **Est. turns / Est. time on the record (line 68):** P3 rows stay on the gap list.
- **Ending before the prompt:** the design doesn't show it. It would skip the prompt for everyone.
- **Pause, +1 min, Prompt sent and ← Back:** not in an open P2 row; the app has no such controls.
- **Moving "Replies stay locked…" into the Next block:** it already shows in 04. Only its place differs.

## Test plan

- **Backend (pytest):** `advance_refusals` in 04 one second before the prompt (refused), at it and after (allowed), and with no owner (refused). The route moves on early and starts the round. `next_order` matches the round's `turn_order` after Advance, has the owner last, has no owner row when none is marked, skips removed and not-yet-let-in contributors, and is `null` outside 04 and once printed. A note added after an early Advance gets `409`. A test makes the note write land between the check and the advance, and fails without the lock.
- **Frontend (Vitest), in the 04 folder:** the kicker and the numbered list with the owner's note; no owner row without an owner; the Hold's text from `seconds_left`, present only while `advance.allowed` with time left; absent before the prompt and at 0:00; Advance enabled from `state.advance`.
- **Outside `make check`:** `make demo` at 360 and 1440 px in both themes, ending writing early.

## Deviations

- **The rule:** `prompt_at_seconds_left` is the function `_prompt_at_seconds_left()`, and it lived in `views/projections.py`, which imports `advance.py`. It moved, unchanged, to `views/common.py` in its own commit, so `advance_refusals` can read it without an import cycle.
- **One order rule:** `_start_round` added the owner even when none was marked. The new `_turn_order` adds the owner only once marked, so `next_order` has no empty owner row. At Advance nothing changes, because an unmarked owner is still refused.
- **The Next block:** what sits above the button is a new registry field, `AdvanceAbove`, which 04 sets. The kicker is the existing `advanceNextKicker`, now set for 04 as well.
- **Existing tests:** `test_advancing_from_04_waits_for_the_writing_time` and the shorter-writing-time test assumed Advance was refused until 0:00. They now check the prompt moment instead.
- **Both themes and 360 px:** left unticked because `make check` can't prove it. On a demo with a 60-second writing time, it was checked at 360 and 1440 px in light and dark. The list wraps with no horizontal scroll, and "Go on the record" is 56 px tall. "Go on the record" at 0:19 left moved the press day to 05, and the round started with Ana.
