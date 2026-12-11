# Speed up `make check`

Issue: #68 · Depends on: none · Builder: agent · Status: queued

## Summary

- `make check` is the one command CI, Claude's Stop hook and people run. Today its steps run one after another: lint, typecheck, migration check, backend tests, frontend tests.
- After this, the independent steps run side by side and the backend tests run across CPU cores, so the whole command finishes within 30 seconds on a warm checkout, locally and on GitHub's runner.
- Nothing is dropped: the same lint rules, type check, migration check and tests still run, and a failure in any step still fails `make check` with that step's output.
- Whatever still won't fit in 30 seconds is reported with timings, not hidden by deleting tests.

## Goal

A developer, Claude's Stop hook or a pull request's CI run can run `make check` and get a pass or fail within 30 seconds.

## Assumptions

- The 30 seconds covers `make check` on a machine where `make install` has already run, not installation. CI's dependency install is cached already and is timed separately.
- "Warm" means the second run in a checkout (caches such as ruff's and Vite's are filled), on the GitHub `ubuntu-latest` runner or a typical developer laptop.
- CI's separate `npm run build` step is outside the 30 seconds; it is not part of `make check`.
- Parallel output is acceptable if each step's output stays together and failures name the step.
- No existing test is deleted or skipped. If the target can't be met that way, the build reports where the time goes and the person decides what to cut.

## Strategy (engineering choices)

- **Measure first.** Time each step (`ruff`, `tsc`, `makemigrations --check`, `pytest`, `vitest`) and record the numbers in this spec's Deviations, so the work targets the slow step rather than guessing.
- **Run independent steps concurrently.** `lint`, `typecheck`, the migration check, backend tests and frontend tests don't depend on each other. `check` runs them in parallel with Make's `-j` (via a `.NOTPARALLEL`-safe layout so single-target commands like `make test` still work), buffering output per step (`--output-sync=target`) so logs don't interleave. Any failure makes `make check` exit non-zero.
- **Parallelize the backend tests** with `pytest-xdist` (`-n auto`) added to `backend/requirements-dev.txt`. Django's test database is SQLite, which pytest-django clones per worker. The build must check that tests which start subprocesses or bind ports (`config/test_dev.py`, `test_tunnel.py`) pick free ports and don't collide across workers.
- **Trim wasted time inside tests** only where it is pure waiting (fixed `time.sleep` calls in tests), by replacing it with polling on the condition. Assertions stay the same.
- Rejected: skipping tests locally or in the Stop hook (reduces coverage; the request rules it out), and running only tests affected by a change (needs dependency tracking and risks missing a break).

## Acceptance criteria

- [ ] On a warm checkout, `make check` completes in 30 seconds or less on the CI runner. *Proven by the CI job log's recorded step time and a timed local run.*
- [ ] `make check` still runs ruff lint, ruff format check, `tsc`, `makemigrations --check`, the full backend suite and the full frontend suite; the number of collected backend and frontend tests is not lower than before the change.
- [ ] A failing lint rule, type error, missing migration, failing backend test or failing frontend test each makes `make check` exit non-zero and prints that step's output.
- [ ] `make lint`, `make typecheck` and `make test` still work on their own.
- [ ] Backend tests pass repeatedly when run in parallel (three consecutive runs, no flaky collisions on ports or files).
- [ ] The Stop hook (`.claude/hooks/stop_check.sh`) still sees the failing output when `make check` fails. No edit to `.claude/` is needed; if one is, it's raised instead of worked around.
- [ ] CLAUDE.md-stated commands (`make check`, single-test commands) keep working unchanged.

## Edge cases

- **Two failures at once**: both steps' output appears, each under its own step, not interleaved.
- **Single-core runner**: `-n auto` falls back to one worker; correct, just slower.
- **Tests that share state** (files, ports, the database file) fail under parallelism: fix the test to isolate, never serialize the whole suite silently.
- **Missing `make install`**: the Stop hook's existing "run `make install` first" message is unchanged; the new xdist dependency arrives through `make install`.
- **Cold cache** (first run, clean CI cache) may exceed 30 seconds; the criterion is for warm runs.

## Out of scope

- **Anything that reduces coverage of critical paths**: the request excludes it; no tests are removed, skipped or sampled.
- **Faster dependency installation or the `npm run build` step in CI**: not part of `make check`.
- **Changing what `make check` checks** (new linters, coverage tooling): a different request.
- **Editing `.github/workflows/` or `.claude/`**: human-owned. If CI needs a change to meet 30 seconds (for example a cache), it's raised in the pull request.

## Test plan

- **Backend tests**: none new for behavior. The existing suite is the proof, run in parallel three times. If the build adds a helper for free ports in `test_dev.py` or `test_tunnel.py`, those tests keep their current assertions.
- **Frontend tests**: none; existing vitest suite unchanged (vitest already uses worker threads).
- **Outside `make check`**:
  - `time make check` on a warm checkout, locally, with the result noted in Deviations.
  - The CI job's log for `make check` on this spec's pull request, showing 30 seconds or less.
  - Deliberately break one thing per step (a lint error, a type error, a missing migration, a failing test of each kind) and confirm a non-zero exit with that step's output, then revert.
  - Compare collected test counts before and after.

## Deviations

- (none yet)
