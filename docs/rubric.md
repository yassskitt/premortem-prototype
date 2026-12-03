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
| `wrong-not-more` | A finding says the code is wrong: a bug, a broken rule here, a test that can't fail. "It could also do X" is a preference, not a finding. |
| `claims-settle-in-code` | A spec, a commit message or a reply to a finding is where a claim starts, not where it's settled. Check it against the code before acting on it. |
