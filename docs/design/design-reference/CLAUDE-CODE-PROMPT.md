# Prompt: compare the prototype with the app

Paste this into Claude Code from the repo root. Run it one page of the screen map at a time (Pitch, The story, The contributors, Press day, Next editions) so each run stays focused.

---

We're comparing the app with its design prototype. The prototype is packed in `design-reference/`, and the design system is in `design-system/`. Read `design-reference/README.md` and `design-system/README.md` first. Where they disagree, follow the order in "Which wins when they disagree".

Work only on the screens in this page of `design-reference/screen-map.md`: **[PAGE NAME]**.

1. **Map.** For each screen on that page, find the app route or component that implements it, and the state or fixture that reproduces the prototype's state. Fill in the App route and State / fixture columns of `screen-map.md`. If a screen has no implementation, say so in that row and add a "missing element" row for the whole screen to the gap list.
2. **Copy.** Run `python3 design-reference/tools/copy_check.py --app <app source folders> --screens <this page's screens>`. Read `design-reference/copy-report.md`.
3. **Compare each screen.** Read `specs/<screen>.md`, look at `screens/<screen>--light.png` (and `--dark.png`), and skim `source/<screen>.dc.html` for exact structure and sample data. Then read the app's implementation and check:
   - every element and section in the screenshot is present, in the same order and hierarchy;
   - every string in the spec's Copy section, word for word, except strings the README's word-list table overrides;
   - each fixed sentence appears exactly;
   - the design system component is used where the spec lists one, and colours, spacing, radii and type come from tokens, never raw values;
   - every state in the spec's States section and in the variant screens exists, including empty, Needed, Hold, waiting and over-budget states;
   - the rules the screen enforces: owner last, replies locked, AI after the team, hidden votes, totals only with 4 or more answers, "Not ready to print" until every top item is complete;
   - one accent-filled next action per screen; 44px touch targets; works at 360px wide; both themes.
4. **Record.** Add one row per difference to `design-reference/gap-list.md`, with type, severity and the spec reference. Be specific: "missing 'Acknowledged holds: none.' line under the checks", not "checks section differs".
5. **Don't fix anything yet.** When the page is done, summarise: screens checked, gaps by severity, and the five gaps you'd fix first.

If the app runs locally and Playwright is set up, also capture each screen at its design width in both themes and compare it with the screenshot. Note layout and hierarchy differences, not anti-aliasing or font-rendering noise.
