# Design reference pack — Pre-Mortem

The prototype, packed so Claude Code can compare it with the app. Put this folder in the repo as `design-reference/`, next to `design-system/`.

## What's in it

| Path | What it is |
| --- | --- |
| `screens/<screen>--light.png`, `--dark.png` | Each prototype screen rendered at its design width, with the real fonts. Foundations boards (`00-…`) are light only. |
| `specs/<screen>.md` | One spec per screen: surface, size, design system components, fixed sentences, states, controls, links, and every user-facing string. |
| `source/<screen>.dc.html` | The prototype's own markup for each screen: exact inline styles, spacing and sample data. Read it, don't run it. |
| `screen-map.md` | Every screen in canvas order. Fill in the app route and the state or fixture that reproduces it. |
| `copy.json` | Every user-facing string per screen, for the copy check. |
| `tools/copy_check.py` | Pass 1: lists prototype strings missing from the app source. |
| `gap-list.md` | The working list of differences. Claude Code fills it; you fix it in small PRs. |
| `CLAUDE-CODE-PROMPT.md` | The prompt that runs the comparison. |

## How the comparison works

1. **Copy check.** `python3 design-reference/tools/copy_check.py --app src` writes `copy-report.md`. Missing strings point at missing elements. Strings with sample names or the pricing example are listed apart: they only match if your fixtures reuse the prototype's sample data.
2. **Spec check.** For each screen in `screen-map.md`, Claude Code reads the spec, the screenshot and the source, opens the matching route, and records every difference in `gap-list.md`.
3. **Visual check.** Seed the app with the prototype's sample data (Dana Ortiz's usage-based pricing launch; contributors Priya, Marcus, Sam, Ade, Jo; facilitator Kitt). Capture the app at the same width and theme with Playwright, and compare each capture with its screenshot here. Once a screen matches, save the capture as a `toHaveScreenshot` baseline.

## Which wins when they disagree

1. `design-system/README.md` word list and fixed sentences.
2. The design system's tokens and components.
3. This pack's screenshots and specs.
4. The prototype source.

The prototype still has a few words that the word list has since replaced. Follow the word list in the app:

| Screen | Prototype says | Use (suggested; change if you prefer) |
| --- | --- | --- |
| AIReview | "adopts", "Adoption", "adopted", "Unadopted suggestions" | "accepts", "Accepted", "accepted", "Suggestions nobody accepted" |
| Mitigate | "Success mode is off…", "Preview 09 success mode" | "The other ending is off…", "Preview 09 the other ending" |
| Close | phase strip "Success", "The lead"; CSV columns `adopted_by`, `ai_adopted`, `mitigated` | "The other ending", "Choosing the lead"; `accepted_by`, `ai_accepted`, `in_correction` |
| Write | "Prompt block live" | "Prompt live" |
| Lobby | "Contributors · check-in" | "Contributors · arrivals" |

## Notes

- **Prototype-only controls** ("Prototype · … →", "Simulate …", "Reset demo") jump between screens or fake other people's actions. Each spec lists them separately. Don't build them.
- **Interactive screens** show their starting state. Other states are in each spec's States section and in the `--hold-…` and `--block-…` variant screens.
- **Fluid pages** (marked "fluid page" in the spec) are drawn at 1440 or 1280 wide but must also work at 360.
- The screenshots are the reference for layout and hierarchy, not pixel-perfect targets. Spacing and type values come from the design system tokens.
