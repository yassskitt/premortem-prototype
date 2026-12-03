---
name: spec
description: Write a short spec and get approval before building a non-trivial feature. Use when a request adds behavior, touches the API, or has unclear edge cases.
---

# Spec before build

Do not write implementation code in this skill. The output is a short spec the human approves.

1. Read the relevant code first. Don't ask questions the repo answers.
2. Ask at most three clarifying questions, once, only if the answer changes the design.
3. Write `docs/specs/<slug>.md`, under one page:
   - **Goal**: one sentence on what a user can do afterward.
   - **Acceptance criteria**: a checklist, each item phrased so a test can pass or fail it.
   - **Edge cases**: invalid input, empty state, permissions, concurrent writes.
   - **Out of scope**: what you are deliberately not doing.
   - **Test plan**: which acceptance criteria get backend tests and which get frontend tests.
4. Stop and ask for approval. After approval, build against the checklist and tick items as tests prove them.
