# Spec: the headline phase, as designed

Issue: none · Depends on: none · Builder: agent · Status: built

**Summary.** Phase 03 is where the facilitator reads the headline and the room learns what comes next. Today each surface shows little more than the headline: the console a two-line script, the shared screen the headline and one privacy sentence, the phone the headline and "Listen to the facilitator". The prototype gives each surface its full 03 screen: a teleprompter script with pauses, a cue and say/avoid columns, and a short sequence ending in "Go off the record" on the console; a now/then layout with the writing time on the shared screen; a standby card and guidance on what makes a useful piece on the phone. This pass builds those, from rows 41–55 of `docs/design/design-reference/gap-list.md` (line 47 is already done).

**Goal.** In 03 the facilitator can read the headline from a script that says how to hold the frame, and everyone in the room can see what happens next and how long they will have.

## Assumptions

- The reveal is entering 03. Every phone and the shared screen already switch to the headline together when the console advances from 02, and the Lobby row for 02's "Show the headline" action (gap-list line 15) names that step. So 03 has no separate reveal state on the server, and "Reveal the headline first." is never shown.
- "Read it aloud" is a reminder, not a gate, as in the prototype: the console keeps it in component state, so a reload sets it back to not read.
- The writing time shown in 03 comes from the server's `WRITING_SECONDS` setting, not a fixed "5:00", so staging's shorter time reads correctly.
- Sample words are made general: "Kitt" becomes "the facilitator"; the phone dateline's section word ("Pricing") is dropped, since a press day has no such field; the first useful-piece example ("Support had no billing macros" beats "communication.") is dropped as pricing-specific. The reveal step's done caption ("Showing on 6 phones + shared screen") becomes its standing caption: the app doesn't know how many phones are open, and `here` counts people, not screens.

## Acceptance criteria

Strings are word for word. `<date>` is the edition date as `formatEditionDate` gives it ("Thursday, April 1, 2027"); `<day>` is the same without the weekday ("April 1, 2027"); `<m:ss>` is `formatCountdown(writing_seconds)`.

