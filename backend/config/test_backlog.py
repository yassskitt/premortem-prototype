"""Tests for scripts/backlog.py, the queue behind `make backlog`.

Each test builds a small git repository whose `main` is copied to `origin/main`, with fixed
names and commit times so approval order doesn't depend on the clock or the machine's git
config.
"""

import importlib.util
import json
import os
import subprocess
import sys
from pathlib import Path

import pytest

BACKLOG_PATH = Path(__file__).resolve().parent.parent.parent / "scripts" / "backlog.py"

_spec = importlib.util.spec_from_file_location("backlog", BACKLOG_PATH)
backlog = importlib.util.module_from_spec(_spec)
# Registered before running it: dataclasses look the module up by name.
sys.modules["backlog"] = backlog
_spec.loader.exec_module(backlog)


def header(depends="none", builder="agent", status="queued", issue="none"):
    return f"Issue: {issue} · Depends on: {depends} · Builder: {builder} · Status: {status}"


def spec_text(line):
    return f"# Spec: something\n\n{line}\n\n**Summary.** Text.\n" if line else "# Spec\n\nText.\n"


class Repo:
    def __init__(self, path: Path):
        self.path = path
        self.clock = 1_700_000_000
        self.git("init", "-q", "-b", "main")

    def git(self, *args):
        env = {
            **os.environ,
            "GIT_AUTHOR_NAME": "Test",
            "GIT_AUTHOR_EMAIL": "test@example.com",
            "GIT_COMMITTER_NAME": "Test",
            "GIT_COMMITTER_EMAIL": "test@example.com",
            "GIT_AUTHOR_DATE": f"{self.clock} +0000",
            "GIT_COMMITTER_DATE": f"{self.clock} +0000",
            "GIT_CONFIG_GLOBAL": os.devnull,
            "GIT_CONFIG_NOSYSTEM": "1",
        }
        return subprocess.run(  # noqa: S603
            ["git", *args],  # noqa: S607
            cwd=self.path,
            env=env,
            check=True,
            capture_output=True,
            text=True,
        ).stdout

    def commit(self, files: dict[str, str]):
        """Write the specs and commit them together, one day after the last commit."""
        self.clock += 86_400
        for slug, line in files.items():
            path = self.path / "docs" / "specs" / f"{slug}.md"
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(spec_text(line))
        self.git("add", "-A")
        self.git("commit", "-q", "-m", "specs")
        self.git("update-ref", "refs/remotes/origin/main", "HEAD")

    def run(self, capsys):
        code = backlog.main(["--repo", str(self.path)])
        out = capsys.readouterr()
        return code, out.out, out.err


@pytest.fixture
def repo(tmp_path):
    return Repo(tmp_path)


def section(out, title):
    lines = out.splitlines()
    start = lines.index(title) + 1
    body = []
    for line in lines[start:]:
        if not line.startswith("  "):
            break
        body.append(line.strip())
    return body


def test_buildable_specs_are_ordered_by_approval(repo, capsys):
    repo.commit({"second": header()})
    repo.commit({"third": header()})
    # Approved later, but listed first alphabetically: order must come from the commit time.
    repo.commit({"a-latest": header()})
    code, out, _ = repo.run(capsys)
    assert code == 0
    assert [line.split(" ")[1] for line in section(out, "Buildable, in order:")] == [
        "second",
        "third",
        "a-latest",
    ]


def test_specs_approved_together_are_ordered_by_path(repo, capsys):
    repo.commit({"zeta": header(), "alpha": header(), "mid": header()})
    _, out, _ = repo.run(capsys)
    assert [line.split(" ")[1] for line in section(out, "Buildable, in order:")] == [
        "alpha",
        "mid",
        "zeta",
    ]


def test_a_later_edit_does_not_change_the_approval_time(repo, capsys):
    repo.commit({"first": header()})
    repo.commit({"second": header()})
    repo.commit({"first": header(issue="#3")})
    _, out, _ = repo.run(capsys)
    assert [line.split(" ")[1] for line in section(out, "Buildable, in order:")] == [
        "first",
        "second",
    ]


def test_an_unbuilt_dependency_blocks_and_a_built_one_releases(repo, capsys):
    repo.commit({"base": header(), "feature": header(depends="base")})
    _, out, _ = repo.run(capsys)
    assert section(out, "Blocked:") == ["feature: waits on base, not built yet"]
    assert [line.split(" ")[1] for line in section(out, "Buildable, in order:")] == ["base"]

    repo.commit({"base": header(status="built")})
    _, out, _ = repo.run(capsys)
    assert section(out, "Blocked:") == ["(none)"]
    assert [line.split(" ")[1] for line in section(out, "Buildable, in order:")] == ["feature"]


