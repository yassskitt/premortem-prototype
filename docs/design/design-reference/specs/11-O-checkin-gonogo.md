# 11-O-checkin-gonogo

**Canvas title:** 11 · Jan 1 · go/no-go + tell the room  
**Page:** 5 · Next editions  
**Surface:** Owner (laptop)  
**Design size:** 1440×1380 (fluid page) · interactive  
**Screenshots:** `screens/11-O-checkin-gonogo--light.png`, `screens/11-O-checkin-gonogo--dark.png`

**Prototype source:** `source/11-O-checkin-gonogo.dc.html` (the exact markup, inline styles and sample data)

## Design system components (detected — confirm against the screenshot)

- StepTrack
- Field
- CopyBlock
- PersonRow
- Button (primary →)

## Fixed sentences that must appear word for word

- none

## States

Prototype state: `{ sign: { s1: '', s2: '' }, fix: { c2: 'Done', c1: 'Done', c3: 'Under way' }, call: '', note: 'Pilot data now reviewed weekly by finance', copied: false }`

- Conditional block: `hasCall`
- Conditional block: `noCall`
- Conditional block: `showWarn`

## Controls

- Button: “Save go/no-go”
- Field: “Anything else that changed because of the pre-mortem?”
- Links to: `CheckInEmail.dc.html`

## Copy (every user-facing string, in source order; … marks a value filled from data)

- Pre-Mortem
- · Next editions · 2 of 3
- DO
- Dana Ortiz
- ✓ Dec 17 · follow-up edition
- Jan 1 · go/no-go
- Apr 1 · edition day
- Go/no-go · two weeks before you commit
- Two weeks to Jan 15.
- Still go?
- Check the signs you can see now, mark which fixes go in, make the call, then tell the room.
- Signs to watch you can check now
- 5 more only show after launch · Apr 1
- Too early to tell · edition day
- Top-20 first invoice above 120% · billing tickets above 2× · flat-plan quote after Jan 15 · credit requests above 2% · manual reversals
- The correction · what goes in on Jan 15
- Dec 17: …
- Tap a status to change it. Fixes marked Done go into the message as in place.
- Anything else that changed because of the pre-mortem?
- Your call for Jan 15
- Note
- Save go/no-go
- Pick a call to save.
- Saved privately to your record. Next: Apr 1, edition day.
- Tell the room
- Built from your call, the fixes marked Done and your note. Credits the pieces, not individuals.
- Optional
- Decision
-  || v === 
- ✓ Copied
- Copy message

## Prototype-only (navigation and demo controls: do not build)

- none
