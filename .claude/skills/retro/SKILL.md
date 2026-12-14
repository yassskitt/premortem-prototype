---
name: retro
description: Write a dated retrospective page in docs/retro/ from scripts/retro_metrics.py and the repository's history, for the developer and their mentor. Use when the person types /retro or asks for a retrospective.
disable-model-invocation: true
---

# Retrospective

A retrospective is one dated HTML page, `docs/retro/<today>.html`. The audience is the developer, as self-reflection, and their mentor, as a narrative of progress and lessons. Every figure on it comes from `scripts/retro_metrics.py`, so two retrospectives can be compared. Each new page starts from the latest one. `docs/retro/README.md` maps each part of the page to its field in the script's output.

Arguments, if any, are the period or other wishes for this page (`$ARGUMENTS`); they answer the matching questions in step 1.

## 1. Scope

Find the latest page in `docs/retro/`: the new one covers the time since it, or the whole history if there is none. Ask the person at most three questions, once, and only where the answer changes the page: the period, how candid to be, and anything to add or leave out. Otherwise use the defaults: candid, Dependabot left out of the metrics, the agent and person split included.

## 2. Outline

Before building, show a short outline of the page's sections as bullets, and wait for the person's approval.

## 3. Numbers

Run `make install` if dependencies are missing. Run `git fetch origin main`, then:

```
python3 scripts/retro_metrics.py --ref origin/main --tz <the team's time zone> --out <scratch>/metrics.json
```

If its `missing` list isn't empty, fix that before going on. Use no other complexity tool: the script scores the way the budget in `make check` does.

## 4. Story

Read what the numbers can't say: `git log` since the last retrospective, `docs/adr/`, `docs/reviews/LEDGER.md`, `docs/rubric.md`, `docs/specs/` (headers give built and queued), `docs/product/`, and the last retrospective's lessons and questions. Say which of those lessons held, and which questions got answered.

## 5. Page

Copy the latest `docs/retro/*.html` to `docs/retro/<today>.html`. Replace the JSON inside `<script type="application/json" id="retro-data">` with `metrics.json`, escaping `</` as `<\/`. Rewrite only the narrative: the title, which states the main finding; the lede; the timeline's phases; the ADR table; the paragraphs beside each chart; the lessons; what's next; and the questions for the mentor. Keep the charts, the layout and the theme.

## 6. Facts

Every number in the text comes from `metrics.json`, or from a git or file command you ran. Attribution comes from commit metadata, and the page says so.

Then launch a subagent with no context from this conversation. Give it the page, `metrics.json` and these instructions: check every claim on the page against the repository, and report each one that the repository doesn't support, with the evidence. It reads and reports; it doesn't edit. Fix what it finds.

## 7. Look

Open the page in Playwright at 1280px wide in light mode and at 390px in dark mode. Check for console errors, overflow and label collisions. Fix anything wrong.

## 8. Deliver

Commit the page alone on its own branch. Then ask the person whether to open a pull request for it and whether to publish it as a private artifact. Opening the pull request follows CLAUDE.md: on the host with `make pr`, or through `gh api` in a cloud session the person started.

