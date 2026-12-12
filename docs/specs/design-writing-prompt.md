# Spec: off the record, the second prompt

Issue: none · Depends on: none · Builder: agent · Status: queued

**Summary.** Half-way through Off the record (04) the app already sends a second prompt, about what *we* did, but each surface only swaps in one line of text. The design treats the prompt as a stage of its own: the console shows the two parts of writing time on one bar, what the phones are showing, and how many notes each person wrote before and since the prompt; the shared screen gives the prompt its own column and a running count; the phone heads the screen with the prompt and splits the notes into "Since the prompt" and "Earlier". This pass builds those (gap-list lines 60–65, 67, 72–76, 78, 86–89). The console still sees counts only, never notes.

**Goal.** Once the prompt arrives, the facilitator, the room and each contributor can all see that writing has moved to the prompt, how long it lasts, and what has been written since.

**Assumptions.**
- Timing stays as it is: the prompt arrives at `WRITING_SECONDS // 2` left. Labels show the real lengths ("Open · 2:30", "Prompt · 2:30" by default), not the prototype's 3:00 and 2:00.
- The prompt reads "Name something *we* did, or didn't do, that caused this." on the console and phone, and "…that led here." with "Not the market. Not luck. Something we could change." under it on the shared screen, as each prototype screen has it. "we" is in italics.
- The design system wins over the screenshot: before-prompt pips are `dim`, since-prompt pips `ink`; no pip and no per-person mark is accent (accent is "never per person").
- The "Prompt live" chip uses the ink `role` chip level, not accent; the console's paper box drops its "Read the prompt aloud" Hold chip for the "On phones now" kicker.
- Phones say "Writing time is over" when time ends, so the caption quotes that instead of "pens down".

## Acceptance criteria

The number in brackets is the line in `gap-list.md`.

- [ ] **API, console.** Each entry of `contributors` gains `notes_since_prompt`: in live 04, how many of the person's current notes were created at or after the prompt moment (`writing_started_at + WRITING_SECONDS − prompt_at_seconds_left`), 0 before the prompt arrives; `null` in every other phase and once printed. The state gains `writing_seconds` (an integer, every phase and once printed); `design-headline-phase` adds the same key with the same meaning to console and screen, so whichever lands second reuses it.
- [ ] **API, screen.** The screen state gains `writing_seconds` and `prompt_at_seconds_left` (integers, every phase) and `notes_so_far`: the room's current note count in live 04, `null` otherwise. No names or note text are added.
- [ ] **API, phone.** Each of the contributor's own notes gains `since_prompt`, a boolean by the same moment. The prompt moment is worked out in one helper in `projections.py`, beside `_prompt_at_seconds_left`, from `writing_started_at` (notes' `created_at` already comes from `timezone.now()`).
- [ ] **Console 04, from the prompt on:** a "Prompt live" chip by the phase heading [60]; a paper box with the kicker "On phones now" and the prompt [62, 63].
- [ ] **Console 04, timeline:** under the timer, "left · <elapsed> of <total>"; a two-part bar labelled "Open · <m:ss>" and "Prompt · <m:ss>", filled in ink as time passes, with "0:00", "<m:ss> prompt sent ✓" (once sent) and "<total>" under it [61].
- [ ] **Console 04, notes panel:** headed "Contributors · notes so far" [65]; each person's count, one pip per note (before / since), and from the prompt on "+n since prompt", or "none since prompt" for 0; a legend "Before the prompt" / "Since “what did we do”" [64]. "Counts only…" stays.
- [ ] **Console 04, aside:** "The room · total" with the sum of notes and "notes written", and from the prompt on "<n> since the prompt" [67].
- [ ] **Console 04, advance:** the button reads "Go on the record" [73], with "Phones show “Writing time is over” at <total>. You still start the round." under it [72]. Its enabling rules don't change.
- [ ] **Screen 04, from the prompt on:** a second column with the kicker "New prompt", the prompt and its standfirst [74]. In 04 the timer has "Time left" and the same two-part bar, the finished part marked "✓" [75]; "<n> notes written so far" sits in the footer [76]; the masthead's line reads "Off the record · <decision name> fails" in place of the date [78].
- [ ] **Phone 04, from the prompt until time ends:** a kicker row "New prompt" and the prompt's length ("2 minutes" when whole, else m:ss) [87]; the prompt as the title, in place of the off-the-record instruction, as the prototype has it [86].
- [ ] **Phone 04, from the prompt on:** the notes under "Since the prompt" then "Earlier" (a group with no notes is not shown), each keeping its number in the whole list [88]; the add field labelled "What did we do, or not do?" [89]. "Still off the record…" and the off-the-record card stay.
- [ ] `make demo` (paced) shows the feature: each cast member's last note lands after the prompt (today the pacing spreads all notes over the first half, so it changes); the paced test in `test_demo.py` (`test_paced_the_cast_waits_between_actions_and_spreads_its_notes`) asserts a non-zero since-prompt count. Unpaced runs write every note at once and may show none.
- [ ] Lines 60–65, 67, 72–76, 78 and 86–89 are ticked `[x]` in `gap-list.md`.

## Edge cases

- **Exactly at the prompt moment:** a note created then counts as since the prompt, matching when the surfaces show the prompt (`seconds_left <= prompt_at_seconds_left`).
- **Edited note:** keeps its group; deleted note: leaves both counts.
- **Joined during the prompt:** all their notes are since the prompt.
- **Time over, still in 04:** the bar is full, "Prompt live" goes, the phone keeps its groups (add field disabled as now).
- **Looking back at 04:** unchanged (`console-look-back`): notes written, no timer, no pips.
- **No contributors / no notes:** totals read 0; no pips.
- **360 px, both themes:** the bar, pips and columns stack and wrap; buttons stay 44 px.
- **`design-notes-order`:** if it lands first, its add-field label holds before the prompt and this one's after; within each group notes keep its order.

## Out of scope

- **Est. turns / time on the record (line 68):** the app has no model for it; any formula would be invented. A product call.
- **End-early Hold (line 71):** the app refuses to advance while writing time is left ("Writing time isn't over"), so "Ending now cuts … short" would describe something that can't happen. Allowing it is a rule change.
- **Turn-order list in the aside (line 69):** would repeat the server's order rule on the client; goes with the On the record rail (line 91).
- **Pause, +1 min, Prompt sent, Back:** not in this slice, and the app has no such controls.
- **Per-person "Typing… / Idle" and initials:** would tell the console about activity, not in this slice.
- **Lines 79–84:** owned by `design-notes-order`.

## Test plan

- **Backend (`test_api.py`, `clock` fixture):** notes before, at and after the prompt moment give `notes_since_prompt` and `since_prompt`; `null`s outside 04 and once printed; screen `notes_so_far` counts every active seat's notes and carries no names; new keys present in every phase.
- **Frontend (Vitest):** `Console.test.tsx`, `SharedScreen.test.tsx`, `Phone.test.tsx`: each criterion's text, before and after the threshold (present and absent), "+n" vs "none since prompt", grouping order and numbers, the advance label and caption. The existing "Read the prompt aloud", "Notes written" and "One reason" tests change with the copy.
- **Outside `make check`:** `make demo` at 360 px and 1440 px in both themes: bar and pips legible, one accent action per screen.

## Deviations

- (none yet)
