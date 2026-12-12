# 01-O-how--steps

**Canvas title:** 01c · How it works · step by step (6 chapters, interactive)  
**Page:** 1 · Pitch  
**Surface:** Owner (laptop)  
**Design size:** 1440×1100 (fluid page) · interactive  
**Screenshots:** `screens/01-O-how--steps--light.png`, `screens/01-O-how--steps--dark.png`

**Prototype source:** `source/01-O-how--steps.dc.html` (the exact markup, inline styles and sample data)

## Design system components (detected — confirm against the screenshot)

- Masthead
- Headline
- StepTrack
- OffRecordCard
- Stat (totals only)
- PhaseStrip
- GroupBoard
- Button (primary →)

## Fixed sentences that must appear word for word

- privacy sentence: “Unshared notes are deleted after the sharing round. Only the count is kept.”
- headline line: “Each of you may hold a piece of why.”

## States

Prototype state: `{ step: 0, flip: 0, frame: 'fail', open: {}, last: -1, phase: 0, pflip: 0, share: { a: true }, ready: {} }`

- Conditional block: `frameFail`
- Conditional block: `frameSoft`
- Conditional block: `is1`
- Conditional block: `is2`
- Conditional block: `is3`
- Conditional block: `is4`
- Conditional block: `is5`
- Conditional block: `is6`
- Conditional block: `noneShared`

## Controls

- Button: ““What could go wrong?””
- Button: ““It failed. Why?””
- Button: “← Phase”
- Button: “Phase →”
- Links to: `01-O-how--steps.dc.html`
- Links to: `01-O-how.dc.html`
- Links to: `01-O-pitch--short.dc.html`
- Links to: `02-O-decision.dc.html`
- Links to: `03-O-signin.dc.html`

## Copy (every user-facing string, in source order; … marks a value filled from data)

- Pre-Mortem
- · early alpha
- How it works
- Sign in
- Test your decision
- ← Front page
- … of 6
- 1 · The method
- Start from the headline.
- Then ask why.
- In a normal review, a doubt can sound like an attack. A pre-mortem says the plan already failed, so naming a cause is putting a piece in place.
- “What could go wrong?”
- “It failed. Why?”
- Try both. Based on Klein (2007).
- A normal review
- Any risks we should think about?
- Hypothetical, future tense. Doubts arrive one at a time and sound like objections. Most stay unsaid.
- The Advance Edition
- Thursday, April 1, 2027
- Usage-based pricing launch fails
- It's April. It failed. Each of you may hold a piece of why.
- Locked, past tense. Built from your plan's name and edition date.
- 2 · Why it breaks by hand
- Four ways the pieces
- stay apart.
- Tap each one to see what the tool does about it.
- The tool
- … of 4 opened
- 3 · Press day
- Under an hour.
- Everyone on their phones.
- A neutral facilitator keeps time on one shared screen. The tool holds the rules. Step through the session.
- The rule here
- ← Phase
- Phase →
- 4 · On and off the record
- What you share is named.
- What you don't is deleted.
- These are Priya's notes, written alone on her phone. Choose which she shares.
- Off the record · only Priya sees these
- On the record · the room sees
- Priya Raman
- Nothing shared yet.
- After the sharing round
- Unshared notes are deleted after the sharing round. Only the count is kept.
- The owner shares last. Confidence and “said everything?” only ever show as room totals, with 4 or more people.
- 5 · What you keep
- A correction,
- and a sign people could say it.
- Plan revised before launch
- From the example session · totals only
- Whether these numbers track what people felt is part of what the alpha is testing. Nothing is emailed; only you and your facilitator see your pre-mortems.
- 6 · Before we go to print
- Six things a pre-mortem needs.
- Is your decision ready?
- Tick what's already true. We check each one with you as you go.
- Start with the first three. About five minutes, no account until you save.
- Based on Klein (2007); Veinott, Klein & Wiggins (2010); Gandhi et al. (2021).
- Read it all on one page
- Site
- Chapters
- Try the frame
- Session phases
- Everything was shared. Nothing to delete.
-  unshared note is
-  unshared notes are
-  deleted. The room only learns that 
-  note stayed
-  notes stayed
-  off the record.
- Ready to print.
- Not sure yet? That’s what the test is for.
-  of 6 already true.
- Start over

## Prototype-only (navigation and demo controls: do not build)

- none
