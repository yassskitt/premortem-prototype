#!/usr/bin/env python3
"""Decide how much of a pull request claude-review.yml reviews, and print it as GITHUB_OUTPUT.

- `skip`: the head commit already has a trusted passing verdict.
- `incremental`: review only the change since `base`, the newest earlier commit with a trusted
  verdict.
- `full`: anything else, including any failed call.

A verdict is the `review-verdict` commit status the workflow writes after its gate. Anyone who
can push a workflow can write a status, so one is trusted only when the run it links to is
`claude-review.yml` on that same commit, ended the same way, and used the base branch's copy of
the workflow.

`docs_only` says whether every changed file is documentation that no test reads.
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
DOCS = "docs/"
# frontend/src/tokens.test.ts reads the design tokens, so a change there can fail a test.
TESTED_DOCS = "docs/design/"


class Scope(NamedTuple):
    mode: str
    base: str
    docs_only: bool


def trusted_verdict(repo: str, sha: str, workflow_blob: str) -> str | None:
    """The state of the trusted `review-verdict` on `sha`, or None if it has none."""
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
            and blob(repo, sha) == workflow_blob
        ):
            return status["state"]
    return None


def blob(repo: str, ref: str) -> str:
    return ci_review.gh_api(f"repos/{repo}/contents/{WORKFLOW}?ref={ref}")["sha"]


def review_mode(repo: str, number: int, head: str, base_sha: str) -> tuple[str, str]:
    commits = [c["sha"] for c in ci_review.all_pages(f"repos/{repo}/pulls/{number}/commits")]
    # The head moves when a push lands after the event; review it all rather than guess.
    if len(commits) >= COMMITS_LIMIT or commits[-1] != head:
        return "full", ""
    workflow_blob = blob(repo, base_sha)
    head_verdict = trusted_verdict(repo, head, workflow_blob)
    if head_verdict == "success":
        return "skip", ""
    if head_verdict == "failure":
        return "full", ""
    for sha in reversed(commits[:-1]):
        if trusted_verdict(repo, sha, workflow_blob) is not None:
            return "incremental", sha
    return "full", ""


def is_docs_only(files: list[Any]) -> bool:
    if not files or len(files) >= FILES_LIMIT:
        return False
    paths = [f["filename"] for f in files] + [
        f["previous_filename"] for f in files if f.get("previous_filename")
    ]
    return all(p.startswith(DOCS) and not p.startswith(TESTED_DOCS) for p in paths)


def scope(repo: str, number: int, head: str, base_sha: str) -> Scope:
    try:
        mode, base = review_mode(repo, number, head, base_sha)
    except CiReviewError:
        mode, base = "full", ""
    try:
        docs_only = is_docs_only(ci_review.all_pages(f"repos/{repo}/pulls/{number}/files"))
    except CiReviewError:
        docs_only = False
    return Scope(mode, base, docs_only)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--repo", required=True, help="owner/name")
    parser.add_argument("--pr", required=True, type=int)
    parser.add_argument("--head", required=True, help="the pull request's head SHA")
    parser.add_argument("--base", required=True, help="the base branch's SHA")
    args = parser.parse_args(argv)
    result = scope(args.repo, args.pr, args.head, args.base)
    print(f"mode={result.mode}\nbase={result.base}\ndocs_only={str(result.docs_only).lower()}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
