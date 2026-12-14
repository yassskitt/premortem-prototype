# Spec: one home for each piece of the design system

Issue: none · Depends on: none · Builder: agent · Status: built

**Summary.** The Advance Edition is mostly applied through `ui/`, but some of its styling is written twice, or lives in page CSS where the system's components should own it. This change gives each of those pieces one home: the dark theme's colours are written once, paper boxes, the tie-break select and the pill choice groups use the system's components, projector and read-aloud sizes become component variants, the confidence slider moves into `ui/`, and the system's text sizes become tokens. What a user can do doesn't change. Two things look slightly different: paper boxes lose 2px of side padding, and the tie-break's choices become underline fields like every other field.

**Goal.** A designer or agent changing how a component looks edits one rule in one file, and tests catch a raw colour, space or text size where a token exists.

## Acceptance criteria

- [x] **Dark theme once.** `tokens.css` writes each colour once, as `light-dark(<light>, <dark>)` on `:root`. The device media query and the two `data-theme` rules set only `color-scheme`. `tokens.test.ts` parses the pairs and still checks every colour against `tokens.json` for both themes, plus the 4.5:1 contrast pairs. The device follows the system, and `data-theme` forces either theme, as today.
- [x] **Paper boxes.** Every `paper` class, alone or with others (`paper read-aloud`, `paper correction-item`, …), becomes `ae-paper`, and the `.paper` rule is deleted. The bottom margin it gave moves to page CSS in `styles.css`. That margin must not reach `OffRecordCard`, which already carries `ae-paper` and keeps its spacing. Boxes take `.ae-paper`'s 18px side padding, not `.paper`'s 20px. Tests that look for `.paper` look for `.ae-paper`.
- [x] **Select fields.** `Field` takes `select` (with `<option>` children) as a third control, styled as an underline field in `ui.css`. The tie-break selects (`Vote.tsx`) use it, so they gain the 2px underline and the field's bold label. `.field` and `.field label` are deleted from `styles.css`.
- [x] **Pill choice groups.** A new `ui/Choices` renders a `role="radiogroup"` of pill `role="radio"` buttons, with an accessible name, `aria-checked`, an optional `aria-label` per choice, and a `compact` variant for the 1–5 rating. The "Said everything?" rating (`Phone.tsx`) and the correction's Response (`Correction.tsx`) use it. Every `.rating` and `.response` rule, including the container and all three button blocks, leaves `styles.css` for `ui.css`, which holds no colour, radius or duration that isn't a token. Choosing, labels and the accessible names stay as they are.
- [x] **Size variants instead of overrides.**
   - `.ae-timer-lg` becomes 160px, the size the shared screen sets today. It is the only place that uses lg.
   - `GroupBoard` and `VoteBars` take `size="lg"`, which carries today's `.page-screen` sizes for group names, pieces, vote names and the vote track.
   - `Headline` takes `size="sm"`, at 40px, for the console's read-aloud script.

   In `styles.css`, no rule whose selector ends on an `ae-` class sets a font size or height. A test checks this. Rules that only pass through an `ae-` ancestor, such as `.ae-board .select input`, are allowed.
- [x] **ConfidenceRating.** `ConfidenceSlider` and `confidenceWord` move from `Phone.tsx` to `ui/ConfidenceRating.tsx` with markup, text and behaviour unchanged. `CONFIDENCE_START` stays in `Phone.tsx`. The `.confidence*` and `.scale-ends` rules move to `ui.css` under `ae-` names. "Said everything?" uses the same question and scale-ends classes, so it switches to the `ae-` names too. It is a pure move (`move-or-change-not-both`), so it keeps today's props, not the reference's.
- [x] **One textarea rule.** The two `.ae-field textarea` rules in `ui.css` (the one shared with `input`, and the one that overrides its padding and font) become one textarea rule of its own plus the shared `input` rule. The textarea's computed styles don't change. The focus and invalid rules that also list it stay as they are.
- [x] **Text-size tokens.**
   - `tokens.css` adds `--text-body: 16px`, `--text-ui: 15px`, `--text-hint: 13px`, `--text-caption: 12px` and `--text-kicker: 13px`, from the Text group of `tokens.json`. `tokens.test.ts` checks them against that file.
   - In `ui.css` and `styles.css`, any sans rule whose font size (or the size inside a `font:` shorthand) equals one of these values uses the token. Kickers use `--text-kicker`, and every other 13px uses `--text-hint`. Rules set in `var(--font-display)`, such as the 16px phase label, keep raw sizes.
   - The tests in `ui.test.ts` and `styles.test.ts` fail on a raw 12, 13, 15 or 16px font size in a rule that isn't set in the display face.