def test_built_specs_are_not_listed(repo, capsys):
    repo.commit({"done": header(status="built")})
    _, out, _ = repo.run(capsys)
    assert "done" not in out


def test_a_spec_for_a_person_is_never_buildable(repo, capsys):
    repo.commit({"deploy": header(builder="person")})
    _, out, _ = repo.run(capsys)
    assert section(out, "Buildable, in order:") == ["(none)"]
    assert section(out, "Blocked:") == ["deploy: built by a person (Builder: person)"]


def test_an_unknown_dependency_blocks(repo, capsys):
    repo.commit({"feature": header(depends="missing-spec")})
    _, out, _ = repo.run(capsys)
    assert section(out, "Blocked:") == ["feature: unknown spec in Depends on: missing-spec"]


def test_a_spec_without_a_header_is_not_queued_but_counts_as_built(repo, capsys):
    repo.commit({"old-slice": None, "feature": header(depends="old-slice")})
    _, out, _ = repo.run(capsys)
    assert [line.split(" ")[1] for line in section(out, "Buildable, in order:")] == ["feature"]
    assert section(out, "No header, not queued (count as built when depended on):") == ["old-slice"]


def test_a_malformed_header_is_reported_and_not_queued(repo, capsys):
    repo.commit(
        {
            "broken": "Issue: none · Depends on: none · Builder: robot · Status: queued",
            "feature": header(depends="broken"),
        }
    )
    _, out, _ = repo.run(capsys)
    assert section(out, "Header line doesn't parse, not queued:") == ["docs/specs/broken.md"]
    assert section(out, "Blocked:") == [
        "feature: depends on broken, whose header line doesn't parse"
    ]
    assert section(out, "Buildable, in order:") == ["(none)"]


def test_specs_on_a_branch_are_not_approved(repo, capsys):
    repo.commit({"approved": header()})
    repo.git("checkout", "-q", "-b", "draft")
    path = repo.path / "docs" / "specs" / "unapproved.md"
    path.write_text(spec_text(header()))
    repo.git("add", "-A")
    repo.git("commit", "-q", "-m", "draft")
    _, out, _ = repo.run(capsys)
    assert "unapproved" not in out


def test_a_spec_edited_on_a_branch_reads_as_main_has_it(repo, capsys):
    repo.commit({"feature": header()})
    repo.git("checkout", "-q", "-b", "build")
    (repo.path / "docs" / "specs" / "feature.md").write_text(spec_text(header(status="built")))
    _, out, _ = repo.run(capsys)
    assert [line.split(" ")[1] for line in section(out, "Buildable, in order:")] == ["feature"]


def test_a_shallow_clone_is_refused(repo, tmp_path, capsys):
    repo.commit({"one": header()})
    repo.commit({"two": header()})
    clone = tmp_path / "clone"
    subprocess.run(  # noqa: S603
        ["git", "clone", "-q", "--depth", "1", f"file://{repo.path}", str(clone)],  # noqa: S607
        check=True,
        capture_output=True,
    )
    code = backlog.main(["--repo", str(clone)])
    err = capsys.readouterr().err
    assert code == 1
    assert "shallow clone" in err


def test_a_missing_ref_is_refused(tmp_path, capsys):
    Repo(tmp_path)
    code = backlog.main(["--repo", str(tmp_path)])
    assert code == 1
    assert "git fetch origin main" in capsys.readouterr().err


def run_json(repo, capsys):
    code = backlog.main(["--repo", str(repo.path), "--json"])
    assert code == 0
    return json.loads(capsys.readouterr().out)


def test_json_lists_buildable_specs_in_order_with_their_issue(repo, capsys):
    repo.commit({"second": header(issue="#12")})
    repo.commit({"a-later": header()})
    queue = run_json(repo, capsys)
    assert queue["buildable"] == [
        {
            "slug": "second",
            "path": "docs/specs/second.md",
            "issue": 12,
            "approved_at": 1_700_086_400,
        },
        {
            "slug": "a-later",
            "path": "docs/specs/a-later.md",
            "issue": None,
            "approved_at": 1_700_172_800,
        },
    ]


def test_json_lists_blocked_and_malformed_specs_and_leaves_out_headerless(repo, capsys):
    repo.commit(
        {
            "old-slice": None,
            "broken": "Issue: none · Depends on: none · Builder: robot · Status: queued",
            "deploy": header(builder="person", depends="base"),
            "base": header(),
        }
    )
    queue = run_json(repo, capsys)
    assert [s["slug"] for s in queue["buildable"]] == ["base"]
    assert queue["blocked"] == [
        {
            "slug": "deploy",
            "reasons": ["built by a person (Builder: person)", "waits on base, not built yet"],
        }
    ]
    assert queue["malformed"] == [{"path": "docs/specs/broken.md"}]
    assert set(queue) == {"buildable", "blocked", "malformed"}
