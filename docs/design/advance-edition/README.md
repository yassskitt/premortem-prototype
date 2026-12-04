# The Advance Edition

The design system for **Pre-Mortem**, a tool for running Klein pre-mortems that measure whether people felt safe to disagree. The look is a newspaper printed before the failure: paper, ink and one accent, rules and columns instead of cards. It is editorial on purpose. It reads as neutral, shared truth-finding. A command-centre look read as surveillance and a forensic look read as blame, so both were dropped.

**The metaphor:** a dispatch from the future. The plan is dated the day it might fail; everyone in the room may hold a piece of why; nobody put the pieces together in time. The session ends with a corrected edition.

Light and dark themes share every token name and every layout.

## For Claude Code: how to use this system

1. Read this README first, then `tokens.json` for values and `components/index.d.ts` for component props. Each `components/<Name>/README.md` holds that component's rules.
2. **Use tokens, never raw values.** Every colour, space, radius and border in the app comes from `tokens.css` custom properties (`var(--accent)`, `var(--space-4)`, `var(--radius-pill)`). Theme by setting `data-theme="light"` or `"dark"` on `<html>`.
3. **Port the components; keep the class names.** `components/bundle.js` is a plain React 18 reference implementation (`window.AdvanceEdition`), and `components/bundle.css` holds its styles under the `ae-` prefix. In a React or React Native codebase, re-create each component as a typed module with the same props (`index.d.ts`) and the same visual rules. Don't load the bundle in production.
4. **Copy fixed sentences exactly** (see Voice and tone). Use the word list for every user-facing string.
5. Fonts are Google-hosted: Fraunces (opsz 9–144; 400, 600, 800, 900; italic 400) and Public Sans (400–700). Self-host them in production if your stack needs it.
6. Check every screen in both themes and at 360px wide before calling it done.

## Visual foundations

### Colour

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `bg` | #F4F1EA | #15130F | Page ground on every surface |
| `paper` | #FBF9F4 | #1E1B16 | Paper boxes: copy blocks, the off-the-record card, open check rows |
| `ink` | #16140F | #EDE8DD | Text, heavy rules, solid buttons |
| `ink2` | #3A362D | #CFC8B8 | Secondary text, standfirsts, Note chips |
| `dim` | #5E5A50 | #A39D90 | Labels, hints, captions, done and disabled states |
| `rule` | #CFC8B8 | #3A352C | Column rules, paper-box borders |
| `rule2` | #DED8CB | #2C2822 | Row rules, disabled button fill |
| `accent` | #8C1C13 | #E0705F | The next action, Needed and Hold, the failure headline, kickers |
| `onAccent` | #F4F1EA | #15130F | Text on accent |

Rules:

- **One accent thing per screen:** the next action is the only accent-filled control. Needed and Hold chips and the failure headline are the other accent uses. Never decoration, never per person.
- **Done and clear are ink and dim with a ✓**, not a second colour. No green, no amber, no status traffic lights.
- `ink`, `ink2` and `dim` all pass 4.5:1 on `bg` and `paper` in both themes. `rule` and `rule2` are never text.

### Type

Contrast, not variety. Two families, no monospace.

- **Fraunces** (display): headlines 900 at 56–112px with −0.03em tracking, only for the failure and correction headlines; screen titles 800 at 28–54px with one italic 400 "turn" at most; standfirsts and quotes 400; figures and timers 800.
- **Public Sans** (UI): body 16 to read, 15 for UI, 13 hints, 12 captions. Kickers 13px 700, uppercase, 0.14em tracking, in accent.
- Codes and counts use tabular figures.

### Shape and layout

- **Rules, not cards.** A 3px ink rule (`border-heavy`) over a masthead or a primary column; 1px ink under it; 1px `rule` between columns; 1px `rule2` between rows.
- **Paper boxes** (`paper` + 1px `rule`, square) only for things you take away or that stay private: copy blocks, the off-the-record card, a clipping, an open check row.
- **Square by default.** Pills (`radius-pill`) for buttons and chips only; circles (`radius-round`) for initials avatars.
- **Underline fields:** a 2px ink line, no box.
- **Touch:** 44px minimum (`touch-min`); the one primary action is 56–60px (`touch-primary`).
- **Motion:** transitions of 150ms on colour and border, off with reduced motion. No pulse, no glow, no HUD brackets, no dot grids.
- **AI content** is always dashed and labelled "Suggested edit · AI".

### Layout by surface

- **Shared screen** (projector, read-only): a masthead, one big headline, then Now / Off the record / Time columns. Readable from the back of the room.
- **Phone** (contributors, no account): the instruction is the headline; numbered notes; the off-the-record card in a paper box at the bottom. One primary action per screen.
- **Console** (facilitator laptop): the phase strip across the top; the phase's work on the left; room status and live checks on the right; read-aloud scripts in a paper box.
- **Owner pages** (laptop): the 11-step journey track across the top; one column of work ending in "Before we go to print" and its button.

