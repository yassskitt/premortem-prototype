# Mitigate

**Canvas title:** F9 · The correction + not ready to print  
**Page:** 4 · Press day  
**Surface:** Facilitator console (laptop)  
**Design size:** 1440×1300 (fluid page) · interactive  
**Screenshots:** `screens/Mitigate--light.png`, `screens/Mitigate--dark.png`

**Prototype source:** `source/Mitigate.dc.html` (the exact markup, inline styles and sample data)

## Design system components (detected — confirm against the screenshot)

- CheckRow / Chip (Needed·Hold·Note)
- Field
- PersonRow
- PhaseStrip
- PhaseTimer
- GroupBoard
- VoteStepper
- Button (primary →)

## Fixed sentences that must appear word for word

- none

## States

Prototype state: `{ active: 'C1', draftWarn: '', items: { C2: { mode: 'mitigate', text: 'Add a go/no-go check on Dec 15 tied to pilot churn and invoice accuracy. The CFO and Dana decide together, and either can pause.', owner: 'Dana Ortiz', warn: ['Pilot churn above 3% by week 6', 'Launch date announced externally before the check'] }, C1: { mode: 'mitigate', text: 'Send every account a projected first invoice 30 days before launch, and cap the first bill at 120% of today’s price.', owner: 'Marcus Bell', warn: [] }, C3: { mode: 'mitigate', text: '', owner: '', warn: [] } } }`

- Conditional block: `blocked`
- Conditional block: `ready`

## Controls

- Button: “Fix it”
- Button: “Accept the risk”
- Button: “×”
- Button: “Add”
- Button: “← Previous”
- Button: “Next item →”
- Button: “Go to the corrected edition”
- Field: “Owner”
- Links to: `Close.dc.html`
- Links to: `Success.dc.html`

## Copy (every user-facing string, in source order; … marks a value filled from data)

- Pre-Mortem
- · Press day · console
- PM-4F2K ·
- ● Live
- · 15 min left of 60
- Kitt
- Facilitator · not a contributor
- 08 · The correction · … · … votes
- Fix it
- Accept the risk
- Owner
- Choose a named owner…
- Dana Ortiz
- Sam Lee
- Priya Raman
- Marcus Bell
- Jo Tanaka
- Ade Okafor
- One person, not a team.
- Signs to watch
- Add
- ← Previous
- Next item →
- Watch list · ranks 4–5
- Signs to watch only. No owner, no fix.
- 4 · Metering we couldn't trust
- 3 votes
- Credit requests above 2% of invoices in the first cycle
- 5 · No way to roll prices back
- 1 vote
- Add a sign to watch…
- Before we go to print
- top items complete
- The corrected edition prints only when each top item has a fix or an accepted risk, a named owner and a sign to watch.
- Next · 10 Corrected edition
- Success mode is off for this session, so 09 is skipped.
- Needed
- Not ready to print.
- Go to the corrected edition
- Preview 09 success mode (off in this session) →
- ● Synced · shared screen follows the item you're on
- [ / ] switch item · ⌘ Enter go to the corrected edition
- Session phases
- Top three
- Response
- New sign to watch
- We'd know it's happening when…
- Ready to print
- The lead
- No. 
- Remove sign to watch: 
- Why we accept this risk
- What we’ll do differently
- e.g. Preventing it costs more than it would if it happened, because…
- A concrete change to the plan, not “communicate better”

## Prototype-only (navigation and demo controls: do not build)

- none
