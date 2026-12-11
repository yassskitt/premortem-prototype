"""Tests for scripts/ci_review.py, which saves a pull request's CI review for `make ci-review`.

GitHub is replaced by a fake that answers each REST path the script asks for, so the tests
show which endpoints it reads and what it makes of their answers.
"""

import importlib.util
import sys
from pathlib import Path

import pytest

from config.test_backlog import Repo

SCRIPT_PATH = Path(__file__).resolve().parent.parent.parent / "scripts" / "ci_review.py"

_spec = importlib.util.spec_from_file_location("ci_review", SCRIPT_PATH)
ci_review = importlib.util.module_from_spec(_spec)
sys.modules["ci_review"] = ci_review
_spec.loader.exec_module(ci_review)

HEAD = "a" * 40
BRANCH = "claude/build-thing"
URL = "https://github.com/acme/app.git"
BASE = "repos/acme/app"
PULLS = f"{BASE}/pulls?head=acme:{BRANCH}&state=open"
RUNS = f"{BASE}/commits/{HEAD}/check-runs?check_name=review"
STARTED, COMPLETED = "2026-12-11T20:52:19Z", "2026-12-11T20:53:26Z"


def comments_page(page):
    return f"{BASE}/issues/7/comments?per_page=100&page={page}"


def comment(created_at="2026-12-11T20:53:20Z", login="github-actions[bot]", body="Fix now: x", n=1):
    return {"id": n, "created_at": created_at, "user": {"login": login}, "body": body}


def check_run(status="completed", conclusion="failure", started=STARTED, completed=COMPLETED, n=1):
    return {
        "id": n,
        "status": status,
        "conclusion": conclusion,
        "started_at": started,
        "completed_at": completed,
    }


class FakeGitHub:
    def __init__(self):
        self.answers = {
            PULLS: [{"number": 7, "head": {"sha": HEAD}}],
            RUNS: {"check_runs": [check_run()]},
            comments_page(1): [comment()],
        }
        self.asked = []

    def __call__(self, path):
        self.asked.append(path)
        return self.answers[path]


@pytest.fixture
def github(monkeypatch):
    fake = FakeGitHub()
    monkeypatch.setattr(ci_review, "gh_api", fake)
    return fake


def fetch(tmp_path, branch=BRANCH, head=HEAD, url=URL):
    return ci_review.fetch(tmp_path, branch, head, url)


def refusal(tmp_path, **kwargs):
    with pytest.raises(ci_review.CiReviewError) as error:
        fetch(tmp_path, **kwargs)
    return str(error.value)


def test_saves_the_review_posted_during_the_run(github, tmp_path):
    out, number, verdict = fetch(tmp_path)
    assert out == tmp_path / "pr" / "claude-build-thing-ci-review.md"
    assert (number, verdict) == ("7", "FAILURE")
    assert out.read_text() == (
        f"ci-review {HEAD}\npr 7\ncheck FAILURE\nposted 2026-12-11T20:53:20Z\n\nFix now: x\n"
    )


def test_a_passing_review_is_saved_as_success(github, tmp_path):
    github.answers[RUNS] = {"check_runs": [check_run(conclusion="success")]}
    _, _, verdict = fetch(tmp_path)
    assert verdict == "SUCCESS"


def test_an_ssh_remote_names_the_same_repository(github, tmp_path):
    fetch(tmp_path, url="git@github.com:acme/app.git")
    assert github.asked[0] == PULLS


def test_main_is_refused(github, tmp_path):
    assert "on main" in refusal(tmp_path, branch="main")


def test_no_open_pull_request_is_refused(github, tmp_path):
    github.answers[PULLS] = []
    assert refusal(tmp_path) == f"no open pull request for {BRANCH}"


def test_a_pull_request_at_another_commit_is_refused(github, tmp_path):
    github.answers[PULLS] = [{"number": 7, "head": {"sha": "b" * 40}}]
    assert (
        refusal(tmp_path)
        == "the pull request is at bbbbbbb but HEAD is aaaaaaa; push or pull first"
    )


def test_no_review_yet_is_refused(github, tmp_path):
    github.answers[RUNS] = {"check_runs": []}
    assert refusal(tmp_path) == "pull request #7 has no review check yet"


@pytest.mark.parametrize("status", ["queued", "in_progress", "waiting", "requested", "pending"])
def test_a_review_still_running_is_refused(github, tmp_path, status):
    github.answers[RUNS] = {"check_runs": [check_run(status=status, conclusion=None)]}
    assert f"is {status}; run this again" in refusal(tmp_path)


@pytest.mark.parametrize("conclusion", ["cancelled", "timed_out", "neutral", "skipped"])
def test_a_review_without_a_verdict_is_refused(github, tmp_path, conclusion):
    github.answers[RUNS] = {"check_runs": [check_run(conclusion=conclusion)]}
    assert f"ended {conclusion.upper()} without a verdict" in refusal(tmp_path)


