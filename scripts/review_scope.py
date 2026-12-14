#!/usr/bin/env python3
"""Decide how much of a pull request claude-review.yml reviews, and print it as GITHUB_OUTPUT.

- `skip`: every changed file is a spec or design reference (`reason=reference`), or the head
  commit already has a trusted passing verdict (`reason=passed`).
- `incremental`: review only the change since `base`, the newest earlier commit with a trusted
  verdict.
- `full`: anything else, including any failed call.

A verdict is the `review-verdict` commit status the workflow writes after its gate. Anyone who
can push a workflow can write a status, so one is trusted only when the run it links to is
`claude-review.yml` on that same commit, ended the same way, used the base branch's copy of the
workflow, and ran for this pull request into this base and for no pull request into another.
A run for another pull request on the same commit reviewed it against a different base, so its
verdict says nothing about this one.

`--any-workflow-copy` drops the base-copy condition. claude-review.yml passes it only for a
label other than review-deps, where the job never runs the reviewer and only repeats the head's
verdict: a pull request that changes the workflow runs its own copy anyway, and guardrails.yml
holds it for a person, so the condition would only turn its passed review red on every label.

Specs (`docs/specs/`) and the design reference (`docs/design/`) get no review: spec-gate.yml holds
new specs and changed acceptance criteria for a person, and the design reference is large and
mostly reference material. `docs_bar` says whether every other changed file is documentation
as the rubric's `bar-matches-stage` counts it (under `docs/`, or the README), to be judged by the
docs bar. Skills and CLAUDE.md count as code.
It is not called `docs_only`: a claude-review.yml that still reads `docs_only`
skipped the review when it was true, and must see nothing rather than skip every doc.
"""

from __future__ import annotations  # macOS ships Python 3.9, which needs this for `X | None`.

import argparse
import re
import sys
from typing import Any, NamedTuple

import ci_review
from ci_review import CiReviewError

CONTEXT = "review-verdict"
WORKFLOW = ".github/workflows/claude-review.yml"
# GitHub lists at most 250 commits and 3000 files for a pull request; past that, the list is cut.
COMMITS_LIMIT = 250
FILES_LIMIT = 3000
UNREVIEWED = ("docs/specs/", "docs/design/")
DOCS = "docs/"
README = "README.md"


class Scope(NamedTuple):
    mode: str
    base: str
    docs_bar: bool
    reason: str


def for_this_pull_request(run: dict[str, Any], number: int, base_ref: str) -> bool:
    pulls = run.get("pull_requests") or []
    return (
        run.get("event") == "pull_request"
        and any(p["number"] == number for p in pulls)
        and all(p["base"]["ref"] == base_ref for p in pulls)
    )


def trusted_verdict(
    repo: str, sha: str, workflow_blob: str | None, number: int, base_ref: str
) -> str | None:
    """The state of the trusted `review-verdict` on `sha`, or None if it has none.

    `workflow_blob` None trusts a verdict from any copy of the workflow.
    """
    run_link = re.compile(rf"^https://[^/]+/{re.escape(repo)}/actions/runs/(\d+)(?:/|$)")
    for status in ci_review.all_pages(f"repos/{repo}/commits/{sha}/statuses"):
        if status.get("context") != CONTEXT or status.get("state") not in ("success", "failure"):
            continue
        match = run_link.match(status.get("target_url") or "")
        if match is None:
            continue
        run = ci_review.gh_api(f"repos/{repo}/actions/runs/{match.group(1)}")
        if (
            run.get("path") == WORKFLOW
            and run.get("head_sha") == sha
            and run.get("conclusion") == status["state"]
            and for_this_pull_request(run, number, base_ref)
            and (workflow_blob is None or blob(repo, sha) == workflow_blob)
        ):
            return status["state"]
    return None


def blob(repo: str, ref: str) -> str:
    return ci_review.gh_api(f"repos/{repo}/contents/{WORKFLOW}?ref={ref}")["sha"]


def review_mode(
    repo: str, number: int, head: str, base_sha: str, base_ref: str, any_workflow_copy: bool = False
) -> tuple[str, str]:
    commits = [c["sha"] for c in ci_review.all_pages(f"repos/{repo}/pulls/{number}/commits")]
    # The head moves when a push lands after the event; review it all rather than guess.
    if len(commits) >= COMMITS_LIMIT or commits[-1] != head:
        return "full", ""
    workflow_blob = None if any_workflow_copy else blob(repo, base_sha)
    head_verdict = trusted_verdict(repo, head, workflow_blob, number, base_ref)
    if head_verdict == "success":
        return "skip", ""
    if head_verdict == "failure":
        return "full", ""
    for sha in reversed(commits[:-1]):
        if trusted_verdict(repo, sha, workflow_blob, number, base_ref) is not None:
            return "incremental", sha
    return "full", ""


def changed_paths(files: list[Any]) -> list[str] | None:
    """Every path the pull request touches, old names of renamed files included, or None when
    the list is empty or may have been cut short."""
    if not files or len(files) >= FILES_LIMIT:
        return None
    return [f["filename"] for f in files] + [
        f["previous_filename"] for f in files if f.get("previous_filename")
    ]


def is_unreviewed(paths: list[str]) -> bool:
    return all(p.startswith(UNREVIEWED) for p in paths)


def is_docs(paths: list[str]) -> bool:
    return all(p.startswith(DOCS) or p == README for p in paths)


def scope(
    repo: str, number: int, head: str, base_sha: str, base_ref: str, any_workflow_copy: bool = False
) -> Scope:
    try:
        paths = changed_paths(ci_review.all_pages(f"repos/{repo}/pulls/{number}/files"))
    except CiReviewError:
        paths = None
    if paths is not None and is_unreviewed(paths):
        return Scope("skip", "", False, "reference")
    try:
        mode, base = review_mode(repo, number, head, base_sha, base_ref, any_workflow_copy)
    except CiReviewError:
        mode, base = "full", ""
    docs_bar = paths is not None and is_docs(paths)
    return Scope(mode, base, docs_bar, "passed" if mode == "skip" else "")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--repo", required=True, help="owner/name")
    parser.add_argument("--pr", required=True, type=int)
    parser.add_argument("--head", required=True, help="the pull request's head SHA")
    parser.add_argument("--base", required=True, help="the base branch's SHA")
    parser.add_argument("--base-ref", required=True, help="the base branch's name")
    parser.add_argument(
        "--any-workflow-copy",
        action="store_true",
        help="trust a verdict whatever copy of claude-review.yml the commit has",
    )
    args = parser.parse_args(argv)
    result = scope(args.repo, args.pr, args.head, args.base, args.base_ref, args.any_workflow_copy)
    print(
        f"mode={result.mode}\nbase={result.base}\n"
        f"docs_bar={str(result.docs_bar).lower()}\nreason={result.reason}"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
