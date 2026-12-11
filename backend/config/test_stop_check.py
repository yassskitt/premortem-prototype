"""Tests for the Stop hook (.claude/hooks/stop_check.sh) and check_once.sh, which it runs.

Each test runs the real hook in a throwaway repository, with `make` replaced by a script that
records each call and exits with the status the test sets.
"""

import os
import subprocess
from pathlib import Path

import pytest

from config.test_backlog import Repo

HOOKS = Path(__file__).resolve().parent.parent.parent / ".claude" / "hooks"


def install(root):
    """What the hook looks for before it runs anything: it skips, saying so, without them."""
    ruff = root / "backend" / ".venv" / "bin" / "ruff"
    ruff.parent.mkdir(parents=True)
    ruff.write_text("")
    ruff.chmod(0o755)
    (root / "frontend" / "node_modules").mkdir(parents=True)


@pytest.fixture
def repo(tmp_path):
    root = tmp_path / "repo"
    root.mkdir()
    repo = Repo(root)
    (root / ".gitignore").write_text("backend/.venv/\nfrontend/node_modules/\n")
    (root / "app.py").write_text("one\n")
    install(root)
    repo.git("add", "-A")
    repo.git("commit", "-q", "-m", "start")

    bin_dir = tmp_path / "bin"
    bin_dir.mkdir()
    fake_make = bin_dir / "make"
    fake_make.write_text('#!/bin/sh\necho "$@" >> "$MAKE_LOG"\nexit "${MAKE_STATUS:-0}"\n')
    fake_make.chmod(0o755)
    repo.log = tmp_path / "make.log"
    repo.bin = bin_dir
    return repo


def stop(repo, cwd=None, status=0):
    """Run the Stop hook; return its exit code and how many times it ran `make`."""
    root = cwd or repo.path
    env = {
        **os.environ,
        "CLAUDE_PROJECT_DIR": str(root),
        "PATH": f"{repo.bin}{os.pathsep}{os.environ['PATH']}",
        "MAKE_LOG": str(repo.log),
        "MAKE_STATUS": str(status),
        "GIT_CONFIG_GLOBAL": os.devnull,
        "GIT_CONFIG_NOSYSTEM": "1",
    }
    before = makes(repo)
    result = subprocess.run(  # noqa: S603
        [str(HOOKS / "stop_check.sh")], cwd=root, env=env, capture_output=True, text=True
    )
    return result.returncode, makes(repo) - before


def makes(repo):
    return len(repo.log.read_text().splitlines()) if repo.log.exists() else 0


def edit(repo, name="app.py", text="two\n"):
    (repo.path / name).write_text(text)


def test_a_clean_tree_runs_nothing(repo):
    assert stop(repo) == (0, 0)


def test_the_same_files_run_make_check_once(repo):
    edit(repo)
    assert stop(repo) == (0, 1)
    assert stop(repo) == (0, 0)


@pytest.mark.parametrize(
    "change",
    [
        lambda r: edit(r, text="three\n"),
        lambda r: edit(r, "new.py", "new\n"),
        lambda r: (r.path / "app.py").unlink(),
    ],
    ids=["edited", "new file", "deleted"],
)
def test_changed_files_run_it_again(repo, change):
    edit(repo)
    stop(repo)
    change(repo)
    assert stop(repo) == (0, 1)


def test_an_ignored_file_does_not_count_as_a_change(repo):
    edit(repo)
    stop(repo)
    (repo.path / "frontend" / "node_modules" / "pkg.js").write_text("x\n")
    assert stop(repo) == (0, 0)


def test_committing_files_that_passed_does_not_run_it_again(repo):
    edit(repo)
    stop(repo)
    repo.git("commit", "-qam", "two")
    result = subprocess.run(  # noqa: S603
        [str(HOOKS / "check_once.sh")],
        cwd=repo.path,
        env={
            **os.environ,
            "CLAUDE_PROJECT_DIR": str(repo.path),
            "PATH": f"{repo.bin}{os.pathsep}{os.environ['PATH']}",
            "MAKE_LOG": str(repo.log),
        },
        capture_output=True,
        text=True,
    )
    assert (result.returncode, makes(repo)) == (0, 1)
    assert result.stdout == "make check already passed on these files.\n"


def test_a_failure_blocks_and_records_no_pass(repo):
    edit(repo)
    assert stop(repo, status=2) == (2, 1)
    assert stop(repo, status=2) == (2, 1)
    assert stop(repo) == (0, 1)


def test_a_worktree_keeps_its_own_stamp(repo, tmp_path):
    # In a worktree .git is a file, not a directory; its stamp sits in its own git directory.
    other = tmp_path / "other"
    repo.git("worktree", "add", "-q", "--detach", str(other))
    install(other)
    edit(repo)
    assert stop(repo) == (0, 1)
    (other / "app.py").write_text("two\n")
    assert stop(repo, cwd=other) == (0, 1)
    assert stop(repo, cwd=other) == (0, 0)
    assert stop(repo) == (0, 0)
