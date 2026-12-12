# Spec: say the rules where they apply

Issue: none · Depends on: none · Builder: agent · Status: built

**Summary.** The design review (`docs/design/design-reference/gap-list.md`) found about 190 differences between the prototype and the app. This first pass takes one theme from it: the app already keeps its privacy and turn-taking rules (sealed confidence, notes only the writer sees, owner last, no replies during the round, hidden votes), but it never says them on the screen where they apply. Twenty lines of the list (19 P2, one P3) add the sentence that says the rule, on the console, the shared screen or the phone. Nothing about what people can do changes: this is text only.

**Goal.** At each phase, everyone in the room can read on their own screen what is private, what is locked, and what comes next, in the prototype's words.

## Acceptance criteria

Each sentence appears word for word, on the surface and in the phase named, and in no other phase. The prototype's sample names are made general: "Kitt" becomes "The facilitator", "all six" becomes "everyone". The number in brackets is the line in `gap-list.md` that holds the row.

- [x] **02 · console:** "Values are sealed." and "You see who has rated, never what. The room sees only the total shift, at close." [row 17]
- [x] **02 · shared screen:** "Then rate your confidence privately. Only the room total is ever shown." [26]
- [x] **03 · shared screen:** "Unshared notes are deleted after the sharing round. Only the count is kept." [47]
- [x] **04 · console:** "Counts only. You never see a note until it goes on the record." and "Replies stay locked until everyone passes in a row." [66, 70]
- [x] **04 · shared screen:** "Alone, in silence. Only you can see your notes." [77]
- [x] **04 and 05 · phone:** the off-the-record card adds "Only you can see these." and "On your turn, choose what goes on the record." above the fixed deletion sentence, which stays word for word. The card already shows in both phases, and both lines hold in both. [85]
- [x] **04 · phone, after the writing prompt arrives:** "Still off the record. Only you can see these." under the add-note button. [90]
- [x] **05 · console:** "No replies or rebuttals until the round ends, including from the owner." [95]
- [x] **05 · phone, round still on, not your turn, not the owner:** "Listen. Replies open after the round." [114]
- [x] **05 · phone, round still on, the owner:** "Hear it, don't answer it." and "Replies open after the round. Your pieces count the same." [120]
- [x] **06b · console:** "Questions clarify. They don't debate whether a reason counts." [133]
- [x] **06b · shared screen:** "The facilitator may ask an author to clarify. Questions only, no debate. Choosing the lead is next." [140]
- [x] **06b · phone, no question waiting:** "Merged reasons keep your name and their +1s. Choosing the lead is next." [145]
- [x] **07 · console, before reveal:** "Tallies stay hidden from everyone, you included, until everyone has voted." [148]
- [x] **07 · phone, before reveal:** "Your votes are private. Totals show once everyone's in." [157]
- [x] **08 · console, by each item's owner field:** "One person, not a team." [162]
- [x] **08 · phone:** "Read-only. Ideas? Say them out loud; the facilitator captures them." [169]
- [x] **10 · phone, the owner's call form:** "On the record: shown on the shared screen." [172]
- [x] **10 · phone, after-confidence question:** "Your earlier answer isn't shown, so it can't anchor you." [187]
- [x] Each row above is ticked `[x]` in `gap-list.md`, except lines 140 and 172, which stay open with a note of the part left (the chip; the export).
- [ ] Rule and privacy lines use the existing `hint` text style and tokens; none is accent-coloured, so each screen keeps one accent action.

## Edge cases

- **Looking back** (`console-look-back`): a finished phase shown read-only keeps its rule line where the condition can still hold. The 07 line can't (a finished vote is always revealed), and in 08 look-back shows no owner field, so neither shows there.
- **Owner on the phone in 05:** sees the owner block, not the "Listen." line.
- **Round over in 05** ("Everyone has passed"): the two "Replies open after the round" lines are gone.
- **No owner's call pending** (call made, or not the owner): no on-the-record line.
- **360 px wide, both themes:** lines wrap; no truncation.

## Out of scope

- **AI review (06a, P1, lines 123–125):** already specified in `slice-8-suggested-edits-ai`.
- **The other ending (09, lines 190–192):** already in `slice-9-the-other-ending`.
- **"and in the export" in line 172:** the app has no CSV export yet (line 174), so the sentence would be false.
- **The "Questions open" chip (line 140):** a state, not a sentence; it goes with the later shared-screen Cluster pass.
- **The close console's totals sentence (line 178):** "Totals stay sealed until everyone is in" isn't true: the edition prints with whoever has answered, if at least four have. Changing that rule is a product decision, not copy.
- **The phone's sealed-confidence line (line 39), and every other wrong-copy, layout and new-element row:** later passes, each grouped by screen.
- **Pre-session and owner pages (lines 193–195):** new pages, not copy.

## Test plan

- **Frontend (Vitest):** one test per criterion line, in the existing surface test files (`Console.test.tsx`, `SharedScreen.test.tsx`, `Phone.test.tsx`, `Round.test.tsx`, `Board.test.tsx`, `Vote.test.tsx`, `Correction.test.tsx`, `ui/OffRecordCard.test.tsx`), rendering the phase from the existing test state and asserting the exact text. Tests that pin the card's whole text (`ui/OffRecordCard.test.tsx`) change with it. For the conditional ones (owner vs. contributor in 05, before vs. after reveal in 07, call pending in 10) assert both the presence and the absence.
- **Backend:** none; no API change.
- **Outside `make check`:** a walk through `make demo` at 360 px and in both themes, checking wrapping and that the line sits under the element the prototype puts it under.

Engineering choices: each sentence is an exported constant next to the component that renders it, as `PRIVACY` is in `Correction.tsx`. Tests assert the literal text, as the current tests do, so a changed constant fails a test.

## Deviations

- **One accent per screen (last criterion):** not proven by a test of its own. Every new line is a `hint` or `label` paragraph with no accent colour, and the existing tests that count accent-filled buttons in 02 and 06b still pass. The 360 px and both-theme walk through `make demo` hasn't been done yet; it needs the host.
- **02 console:** the two lines sit in the main column under the story, not beside the arrivals count in the sidebar, so looking back at 02 still shows them. The sidebar is live-only.
- **05 phone, the owner:** the owner's block shows while someone else is speaking. On the owner's own turn the phone shows the note picker instead, as it does for everyone.
- **06b with nothing shared:** neither the console's nor the screen's questions line shows. With no pieces there is nobody to ask.
- **04 phone:** "Still off the record. Only you can see these." stays after writing time ends, because the prompt has still arrived.
- **Branch:** built on `claude/magical-keller-rdi73i`, the branch this cloud session may push to, not a branch named after the slug.