- [x] **API.** The console's and the shared screen's state carry `writing_seconds`, the configured writing time in whole seconds, in every phase and after printing (`shape-is-stable`). The phone's state doesn't change. `design-writing-prompt` adds the same key with the same meaning; whichever is built second reuses it.
- [x] **Console, read-aloud paper (03, live and looking back), in order:** a row "The Advance Edition" · `<date>`; "It's `<day>`." [line 42]; a "‖ Pause" marker; the headline; "Each of you may hold a piece of why."; a "‖ Pause · let it land" marker; "Alone, in silence, write every reason it failed." [line 44]. The current "It's `<Month>`. It failed. …" line leaves the console's paper.
- [x] **Console, cue (03):** under the paper, a "Cue" chip and "State it as fact, not a question. No “what if” or “imagine”. The room's job is to put the pieces together." [line 43]
- [x] **Console, hold the frame (03):** a "Hold the frame" heading with "Softening the frame is the first mistake Klein names", then two columns: "Say" with “It failed.”, “Why did it fail?”, “What did *we* do, or not do?” and "Avoid" with “What could go wrong?”, “If it were to fail…”, “Any risks we should think about?”, each Avoid line struck through (`<del>`). Columns stack at 360 px. [line 41]
- [x] **Console, sequence (03, live only):** in place of "Advance to 04 Off the record", a "Sequence" list: 1 "Reveal on every screen", shown done, with "Phones and the shared screen switch together"; 2 "Read it aloud" with "Slowly. Pause where marked." and a secondary "Done" button, after which it shows done with "Read"; 3 "Start the `<m:ss>` clock" with "Phones open private notes". Then the one accent action, "Go off the record", which advances to 04 as Advance does now. Under it, "You can start now, but read it aloud first." until Done, then "Ready. The clock starts on every phone at once." [line 45]
- [x] **Shared screen, masthead (03):** the dateline reads "Press day · Printed in advance for `<date>`". [line 50]
- [x] **Shared screen, headline line (03):** under the headline, `headlineLine(edition_date)` followed by "Put them together today." in the accent colour. [line 49]
- [x] **Shared screen, now/then (03):** a "Now · off the record" kicker over "Alone, in silence, write every reason it failed." in the large type; a "Then · on the record" kicker over "Notes stay on your phone. On your turn, you choose what to share. Unshared notes are deleted after the sharing round. Only the count is kept." (the last two sentences are `NOTES_DELETED`, unchanged). [line 46]
- [x] **Shared screen, time (03):** a "Time" column with `<m:ss>` from `writing_seconds`, not counting down, and "Writing opens on your phone". [line 48]
- [x] **Phone (03), in order:** a dateline `<date>` under the masthead (the phone's masthead is drawn outside the joined state and has no date today; other phases keep theirs as they are); a "03 · The headline" kicker (the phase's code and name) [line 55]; the headline; `headlineLine(edition_date)` under it [line 54]; a paper card "Standby · off the record next" with "Your notes open when the facilitator starts the clock. Only you can see them." [line 51]; "Useful pieces are" over a numbered list: 1 "Specific.", 2 "About what we did." "Or didn't do. Not just bad luck.", 3 "Candid." "Including decisions and how we made them." [line 52]. "Listen to the facilitator" is gone [line 53]; "Joined as `<name>`" and the footer stay.
- [x] Only 03 changes: no other phase's screen gains or loses a line.
- [ ] Each surface keeps one accent-filled action (the console's "Go off the record"; none on the screen or phone), uses existing tokens and components, and wraps without truncation at 360 px in both themes.
- [x] Lines 41–46 and 48–55 are ticked `[x]` in `gap-list.md`; line 45 notes that "Reveal the headline first." isn't built (see Out of scope).

## Edge cases

- **Looking back at 03:** paper, cue and hold the frame show; the sequence and its hints don't, as Advance doesn't now.
- **Read, then reload:** the sequence shows step 2 not done again; "Go off the record" still works.
- **Two consoles advance at once:** unchanged; the second gets the existing `409` "the press day has already moved on".
- **No owner marked:** "Go off the record" is allowed, as Advance from 03 is today; the owner check stays in 04.
- **Edition date on the 1st of a month, browser west of UTC:** `<day>`, `<date>` and the month in the headline line show the edition's own day.
- **Late joiner in 03:** `design-late-join-catch-up`'s catch-up screen comes first; "I'm caught up" shows this one.
- **Writing time not a whole minute** (e.g. 90 s on staging): reads "1:30" on console and screen.

## Out of scope

- **A reveal step inside 03 and "Reveal the headline first." (part of line 45):** entering 03 already reveals the headline on every surface; a second server state would hold phones on a blank screen for no rule the app keeps. 02's "Show the headline" (line 15, built by `design-before-we-start`) is that reveal.
- **"Locked wording" chip, "03 · The headline · read aloud" kicker, the room panel and the Next · 04 box:** not rows in this slice; the console layout pass.
- **Keyboard shortcuts ("R reveal · ⌘ Enter go off the record"):** not a gap-list row.
- **Late-join catch-up (lines 56–59):** its own slice.

## Test plan

- **Backend (pytest):** `writing_seconds` on console and screen state in 02, 03, 04 and after printing, following `WRITING_SECONDS` set through pytest-django's `settings` fixture, as the existing writing-time tests do; absent from the phone state.
- **Frontend (Vitest):** in `Console.test.tsx`, the paper's lines in order, the cue, both columns with Avoid struck, the sequence's hints before and after Done, "Go off the record" posting advance from 03, and no sequence when looking back; in `SharedScreen.test.tsx`, the dateline, headline line with the accent sentence, now/then text, and the time from `writing_seconds` (e.g. 90 → "1:30"); in `Phone.test.tsx`, kicker, dateline, headline line, standby card, the list, and no "Listen to the facilitator". A test that 02 and 04 don't show the 03 strings. `api.ts` types and `testApi.ts` fixtures gain `writing_seconds`; the existing 03 read-aloud test changes with the paper.
- **Demo:** no change; the cast already passes through 03 and nothing it does there changes.
- **Outside `make check`:** a walk through `make demo` at 360 px and 1440 px in both themes, comparing each 03 surface with its `--light.png`.

## Deviations

- **One accent action, wrapping at 360 px in both themes** stays unticked: no test in `make check` renders layout or themes. What proves it is the walk through `make demo` at 360 px and 1440 px in both themes from the test plan. The build session walked the console, the shared screen and a phone in 03 that way, in headless Chromium: no page scrolls sideways, and nothing is cut off. A person comparing each surface with its `--light.png` is still to do. The accent half is tested: the console's 03 has exactly one primary button, and the screen's and phone's 03 have none.
- The step marked done shows a ✓ chip; step 2's reads "✓ Read" once Done is pressed.
- "Alone, in silence, write every reason it failed." moved into `headline.ts` as `OFF_THE_RECORD`, shared by the console's script, the screen's now/then and the phone's 04 title, which already used it.
