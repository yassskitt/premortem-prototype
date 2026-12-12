#!/usr/bin/env python3
"""Write the backlog's state into the pinned Backlog issue on GitHub.

The issue is the one open issue labelled `backlog-status`. Its body is replaced with what is
built, in progress, buildable, blocked and malformed, read from the specs on `origin/main`
(through backlog.py) and the open pull requests labelled `agent-build`. It reads and writes
GitHub through `gh api` REST calls only, so it runs on the host and in a Claude Code cloud
session. Every read happens before the one write, so a failure leaves the body as it was.
"""

from __future__ import annotations  # macOS ships Python 3.9, which needs this for `X | None`.

import argparse
import json
import subprocess
import sys
from dataclasses import dataclass
from datetime import datetime, timezone  # datetime.UTC needs 3.11; the host may have 3.9.
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parent))

import backlog  # noqa: E402
from ci_review import CiReviewError, owner_and_repo  # noqa: E402

STATUS_LABEL = "backlog-status"
BUILD_LABEL = "agent-build"
NEEDS_PERSON = "needs-person"
PAGE_SIZE = 100


class StatusError(Exception):
    pass


def gh_api(path: str, method: str = "GET", body: str | None = None) -> Any:
    args = ["gh", "api", "-X", method, path]
    if body is not None:
        args += ["-f", f"body={body}"]
    result = subprocess.run(args, capture_output=True, text=True, check=False)  # noqa: S603
    if result.returncode != 0:
        raise StatusError(f"gh api {method} {path} failed: {result.stderr.strip()}")
    return json.loads(result.stdout)


def all_pages(path: str) -> list[Any]:
    """Every item of a list endpoint."""
    items: list[Any] = []
    page = 1
    sep = "&" if "?" in path else "?"
    while True:
        batch = gh_api(f"{path}{sep}per_page={PAGE_SIZE}&page={page}")
        items.extend(batch)
        if len(batch) < PAGE_SIZE:
            return items
        page += 1


def now() -> datetime:
    return datetime.now(timezone.utc)  # noqa: UP017


@dataclass
class Build:
    number: int
    title: str
    url: str
    opened: datetime
    needs_person: bool
    spec_paths: set[str]


def find_issue(base: str) -> int:
    found = [
        i
        for i in all_pages(f"{base}/issues?labels={STATUS_LABEL}&state=open")
        if "pull_request" not in i
    ]
    if len(found) != 1:
        numbers = ", ".join(f"#{i['number']}" for i in found)
        raise StatusError(
            f"expected one open issue labelled {STATUS_LABEL}, found {len(found)}"
            + (f" ({numbers})" if numbers else "")
        )
    return found[0]["number"]


def open_builds(base: str) -> list[Build]:
    builds = []
    for item in all_pages(f"{base}/issues?labels={BUILD_LABEL}&state=open"):
        if "pull_request" not in item:
            continue
        number = item["number"]
        files = all_pages(f"{base}/pulls/{number}/files")
        builds.append(
            Build(
                number=number,
                title=item["title"],
                url=item["html_url"],
                opened=datetime.fromisoformat(item["created_at"].replace("Z", "+00:00")),
                needs_person=any(label["name"] == NEEDS_PERSON for label in item["labels"]),
                spec_paths={
                    f["filename"] for f in files if f["filename"].startswith(f"{backlog.SPEC_DIR}/")
                },
            )
        )
    return builds


def age(opened: datetime, at: datetime) -> str:
    minutes = max(0, int((at - opened).total_seconds() // 60))
    if minutes < 60:
        return f"{minutes} min"
    if minutes < 48 * 60:
        return f"{minutes // 60} h"
    return f"{minutes // (24 * 60)} days"


def render(specs: list[backlog.Spec], builds: list[Build], spec_url: str, at: datetime) -> str:
    queue = backlog.classify(specs)
    in_progress = set().union(*(b.spec_paths for b in builds)) if builds else set()

    def link(spec: backlog.Spec) -> str:
        return f"[`{spec.slug}`]({spec_url}{spec.path})"

    def section(title: str, lines: list[str]) -> list[str]:
        return [f"## {title}", "", *(lines or ["(none)"]), ""]

    built = [
        f"- {link(s)}" for s in specs if s.header is not None and s.header["status"] == "built"
    ]
    progress = [
        f"- [#{b.number} {b.title}]({b.url}), open {age(b.opened, at)}"
        + (" · *needs a person*" if b.needs_person else "")
        for b in builds
    ]
    buildable = [
        f"{n}. {link(s)}"
        for n, s in enumerate((s for s in queue.buildable if s.path not in in_progress), 1)
    ]
    blocked = [f"- {link(s)}: {'; '.join(reasons)}" for s, reasons in queue.blocked]
    malformed = [f"- `{s.path}`" for s in queue.malformed]

    return "\n".join(
        [
            "The state of the spec backlog, written by `scripts/backlog_status.py` after each "
            "`/next` run. Edits here are replaced.",
            "",
            *section("Built", built),
            *section("In progress", progress),
            *section("Buildable, in order", buildable),
            *section("Blocked", blocked),
            *section("Malformed", malformed),
            f"Updated {at.strftime('%Y-%m-%d %H:%M')} UTC",
        ]
    )


def update(repo: Path, ref: str, remote_url: str) -> int:
    """Replace the Backlog issue's body and return the issue's number."""
    try:
        owner, name = owner_and_repo(remote_url)
    except CiReviewError as error:
        raise StatusError(str(error)) from None
    base = f"repos/{owner}/{name}"
    specs = backlog.read_specs(repo, ref)
    number = find_issue(base)
    builds = open_builds(base)
    body = render(specs, builds, f"https://github.com/{owner}/{name}/blob/main/", now())
    gh_api(f"{base}/issues/{number}", method="PATCH", body=body)
    return number


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--repo", type=Path, default=Path.cwd())
    parser.add_argument("--ref", default="origin/main")
    args = parser.parse_args(argv)
    try:
        remote_url = backlog.git(args.repo, "remote", "get-url", "origin").strip()
        number = update(args.repo, args.ref, remote_url)
    except (StatusError, backlog.BacklogError) as error:
        print(f"backlog-status: {error}", file=sys.stderr)
        return 1
    print(f"updated the Backlog issue, #{number}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
