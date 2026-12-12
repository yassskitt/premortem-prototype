"""Tests for scripts/backlog_status.py, which writes the backlog into the pinned Backlog issue.

GitHub is replaced by a fake that answers each REST path the script asks for and records the
one write, and the clock is fixed, so the tests show the body it writes and when it writes
nothing.
"""

import importlib.util
import sys
from datetime import UTC, datetime
from pathlib import Path

import pytest

from config.test_backlog import Repo, header

SCRIPT_PATH = Path(__file__).resolve().parent.parent.parent / "scripts" / "backlog_status.py"

_spec = importlib.util.spec_from_file_location("backlog_status", SCRIPT_PATH)
backlog_status = importlib.util.module_from_spec(_spec)
sys.modules["backlog_status"] = backlog_status
_spec.loader.exec_module(backlog_status)

URL = "https://github.com/acme/app.git"
BASE = "repos/acme/app"
STATUS_ISSUES = f"{BASE}/issues?labels=backlog-status&state=open&per_page=100&page=1"
BUILDS = f"{BASE}/issues?labels=agent-build&state=open&per_page=100&page=1"
NOW = datetime(2026, 12, 11, 15, 30, tzinfo=UTC)
ISSUE = 41  # far from any pull request number below


def files_page(number):
    return f"{BASE}/pulls/{number}/files?per_page=100&page=1"


def status_issue(number=ISSUE, pull_request=False):
    item = {"number": number, "title": "Backlog", "labels": [{"name": "backlog-status"}]}
    if pull_request:
        item["pull_request"] = {"url": "x"}
    return item


def build_pr(number, created_at="2026-12-11T12:00:00Z", needs_person=False):
    labels = [{"name": "agent-build"}] + ([{"name": "needs-person"}] if needs_person else [])
    return {
        "number": number,
        "title": f"Build {number}",
        "html_url": f"https://github.com/acme/app/pull/{number}",
        "created_at": created_at,
        "labels": labels,
        "pull_request": {"url": "x"},
    }


class FakeGitHub:
    def __init__(self):
        self.answers = {STATUS_ISSUES: [status_issue()], BUILDS: []}
        self.writes = []

    def __call__(self, path, method="GET", body=None):
        if method != "GET":
            self.writes.append((method, path, body))
            return {}
        answer = self.answers[path]
        if isinstance(answer, Exception):
            raise answer
        return answer


@pytest.fixture
def github(monkeypatch):
    fake = FakeGitHub()
    monkeypatch.setattr(backlog_status, "gh_api", fake)
    monkeypatch.setattr(backlog_status, "now", lambda: NOW)
    return fake


@pytest.fixture
def repo(tmp_path):
    return Repo(tmp_path)


def written_body(github, repo):
    assert backlog_status.update(repo.path, "origin/main", URL) == ISSUE
    assert len(github.writes) == 1
    method, path, body = github.writes[0]
    assert (method, path) == ("PATCH", f"{BASE}/issues/{ISSUE}")
    return body


def section(body, title):
    """The lines under one `## title` heading, up to the next heading or the Updated line."""
    lines = body.splitlines()
    start = lines.index(f"## {title}") + 1
    out = []
    for line in lines[start:]:
        if line.startswith("## ") or line.startswith("Updated "):
            break
        if line:
            out.append(line)
    return out


def link(slug):
    return f"[`{slug}`](https://github.com/acme/app/blob/main/docs/specs/{slug}.md)"