## Voice and tone

Minimal, instructive and hedged. The screen says what to do in a few words, uses the metaphor only where it moves the story, and never promises an outcome.

1. **Instruct, briefly.** "Add what success looks like to continue." Not an explanation of why the room needs it.
2. **Metaphor only where it moves the story:** mastheads, headlines, the declaration, the correction. Forms, buttons and roles stay plain.
3. **Hedge; never promise.** "Dated the day it might fail." "Plan revised before launch." "The ending isn't written yet."
4. **Pieces, not blame.** "Each of you may hold a piece of why." Never "someone knew and didn't say".
5. **Say privacy the same way every time** (fixed sentence below).
6. **Keep roles, buttons and labels plain.** "Owner", never "plan owner". Buttons say the action: "Test the room", "Run session", "Save and continue".
7. **Never:** investigation, exposé, report, byline, "hate", blame words, press clichés ("Stop the press", "Extra!"). No exclamation marks, no emoji.

### Fixed sentences (copy exactly)

- Privacy: **"Unshared notes are deleted after the sharing round. Only the count is kept."**
- Under the failure headline: "It's April. It failed. Each of you may hold a piece of why."
- Off the record: "Alone, in silence, write every reason it failed."
- Totals: "Nobody sees your number. The room sees only the total."
- Copy blocks: "Nothing is sent. Copy it and paste it where your team talks."

### Word list

| Use | For | Not |
| --- | --- | --- |
| The Advance Edition | Masthead on every session surface | The April Edition |
| [name] fails | The failure headline, from the owner's short name | — |
| Edition date | The date the story is printed for (failure horizon) | Horizon |
| The story | The decision as contributors read it; page 2 kicker | Brief |
| Contributors · the room | The people who bring pieces; page 3 kicker | Crew, participants |
| Before we go to print | The checks that end each prep step | Gate |
| Needed · Hold · Note | Check levels | Block · Alert |
| Proofs | The facilitator's final check before the session | Pre-flight |
| Press day | The session; page 4 kicker | Session day |
| The headline | The failure declaration | Declare |
| Off the record | Silent private writing | Silent writing |
| On the record | The sharing round, by name, owner last | Round-robin |
| Putting it together | Grouping the shared reasons | Clustering |
| Suggested edit · AI | AI wording, until someone accepts it | AI reason, adopt |
| Choosing the lead | The vote; the top risk is the lead story (counts stay "votes") | Vote |
| The correction | Fixes, owners and signs to watch | Mitigate |
| Sign to watch | An early signal a risk is happening | Warning sign |
| Corrected edition | Session close: failure headline struck, revised one above | Close |
| The other ending | Optional "if it had gone well" phase | Success mode |
| Not ready to print | A top item still needs a fix, owner or sign | Close gate |
| Live checks | In-session checks L1–L4 | Guardrails |
| Said everything? | Private closing question | Pulse |
| Next editions | Follow-ups; page 5 kicker | Check-ins |
| Follow-up edition · go/no-go · edition day | The three follow-ups (+14 days; commitment −14 days; the edition date) | Horizon review |
| Owner | The decision owner | Plan owner |

## Components

| Component | What it is |
| --- | --- |
| Button | Pill buttons: one accent primary per screen, solid ink, outline, fix |
| Chip | Needed · Hold · Ack'd · Note · ✓ · Suggested edit · AI · role tags |
| Kicker | The uppercase accent label above a title |
| Title | Fraunces title with one italic turn, kicker and standfirst |
| Masthead | "The Advance Edition" between heavy and hairline rules |
| Headline | "[name] fails", and the corrected pair |
| Field | Underline input; display variant for the decision's name |
| CheckRow | One check: chip, title, hint, action, id |
| StepTrack | The 11-step journey or session track |
| CopyBlock | Paper box of text with a Copy button (nothing is emailed) |
| OffRecordCard | The private-notes card with the fixed privacy sentence |
| SuggestedEdit | Dashed AI suggestion, accepted by a named person |
| PersonRow | Initials, name, plain role, one tag |
| Stat | Room totals only; a dash under 4 answers |

**Session (press day)**

| Component | What it is |
| --- | --- |
| PhaseStrip | The press-day phases across the console and shared screen |
| PhaseTimer | Time left against the phase budget; over budget is a Note (L3) |
| ConfidenceRating | The private 0–100 rating on the phone, sealed once saved |
| TurnCard | Who is on the record now, and their piece, by name |
| Piece | One shared reason, quoted, with the contributor's name and +1s |
| GroupBoard | Putting it together: groups of pieces, plus "On their own" |
| VoteStepper | The phone's 3 private votes, at most 2 on one |
| VoteBars | Choosing the lead results; hidden until everyone has voted |

## Iconography and imagery

None. The system uses type, rules and a few glyphs set in text: → for the next action, ✓ for done, ✕ for deleted, · as a separator. No logo yet: the product name is set in Public Sans 600 ("Pre-Mortem") with the section in dim after a middle dot.
