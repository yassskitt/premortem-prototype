# Speed up `make check`

Issue: #68 · Depends on: none · Builder: agent · Status: built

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

- [x] On a warm checkout, `make check` takes about 35 seconds on the CI runner, with no hard ceiling, because the runner's speed varies. (Was 30 seconds; see Deviations.) *Proven by the CI job logs:* the same code's "Run make check" step took 34 s in job 150378136911 (run 48897042585, on 81303c2) and 51 s in job 150379681590 (run 48897482135, on c79c8fb), down from about 130 s before. A timed local run on 4 cores took 31-41 s.
- [x] `make check` still runs ruff lint, ruff format check, `tsc`, `makemigrations --check`, the full backend suite and the full frontend suite; the number of collected backend and frontend tests is not lower than before the change.
- [x] A failing lint rule, type error, missing migration, failing backend test or failing frontend test each makes `make check` exit non-zero and prints that step's output.
- [x] `make lint`, `make typecheck` and `make test` still work on their own.
- [x] Backend tests pass repeatedly when run in parallel (three consecutive runs, no flaky collisions on ports or files).
- [x] The Stop hook (`.claude/hooks/stop_check.sh`) still sees the failing output when `make check` fails. No edit to `.claude/` is needed; if one is, it's raised instead of worked around.
- [x] CLAUDE.md-stated commands (`make check`, single-test commands) keep working unchanged.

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
  - The CI job's log for `make check` on this spec's pull request, with its time recorded.
  - Deliberately break one thing per step (a lint error, a type error, a missing migration, a failing test of each kind) and confirm a non-zero exit with that step's output, then revert.
  - Compare collected test counts before and after.

## Deviations

- **The target is about 35 seconds, not 30: the person's decision, given in the build session's chat.** 30 seconds wasn't reachable without cutting backend work, and the person chose to accept about 35 seconds over the options below. The builder then proposed a 45-second ceiling and the person confirmed it. Two CI runs of the same code then took 34 s and 51 s, so the person chose, in the same chat, to drop the hard ceiling. No test was cut. Measured on a 4-core cloud container with warm caches:
  - Before, serially: ruff 0.05 s, `tsc` 0.7 s, `makemigrations --check` 0.4 s, `pytest` 112 s (654 passed, 1 skipped), `vitest` 9-11 s (215 passed). `make check`: 130 s.
  - After: `pytest -n auto` alone takes 29-38 s, and `make check` takes 31-41 s across eight runs, with the backend suite as the floor.
  - Where the backend time goes: almost none of it is waiting. About 60 s of the 112 s is fixture setup that builds rooms through the API, led by `test_correction.py` (28 s), `test_board.py` (14 s) and `test_vote.py` (9 s), plus `test_demo.py` (14 s). Profiling one file shows the time inside the views' database queries, about 30 queries per request.
  - Options the person weighed: build those fixtures' state directly instead of through the API, which changes what the setup exercises; cut the views' query count, which is an application change; or accept 31-41 s.
- **Mechanism.** The spec said `check` would use Make's `-j` with `--output-sync=target` and a `.NOTPARALLEL`-safe layout. Instead, `make check` runs `scripts/check.sh`, which starts the five steps as separate `make` targets side by side. Reasons:
  - GNU Make 4.3 (the container's and the CI image's) only has the global `.NOTPARALLEL`.
  - `--output-sync` needs Make 4.0, and macOS ships 3.81.
  - With `--output-sync` a fast failure prints first and can scroll out of the Stop hook's last 60 lines. The script prints passing steps first and failing ones last, each whole under a `==> <step>` heading.
- **`make test`** is now `migrations backend-test frontend-test`, the same three commands as before, as separate targets. It still runs them one after another.
- **SQLite under xdist:** the test database is in-memory, so each worker gets its own. pytest-django doesn't clone a file. No test needed a port or file fix: the subprocess and server tests already bind port 0 and use `tmp_path`.
- **No `time.sleep` was trimmed.** The only sleeps in test code are a simulated delay that `test_tunnel.py` tests, and pauses inside the child programs `test_dev.py` starts. Neither is pure waiting.
- **Frontend:** Vitest now uses `pool: "vmForks"`. jsdom setup per file was over half of its time; the suite drops from about 9 s to 3.7 s, with the same 215 tests. `vmThreads`, just as fast, was tried first. In CI, Node aborted with "illegal access" while shutting down a worker thread, after every test had passed. `vmForks` runs in child processes instead.
- **Missing xdist:** a venv made before this change lacks pytest-xdist, so `make backend-test` says to run `make install` instead of failing with pytest's "unrecognized arguments: -n". The Stop hook only checks for `ruff` and `node_modules`. It still reports that case as a failed check, with that message, rather than skipping. Changing that would mean editing `.claude/hooks/stop_check.sh`, which is the person's call.
