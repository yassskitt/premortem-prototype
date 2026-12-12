# Close

**Canvas title:** F11 · Corrected edition + export  
**Page:** 4 · Press day  
**Surface:** Facilitator console (laptop)  
**Design size:** 1440×1640 (fluid page) · interactive  
**Screenshots:** `screens/Close--light.png`, `screens/Close--dark.png`

**Prototype source:** `source/Close.dc.html` (the exact markup, inline styles and sample data)

## Design system components (detected — confirm against the screenshot)

- Headline
- StepTrack
- CheckRow / Chip (Needed·Hold·Note)
- OffRecordCard
- PersonRow
- Stat (totals only)
- PhaseStrip
- PhaseTimer
- GroupBoard
- Button (primary →)

## Fixed sentences that must appear word for word

- privacy sentence: “Unshared notes are deleted after the sharing round. Only the count is kept.”

## States

Prototype state: `{ decision: null, allIn: false, exported: false }`

- Conditional block: `allIn`
- Conditional block: `blocked`
- Conditional block: `cantEnd`
- Conditional block: `exported`
- Conditional block: `waiting`

## Controls

- Button: “Simulate Sam submitting”
- Button: “End session for everyone”
- Button: “Reset demo”
- Links to: `07-F-home.dc.html`

## Copy (every user-facing string, in source order; … marks a value filled from data)

- Pre-Mortem
- · Press day · console
- PM-4F2K ·
- ● Live
- · 3 min left of 60
- Kitt
- Facilitator · not a contributor
- 10 · Corrected edition
- Press day · Oct 14, 2026
- Usage-based pricing launch fails
- Plan revised
- before
- launch.
- Six pieces, one page. The ending isn't written yet.
- Next editions · Dec 17 follow-up · Jan 1 go/no-go · Apr 1 edition day
- The owner's decision
- Dana records this on her phone. You can record it for her if she says it aloud.
- Private ratings · totals only
- /6 in
- Totals stay sealed until everyone is in. You never see individual answers.
- Confidence
- −19 pts
- Before from 5 (Jo joined late) · after from 6
- Said everything?
- “Did you say everything you wanted to say?” · average of 6
- New voices
- Contributors who raised a reason the owner hadn't
- Note
- “Said everything?” looks healthy, and the lead is about decision rights and the owner's own call. People-and-power reasons seem to have surfaced.
- CSV export · preview
- One row per reason · 14 rows
- reason_id
- text
- author
- source
- adopted_by
- already_said
- group
- votes
- rank
- status
- fix
- owner
- warning_signs
- Picked the launch date before…
- Dana Ortiz
- human
- Date held over pilot…
- mitigated
- Go/no-go check Dec 15…
- Pilot churn > 3%…
- No metric that would pause…
- AI
- ai_adopted
- Ade Okafor
- Metering undercounted early…
- Priya Raman
- Metering we couldn't…
- watch_list
- Credit requests > 2%…
- Session fields repeat on every row: date, plan, success definition, edition date, owner, facilitator, decision, average confidence before and after, “Said everything?” average.
- Individual ratings are never exported. Unshared notes are deleted after the sharing round. Only the count is kept.
- On this page
- Reasons
- (12 people · 2 accepted edits)
- Groups voted on
- The correction
- Date held over pilot evidence
- · Dana
- Customers hit with bill shock
- · Marcus
- Sales and pricing out of sync
- · Sam
- Watch list
- 4 Metering · 5 No rollback
- Wrap up
- Hold
- .csv
- premortem_PM-4F2K_2026-10-14.csv
- End session for everyone
- End session · back to setup
- ● Synced · the tool ends here; follow-up lives elsewhere
- ⌘ E export · ⌘ Enter end session
- Session phases
- Decision
- Session summary and export
- The story
- Off the record
- On the record
- Putting it together
- The lead
- Corrected edition
- the owner’s decision
- 1 private rating
- Recorded · 
- Waiting for Dana…
- Still waiting on 

## Prototype-only (navigation and demo controls: do not build)

- Simulate Sam submitting
- Reset demo
