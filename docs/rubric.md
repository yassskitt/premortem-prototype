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
| `layers-import-one-way` | Modules sit in a fixed order and import only from modules before them, with no cycles and no imports inside functions to get around one. When the import graph points one way, a change can only break what sits above it. |
| `one-home-per-decision` | A decision that applies across the app, such as who may see a field or who may write, is made in one module and not repeated in each handler. One place to read is one place to review and one place to fix. |
| `logic-without-transport` | Domain rules take plain values and return a result or a refusal; only the handler touches the request. Rules that never see HTTP can be tested, reused and read on their own. |
| `move-or-change-not-both` | A refactor step either moves code or changes behaviour, never both, and structure comes before behaviour. A pure move can be checked line for line, while a behaviour change mixed into a move hides in the diff. |
| `lifetime-shapes-the-schema` | Data kept for different lengths of time goes in different tables, and the short-lived rows all hang off one parent that cascades. Ending that data is then one delete, and nothing is left behind by accident. |
| `keep-only-what-is-needed` | When personal data has served its purpose it is deleted. What's kept is the outcome, who took part, and counts; no notes, votes or individual answers. Data that no longer exists can't leak. |
| `allow-list-per-audience` | Each audience's response is built from an explicit allow-list, and a new field stays hidden until a list names it. A deny-list leaks every field someone forgets to add. |
| `internal-ids-stay-internal` | The API exposes one stable id for each thing a client knows about, and ids of tables that exist for implementation reasons never appear. Clients then survive changes to the schema. |
| `shape-is-stable` | A response keeps the same keys in every state, and a value that doesn't apply is `null`, not a missing key. Clients branch on values, not on which keys happen to be there. |
| `final-means-final` | Once a record reaches a final state, every write to it is refused with one error, by one guard per entry point. A guard written into each handler misses the next handler. |
| `decide-inside-the-lock` | The check that allows a write runs inside the same lock or conditional update as the write, and is repeated there if the state can change concurrently. A check made outside can be stale by the time the write lands. |
| `together-or-not-at-all` | Rows that only make sense together are created and deleted in one transaction. A failure between them leaves a half-built state no code was written to handle. |
| `identifier-is-not-a-credential` | Knowing someone's identifier, such as an email, a name or an id in a URL, never grants access; a secret does. Identifiers are shared, guessable and typed by anyone. |
| `time-is-injectable` | Code gets the current time from one call that tests can control. Time read any other way makes behaviour that depends on durations untestable or flaky. |
| `fixtures-break-coincidences` | Test data must not make different things equal by chance, such as two id sequences that happen to match. A coincidence in a fixture lets a mix-up pass every test. |
| `patches-prove-they-bite` | A test that patches a name shows the patch takes effect: make the patch do nothing and the test fails. A patch on the wrong module silently stops simulating anything. |
| `destructive-migrations-state-their-reason` | A migration that deletes data records why that's safe and what would make it unsafe. The reason expires (mock data becomes real), and an unrecorded reason can't be revisited. |
