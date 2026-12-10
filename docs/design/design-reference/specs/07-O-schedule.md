# 07-O-schedule

**Canvas title:** 07 · Schedule session (CTA 3)  
**Page:** 3 · The contributors  
**Surface:** Owner (laptop)  
**Design size:** 1440×1180 (fluid page) · interactive  
**Screenshots:** `screens/07-O-schedule--light.png`, `screens/07-O-schedule--dark.png`

**Prototype source:** `source/07-O-schedule.dc.html` (the exact markup, inline styles and sample data)

## Design system components (detected — confirm against the screenshot)

- StepTrack
- CheckRow / Chip (Needed·Hold·Note)
- Field
- CopyBlock
- PersonRow
- PhaseTimer
- Button (primary →)

## Fixed sentences that must appear word for word

- copy-block label: “Nothing is sent.”

## States

Prototype state: `{ date: '2026-12-03', time: '10:00', len: 60, ack: {}, reasons: {}, copied: false, ics: false }`

- Conditional block: `gateClosed`
- Conditional block: `gateOpen`
- Conditional block: `k.canAck`

## Controls

- Button: “Acknowledge”
- Button: “Lock press day”
- Field: “Date”
- Field: “Start time”
- Links to: `03-O-home.dc.html`
- Links to: `07-F-home.dc.html`

## Copy (every user-facing string, in source order; … marks a value filled from data)

- Pre-Mortem
- · The contributors · Step 7 of 11
- Home
- DO
- Dana Ortiz
- Schedule · CTA 3
- When is
- press day?
- Agree a time with Kitt, then lock it here. Leave at least two weeks before Jan 15.
- Date and length
- Kitt ·
- ✓ confirmed, practice done
- Date
- Start time
- Pacific time
- Length
- 55 min for 6 people: headline 5 · off the record 5 · on the record 13 · putting it together 8 · the lead 3 · the correction 18 · close 4.
- Tell the room
- Nothing is sent. The join code appears on the shared screen on the day.
- Before we go to print
- Criteria 3 + 4
- Acknowledge
- Lock press day
- Then · next editions
- Set from press day: follow-ups by +1 day, a follow-up edition at +14 days, go/no-go on Jan 1, and edition day on Apr 1.
- Your journey
- Why this works anyway
-  days before you commit · 
-  days from today
- After your commitment date
- Pick a day
- ✓ Copied
- Copy for the room
- ✓ Downloaded
- Download .ics
- Locks the date for you and Kitt. You can move it later.
- Resolve the checks above to lock it.

## Prototype-only (navigation and demo controls: do not build)

- none
