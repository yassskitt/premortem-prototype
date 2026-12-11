"""Tests for scripts/check.sh, which runs `make check`'s steps side by side.

Each test runs the real script with `make` replaced by one that prints a line naming the step,
then exits 1 for the steps listed in FAIL_STEPS.
"""

import os
import signal
import subprocess
import time
from pathlib import Path

import pytest

CHECK = Path(__file__).resolve().parent.parent.parent / "scripts" / "check.sh"

# The fake make: its last argument is the step. A step that WAITS_FOR names another one exits
# only once that step has started, so the pair can only finish if the two run at the same time.
FAKE_MAKE = """#!/bin/sh
for step; do :; done
touch "$STARTED/$step"
if [ "$step" = "$WAITER" ]; then
  i=0
  while [ ! -e "$STARTED/$WAITS_FOR" ]; do
    i=$((i + 1)); [ "$i" -gt 50 ] && { echo "$step never saw $WAITS_FOR start"; exit 1; }
    sleep 0.1
  done
fi
echo "output of $step, first line"
echo "output of $step, last line"
case " $FAIL_STEPS " in *" $step "*) exit 1 ;; esac
exit 0
"""


@pytest.fixture
def make_bin(tmp_path):
    bin_dir = tmp_path / "bin"
    bin_dir.mkdir()
    fake = bin_dir / "make"
    fake.write_text(FAKE_MAKE)
    fake.chmod(0o755)
    (tmp_path / "started").mkdir()
    return tmp_path


def check(tmp, *steps, fail=(), waiter="", waits_for=""):
    env = {
        **os.environ,
        "PATH": f"{tmp / 'bin'}{os.pathsep}{os.environ['PATH']}",
        "STARTED": str(tmp / "started"),
        "FAIL_STEPS": " ".join(fail),
        "WAITER": waiter,
        "WAITS_FOR": waits_for,
    }
    return subprocess.run(  # noqa: S603
        [str(CHECK), *steps], env=env, capture_output=True, text=True, timeout=30
    )


def blocks(output):
    """The output split at each step's heading, as (heading, lines under it)."""
    found = []
    for line in output.splitlines():
        if line.startswith("==> "):
            found.append((line, []))
        elif found:
            found[-1][1].append(line)
    return found


def test_every_step_passing_passes(make_bin):
    result = check(make_bin, "lint", "typecheck", "backend-test")
    assert result.returncode == 0
    assert [heading for heading, _ in blocks(result.stdout)] == [
        "==> lint: passed",
        "==> typecheck: passed",
        "==> backend-test: passed",
    ]


def test_the_steps_run_at_the_same_time(make_bin):
    # lint waits until frontend-test, listed after it, has started.
    result = check(make_bin, "lint", "frontend-test", waiter="lint", waits_for="frontend-test")
    assert result.returncode == 0, result.stdout


def test_a_failing_step_fails_and_its_output_comes_last(make_bin):
    result = check(make_bin, "lint", "typecheck", "backend-test", fail=["lint"])
    assert result.returncode != 0
    heading, lines = blocks(result.stdout)[-1]
    assert heading == "==> lint: FAILED"
    assert lines[:2] == ["output of lint, first line", "output of lint, last line"]
    assert result.stdout.splitlines()[-1] == "make check failed: lint"


def test_two_failures_each_print_whole_under_their_own_step(make_bin):
    result = check(make_bin, "lint", "typecheck", "backend-test", fail=["lint", "backend-test"])
    assert result.returncode != 0
    found = blocks(result.stdout)
    assert [heading for heading, _ in found] == [
        "==> typecheck: passed",
        "==> lint: FAILED",
        "==> backend-test: FAILED",
    ]
    assert found[1][1] == ["output of lint, first line", "output of lint, last line"]
    assert found[2][1][:2] == [
        "output of backend-test, first line",
        "output of backend-test, last line",
    ]
    assert result.stdout.splitlines()[-1] == "make check failed: lint backend-test"


def test_an_interrupt_stops_the_steps(make_bin):
    # The fake make records its pid, then waits for a step that never starts.
    env = {
        **os.environ,
        "PATH": f"{make_bin / 'bin'}{os.pathsep}{os.environ['PATH']}",
        "STARTED": str(make_bin / "started"),
        "FAIL_STEPS": "",
        "WAITER": "lint",
        "WAITS_FOR": "never",
    }
    pid_file = make_bin / "lint.pid"
    fake = make_bin / "bin" / "make"
    fake.write_text(fake.read_text().replace("#!/bin/sh\n", f'#!/bin/sh\necho $$ > "{pid_file}"\n'))
    run = subprocess.Popen([str(CHECK), "lint"], env=env)  # noqa: S603
    for _ in range(50):
        if pid_file.exists() and pid_file.read_text().strip():
            break
        time.sleep(0.1)
    run.send_signal(signal.SIGINT)
    assert run.wait(timeout=10) != 0
    step = int(pid_file.read_text())
    for _ in range(20):
        try:
            os.kill(step, 0)
        except ProcessLookupError:
            return
        time.sleep(0.1)
    pytest.fail("the step was still running after the interrupt")