def test_writes_each_section_in_order(github, repo):
    repo.commit({"done": header(status="built")})
    repo.commit({"first": header(depends="done")})
    repo.commit({"second": header(), "waits": header(depends="first")})
    repo.commit({"broken": "Issue: whatever"})
    plain_issue = {k: v for k, v in build_pr(9).items() if k != "pull_request"}
    github.answers[BUILDS] = [build_pr(7, needs_person=True), plain_issue, build_pr(8)]
    github.answers[files_page(7)] = [{"filename": "scripts/x.py"}]
    github.answers[files_page(8)] = [{"filename": "README.md"}]

    body = written_body(github, repo)

    headings = [line for line in body.splitlines() if line.startswith("## ")]
    assert headings == [
        "## Built",
        "## In progress",
        "## Buildable, in order",
        "## Blocked",
        "## Malformed",
    ]
    assert section(body, "Built") == [f"- {link('done')}"]
    assert section(body, "In progress") == [
        "- [#7 Build 7](https://github.com/acme/app/pull/7), open 3 h · *needs a person*",
        "- [#8 Build 8](https://github.com/acme/app/pull/8), open 3 h",
    ]
    assert section(body, "Buildable, in order") == [f"1. {link('first')}", f"2. {link('second')}"]
    assert section(body, "Blocked") == [f"- {link('waits')}: waits on first, not built yet"]
    assert section(body, "Malformed") == ["- `docs/specs/broken.md`"]
    assert body.splitlines()[-1] == "Updated 2026-12-11 15:30 UTC"


def test_empty_sections_say_none(github, repo):
    repo.commit({"plain": None})
    body = written_body(github, repo)
    for title in ("Built", "In progress", "Buildable, in order", "Blocked", "Malformed"):
        assert section(body, title) == ["(none)"]


def test_a_spec_an_open_build_changes_is_not_buildable(github, repo):
    repo.commit({"taken": header(), "free": header()})
    github.answers[BUILDS] = [build_pr(7)]
    github.answers[files_page(7)] = [{"filename": "docs/specs/taken.md"}]

    body = written_body(github, repo)

    assert section(body, "Buildable, in order") == [f"1. {link('free')}"]


def test_age_reads_in_minutes_hours_or_days(github, repo):
    repo.commit({"plain": None})
    github.answers[BUILDS] = [
        build_pr(7, created_at="2026-12-11T15:05:00Z"),
        build_pr(8, created_at="2026-12-08T15:30:00Z"),
    ]
    github.answers[files_page(7)] = []
    github.answers[files_page(8)] = []

    body = written_body(github, repo)

    assert [line.split(", ")[-1] for line in section(body, "In progress")] == [
        "open 25 min",
        "open 3 days",
    ]


@pytest.mark.parametrize(
    ("issues", "message"),
    [
        ([], "found 0"),
        ([status_issue(41), status_issue(42)], r"found 2 \(#41, #42\)"),
        ([status_issue(9, pull_request=True)], "found 0"),
    ],
    ids=["none", "two", "only-a-pull-request"],
)
def test_refuses_without_exactly_one_backlog_issue(github, repo, issues, message):
    repo.commit({"plain": None})
    github.answers[STATUS_ISSUES] = issues

    with pytest.raises(backlog_status.StatusError, match=message):
        backlog_status.update(repo.path, "origin/main", URL)
    assert github.writes == []


def test_an_api_failure_writes_nothing(github, repo):
    repo.commit({"plain": None})
    github.answers[BUILDS] = [build_pr(7)]
    github.answers[files_page(7)] = backlog_status.StatusError("gh api GET failed: 502")

    with pytest.raises(backlog_status.StatusError, match="502"):
        backlog_status.update(repo.path, "origin/main", URL)
    assert github.writes == []


def test_main_exits_non_zero_and_names_the_problem(github, repo, capsys):
    repo.commit({"plain": None})
    repo.git("remote", "add", "origin", URL)
    github.answers[STATUS_ISSUES] = []

    assert backlog_status.main(["--repo", str(repo.path)]) == 1
    assert "expected one open issue labelled backlog-status" in capsys.readouterr().err


def test_main_reports_the_issue_it_updated(github, repo, capsys):
    repo.commit({"plain": None})
    repo.git("remote", "add", "origin", URL)

    assert backlog_status.main(["--repo", str(repo.path)]) == 0
    assert capsys.readouterr().out == f"updated the Backlog issue, #{ISSUE}\n"
    assert len(github.writes) == 1
