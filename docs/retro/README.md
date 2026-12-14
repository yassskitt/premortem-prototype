# Running a retrospective

A retrospective is one dated HTML page in `docs/retro/`, for the developer to reflect on and for a mentor to read as the story of the project's progress and lessons. Every figure on it comes from `scripts/retro_metrics.py`, so two retrospectives can be compared. The first is [2026-12-14.html](2026-12-14.html), and each new one starts from the latest.

To run one, type `/retro` in a Claude Code session on this repository, optionally followed by the period to cover. The steps live in `.claude/skills/retro/SKILL.md`: it asks at most three questions, shows an outline for your approval, builds the page from the script's output and has a fresh subagent fact-check it before you see it.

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
