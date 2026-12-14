"""Tests for scripts/review_scope.py, which tells claude-review.yml how much of a pull request
to review: none of it, the change since the last trusted verdict, or all of it.

GitHub is replaced by a fake that answers each REST path the script asks for.
"""

import sys
from pathlib import Path

import pytest

SCRIPTS = Path(__file__).resolve().parent.parent.parent / "scripts"
sys.path.insert(0, str(SCRIPTS))
import ci_review  # noqa: E402
import review_scope  # noqa: E402

REPO = "acme/app"
BASE = f"repos/{REPO}"
WORKFLOW = ".github/workflows/claude-review.yml"
BASE_SHA = "b" * 40
GOOD_BLOB, BAD_BLOB = "1" * 40, "2" * 40
# Commit SHAs that share no characters with run ids or blobs, so nothing matches by chance.
C1, C2, C3 = "c" * 40, "d" * 40, "e" * 40


def page(path, n=1):
    return f"{path}?per_page=100&page={n}"


def run_url(run_id):
    return f"https://github.com/{REPO}/actions/runs/{run_id}"


class FakeGitHub:
    """Three commits, C1 oldest and C3 the head, no verdicts, one code file changed."""

    def __init__(self):
        self.answers = {
            page(f"{BASE}/pulls/7/commits"): [{"sha": C1}, {"sha": C2}, {"sha": C3}],
            page(f"{BASE}/pulls/7/files"): [{"filename": "backend/app.py"}],
            f"{BASE}/contents/{WORKFLOW}?ref={BASE_SHA}": {"sha": GOOD_BLOB},
        }
        for sha in (C1, C2, C3):
            self.answers[page(f"{BASE}/commits/{sha}/statuses")] = []
            self.answers[f"{BASE}/contents/{WORKFLOW}?ref={sha}"] = {"sha": GOOD_BLOB}
        self.asked = []

    def __call__(self, path):
        self.asked.append(path)
        if path not in self.answers:
            raise ci_review.CiReviewError(f"no answer for {path}")
        return self.answers[path]

    def verdict(self, sha, state, run_id, **run):
        """A status on `sha` written by a genuine claude-review.yml run, unless `run` says not."""
        self.answers[page(f"{BASE}/commits/{sha}/statuses")] = [
            {"context": "review-verdict", "state": state, "target_url": run_url(run_id)}
        ]
        self.answers[f"{BASE}/actions/runs/{run_id}"] = {
            "path": WORKFLOW,
            "head_sha": sha,
            "conclusion": state,
            "event": "pull_request",
            "pull_requests": [{"number": 7, "base": {"ref": "main"}}],
            **run,
        }


@pytest.fixture
def github(monkeypatch):
    fake = FakeGitHub()
    monkeypatch.setattr(ci_review, "gh_api", fake)
    return fake


def scope():
    return review_scope.scope(REPO, 7, C3, BASE_SHA, "main")


def test_no_verdicts_means_a_full_review(github):
    assert scope() == review_scope.Scope("full", "", False, "")


def test_a_trusted_success_on_the_head_skips(github):
    github.verdict(C3, "success", 501)
    assert scope().mode == "skip"


def test_a_trusted_failure_on_the_head_reviews_in_full(github):
    github.verdict(C3, "failure", 501)
    github.verdict(C1, "success", 401)
    assert scope() == review_scope.Scope("full", "", False, "")


@pytest.mark.parametrize("state", ["success", "failure"])
def test_an_earlier_verdict_makes_it_incremental(github, state):
    github.verdict(C1, state, 401)
    assert scope() == review_scope.Scope("incremental", C1, False, "")


def test_the_newest_earlier_verdict_is_the_base(github):
    github.verdict(C1, "success", 401)
    github.verdict(C2, "failure", 402)
    assert scope().base == C2


def test_250_commits_means_a_full_review(github):
    commits = [{"sha": f"{i:040x}"} for i in range(249)] + [{"sha": C3}]
    github.verdict(C3, "success", 501)
    github.answers[page(f"{BASE}/pulls/7/commits")] = commits[:100]
    github.answers[page(f"{BASE}/pulls/7/commits", 2)] = commits[100:200]
    github.answers[page(f"{BASE}/pulls/7/commits", 3)] = commits[200:]
    assert scope().mode == "full"


def test_a_failed_call_means_a_full_review(github):
    github.verdict(C1, "success", 401)
    del github.answers[f"{BASE}/actions/runs/401"]
    assert scope() == review_scope.Scope("full", "", False, "")


@pytest.mark.parametrize(
    "forgery",
    [
        {"path": ".github/workflows/forge.yml"},
        {"head_sha": C2},
        {"conclusion": "failure"},
        {"event": "push"},
        {"pull_requests": []},
        {"pull_requests": [{"number": 8, "base": {"ref": "main"}}]},
        {"pull_requests": [{"number": 7, "base": {"ref": "feature"}}]},
        {
            "pull_requests": [
                {"number": 7, "base": {"ref": "main"}},
                {"number": 8, "base": {"ref": "feature"}},
            ]
        },
    ],
    ids=[
        "another workflow",
        "another commit",
        "another conclusion",
        "another event",
        "no pull request",
        "another pull request",
        "another base",
        "also for a pull request into another base",
    ],
)
def test_a_status_whose_run_disagrees_is_ignored(github, forgery):
    github.verdict(C3, "success", 501, **forgery)
    github.verdict(C1, "success", 401)
    assert scope() == review_scope.Scope("incremental", C1, False, "")


def test_a_status_from_a_changed_workflow_is_ignored(github):
    github.verdict(C3, "success", 501)
    github.answers[f"{BASE}/contents/{WORKFLOW}?ref={C3}"] = {"sha": BAD_BLOB}
    assert scope().mode == "full"


