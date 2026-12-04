# Feature 1 brief: the live session

Dec 3, 2026 · @Kitt

Feature 1 is press day: a facilitated pre-mortem that runs from join code to corrected edition on a laptop console, contributors' phones and one shared screen, with the tool holding the rules.

## Goal and scope

Ship a session a trained facilitator can run for 4–6 contributors in under 60 minutes, where the method's rules are enforced by the tool rather than remembered by the facilitator. It is the treatment the role-play pilot tests, so it is built first.

| Surface | Who | Device | Account |
| --- | --- | --- | --- |
| Console | Facilitator | Laptop | Yes |
| Phone | Contributors, including the owner | Their own phone | No: name + join code |
| Shared screen | Everyone in the room | Projector or TV | No: read-only link |

**In scope:** join, the story and private confidence; the headline; off the record; on the record; putting it together with the AI pass; choosing the lead; the correction; corrected edition with room totals.

**Out of scope:** owner prep and readiness checks, owner accounts, proofs, the owner's private debrief, next editions, study mode and the research export (Features 2 and 3).

**Stack:** Anthropic API for the AI pass; no email. Session state is live across all three surfaces.

## The session, phase by phase

Ten phases, each owned by the console; phones and the shared screen follow the facilitator's advance. Times are for a room of 6 in a 60-minute slot.

| # | Phase | Console (facilitator) | Phone (contributor) | Shared screen | Time |
| --- | --- | --- | --- | --- | --- |
| 02 | Before we start | Who's joined, confidence sealed count, admit or remove unlisted joiners, read-aloud script | Join by name; read the story; private confidence rating | Join code + QR, the story, “n of 6 here” | 3 min |
| 03 | The headline | Teleprompter script, read aloud | Headline, then standby | Front page: masthead, date, “\[name\] fails” | 1 min |
| 04 | Off the record | Timer, notes written per person (counts only), prompt cue | Timed private notes, one reason per note; mid-way prompt about what “we” did | Countdown, “Alone, in silence” | 5 min |
| 05 | On the record | Turn order, record each piece, live checks (owner replying, overrun) | My turn: pick one note to share; while waiting, mark “already said” | Current speaker and their piece; owner shown as last | 15 min |
| 06a | Suggested edits · AI | Review AI suggestions, drop near-duplicates | Accept or ignore suggested edits | “Suggested edit · AI” cards | 3 min |
| 06b | Putting it together | Group board: merge, keep separate, ask an author | Answer a clarifying question | Groups taking shape | 7 min |
| 07 | Choosing the lead | Votes in, reveal, tie-break | 3 hidden votes, max 2 on one | Results bars, the lead marked | 3 min |
| 08 | The correction | Per top item: fix, owner, sign to watch; “Not ready to print” until complete | Follow along | Working item | 15 min |
| 09 | The other ending (optional) | Runs only after the correction is locked | Write what made it work | Same date, “\[name\] works” | optional |
| 10 | Corrected edition | Close, totals only | Closing confidence, “Said everything?” | Failure headline struck, revised headline above it, owner's call, room totals | 5 min |

## Rules the tool enforces

Each rule closes one way a pre-mortem breaks by hand, so it is built into the flow rather than left to the facilitator.

| Rule | How the tool enforces it | Protects |
| --- | --- | --- |
| Headline locked, past tense | Built from the decision's name and edition date; not editable on press day | An honest frame |
| Off the record first | Sharing can't open until writing time ends | Independent judgment |
| Owner goes last | Turn order fixed with the owner at the end of every pass | No anchoring on the senior voice |
| Replies locked while others share | Owner's phone has no reply control during the round; facilitator gets a nudge if the owner speaks (L2) | A fair hearing |
| AI after the team | AI pass unlocks only after every contributor has been on the record; its wording stays a suggested edit until a named person accepts it | The team's own pieces first |
| Hidden votes | Tallies hidden from everyone, the facilitator included, until all have voted | No voting with the crowd |
| No top item without an owner | “Not ready to print” (L4) until each top item has a fix, an owner and a sign to watch | Follow-through |
| Private values stay private | Confidence and “Said everything?” shown only as room totals, with 4 or more people; unshared notes deleted after the sharing round, count kept | Safety to answer honestly |

**Live checks:** L1 Hold, late join (let them in, marked as missing the first confidence answer); L2 Note, owner replying; L3 Note, phase over its time budget; L4 Needed, not ready to print.

**Acceptance criteria**

- [ ] A facilitator runs a 6-person session end to end in under 60 minutes with no manual workarounds.
- [ ] All three surfaces stay in sync within 1 second of a facilitator advance.
- [ ] A contributor who drops and rejoins returns to the same phase with their notes intact.
- [ ] Every rule in the table holds without the facilitator remembering it.
- [ ] No screen ever shows an individual's confidence, “Said everything?” answer or unshared note.
- [ ] Unshared note text is gone after the sharing round; only the count remains.
- [ ] Phones work at 360 px wide; every touch target is at least 44 px.

## Front-end design: The Advance Edition

The look is a newspaper printed before the failure: paper, ink and one accent, rules and columns instead of cards. It replaced a command-center direction because editorial reads as neutral, shared truth-finding, where a HUD read as surveillance and forensics read as blame.

