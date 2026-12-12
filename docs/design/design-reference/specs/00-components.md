# 00-components

**Canvas title:** Components  
**Page:** 0 · Foundations  
**Surface:** Foundations (reference, not a screen)  
**Design size:** 1440×2100 (fixed frame) · interactive  
**Screenshots:** `screens/00-components--light.png`

**Prototype source:** `source/00-components.dc.html` (the exact markup, inline styles and sample data)

## Design system components (detected — confirm against the screenshot)

- StepTrack
- CheckRow / Chip (Needed·Hold·Note)
- Field
- CopyBlock
- OffRecordCard
- SuggestedEdit
- PersonRow
- Stat (totals only)
- Button (primary →)

## Fixed sentences that must appear word for word

- privacy sentence: “Unshared notes are deleted after the sharing round. Only the count is kept.”
- copy-block label: “Nothing is sent.”

## States

Prototype state: `{ fixed: false, asking: false, acked: false, reason: '', copied: false, status: 'committed' }`

- Conditional block: `blk.open`
- Conditional block: `gateClosed`
- Conditional block: `gateOpen`
- Conditional block: `hold.acked`
- Conditional block: `hold.asking`
- Conditional block: `hold.showAsk`

## Controls

- Button: “Add it”
- Button: “Acknowledge”
- Button: “Change”
- Button: “Go ahead anyway”
- Button: “Save and continue”
- Button: “Primary →”
- Button: “Solid”
- Button: “Secondary”
- Button: “Fix this”
- Button: “Disabled”
- Field: “Why go ahead?”
- Field: “What does your team call it?”
- Field: “The decision, in one sentence”

## Copy (every user-facing string, in source order; … marks a value filled from data)

- Pre-Mortem · Components
- The pieces
- every flow is built from.
- Try the checks: add what’s needed, then acknowledge the hold.
- Before we go to print
- Every prep step ends the same way.
- The checks for that step, then its button. While it’s closed, it says what’s left.
- Needed
- · add it here, with the button on the row.
- Hold
- · continue with a reason; it's saved and shown to the facilitator.
- Note
- · advice only.
- Clear
- · a ✓ and the check's name, nothing more.
- Needed to call it a failure.
- Add it
- Already committed
- People defend announced decisions. You can still test how you'll carry it out.
- Why go ahead?
- Acknowledge
- Your reason: “…” ·
- Change
- Go ahead anyway
- Commitment in 12 days
- Tight. Schedule this week.
- Edition after commitment
- Save and continue
- Status chips
- Hold · acknowledged
- ✓ Clear
- Suggested edit · AI
- CTA 2
- Chips always carry a word, never color alone. Role tags use the same shape in ink.
- Buttons
- Primary →
- Solid
- Secondary
- Fix this
- Disabled
- Text link
- One accent button per screen: the next action. Solid ink for in-place actions (Add, Copy). A disabled button always has a line saying why.
- Journey track · owner home
- Open checks show under their step.
- Fields
- What does your team call it?
- Short. Used in headlines.
- The decision, in one sentence
- Move all new and renewing accounts to usage-based pricing on Jan 15, 2027.
- What changes, for whom, and when.
- Where is the decision now?
- Copy block
- Nothing is sent. Copy it and paste it where your team talks.
- Hi Kitt, I'd like you to facilitate a pre-mortem on our usage-based pricing launch. Accept here: premortem.app/i/7KQ2-M4
- Off the record
- Off the record.
- Only you can see these notes. On your turn, choose what to share.
- Unshared notes are deleted after the sharing round. Only the count is kept.
- Person row + role tags
- Stat · totals only
- Confidence, before and after
- 5 people
- “Did you say everything you wanted to?”
- Needs 4 answers; 3 so far.
- Under 4 answers, show a dash and why, never the number.
- e.g. Testing the rollout, not the decision
- Dana Ortiz
- Head of Pricing
- Owner · goes last
- ✓ Copied
- Copy invite

## Prototype-only (navigation and demo controls: do not build)

- none
