---
name: review
description: Review the current changes against the ledger of past findings. Use after a meaningful change, before opening a PR.
---

# Ledger-based review

Read-only. Report and update the ledger; don't fix anything in this pass.

## Step 0: read the ledger first

Read `docs/reviews/LEDGER.md` before any code. Anything under **Accepted risk**, **Deferred** or **Not applicable** is closed and stays unmentioned unless one of these happened, in which case name the entry and say what changed:

1. Its stated trigger fired.
2. New evidence changes its severity.
3. The reason for accepting it no longer holds.

## Step 1: scope to the change

Review `git diff main...HEAD` plus new dependencies and migrations. Don't re-audit the whole tree.

## Step 2: what to look for, in priority order

1. Things that could end the project: committed secrets, missing authorization or CSRF checks, unvalidated input reaching the database or shell.
2. Irreversible data loss: destructive migrations, multi-step writes with no transaction.
3. Things that will hurt in the next milestone, tied to what is being built next.
4. Everything else: usually leave it out.

Style and formatting are the linter's job. Skip them. A reviewer told to find problems will always find something, so report only what affects correctness, security or the next milestone.

## Step 3: report

- At most five findings. Each has a file and line, why it matters here, and the smallest fix.
- Give each an urgency: **Now**, **Before <named milestone>**, **When <trigger>**, or **Not worth it**.
- Say what you couldn't assess (production config, real traffic, whether backups restore).
- Update `docs/reviews/LEDGER.md` and append nothing else.
