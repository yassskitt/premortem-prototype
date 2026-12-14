# Running a retrospective

A retrospective is one dated HTML page in `docs/retro/`, for the developer to reflect on and for a mentor to read as the story of the project's progress and lessons. Every figure on it comes from `scripts/retro_metrics.py`, so two retrospectives can be compared. The first is [2026-12-14.html](2026-12-14.html), and each new one starts from the latest.

To run one, start a Claude Code session on this repository and paste the prompt below. To make it a slash command, a person can save the prompt as `.claude/skills/retro/SKILL.md`; `.claude/` is human-owned, so an agent can't add it.

## The prompt

```text
Run a retrospective of this repository and add it as docs/retro/<today>.html, following
docs/retro/PROMPT.md. The audience is the developer, as self-reflection, and their mentor, as a
narrative of progress and lessons.

1. Scope. Find the latest page in docs/retro/: the new one covers the time since it, or the whole
   history if there is none. Ask me at most three questions, once, only where my answer changes
   the page: the period, how candid to be, and anything to add or leave out. Otherwise use the
   defaults: candid, Dependabot left out of the metrics, the agent and person split included.

2. Outline. Before building, show a short outline of the page's sections as bullets, and wait for
   my approval.

3. Numbers. Run `make install` if dependencies are missing, then
   `python3 scripts/retro_metrics.py --ref origin/main --tz <the team's time zone> --out <scratch>/metrics.json`.
   If its "missing" list isn't empty, fix that before going on. Use no other complexity tool:
   the script scores the way the budget in `make check` does.

4. Story. Read what the numbers can't say: `git log` since the last retrospective, docs/adr/,
   docs/reviews/LEDGER.md, docs/rubric.md, docs/specs/ (headers give built and queued),
   docs/product/, and the last retrospective's lessons and questions. Say which of those lessons
   held, and which questions got answered.

5. Page. Copy the latest docs/retro/*.html to docs/retro/<today>.html. Replace the JSON inside
   <script type="application/json" id="retro-data"> with metrics.json, escaping "</" as "<\/".
   Rewrite only the narrative: the title, which states the main finding; the lede; the
   timeline's phases; the ADR table; the paragraphs beside each chart; the lessons; what's next;
   and the questions for the mentor. Keep the charts, the layout and the theme.

6. Facts. Every number in the text comes from metrics.json, or from a git or file command you
   ran. Attribution comes from commit metadata, and the page says so. Give a fresh subagent the
   page and metrics.json and have it check every claim against the repository. Fix what it
   finds.

7. Look. Open the page in Playwright at 1280px wide in light mode and at 390px in dark mode.
   Check for console errors, overflow and label collisions. Fix anything wrong.

8. Deliver. Commit on a branch, with the page only, and ask me whether to open a docs-only pull
   request and whether to publish it as a private artifact.
```

## What the page reads from the script

| Page part | Field in `metrics.json` |
| --- | --- |
| Key figures under the title | `figures`, `specs`, `ledger.sections` |
| Daily churn chart and its table | `days` |
| Size over time | `loc` |
| Change size per commit | `changes` |
| Complexity bands, daily averages, top functions | `dist`, `cx`, `top` |
| Hotspots and largest files | `hot`, `big` |
| Who did the work | `kinds`, `kindCode` |
| Ledger and rubric citations | `ledger` |

Everything else on the page is narrative, written for each retrospective.
