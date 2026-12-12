"""Tests for scripts/open-pr.sh, the script behind `make pr`.

Each test runs a copy of the script in a throwaway repository with a real bare remote, so the
push is real. `gh` is a fake that records each call and answers what the script asks: whether a
pull request is open (and a draft), and which checks `main` requires.
"""

import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

import pytest

from config.test_backlog import Repo

SCRIPT = Path(__file__).resolve().parent.parent.parent / "scripts" / "open-pr.sh"
BRANCH = "feature"

FAKE_GH = """#!{python}
import json, os, sys
args = sys.argv[1:]
with open(os.environ["GH_LOG"], "a") as log:
    log.write(json.dumps(args) + "\\n")
if args[:2] == ["pr", "list"]:
    print(os.environ.get("GH_OPEN_PR", ""))
elif args[:1] == ["api"] and "protection/required_status_checks" in args[1]:
    print("check\\nreview\\nguardrails\\nspec-gate")
"""


@pytest.fixture
def repo(tmp_path):
    remote = tmp_path / "remote.git"
    subprocess.run(["git", "init", "-q", "--bare", str(remote)], check=True)  # noqa: S603, S607
    root = tmp_path / "repo"
    root.mkdir()
    repo = Repo(root)
    (root / "scripts").mkdir()
    shutil.copy(SCRIPT, root / "scripts" / "open-pr.sh")
    repo.git("add", "-A")
    repo.git("commit", "-q", "-m", "start")
    repo.git("remote", "add", "origin", str(remote))
    repo.git("checkout", "-q", "-b", BRANCH)
    repo.remote = remote

    bin_dir = tmp_path / "bin"
    bin_dir.mkdir()
    gh = bin_dir / "gh"
    gh.write_text(FAKE_GH.format(python=sys.executable))
    gh.chmod(0o755)
    repo.bin = bin_dir
    repo.log = tmp_path / "gh.log"
    return repo


def write_body(repo):
    body = repo.path / ".git" / "pr" / f"{BRANCH}.md"
    body.parent.mkdir()
    body.write_text("Add the thing\n\nWhat and why.\n")


def make_pr(repo, open_pr=""):
    """Run the script; return the `gh` calls it made, as `gh` subcommand words and flags."""
    env = {
        **os.environ,
        "PATH": f"{repo.bin}{os.pathsep}{os.environ['PATH']}",
        "GH_LOG": str(repo.log),
        "GH_OPEN_PR": open_pr,
        "GIT_CONFIG_GLOBAL": os.devnull,
        "GIT_CONFIG_NOSYSTEM": "1",
    }
    result = subprocess.run(  # noqa: S603
        [str(repo.path / "scripts" / "open-pr.sh")],
        cwd=repo.path,
        env=env,
        capture_output=True,
        text=True,
    )
    assert result.returncode == 0, result.stderr
    calls = [json.loads(line) for line in repo.log.read_text().splitlines()]
    return [c for c in calls if c[0] != "api"]


def pushed(repo):
    return repo.git("ls-remote", str(repo.remote), BRANCH).split()[:1] == [
        repo.git("rev-parse", "HEAD").strip()
    ]


def kinds(calls):
    return [" ".join(c[:2]) for c in calls]


def test_without_a_body_it_opens_a_draft_and_no_auto_merge(repo):
    calls = make_pr(repo)
    assert pushed(repo)
    assert kinds(calls) == ["pr list", "pr create"]
    assert "--draft" in calls[1]
    assert calls[1][calls[1].index("--title") + 1] == BRANCH


def test_without_a_body_and_a_draft_open_it_only_pushes(repo):
    calls = make_pr(repo, open_pr="7 true")
    assert pushed(repo)
    assert kinds(calls) == ["pr list"]


def test_with_a_body_it_marks_the_draft_ready_before_auto_merge(repo):
    write_body(repo)
    calls = make_pr(repo, open_pr="7 true")
    assert kinds(calls) == ["pr list", "pr edit", "pr ready", "pr merge"]
    assert calls[2][2] == "7"
    assert "--auto" in calls[3]


def test_with_a_body_and_a_ready_pull_request_it_does_not_mark_it_ready(repo):
    write_body(repo)
    calls = make_pr(repo, open_pr="7 false")
    assert kinds(calls) == ["pr list", "pr edit", "pr merge"]


def test_with_a_body_and_no_pull_request_it_opens_one_ready(repo):
    write_body(repo)
    calls = make_pr(repo)
    assert kinds(calls) == ["pr list", "pr create", "pr merge"]
    assert "--draft" not in calls[1]
    assert calls[1][calls[1].index("--title") + 1] == "Add the thing"