@pytest.mark.parametrize("newest_first", [True, False])
def test_the_newest_run_is_the_one_read(github, tmp_path, newest_first):
    newer = check_run(
        conclusion="success",
        started="2026-12-11T21:00:00Z",
        completed="2026-12-11T21:01:00Z",
        n=2,
    )
    older = check_run(conclusion="failure", n=1)
    runs = [newer, older] if newest_first else [older, newer]
    github.answers[RUNS] = {"check_runs": runs}
    github.answers[comments_page(1)] = [comment(created_at="2026-12-11T21:00:00Z")]
    _, _, verdict = fetch(tmp_path)
    assert verdict == "SUCCESS"


def test_no_comment_during_the_run_is_refused(github, tmp_path):
    github.answers[comments_page(1)] = [
        comment(created_at="2026-12-11T20:50:00Z"),
        comment(created_at="2026-12-11T20:54:00Z", n=2),
        comment(login="yassskitt", n=3),
    ]
    assert "posted no comment during its run" in refusal(tmp_path)


def test_the_newest_comment_inside_the_run_wins(github, tmp_path):
    github.answers[comments_page(1)] = [
        comment(created_at="2026-12-11T20:52:30Z", body="early", n=1),
        comment(created_at="2026-12-11T20:53:00Z", body="late", n=2),
        comment(created_at="2026-12-11T20:53:10Z", login="someone", body="person", n=3),
    ]
    out, _, _ = fetch(tmp_path)
    assert out.read_text().endswith("\n\nlate\n")


def test_a_review_comment_on_a_later_page_is_found(github, tmp_path):
    github.answers[comments_page(1)] = [
        comment(created_at="2026-12-11T10:00:00Z", login="someone", n=i) for i in range(100)
    ]
    github.answers[comments_page(2)] = [comment(body="on page two", n=200)]
    out, _, _ = fetch(tmp_path)
    assert out.read_text().endswith("\n\non page two\n")


def test_missing_gh_is_refused(monkeypatch, capsys):
    monkeypatch.setattr(ci_review.shutil, "which", lambda name: None)
    assert ci_review.main() == 1
    assert "gh not found" in capsys.readouterr().err


def test_main_reads_the_branch_and_remote_from_git(github, tmp_path, monkeypatch, capsys):
    repo = Repo(tmp_path)
    repo.commit({"one": None})
    repo.git("checkout", "-q", "-b", BRANCH)
    repo.git("remote", "add", "origin", URL)
    head = repo.git("rev-parse", "HEAD").strip()
    github.answers[f"{BASE}/pulls?head=acme:{BRANCH}&state=open"] = [
        {"number": 7, "head": {"sha": head}}
    ]
    github.answers[f"{BASE}/commits/{head}/check-runs?check_name=review"] = {
        "check_runs": [check_run(conclusion="success")]
    }
    monkeypatch.setattr(ci_review.shutil, "which", lambda name: "/usr/bin/gh")
    monkeypatch.chdir(tmp_path)
    assert ci_review.main() == 0
    out = capsys.readouterr().out
    assert "nothing to fix: the review passed" in out
    saved = tmp_path / ".git" / "pr" / "claude-build-thing-ci-review.md"
    assert saved.read_text().startswith(f"ci-review {head}\n")


def test_a_passing_review_with_no_comment_has_nothing_to_fix(github, tmp_path):
    github.answers[RUNS] = {"check_runs": [check_run(conclusion="success")]}
    github.answers[comments_page(1)] = []
    out, number, verdict = fetch(tmp_path)
    assert (out, number, verdict) == (None, "7", "SUCCESS")
    assert not (tmp_path / "pr").exists()


def test_main_says_a_skipped_review_passed(github, tmp_path, monkeypatch, capsys):
    repo = Repo(tmp_path)
    repo.commit({"one": None})
    repo.git("checkout", "-q", "-b", BRANCH)
    repo.git("remote", "add", "origin", URL)
    head = repo.git("rev-parse", "HEAD").strip()
    github.answers[f"{BASE}/pulls?head=acme:{BRANCH}&state=open"] = [
        {"number": 7, "head": {"sha": head}}
    ]
    github.answers[f"{BASE}/commits/{head}/check-runs?check_name=review"] = {
        "check_runs": [check_run(conclusion="success")]
    }
    github.answers[comments_page(1)] = []
    monkeypatch.setattr(ci_review.shutil, "which", lambda name: "/usr/bin/gh")
    monkeypatch.chdir(tmp_path)
    assert ci_review.main() == 0
    assert capsys.readouterr().out == f"the review of {head[:7]} passed with nothing to fix\n"
    assert not (tmp_path / ".git" / "pr").exists()