**Color.** One set of token names, two themes, the same layouts. Accent is only for the next action, Needed and Hold, and the failure headline; never decoration, never per person.

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| bg | #F4F1EA | #15130F | Page |
| paper | #FBF9F4 | #1E1B16 | Boxes: copy blocks, the off-the-record card, clippings |
| ink | #16140F | #EDE8DD | Text, heavy rules |
| ink2 | #3A362D | #CFC8B8 | Secondary text |
| dim | #5E5A50 | #A39D90 | Labels, hints |
| rule | #CFC8B8 | #3A352C | Column rules |
| rule2 | #DED8CB | #2C2822 | Row rules, disabled |
| accent | #8C1C13 | #E0705F | Next action, Needed, Hold, failure headline |
| onAccent | #F4F1EA | #15130F | Text on accent |

**Type.** Contrast, not variety; no monospace.

- Fraunces 800–900 for headlines (56–112 px, tracking −0.03em), only the failure and correction headlines.
- Fraunces 800 for screen titles, with one italic 400 “turn” at most per title.
- Fraunces 400 for standfirsts and quotes; Fraunces 800 for figures and timers.
- Public Sans for UI: body 16 to read, 15 for UI, 13 hints, 12 captions; kickers 12–13 uppercase, 0.14em tracking, in accent.

**Components.**

- Rules, not cards: a 3px ink rule over a masthead or primary column, 1px rules between columns, rule2 between rows.
- Pill buttons: one accent-filled next action per screen (56–60 px); ink-filled for in-place actions; ink outline for secondary; disabled = rule2 fill, dim text.
- Underline fields; paper boxes only for things you take away or that stay private.
- Check chips: Needed (accent fill), Hold (accent outline), Note (ink2 outline), ✓ (dim), Ack'd (dashed).
- AI content: a dashed border with a “Suggested edit · AI” chip.
- Motion: transitions of 150 ms, off with reduced motion. No pulse, no glow, no HUD brackets, no green or amber.

**Layout by surface.**

- **Shared screen:** a masthead (“The Advance Edition”, the edition date), one big headline, then Now / Off the record / Time columns. Readable from the back of the room.
- **Phone:** the instruction is the headline; numbered notes; the off-the-record card sits at the bottom in a paper box. One primary action per screen.
- **Console:** a two-column page: the phase's work on the left, room status and live checks on the right; the 11-step track and phase strip across the top; a read-aloud script in a paper box where the facilitator speaks.

## Voice and tone

Minimal, instructive and hedged: the screen says what to do in a few words, uses the newspaper metaphor only where it moves the story, and never promises an outcome. The metaphor is “a dispatch from the future”: everyone may hold a piece of why, and nobody put the pieces together in time.

**Principles**

1. **Instruct, briefly.** “Alone, in silence, write every reason it failed.” Not an explanation of why.
2. **Metaphor only where it moves the story.** Mastheads, headlines, the declaration, the correction. Forms, buttons and roles stay plain.
3. **Hedge; never promise.** “Dated the day it might fail.” “Plan revised before launch.” “The ending isn't written yet.”
4. **Pieces, not blame.** “Each of you may hold a piece of why.” Never “someone knew and didn't say”.
5. **Say privacy the same way every time.** One fixed sentence, below.
6. **Never:** investigation, exposé, report, byline, “hate”, blame words, press clichés (“Stop the press”, “Extra!”).

**Word list for Feature 1**

| Use | For | Instead of |
| --- | --- | --- |
| The Advance Edition | Masthead on every session surface | The April Edition |
| Press day | The session | Session day, the run |
| The story | The decision brief contributors read | Brief, mission brief |
| The headline · \[name\] fails | The failure declaration | Declare, declaration |
| Off the record | Silent private writing | Silent writing |
| On the record | The sharing round, by name, owner last | Round-robin |
| Putting it together | Grouping shared reasons | Clustering |
| Suggested edit · AI | AI wording, until someone accepts it | AI reason, adopt |
| Choosing the lead | The vote; the top risk is the lead story (counts stay “votes”) | Vote, voting |
| The correction | Fixes, owners and signs to watch | Mitigate, mitigation |
| Sign to watch | An early signal a risk is happening | Warning sign |
| Corrected edition | Session close: failure headline struck, revised one above it | Close, debrief |
| The other ending | Optional “if it had gone well” phase | Success mode |
| Contributors · the room | The people who bring pieces | Crew, participants |
| Owner | The decision owner | Plan owner |
| Needed · Hold · Note | Check levels | Block · Hold · Alert |
| Live checks | In-session checks L1–L4 | Guardrails |
| Said everything? | Private closing question | Pulse |

**Fixed sentences**

- Headline line: “It's April. It failed. Each of you may hold a piece of why.”
- Off the record: “Alone, in silence, write every reason it failed.”
- Privacy, verbatim everywhere: “Unshared notes are deleted after the sharing round. Only the count is kept.”
- Totals: “Nobody sees your number. The room sees only the total.”

## Open questions

- [ ] Does the first build include the AI pass (06a), or ship it after the core loop works?
- [ ] Does The other ending (09) ship in Feature 1 or wait?
- [ ] Dark theme at launch, or light only for the first build?
- [ ] How is the owner identified without an owner account: picked by the facilitator at join, or a separate owner code?
- [ ] Phase timings: fixed per room size, or set by the facilitator before the session?
