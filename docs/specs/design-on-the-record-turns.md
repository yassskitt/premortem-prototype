# Spec: whose turn it is, on every surface

Issue: none · Depends on: none · Builder: agent · Status: built

**Summary.** In On the record (05) the app keeps the turn order, but every surface shows it as a plain bulleted list, and several labels differ from the prototype. This pass gives the round the prototype's turn furniture: a row of initials ("monograms") with done / now / next on the console and the owner's phone, a monogram on the speaker card everywhere, an "Up next" row on the shared screen, a turns-left count on waiting phones, and the prototype's labels for sharing, passing and the record. The round's rules don't change: every button calls an action that exists today. Eighteen of the slice's twenty-one lines of `gap-list.md` are built, and line 106 in part; three stay open below.

**Goal.** Anyone in the room can see at a glance who is speaking, who is next, and how far the pass has to go, on their own screen.

**Assumptions** (the person's calls, made here):
- The console's "Pass" shows only before the speaker has chosen, and calls the existing next-turn action, which already counts as their pass then. Once they have shared or passed on their phone, "Next speaker" moves on, as now. No rule changes.
- A monogram is the first letter of the name's first and last words, upper-cased; a one-word name gives one letter. Letters are taken by code point, so an accented or non-Latin initial stays whole.
- "Next" in the rail and "Up next" on the screen follow the fixed order. Someone with nothing left to share is still listed and is skipped when reached, as the round does today.
- On the phone's turn, no note is preselected: "Share this one" stays disabled until one is picked, since sharing can't be undone.

## Acceptance criteria

The number in brackets is the line in `gap-list.md`. Strings are word for word; N is a number from the round.

- [x] **Console [91]:** the turn order becomes a horizontal rail labelled "Turn order this pass": each person's monogram and name, with "done" for everyone earlier in this pass, "now" for the speaker (in the accent colour), "next" for the one right after, and "last" for the owner when none of those applies. With the round over, no one is marked now or next. Removed contributors are left out, as now.
- [x] **Console [93]:** before the speaker chooses, the speaker card shows a secondary "Pass" button, which calls the same action "Next speaker" calls today, and "Next speaker" (primary) is disabled. After the speaker has shared or passed, "Pass" is gone and "Next speaker" is enabled.
- [x] **Console [99]:** the record lists newest first under the kicker "On the record" with the legend "Newest first · “+n” = others had it too"; a piece that others also said shows "+n" (n = how many), with the existing list of their names and words under it.
- [x] **Console [100]:** in 05 only, the advance button reads "Put it together", under a kicker "Next · " + the next phase's code and name. Its enabling rule and hint ("The sharing round isn't over") are unchanged.
- [x] **TurnCard [101]:** shows the speaker's monogram in an outlined circle beside the name, on every surface that uses it, using the `radius-round` token.
- [x] **Shared screen [102]:** the TurnCard kicker reads "Now on the record". The console's and phones' kickers are set per surface below or kept.
- [x] **Shared screen [103]:** the vertical turn-order list is replaced by an "Up next" row: the names after the speaker in this pass, in order, with "owner, always last" after the owner's name. When the speaker is last in the pass, or the round is over, the row isn't shown.
- [x] **Shared screen [104]:** the pieces kicker reads "The pieces so far · N", N being the number of pieces.
- [x] **Shared screen [105]:** "Also said by N" becomes "+N", with the legend "+n = others had it too" beside the kicker. Pieces nobody else said show no mark.
- [x] **Shared screen [106, chip only]:** while the round is on, a status chip "No replies yet". Gone once everyone has passed.
- [x] **Phone, my turn [107, 108, 110, 111]:** the title is "Your turn." with the line "Share your most important piece that hasn't been said." under it; the notes are a radio group with legend "Your notes · pick one"; one primary "Share this one" shares the picked note; the secondary pass button reads "Pass this turn". One accent-filled button on the screen.
- [x] **Phone, waiting, not the owner [113, 115]:** "Now: name" and the plain list are replaced by a TurnCard: the speaker's monogram, kicker "On the record", "<name> is speaking", the existing "Listen. Replies open after the round." line, the piece once shared, and a count "N turns left" ("1 turn left"): turns still to go in this pass, the current one included, counted from the order.
- [x] **Phone, waiting [116]:** the already-said picker's kicker reads "Heard yours? Tap “Said”." and its button reads "Said" (accessible name unchanged: "Mark note N already said"). Picking which piece stays.
- [x] **Phone, the owner, not their turn [118, 119]:** "Now: name", the plain list and the "You go last" hint are replaced by the title "You go last.", the line "N turns until yours." ("1 turn until yours."), N being the places in the order from the speaker's, included, to the owner's, excluded, and the speaker's piece once shared, as now, and the rail as on the console, with the owner marked "you" instead of "last". The existing "Hear it, don't answer it." block stays. The count shows only while the round is on and the owner still has a note to share; otherwise only the title shows.
- [x] The phone's plain turn-order list is gone in every 05 state; the speaker after choosing ("You shared" / "You passed") and the round-over screen show no order.
- [x] Lines 91, 93, 99–105, 107, 108, 110, 111, 113, 115, 116, 118 and 119 are ticked `[x]` in `gap-list.md`. Lines 92, 106 and 121 stay open, each with a note of what's left.

## Edge cases

- **Someone removed during the round:** they leave the rail, the Up next row and the counts on the next poll; removing the speaker already moves the turn on.
- **Facilitator passes while the speaker taps Share:** the existing turn-number check refuses the later one ("The turn has moved on."); the console shows the error, as today.
- **Look-back at 05:** the rail and record show read-only, with no Pass, Next speaker or advance button.
- **Round over:** no TurnCard, no counts, no chip; "Everyone has passed" stays (the complete block is line 98, later).
- **Long names, 360 px, both themes:** rail items shrink and names truncate with the full name as the accessible name; monograms stay whole; buttons stay 44 px high.

## Out of scope

- **Line 92, "Record reason · next":** in the app the piece goes on the record when the speaker taps Share on their phone; the console only moves on. Saying the console records it would be untrue, and making it so would change who puts a piece on the record.
- **Line 106's footer** "If something sparks a thought, add it to the bottom of your notes.": notes can't be added after writing time; that goes with line 117.
- **Line 121** ("Up next" note marker, "shared · +n"): needs the phone's notes reworked into one "Your notes" list and a new also-said count in the phone's state; it goes with 109 and 117.
- **Lines 94, 96, 97, 98, 109, 112, 117, 122:** the later pass (round-status panels, cross-talk flag, round-complete block, note qualifiers, footer line, adding notes during the round, owner's note to self).
- **"Opens Suggested edits · AI on the shared screen."** under the console's advance: AI review is unbuilt (`slice-8-suggested-edits-ai`).
- **"Also said by N" on the 06b board:** not 05; stays.

## Test plan

- **Frontend (Vitest):** in `Round.test.tsx` (and `ui/TurnCard.test.tsx` for the monogram), one test per criterion, rendering 05 from the existing test state: rail states before, during and after a speaker; Pass present before choosing and absent after, both calling the next-turn endpoint; newest-first order and "+n"; the advance label; screen kicker, Up next (including speaker last and round over), count and "+N"; phone title, radio pick with Share disabled until picked, labels; turns-left and turns-until-yours counts, including the owner with nothing left. A unit test for the initials rule (one word, three words, accented initial). Existing tests that pin the old labels change with them.
- **Backend:** none; no API change.
- **Demo:** no change; the cast already shares, passes and marks already said in 05 through the same endpoints.
- **Outside `make check`:** a walk through `make demo` at 360 px and in both themes, checking the rail and Up next wrap or truncate cleanly and each screen has one accent-filled action.

## Deviations

- **The rail once the round is over:** the spec says no one is marked now or next then, but not who is done. With no speaker, "earlier in this pass" has no anchor, so everyone, the owner included, is marked "done": the whole pass has had its turn.
- **Look-back at 05 has no gate of its own for Pass and Next speaker.** They sit in the speaker card, which shows only while there is a speaker, and 05 can't be left while the round runs (Advance and the over-time Move on both wait for it), so a look-back at 05 always shows the round over. A separate check would guard a state nothing can produce.
- **The owner's phone once the round is over** shows the round-over screen ("Everyone has passed", no order), like every other phone, rather than "You go last.", following the edge case that the round over has no counts and no order.
- **Shared screen layout:** "Up next" sits under the speaker card, and the pieces so far move into the side column where the turn order was.
- **The console's legend** "Newest first · …" shows once there is a piece; with none, "Nothing shared yet." stands alone as before.
- **The 360 px, both-themes walk through `make demo`** wasn't run here: this cloud session has no host to run the demo on. The rail wraps and truncates names in CSS; tests pin one accent-filled button on the speaker's phone and the console. The walk is left for the person.
