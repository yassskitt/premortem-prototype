# Cluster

**Canvas title:** F7 · Putting it together  
**Page:** 4 · Press day  
**Surface:** Facilitator console (laptop)  
**Design size:** 1440×1500 (fluid page) · interactive  
**Screenshots:** `screens/Cluster--light.png`, `screens/Cluster--dark.png`

**Prototype source:** `source/Cluster.dc.html` (the exact markup, inline styles and sample data)

## Design system components (detected — confirm against the screenshot)

- CheckRow / Chip (Needed·Hold·Note)
- Field
- SuggestedEdit
- PersonRow
- PhaseStrip
- PhaseTimer
- GroupBoard
- VoteStepper
- Button (primary →)

## Fixed sentences that must appear word for word

- none

## States

Prototype state: `{ decision: { C1: 'accepted', C3: 'accepted' }, names: {}, selecting: false, selected: {}, draftName: '', custom: [] }`

- Conditional block: `g.decided`
- Conditional block: `g.pending`
- Conditional block: `hasLoose`
- Conditional block: `hasPending`
- Conditional block: `it.selecting`
- Conditional block: `ready`
- Conditional block: `selecting`

## Controls

- Button: “Create group”
- Button: “Accept group”
- Button: “Keep separate”
- Button: “+ Ask an author”
- Button: “Start choosing the lead”
- Links to: `Vote.dc.html`

## Copy (every user-facing string, in source order; … marks a value filled from data)

- Pre-Mortem
- · Press day · console
- PM-4F2K ·
- ● Live
- · 32 min left of 60
- Kitt
- Facilitator · not a contributor
- 06b · Putting it together
- Group the pieces.
- Accept suggested groups, or build your own. Counts carry over.
- New group · … selected
- Name for the new group
- Create group
- Tick reasons below. They move in with their authors and +1s. Pick at least 2.
- … reasons · +…
- Group name
- Accept group
- Keep separate
- On their own · … · each goes into choosing the lead alone
- Review
- of … suggested groups reviewed
- Your own groups
- Items going into choosing the lead
- Clarifying questions
- Open
- To Jo · on R04
- “Which two teams had different definitions?”
- Waiting for Jo…
- To Ade · on R10
- “Told late by whom?”
- ✓ “Product marketing, in the launch email.”
- + Ask an author
- Questions clarify. They don't debate whether a reason counts.
- Next · 07 Choosing the lead
- Hold
- Start choosing the lead
- 3 votes each · max 2 on one group · results hidden until everyone votes
- ● Synced · 6 phones · 1 shared screen · 1 remote
- N new group · A accept · S keep separate · ⌘ Enter start choosing the lead
- Session phases
- New group
- Name it, e.g. “No one owned the launch”
- Status
- By facilitator
- ✓ Your group · counts kept
- Kept separate
- Suggested edit · AI
- ✓ Grouped · counts kept
- Kept as 
-  separate items

## Prototype-only (navigation and demo controls: do not build)

- none
