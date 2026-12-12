#!/usr/bin/env python3
"""Save the CI review of this branch's open pull request to .git/pr/<branch>-ci-review.md.

It reads GitHub through `gh api` REST calls only, so it runs on the host and in a Claude Code
cloud session, which refuses `gh pr` and GraphQL. The file's first line names the commit the
review read, so the fixer can check it against HEAD.
"""

from __future__ import annotations  # macOS ships Python 3.9, which needs this for `X | None`.

import json
import re
import shutil
import subprocess
import sys
from pathlib import Path
from typing import Any

PAGE_SIZE = 100
# claude-review.yml posts with the workflow's token, so its comments come from github-actions.
REVIEW_AUTHOR = "github-actions[bot]"


class CiReviewError(Exception):
    pass


def run(*args: str) -> str:
    result = subprocess.run(args, capture_output=True, text=True, check=False)  # noqa: S603
    if result.returncode != 0:
        raise CiReviewError(f"{' '.join(args[:3])} failed: {result.stderr.strip()}")
    return result.stdout


def gh_api(path: str) -> Any:
    return json.loads(run("gh", "api", path))


def owner_and_repo(url: str) -> tuple[str, str]:
    """`owner/repo` from an https or ssh remote URL."""
    match = re.search(r"[:/]([^/:]+)/([^/]+?)(?:\.git)?/?$", url)
    if match is None:
        raise CiReviewError(f"can't read owner/repo from the origin URL {url}")
    return match.group(1), match.group(2)


def all_pages(path: str) -> list[Any]:
    items: list[Any] = []
    page = 1
    while True:
        batch = gh_api(f"{path}?per_page={PAGE_SIZE}&page={page}")
        items.extend(batch)
        if len(batch) < PAGE_SIZE:
            return items
        page += 1


def fetch(git_dir: Path, branch: str, head: str, remote_url: str) -> tuple[Path | None, str, str]:
    """Write the review file. Returns its path (None when there is nothing to save), the pull
    request number and the verdict."""
    if branch == "main":
        raise CiReviewError("on main; check out the pull request's branch")
    owner, repo = owner_and_repo(remote_url)
    base = f"repos/{owner}/{repo}"

    pulls = gh_api(f"{base}/pulls?head={owner}:{branch}&state=open")
    if not pulls:
        raise CiReviewError(f"no open pull request for {branch}")
    number = pulls[0]["number"]
    pr_head = pulls[0]["head"]["sha"]
    if pr_head != head:
        raise CiReviewError(
            f"the pull request is at {pr_head[:7]} but HEAD is {head[:7]}; push or pull first"
        )

    # The default filter returns only the newest run of each check on the commit.
    runs = gh_api(f"{base}/commits/{head}/check-runs?check_name=review")["check_runs"]
    if not runs:
        raise CiReviewError(f"pull request #{number} has no review check yet")
    check = max(runs, key=lambda r: (r["started_at"] or "", r["id"]))
    if check["status"] != "completed":
        raise CiReviewError(
            f"the review of {head[:7]} is {check['status']}; run this again when it finishes"
        )
    verdict = check["conclusion"].upper()
    if verdict not in ("SUCCESS", "FAILURE"):
        raise CiReviewError(
            f"the review of {head[:7]} ended {verdict} without a verdict; re-run it on GitHub"
        )

    # Only a comment posted while that run was going: a run that failed before commenting would
    # otherwise hand back an older commit's review.
    started, completed = check["started_at"], check["completed_at"]
    comments = [
        c
        for c in all_pages(f"{base}/issues/{number}/comments")
        if c["user"]["login"] == REVIEW_AUTHOR and started <= c["created_at"] <= completed
    ]
    if not comments and verdict == "SUCCESS":
        # A run that found the commit already cleared passes without reviewing or commenting.
        return None, str(number), verdict
    if not comments:
        raise CiReviewError(
            f"the review of {head[:7]} ended {verdict} but posted no comment during its run"
        )
    comment = max(comments, key=lambda c: (c["created_at"], c["id"]))

    out = git_dir / "pr" / f"{branch.replace('/', '-')}-ci-review.md"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(
        f"ci-review {head}\npr {number}\ncheck {verdict}\n"
        f"posted {comment['created_at']}\n\n{comment['body']}\n"
    )
    return out, str(number), verdict


def main() -> int:
    try:
        if shutil.which("gh") is None:
            raise CiReviewError("gh not found; install the GitHub CLI and run 'gh auth login'")
        git_dir = Path(run("git", "rev-parse", "--absolute-git-dir").strip())
        branch = run("git", "rev-parse", "--abbrev-ref", "HEAD").strip()
        head = run("git", "rev-parse", "HEAD").strip()
        remote_url = run("git", "remote", "get-url", "origin").strip()
        out, number, verdict = fetch(git_dir, branch, head, remote_url)
    except CiReviewError as error:
        print(f"ci-review: {error}", file=sys.stderr)
        return 1
    if out is None:
        print(f"the review of {head[:7]} passed with nothing to fix")
        return 0
    print(f"saved the review of #{number} ({head[:7]}, {verdict}) to {out}")
    if verdict == "SUCCESS":
        print("nothing to fix: the review passed")
    return 0


if __name__ == "__main__":
    sys.exit(main())
