#!/usr/bin/env python3
"""List the approved specs on main in the order they would be built.

A spec opts into the backlog with one header line under its title:

    Issue: #12 · Depends on: slice-4, slice-5 · Builder: agent · Status: queued

A spec is buildable when its status is queued, an agent builds it, and every spec it depends
on is built. Specs are ordered by approval: the time of the oldest commit on the ref that added
the file, then by path for specs added together. Specs read from the ref, not the working tree,
so a branch's unmerged specs never count as approved.
"""

from __future__ import annotations  # macOS ships Python 3.9, which needs this for `X | None`.

import argparse
import json
import re
import subprocess
import sys
from dataclasses import dataclass, field
from datetime import datetime, timezone  # datetime.UTC needs 3.11; the host may have 3.9.
from pathlib import Path

SPEC_DIR = "docs/specs"
SLUG = r"[a-z0-9][a-z0-9-]{2,59}"
HEADER = re.compile(
    rf"^Issue: (?P<issue>#\d+|none)"
    rf" · Depends on: (?P<depends>none|{SLUG}(?:, {SLUG})*)"
    r" · Builder: (?P<builder>agent|person)"
    r" · Status: (?P<status>queued|built)$"
)


class BacklogError(Exception):
    pass


@dataclass
class Spec:
    slug: str
    path: str
    approved_at: int
    header: dict[str, str] | None = None
    malformed: bool = False
    depends: list[str] = field(default_factory=list)


def header_line(text: str) -> str | None:
    """The first non-blank line after the title, or None if the spec has none."""
    lines = text.splitlines()
    for i, line in enumerate(lines):
        if line.startswith("# "):
            for rest in lines[i + 1 :]:
                if rest.strip():
                    return rest.strip()
            return None
    return None


def parse(slug: str, path: str, text: str, approved_at: int) -> Spec:
    spec = Spec(slug=slug, path=path, approved_at=approved_at)
    line = header_line(text)
    if line is None or not line.startswith("Issue:"):
        return spec
    match = HEADER.match(line)
    if match is None:
        spec.malformed = True
        return spec
    spec.header = match.groupdict()
    if spec.header["depends"] != "none":
        spec.depends = spec.header["depends"].split(", ")
    return spec


def git(repo: Path, *args: str) -> str:
    result = subprocess.run(  # noqa: S603
        ["git", *args],  # noqa: S607
        cwd=repo,
        capture_output=True,
        text=True,
        check=False,
    )
    if result.returncode != 0:
        raise BacklogError(f"git {' '.join(args)} failed: {result.stderr.strip()}")
    return result.stdout


def read_specs(repo: Path, ref: str) -> list[Spec]:
    if git(repo, "rev-parse", "--is-shallow-repository").strip() == "true":
        raise BacklogError(
            "this is a shallow clone, so every spec would look approved by its newest commit. "
            "Run `git fetch --unshallow` first."
        )
    try:
        git(repo, "rev-parse", "--verify", "--quiet", f"{ref}^{{commit}}")
    except BacklogError:
        raise BacklogError(f"no commit {ref}. Run `git fetch origin main` first.") from None
    paths = git(repo, "ls-tree", "--name-only", f"{ref}:{SPEC_DIR}").split()
    specs = []
    for name in sorted(paths):
        if not name.endswith(".md"):
            continue
        path = f"{SPEC_DIR}/{name}"
        added = git(repo, "log", ref, "--diff-filter=A", "--format=%ct", "--", path).split()
        approved_at = int(added[-1])
        text = git(repo, "show", f"{ref}:{path}")
        specs.append(parse(name.removesuffix(".md"), path, text, approved_at))
    specs.sort(key=lambda s: (s.approved_at, s.path))
    return specs


def blocked_reasons(spec: Spec, by_slug: dict[str, Spec]) -> list[str]:
    reasons = []
    if spec.header["builder"] == "person":
        reasons.append("built by a person (Builder: person)")
    for dep in spec.depends:
        other = by_slug.get(dep)
        if other is None:
            reasons.append(f"unknown spec in Depends on: {dep}")
        elif other.malformed:
            reasons.append(f"depends on {dep}, whose header line doesn't parse")
        elif other.header is not None and other.header["status"] != "built":
            reasons.append(f"waits on {dep}, not built yet")
    return reasons


@dataclass
class Queue:
    buildable: list[Spec]
    blocked: list[tuple[Spec, list[str]]]
    malformed: list[Spec]
    headerless: list[Spec]


def classify(specs: list[Spec]) -> Queue:
    by_slug = {s.slug: s for s in specs}
    queue = Queue([], [], [], [])
    for spec in specs:
        if spec.malformed:
            queue.malformed.append(spec)
        elif spec.header is None:
            queue.headerless.append(spec)
        elif spec.header["status"] == "queued":
            reasons = blocked_reasons(spec, by_slug)
            if reasons:
                queue.blocked.append((spec, reasons))
            else:
                queue.buildable.append(spec)
    return queue


def report(queue: Queue) -> str:
    out = ["Buildable, in order:"]
    if not queue.buildable:
        out.append("  (none)")
    for n, spec in enumerate(queue.buildable, 1):
        approved = datetime.fromtimestamp(spec.approved_at, timezone.utc)  # noqa: UP017
        when = approved.strftime("%Y-%m-%d")
        out.append(f"  {n}. {spec.slug} (approved {when})")

    out.append("Blocked:")
    if not queue.blocked:
        out.append("  (none)")
    for spec, reasons in queue.blocked:
        out.append(f"  {spec.slug}: {'; '.join(reasons)}")

    if queue.malformed:
        out.append("Header line doesn't parse, not queued:")
        out.extend(f"  {s.path}" for s in queue.malformed)

    if queue.headerless:
        out.append("No header, not queued (count as built when depended on):")
        out.extend(f"  {s.slug}" for s in queue.headerless)
    return "\n".join(out)


def report_json(queue: Queue) -> str:
    """The same queue for a program. Headerless specs are left out: nothing builds them."""

    def issue(spec: Spec) -> int | None:
        value = spec.header["issue"]
        return None if value == "none" else int(value.removeprefix("#"))

    return json.dumps(
        {
            "buildable": [
                {
                    "slug": s.slug,
                    "path": s.path,
                    "issue": issue(s),
                    "approved_at": s.approved_at,
                }
                for s in queue.buildable
            ],
            "blocked": [{"slug": s.slug, "reasons": reasons} for s, reasons in queue.blocked],
            "malformed": [{"path": s.path} for s in queue.malformed],
        },
        indent=2,
    )


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--repo", type=Path, default=Path.cwd())
    parser.add_argument("--ref", default="origin/main")
    parser.add_argument("--json", action="store_true", help="print the queue as JSON")
    args = parser.parse_args(argv)
    try:
        specs = read_specs(args.repo, args.ref)
    except BacklogError as error:
        print(f"backlog: {error}", file=sys.stderr)
        return 1
    queue = classify(specs)
    print(report_json(queue) if args.json else report(queue))
    return 0


if __name__ == "__main__":
    sys.exit(main())