## Edge cases

- A browser without `light-dark()` (Chrome before 123, Firefox before 120, Safari before 17.5) would get no colours. That's accepted: the app makes no promise for older browsers. If that's wrong, criterion 1 is dropped and the duplicate stays.
- At 480px and below, the phone breakpoint's sizes still win where they do today. The `sm` headline and `lg` variants are placed so the cascade order is kept.
- `Choices` with nothing chosen has every `aria-checked` false, as today.

## Out of scope

- **StepTrack, CopyBlock, PersonRow, SuggestedEdit:** nothing in the app renders them today. The console's "Sequence" is a vertical checklist, not the StepTrack's row of columns. Building unused components is extra scope.
- **Stat:** the correction's room totals are rows of sentences. The console's `.count` figures are bare numbers, with none of Stat's label, note or under-4 rule. Moving either to Stat changes what the screen shows, so it needs its own spec.
- **The note's "already said" select on the phone:** it is a boxed select on paper with a plain label, not a copy of the underline field. Making it one would change its look.
- **Display type sizes as tokens:** `tokens.json` gives one size per display style, but its usage notes give ranges (headlines 56–112px), and the app uses many sizes inside them. A single value per name would resize screens.
- **Arrow-key movement inside `Choices`:** the current groups don't have it, and this change keeps behaviour as it is.

## Test plan

- Frontend (`make check`): criteria 1 and 8 in `tokens.test.ts`; 2, 4, 5, 7 and 8 in `ui.test.ts` and `styles.test.ts`; new `ui/Choices.test.tsx`, `ui/ConfidenceRating.test.tsx` and a select case in `ui/Field.test.tsx`. Existing screen tests for the rating, Response, tie-break, slider and paper boxes pass with only class names updated.
- No backend tests: the API is unchanged.
- Outside `make check`: screenshot the phone, console, shared screen and correction in both themes and at 360px, before and after. The only visible differences should be the paper boxes' padding and the tie-break selects.

## Deviations

- **Branch.** Built on the session branch `claude/dreamy-turing-vmn2jg`, not on a branch named after the slug: this cloud session may push only there. The branch also carries an earlier commit, "increase width", made before the spec. It widens the console and other plain `.page` pages from 960px to 1460px, a third visible difference.
- **Older browsers (edge case).** The production build's CSS minifier (Lightning CSS, through Vite) turns each `light-dark()` into a fallback that older browsers understand, so they get colours. Only the dev server serves `light-dark()` as written. Checked in Chromium against the built CSS: all six combinations of device theme and `data-theme` give the right ground and accent.
- **`Choices` carries its own bottom margin** (16px, or 8px when compact). The spec moved every `.rating` and `.response` rule into `ui.css`, margins included. Other components keep zero margins.
- **Compact choice buttons set `padding: 0`.** The old rating set none, so it got the browser's default. The pills are at least 44px with centred text, so nothing visible changes.
- **`Choices` reports only a different value.** "Said everything?" used to report every click, but choosing the same number again set the same value, so behaviour doesn't change.
- **The tie-break field's gap is 6px, not 4px**, because it takes `.ae-field`'s gap with its underline.
- **Display face (criterion 8).** A rule counts as display when it sets `var(--font-display)` itself. Rules that inherit the display face from a parent and use 12, 13, 15 or 16px take the token, which has the same value.
- **Test helper.** The stylesheet tests share `src/cssRules.ts`, which reads rules and raw text sizes.
- **Screenshots (test plan) not taken.** Before and after shots of every screen need the app running with demo data. Run `make demo` on the host and look at the phone, console, shared screen and correction in both themes and at 360px. The expected differences are the paper boxes' padding, the tie-break's underline selects, and the console's 1460px width from "increase width".
