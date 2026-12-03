---
name: spec
description: Write a short spec, fact-check it against the code and get approval before building a non-trivial feature. Use when a request adds behavior, touches the API, or has unclear edge cases.
---

# Spec before build

The output is a spec a person approves, and no implementation code. The loop asks a person for judgment in three places: approving the spec, approving any change to guardrails, and confirming a promotion to production. Everything else they do is running a host command. Write the spec to be approved in a minute.

1. Read the code the request touches first. A question the repository answers isn't a question for the person.
2. Ask at most three questions, once, and only where the answer changes the design. What the app should do is the person's call. Engineering choices are yours; note them in the spec.
3. Write `docs/specs/<slug>.md`, under one page:
   - **Summary**: up to five lines for the approver, in the app's terms rather than the code's.
   - **Goal**: one sentence on what a user can do afterward.
   - **Acceptance criteria**: a checklist, each item phrased so a test can pass or fail it.
   - **Edge cases**: invalid input, empty state, permissions, concurrent writes.
   - **Out of scope**: each cut with its reason. Scope is measured against the request in both directions: nothing the request doesn't need, and nothing it needs left out in silence.
   - **Test plan**: which criteria get backend tests, which get frontend tests, and which can only be proven outside `make check`, and how.
   - **Deviations**: `- (none yet)`. `/build` records departures from the spec here.
4. Fact-check the spec before anyone reads it. Launch a subagent with no context from this conversation, give it the spec's path, and ask it to check every concrete claim against the code: files, functions, settings, endpoints, and how the libraries involved behave. Give it the spec, not your reasoning, so it judges the text rather than your intent. It reports what's false or can't work as written. Fix what holds up in the code, and note anything you dismissed and why.
5. Stop and ask for approval. Show the summary and what the fact-check changed. After approval, run `/build`.