def test_any_workflow_copy_trusts_a_status_from_a_changed_workflow(github):
    github.verdict(C3, "success", 501)
    github.answers[f"{BASE}/contents/{WORKFLOW}?ref={C3}"] = {"sha": BAD_BLOB}
    assert review_scope.scope(REPO, 7, C3, BASE_SHA, "main", any_workflow_copy=True).mode == "skip"


def test_any_workflow_copy_still_ignores_a_status_whose_run_disagrees(github):
    github.verdict(C3, "success", 501, head_sha=C2)
    assert review_scope.scope(REPO, 7, C3, BASE_SHA, "main", any_workflow_copy=True).mode == "full"


def test_main_passes_any_workflow_copy(github, capsys):
    github.verdict(C3, "success", 501)
    github.answers[f"{BASE}/contents/{WORKFLOW}?ref={C3}"] = {"sha": BAD_BLOB}
    argv = ["--repo", REPO, "--pr", "7", "--head", C3, "--base", BASE_SHA, "--base-ref", "main"]
    review_scope.main([*argv, "--any-workflow-copy"])
    assert capsys.readouterr().out.startswith("mode=skip\n")


@pytest.mark.parametrize(
    "target_url",
    [None, "https://example.com/elsewhere", "https://github.com/other/repo/actions/runs/501"],
)
def test_a_status_that_names_no_run_here_is_ignored(github, target_url):
    github.verdict(C3, "success", 501)
    github.answers[page(f"{BASE}/commits/{C3}/statuses")][0]["target_url"] = target_url
    assert scope().mode == "full"


def test_a_status_with_another_context_is_ignored(github):
    github.verdict(C3, "success", 501)
    github.answers[page(f"{BASE}/commits/{C3}/statuses")][0]["context"] = "check"
    assert scope().mode == "full"


SPEC = {"filename": "docs/specs/a.md"}
TOKENS = {"filename": "docs/design/advance-edition/tokens.json"}


@pytest.mark.parametrize(
    "files",
    [
        [SPEC, {"filename": "docs/specs/b.md"}],
        [TOKENS, {"filename": "docs/design/design-reference/specs/Mitigate.md"}],
        [SPEC, TOKENS],
    ],
    ids=["specs", "design reference", "specs and design reference"],
)
def test_specs_and_design_reference_are_not_reviewed(github, files):
    github.answers[page(f"{BASE}/pulls/7/files")] = files
    assert scope() == review_scope.Scope("skip", "", False, "reference")


def test_specs_skip_even_when_the_head_failed(github):
    github.verdict(C3, "failure", 501)
    github.answers[page(f"{BASE}/pulls/7/files")] = [SPEC]
    assert scope().mode == "skip"


@pytest.mark.parametrize(
    ("files", "docs_only"),
    [
        ([SPEC, {"filename": "docs/adr/b.md"}], True),
        ([{"filename": "docs/adr/b.md"}], True),
        ([{"filename": "docs/product/plan.md"}, {"filename": "README.md"}], True),
        ([{"filename": "CLAUDE.md"}], False),
        ([{"filename": ".claude/skills/x/SKILL.md"}], False),
        ([{"filename": "frontend/README.md"}], False),
        ([SPEC, {"filename": "scripts/x.py"}], False),
        ([{"filename": "docs/specs/x.md", "previous_filename": "backend/x.md"}], False),
        ([{"filename": "docs/adr/x.md", "previous_filename": "backend/x.md"}], False),
        ([], False),
    ],
    ids=[
        "spec and adr",
        "adr",
        "product doc and readme",
        "CLAUDE.md",
        "skill",
        "another readme",
        "spec and code",
        "renamed from code into specs",
        "renamed from code into docs",
        "no files",
    ],
)
def test_docs_are_judged_by_the_docs_bar(github, files, docs_only):
    github.answers[page(f"{BASE}/pulls/7/files")] = files
    result = scope()
    assert result.mode == "full"
    assert result.docs_only is docs_only


def test_every_page_of_files_counts(github):
    github.answers[page(f"{BASE}/pulls/7/files")] = [SPEC] * 100
    github.answers[page(f"{BASE}/pulls/7/files", 2)] = [{"filename": "frontend/a.ts"}]
    assert scope() == review_scope.Scope("full", "", False, "")


def test_3000_files_are_neither_skipped_nor_docs(github, monkeypatch):
    monkeypatch.setattr(review_scope, "FILES_LIMIT", 2)
    github.answers[page(f"{BASE}/pulls/7/files")] = [SPEC] * 2
    assert scope() == review_scope.Scope("full", "", False, "")


def test_a_passed_head_says_so(github):
    github.verdict(C3, "success", 501)
    assert scope() == review_scope.Scope("skip", "", False, "passed")


def test_main_prints_github_outputs(github, capsys):
    github.verdict(C1, "success", 401)
    github.answers[page(f"{BASE}/pulls/7/files")] = [{"filename": "docs/adr/a.md"}]
    code = review_scope.main(
        ["--repo", REPO, "--pr", "7", "--head", C3, "--base", BASE_SHA, "--base-ref", "main"]
    )
    assert code == 0
    assert capsys.readouterr().out == f"mode=incremental\nbase={C1}\ndocs_only=true\nreason=\n"


def test_a_head_that_moved_since_the_event_is_reviewed_in_full(github):
    github.verdict(C2, "success", 402)
    assert review_scope.scope(REPO, 7, C2, BASE_SHA, "main").mode == "full"


def test_a_failed_files_call_still_works_out_the_mode(github):
    github.verdict(C1, "success", 401)
    del github.answers[page(f"{BASE}/pulls/7/files")]
    assert scope() == review_scope.Scope("incremental", C1, False, "")
