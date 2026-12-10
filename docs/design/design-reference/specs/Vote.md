# Vote

**Canvas title:** F8 · Choosing the lead → results + tie-break  
**Page:** 4 · Press day  
**Surface:** Facilitator console (laptop)  
**Design size:** 1440×1240 (fluid page) · interactive  
**Screenshots:** `screens/Vote--light.png`, `screens/Vote--dark.png`

**Prototype source:** `source/Vote.dc.html` (the exact markup, inline styles and sample data)

## Design system components (detected — confirm against the screenshot)

- CheckRow / Chip (Needed·Hold·Note)
- PersonRow
- PhaseStrip
- PhaseTimer
- GroupBoard
- VoteBars
- VoteStepper
- Button (primary →)

## Fixed sentences that must appear word for word

- none

## States

Prototype state: `{ voted: 4, revealed: false, tie: null, revoteDone: false }`

- Conditional block: `blocked`
- Conditional block: `canReveal`
- Conditional block: `hidden`
- Conditional block: `ready`
- Conditional block: `revealed`
- Conditional block: `revoteDone`
- Conditional block: `revoteRunning`
- Conditional block: `showTie`
- Conditional block: `waiting`

## Controls

- Button: “Quick revote 1 vote each, between the two · ~30 sec”
- Button: “Simulate result”
- Button: “Simulate Priya + Jo voting”
- Button: “Reveal results”
- Button: “Start the correction”
- Button: “Reset demo”
- Links to: `Mitigate.dc.html`

## Copy (every user-facing string, in source order; … marks a value filled from data)

- Pre-Mortem
- · Press day · console
- PM-4F2K ·
- ● Live
- · 26 min left of 60
- Kitt
- Facilitator · not a contributor
- 07 · Choosing the lead
- 3 votes each · max 2 per item · 6 items
- hidden
- Tallies stay hidden from everyone, you included, until all six have voted.
- Hold
- Tie at third place
- “Sales and pricing out of sync” and “Metering we couldn't trust” both have 3 votes. You decide.
- Carry both
- Correct 4 items · adds ~6 min · …
- Quick revote
- 1 vote each, between the two · ~30 sec
- Revote on phones · hidden until all 6 vote
- ✓ Revote: Sales and pricing out of sync 4 – 2. Metering moves to the watch list.
- Votes in
- of 6 locked in
- Reveal results
- Inside the top three
- 7 from people
- 2 accepted edits
- The lead includes the owner's own reasons and one accepted suggestion about who could stop the launch.
- Next · 08 The correction
- Start the correction
- ● Synced · 6 phones · 1 shared screen · 1 remote
- R reveal (when all in) · ⌘ Enter start the correction
- Session phases
- Tie-break
- Voting status
- The story
- Off the record
- On the record
- Putting it together
- The lead
- The correction
- Corrected edition
- The results.
- Voting. Results hidden.
- est. 61–64 of 60 min
- Waiting for all votes, then reveal.
- Settle the tie at third place first.

## Prototype-only (navigation and demo controls: do not build)

- Simulate result
- Simulate Priya + Jo voting
- Reset demo
