# Spec: split the stylesheets by feature, and count them in the budget

Issue: none · Depends on: none · Builder: agent · Status: queued

**Summary.** Every page and phase adds its styles to one shared file. `frontend/src/styles.css` is 4,517 lines and was touched by 43 commits, more than any other file, and the size budget doesn't count it. This step moves each rule into a stylesheet next to the page or phase that uses it. It does the same for `ui/ui.css` (1,255 lines), giving each design-system component its own file. Nothing looks different: the rules move unchanged, and a check proves that no reordered rule overrides a different one. Then the budget counts stylesheets like any other file.

**Goal.** A change to one page's or one phase's look edits that page's or phase's own stylesheet, and every stylesheet is held to the size budget.

## Acceptance criteria

- [ ] **Rules go to their owner, class by class.** A rule's owner is the code that uses its classes. The comment headings in `styles.css` don't decide this, because many headings cover rules for several owners.
  - Used only by one top-level page: it goes to `<Page>.css` beside `<Page>.tsx`. For example, the `.pitch-*` and `.how-*` rules go to `Pitch.css`.
  - Used only by one phase: it goes to that phase's folder, as `phases/<nn>-<name>/<name>.css`.
  - Used only by one shared component such as `storyLock.tsx`: it goes to that component's name, here `storyLock.css`.
  - The public-site rules (`.site-*`) go to `site.css`.
  - Everything used by more than one owner, the page layout at the top of the file included, goes to `layout.css`.
- [ ] **Component rules go to their component.** Each rule in `ui/ui.css` goes to `ui/<Component>.css` beside `ui/<Component>.tsx`, for example `ui/Button.css` and `ui/VoteBars.css`. The paper box has no component, so it goes to `ui/paper.css`. The phone `@media (max-width: 480px)` block styles Title, Headline and TurnCard; it is split, and each component's file gets its own copy of the query holding only its own rules.
- [ ] **Two import lists, and nothing else, load the styles.** `styles.css` and `ui/ui.css` keep their names. Each becomes its file's header comment followed only by `@import` lines. `ui/ui.css` imports the component files. `styles.css` imports `layout.css` first, then `site.css`, then the page and phase files in the order their first rule appeared, and `overrides.css` last if it exists. `main.tsx` still imports `tokens.css`, then `ui/ui.css`, then `styles.css`, and no component imports a stylesheet.
- [ ] **Rules move; they don't change.** Every rule keeps its selector, its body and its `@media` query. The old file's set of rules equals the new files' combined set. The only exceptions are `@media` blocks repeated across files, and the build lists each one under Deviations.
- [ ] **Reordering is checked.** A script compares the old and new load order. It flags every pair of rules whose relative order changed when both set the same property and their selectors share a class. For each flagged pair the build either restores the old order or records why the pair can't style the same element. A shared rule that has to come after page rules, such as one that overrides them, goes to `overrides.css`.
- [ ] **No stylesheet is left out or loaded twice.** A test lists every `.css` file under `frontend/src`. Each one except `tokens.css`, `styles.css` and `ui/ui.css` is imported exactly once, by `styles.css` or by `ui/ui.css`.
- [ ] **The stylesheet tests cover every file.** In `styles.test.ts` and `ui/ui.test.ts`, the checks that something is absent run over each file: no raw colours, no raw spacing, no raw text sizes, no page copies of components. The checks that something is present or appears exactly once run over all the files joined. These include `.page`, `:where(.ae-paper)`, `.ae-btn`, `var(--motion)`, the single `body()` match and the size-variant test. `Story.test.tsx`, `HowSteps.test.tsx` and `Pitch.test.tsx` read the file that now holds each rule they check, including the reduced-motion check in `HowSteps.test.tsx`.
- [ ] **The budget counts stylesheet lines.** `budget.test.ts` counts lines in `.css` files under `src` as well as `.ts` and `.tsx`, and it leaves stylesheets out of the complexity check. No stylesheet reaches 1,111 lines. In `docs/rubric.md`, the `stays-in-budget` row drops "stylesheets" from what isn't counted; migrations stay uncounted.
- [ ] **Tests read the stylesheets' text.** In `vite.config.ts`, `test.css.include` covers every `.css` file under `src`. A test proves the budget reads a stylesheet's real line count, not 0.
- [ ] **`make check` passes.**

## Edge cases

- **A class used by a page and a phase.** The rule goes to `layout.css`. Copying it into both owners' files would change the cascade.
- **`:where()` rules.** They have zero specificity, so they rely on loading early. They stay in `layout.css`, or in their component's file, ahead of the page rules.
- **A rule nothing uses.** It moves to `layout.css` like any shared rule, and the build lists it under Deviations. Deleting dead CSS is a change, not a move, so it waits.
- **The file headers.** Each stays at the top of its import list.

## Out of scope

- **Components importing their own stylesheet.** That would hand the load order to the bundler. Keeping the two import lists makes the order reviewable. It can come later.
- **CSS Modules and stylelint.** Left out at the person's request. Modules would rename classes in markup and tests.
- **Removing dead or duplicate rules.** That changes behaviour, so it belongs in a separate change.
- **`tokens.css`.** It is 68 lines and global by design.

## Test plan

- Frontend, in `make check`:
  - the import-list test;
  - the widened `styles.test.ts` and `ui/ui.test.ts`;
  - the page tests reading their new files;
  - the budget test counting stylesheets, with the real-line-count proof.
- Outside `make check`:
  - **Built CSS:** build `main` in a git worktree with `node_modules` linked, and build the branch, both with `npm --prefix frontend run build`. Compare the two CSS bundles' rule sets. Only the split `@media` blocks may differ, and they are listed.
  - **Reorder check:** run the reorder script and record its output under Deviations.
  - **Screenshots:** take Playwright screenshots of the pitch, the owner home, and the console, phone and screen in `make demo`, before and after the split. They must match.
- Review reads the move with `git diff --color-moved`.

## Deviations

- (none yet)
