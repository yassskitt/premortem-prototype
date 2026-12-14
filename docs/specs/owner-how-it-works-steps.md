# Spec: How it works, step by step

Issue: none · Depends on: owner-pitch · Builder: agent · Status: queued

**Summary.** The pitch's "How it works" opens an interactive version of the method in six chapters (design `01-O-how--steps`): try both framings of the question, open the four ways a pre-mortem breaks, step through the six press-day phases, choose which of Priya's notes she shares and see the rest deleted, see what you keep, and tick which of the six criteria are already true. Everything happens in the page; nothing is stored. "Read it all on one page" leads to the long page from `owner-pitch`.

**Goal.** A visitor can try the method's key moves in a few clicks before testing their own decision.

## Assumptions

- The chapters live at `/how-it-works/steps/`; the pitch's "How it works" links there, and "How it works, in full" still goes to `/how-it-works/`.
- Interaction state (chapter, opened breaks, phase, shared notes, ticked criteria) is page state only: a reload starts at chapter 1.

## Acceptance criteria

- [ ] **Route.** `/how-it-works/steps/` renders the chapters; Django serves the app page there and it answers 404 through the tunnel, like `/how-it-works/`. The pitch's site-bar "How it works" and hero "How it works" link here.
- [ ] **Copy.** Every string in `docs/design/design-reference/specs/01-O-how--steps.md`'s Copy section appears in its chapter; the per-item texts (breaks, phases, notes, what you keep, criteria) are those in `source/01-O-how--steps.dc.html`. Both fixed sentences appear word for word in chapter 4.
- [ ] **Chapters.** A chapter list ("Chapters") shows 1–6 with the current one marked `aria-current="step"`; "n of 6" shows the current number. Picking a chapter shows it; the last chapter has "Start over", which returns to chapter 1 and clears every choice.
- [ ] **1 · The method.** Two toggles, "“What could go wrong?”" and "“It failed. Why?”", start on the second. The first shows the "A normal review" card; the second the Headline "Usage-based pricing launch fails" dated "Thursday, April 1, 2027" with the fixed line.
- [ ] **2 · Why it breaks.** Four items, each closed with "See the fix +"; opening one shows its fix under "The tool". "n of 4 opened" counts open items.
- [ ] **3 · Press day.** A PhaseStrip of six phases; "← Phase" is disabled on the first and "Phase →" on the last; each shows its description, time, "The rule here" and why.
- [ ] **4 · On and off the record.** Priya's three notes, the first shared at start; each toggles "Share" / "✓ Shared". The "On the record · the room sees" column lists shared notes in order, or "Nothing shared yet.". Under "After the sharing round": "Everything was shared. Nothing to delete." when all are shared, else "n unshared note is / notes are deleted. The room only learns that n note stayed / notes stayed off the record." with singular and plural as the design gives.
- [ ] **6 · Before we go to print.** Six criteria, each a toggle with a 44 px target; the count reads "n of 6 already true."; at 6 the line reads "Ready to print.", below 6 "Not sure yet? That’s what the test is for."; "Test your decision" (`/story/`) is the page's only accent-filled control.
- [ ] **Motion.** The design's rise and stamp animations run on chapter and phase changes and are off under `prefers-reduced-motion`.
- [ ] **Both themes and 360 px**, every control at least 44 px.

## Edge cases

- Unsharing every note: "Nothing shared yet." and "3 unshared notes are deleted…".
- Toggling a criterion twice returns the count to where it was.
- Keyboard: every toggle and chapter is a `button` reachable by Tab and activated by Enter or Space.

## Out of scope

- **Saving the ticked criteria into the decision draft:** the design doesn't carry them over; `owner-story-draft` checks the first three itself.
- **Deep links to a chapter:** not in the design.

## Test plan

- **Frontend (Vitest):** each chapter's strings; chapter navigation and "Start over" clearing state; frame toggle; break opening count; phase prev/next disabled at the ends; note sharing with every after-round sentence (0, 1, 2, 3 unshared); criteria count and both closing lines.
- **Backend (pytest):** the route serves the app page and 404s through the tunnel.
- **Outside `make check`:** a walk through all six chapters on staging in both themes, at 360 px, and with reduce-motion on.

## Deviations

- (none yet)
