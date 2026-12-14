# Spec: How it works, step by step

Issue: none · Depends on: owner-pitch · Builder: agent · Status: built

**Summary.** An interactive version of the method in six chapters (design `01-O-how--steps`): try both framings of the question, open the four ways a pre-mortem breaks, step through the six press-day phases, choose which of Priya's notes she shares and see the rest deleted, see what you keep, and tick which of the six criteria are already true. Everything happens in the page; nothing is stored. "Read it all on one page" leads to the long page from `owner-pitch`.

**Goal.** A visitor can try the method's key moves in a few clicks before testing their own decision.

## Assumptions

- The chapters live at `/how-it-works/steps/` (route and tunnel entry already registered by `owner-pitch`).
- The design has no link into the chapters. The pitch's hero "How it works" button links here; the site bar's "How it works" stays on the long page.
- Interaction state is page state only: a reload starts at chapter 1.

## Acceptance criteria

- [x] **Copy.** Every string in `docs/design/design-reference/specs/01-O-how--steps.md`'s Copy section appears in its chapter, and the item texts (breaks, phases, notes, what you keep, stats, criteria) are those in `source/01-O-how--steps.dc.html`. "Each of you may hold a piece of why." appears in chapter 1's headline card and "Unshared notes are deleted after the sharing round. Only the count is kept." in chapter 4, word for word.
- [x] **Chapters.** A chapter list ("Chapters") shows 1–6 with the current one `aria-current="step"`; "n of 6" shows the current number. The footer has "← {previous chapter}" ("← Back", disabled, on the first) and "{next chapter} →", and progress dots. On the last chapter, "Start over" returns to chapter 1, as in the design; other choices are kept.
- [x] **1 · The method.** Two toggles, "“What could go wrong?”" and "“It failed. Why?”", start on the second. The first shows the "A normal review" card; the second the Headline "Usage-based pricing launch fails" dated "Thursday, April 1, 2027" with its fixed line and "Locked, past tense…".
- [x] **2 · Why it breaks.** Four items, each closed with "See the fix +"; opening one shows its fix under "The tool". "n of 4 opened" counts open items.
- [x] **3 · Press day.** Six phases as buttons, any of which can be picked, with the design's progress bar; "← Phase" is disabled on the first and "Phase →" on the last; each shows its description, time, "The rule here" and why. Built for this page, not from `ui/PhaseStrip`, which only lets done phases be picked.
- [x] **4 · On and off the record.** Priya's three notes, the first shared at start; each toggles "Share" / "✓ Shared". The room's column lists shared notes in order, or "Nothing shared yet.". Under "After the sharing round": "Everything was shared. Nothing to delete." when all are shared, else the design's singular or plural sentence for 1, 2 or 3 unshared notes.
- [x] **5 · What you keep.** The struck headline with "Plan revised before launch", the five things you keep, and the three stats with their bars, "From the example session · totals only".
- [x] **6 · Before we go to print.** Six criteria, each a 44 px toggle. One line reads "Not sure yet? That’s what the test is for." at 0 ticked, "n of 6 already true." at 1–5 and "Ready to print." at 6. "Test your decision" (`/story/`) is the page's only accent-filled control.
- [x] **Motion.** The design's rise, stamp and grow animations run on chapter and phase changes and are off under `prefers-reduced-motion`.
- [ ] **Both themes and 360 px**, every control at least 44 px.

## Edge cases

- Unsharing every note: "Nothing shared yet." and the three-notes sentence.
- Toggling a criterion twice returns the count to where it was.
- Keyboard: every toggle and chapter is a `button` reachable by Tab and activated by Enter or Space.

## Out of scope

- **Carrying the ticked criteria into the decision draft:** the design doesn't; `owner-story-draft` checks the first three itself.
- **Deep links to a chapter:** not in the design.

## Test plan

- **Frontend (Vitest):** each chapter's strings; chapter navigation, footer buttons and "Start over"; the frame toggle; the opened count; phase picking and prev/next disabled at the ends; note sharing with each after-round sentence (0–3 unshared); the criteria line at 0, 3 and 6; the hero link on the pitch.
- **Backend (pytest):** none; the route is `owner-pitch`'s.
- **Outside `make check`:** all six chapters on staging in both themes, at 360 px and with reduce-motion on.

## Deviations

- **Both themes and 360 px** stays unticked. jsdom can't measure layout or the device theme. Tests prove every button and link carries a class with a 44 px minimum height (`ae-btn`, `site-link`, or the chapter, phase and criterion rules' `--touch-min`); the reflow and both themes are checked on staging against the screenshots.
- At 360 px the chapter list and the phase list wrap to two rows of three, so their names stay readable; the design only shows six columns at 1440 px.
- On this page the site bar's "How it works" is the current-page text link to `/how-it-works/steps/` with `aria-current="page"`, as the design has it. The pitch's site bar still goes to the long page.
- Chapter 1's headline is `Headline` at its default size (72 px, 56 px on phones), not the source's 58 px; chapter 5's is `Headline` with `revised`, so "Plan revised before launch" sits above the struck failure headline, the order the corrected edition has everywhere else, where the source puts the struck line first.
- Toggles and footer buttons are `ae-btn` variants (solid when on, outline when off), so the note toggles are 44 px rather than the source's 40 px. A shared note dims its text rather than the whole card, so its "✓ Shared" button stays legible.
- Display sizes and the source's off-scale gaps (10, 14, 18, 28 px and similar) are kept as raw values, as the pitch's styles do.
