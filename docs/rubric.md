# Rubric

The standard every change is held to. Building holds its work to these rules; review grades through them and cites a rule by its name in a finding. Names are permanent: a rule that stops applying is deleted, never renamed, so old findings still point at something.

Each rule is one line with its reason, because a rule with its reason gets applied where it was meant and not only where it was written.

| Name | Rule |
| --- | --- |
| `tests-can-fail` | A test earns its place by failing for a plausible bug. Delete the line of code it names and it should go red; a test that stays green proves nothing and hides the gap. |
| `spec-is-the-target` | The approved spec says what must be true; how is the builder's call. A departure is written under the spec's **Deviations** with its reason, so review measures the code against what was actually agreed. |
| `scope-exact-both-ways` | Build what the spec asks and stop. No extras, which nobody approved, and no silent cuts, which leave "done" untrue. A cut that seems necessary is asked about, not made. |
| `guards-need-a-path` | Defensive code (a fallback, a retry, an `if x is None`) stays only if something in the current code can produce that state. A guard against the impossible hides a broken invariant and gets copied. |
| `reuse-before-adding` | Look for an existing helper, test or fixture before writing a new one. A second copy is a second place to fix. |
| `validate-at-the-edge` | Input is checked in the view and refused with `400 {"error": "..."}`. The model layer only ever sees valid data, so there is one place to read for what is accepted. |
| `repository-is-the-world` | Code, tests, comments and commit messages explain the code, not the process that made it. A comment naming a spec, a review or an agent has no reader once it merges. |
| `rules-trace-to-a-mandate` | Agents don't add rules to `CLAUDE.md`, skills or docs unless a person asked for that rule. A rule drawn from one observation binds every later session and loses the context it came from. |
| `bar-matches-stage` | The ledger's Stage line, as `main` has it, sets what blocks a merge, so a demo isn't held to a production bar. At Demo, a Fix now is only something that doesn't work for someone using it as intended, loses data, commits a secret, can harm the person's machine or accounts, lets someone past what the app is meant to refuse them (sign-in, authorization, CSRF), or breaks a rule in `CLAUDE.md`. Docs (files under `docs/` and the README; skills and `CLAUDE.md` count as code) block only when a spec can't be built as written or, built as written, would fail its own acceptance criteria or a condition above, or when a doc sets two rules no one can both follow or misstates what a control does. Below the bar, a finding is Ledger only if it breaks a named rule in this rubric, with the ledger's Next milestone as its trigger, and Dismiss otherwise. When the Stage line moves past Demo, that stage's bar is written here first. |
| `demo-shows-the-feature` | A change that adds or alters a phase extends the demo scenario (`backend/pressday/demo.py`) so the cast acts in it and `test_demo.py` reaches it. A feature the demo can't show can't be reviewed by watching it. |
| `wrong-not-more` | A finding says the code is wrong: a bug, a broken rule here, a test that can't fail. "It could also do X" is a preference, not a finding. |
| `claims-settle-in-code` | A spec, a commit message or a reply to a finding is where a claim starts, not where it's settled. Check it against the code before acting on it. |
