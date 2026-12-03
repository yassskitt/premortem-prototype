# How the AI workflow works

Every rule in an agent setup is one of two kinds:

- **Advisory**: written in a prompt, `CLAUDE.md` or a skill. The model reads it and decides. It usually complies, with no guarantee.
- **Enforced**: configured in the harness (hooks, deny rules) or outside it (CI, branch protection). It happens whatever the model decides.

This repo uses advisory rules for judgment and enforced rules for anything that can't have exceptions.

## Rule inventory

| Rule | Kind | Mechanism |
| --- | --- | --- |
| Run the checks before saying done | Enforced | Stop hook runs `make check` and blocks on failure |
| The same checks gate merging | Enforced | `ci.yml` runs `make check` |
| Don't edit guardrails, workflows or `.env` | Enforced | `PreToolUse` hook (`guard_paths.py`), deny rules |
| Don't edit applied migrations | Enforced | Same hook; new migration files are allowed |
| No network tools or force pushes | Enforced | Deny rules in `.claude/settings.json` |
| Ask before commit, push, open a PR | Enforced | `ask` rules |
| A person approves the merge | Enforced | Branch protection (set up per repo) |
| Write a spec for non-trivial features | Advisory | `/spec` skill |
| Review the diff, don't re-raise closed findings | Advisory | `/review` skill and the ledger |
| Keep validation in views, no `csrf_exempt` | Advisory, backed by a test | `CLAUDE.md`; `test_writes_require_a_csrf_token` fails if CSRF is disabled |
| Cut releases | Human only | `/release` has `disable-model-invocation: true` |

If you keep adding emphasis to an advisory line and the agent still misses it, promote it to an enforced rule. If an enforced rule is only a preference, demote it.

## Principles

1. **Tell the agent what it can't see.** `CLAUDE.md` holds the verify commands, conventions that aren't obvious from the code, and anything that has had to be corrected twice. It stays short; the agent reads the code for everything else.
2. **Give it a check that returns pass or fail.** One command, `make check`, is the definition of good for the agent, for CI and for humans. See [ADR 0001](adr/0001-one-check-command.md).
3. **Enforce what can't bend.** See [ADR 0002](adr/0002-hooks-over-prose.md).
4. **Keep the human's judgment where it matters.** The agent proposes; CI verifies; a person approves. See [ADR 0003](adr/0003-agent-proposes-ci-verifies.md).
5. **Review with memory.** The ledger records what was found, fixed, accepted and deferred, with the condition that would reopen each. A review that re-raises settled items stops being read.
6. **Be honest about AI involvement.** The PR template asks which parts the agent wrote and what the author verified.

## Deliberately not here

- No multi-agent orchestration, scheduled agents or parallel sessions. They solve problems a demo this size doesn't have.
- No test-coverage target. The tests exist to pin behavior that matters, including a CSRF guardrail.
- No custom framework or abstraction layers for the agent's benefit.
