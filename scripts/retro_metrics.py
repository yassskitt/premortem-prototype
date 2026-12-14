#!/usr/bin/env python3
"""Compute the numbers a retrospective page shows, from git history, as one JSON object.

    python3 scripts/retro_metrics.py [--ref main] [--tz America/Los_Angeles] [--out metrics.json]

Every figure on a page in docs/retro/ comes from this output, so a retrospective can be re-run
and compared. It reads the history of --ref only, never the working tree, and needs:

- ruff (backend/.venv/bin/ruff, or ruff on PATH) for Python complexity, its mccabe score;
- Node 22.18 or later and `make install`'s frontend/node_modules, for TypeScript complexity:
  scripts/ts_complexity.mjs scores with frontend/src/complexity.ts, the budget test's own scorer.
  Without them, TypeScript complexity is left out and the output says so under "missing".

The size limit and the complexity limit are the budget's (frontend/src/budget.ts and
backend/config/test_budget.py): CSS isn't held to the size limit, as the budget doesn't.

Code means backend/ and frontend/src/ Python, TypeScript and CSS. Tests are test_*.py,
conftest.py, *.test.ts(x), setupTests.ts and testApi.ts. Migrations and lockfiles count as
neither. Days come from the committer date, which is when a pull request merged, in the time
zone given by --tz (UTC by default).
"""

from __future__ import annotations  # macOS ships Python 3.9, which needs this for `X | None`.

import argparse
import collections
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
TEST = re.compile(
    r"(^|/)(test_[^/]*\.py|conftest\.py|[^/]*\.test\.tsx?|setupTests\.ts|testApi\.ts)$"
)
CODE = re.compile(r"^(backend/|frontend/src/).*\.(py|tsx?|css)$")
SIZE_LIMIT = 1111
TZ = "UTC"
BANDS = [("1-5", 5), ("6-10", 10), ("11-20", 20), ("21+", 10**9)]


def git(*args: str) -> str:
    return subprocess.run(  # noqa: S603
        ["git", *args],  # noqa: S607
        cwd=REPO,
        capture_output=True,
        text=True,
        check=True,
        env={**os.environ, "TZ": TZ},
    ).stdout


def kind_of(path: str) -> str | None:
    """test, app, docs or infra; None for generated files that count as nothing."""
    if path.endswith(("package-lock.json", ".lock")) or "/migrations/" in path:
        return None
    if TEST.search(path):
        return "test"
    if CODE.match(path):
        return "app"
    if path.startswith("docs/") or path.endswith(".md"):
        return "docs"
    return "infra"


def commits(ref: str) -> list[dict]:
    log = git(
        "log", ref, "--reverse", "--numstat", "--date=iso-strict-local", "--format=@@%H|%cd|%an|%s"
    )
    found: list[dict] = []
    for line in log.splitlines():
        if line.startswith("@@"):
            sha, date, author, subject = line[2:].split("|", 3)
            found.append(
                {"sha": sha, "date": date, "author": author, "subject": subject, "churn": {}}
            )
        elif "\t" in line and found:
            added, deleted, path = line.split("\t", 2)
            path = re.sub(r"\{[^}]*=> ([^}]*)\}", r"\1", path).split(" => ")[-1]
            kind = kind_of(path)
            if added == "-" or kind is None:
                continue
            churn = found[-1]["churn"]
            churn[f"{kind}_add"] = churn.get(f"{kind}_add", 0) + int(added)
            churn[f"{kind}_del"] = churn.get(f"{kind}_del", 0) + int(deleted)
            found[-1].setdefault("files", []).append(path)
    claude = set(git("log", ref, "-i", "--grep=co-authored-by: claude", "--format=%H").split())
    for c in found:
        if "dependabot" in c["author"]:
            c["kind"] = "dependabot"
        elif "[bot]" in c["author"]:
            c["kind"] = "specbot"
        elif c["sha"] in claude:
            c["kind"] = "agent"
        else:
            c["kind"] = "human"
        match = re.search(r"\(#(\d+)\)\s*$", c["subject"])
        c["pr"] = int(match.group(1)) if match else None
    return found


def line_counts(sha: str) -> dict[str, int]:
    out = git("grep", "-c", "", sha, "--", "backend", "frontend/src")
    counts = {}
    for line in out.splitlines():
        _, path, n = line.split(":", 2)
        if kind_of(path) in ("app", "test"):
            counts[path] = int(n)
    return counts


def ruff() -> str | None:
    local = REPO / "backend/.venv/bin/ruff"
    return str(local) if local.exists() else shutil.which("ruff")


def complexity(sha: str, missing: set[str]) -> list[dict]:
    """Every app function's score at a commit: ruff's mccabe for Python, ESLint's rule for TS."""
    found = []
    with tempfile.TemporaryDirectory() as tmp:
        archive = subprocess.run(  # noqa: S603
            ["git", "archive", sha, "backend", "frontend/src"],  # noqa: S607
            cwd=REPO,
            capture_output=True,
            check=True,
        ).stdout
        subprocess.run(["tar", "-x", "-C", tmp], input=archive, check=True)  # noqa: S603, S607
        root = Path(tmp)
        tool = ruff()
        if tool is None:
            missing.add("ruff, so Python complexity is left out")
        elif (root / "backend").exists():
            out = subprocess.run(  # noqa: S603
                [tool, "check", "--isolated", "--select", "C901", "--output-format", "json"]
                + ["--config", "lint.mccabe.max-complexity=0", "--exclude", "migrations", "."],
                cwd=root / "backend",
                capture_output=True,
                text=True,
            ).stdout
            for item in json.loads(out or "[]"):
                path = "backend/" + str(Path(item["filename"]).relative_to(root / "backend"))
                if TEST.search(path):
                    continue
                name, score = re.match(r"`(.+)` is too complex \((\d+) >", item["message"]).groups()
                found.append({"name": name, "file": path, "ccn": int(score)})
        src = root / "frontend/src"
        if src.exists():
            node = subprocess.run(  # noqa: S603
                ["node", str(REPO / "scripts/ts_complexity.mjs"), str(src)],  # noqa: S607
                capture_output=True,
                text=True,
            )
            if node.returncode != 0:
                missing.add("@babel/parser or node, so TypeScript complexity is left out")
            else:
                for item in json.loads(node.stdout):
                    item["file"] = "frontend/src/" + item["file"]
                    found.append(item)
    return found


def ledger(ref: str) -> dict:
    try:
        text = git("show", f"{ref}:docs/reviews/LEDGER.md")
    except subprocess.CalledProcessError:
        return {}
    sections: dict[str, int] = collections.Counter()
    cites: dict[str, int] = collections.Counter()
    section = ""
    for line in text.splitlines():
        if line.startswith("## "):
            section = line[3:].strip()
        elif line.startswith("- ") and line != "- (none)":
            sections[section] += 1
            if section.startswith(("Open", "Deferred")):
                for rule in re.findall(r"\(`([a-z-]+)`\)", line):
                    cites[rule] += 1
    return {"sections": dict(sections), "cites": cites.most_common()}


def specs(ref: str) -> dict:
    counts: dict[str, int] = collections.Counter()
    for path in git("ls-tree", "--name-only", f"{ref}:docs/specs").split():
        head = git("show", f"{ref}:docs/specs/{path}").splitlines()[:4]
        lines = (h for h in head if "Status" in h)
        match = next((re.search(r"Builder: (\w+) · Status: (\w+)", h) for h in lines), None)
        counts[f"{match.group(2)}_{match.group(1)}" if match else "no_header"] += 1
    return dict(counts)


def code(churn: dict, side: str) -> int:
    return churn.get(f"app_{side}", 0) + churn.get(f"test_{side}", 0)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--ref", default="main")
    parser.add_argument("--tz", default="UTC", help="IANA time zone that days are counted in")
    parser.add_argument("--out", type=Path)
    args = parser.parse_args()
    global TZ
    TZ = args.tz

    history = commits(args.ref)
    missing: set[str] = set()
    work = [c for c in history if c["kind"] != "dependabot"]

    days: dict[str, dict] = {}
    for c in work:
        d = days.setdefault(c["date"][:10], {"day": c["date"][:10], "n": 0, "add": 0, "dl": 0})
        d["n"] += 1
        d["add"] += code(c["churn"], "add")
        d["dl"] += code(c["churn"], "del")
        d["appAdd"] = d.get("appAdd", 0) + c["churn"].get("app_add", 0)
        d["appDel"] = d.get("appDel", 0) + c["churn"].get("app_del", 0)
        d["other"] = d.get("other", 0) + sum(
            v for k, v in c["churn"].items() if k.startswith(("docs", "infra"))
        )

    loc = []
    for c in history:
        counts = line_counts(c["sha"])
        loc.append(
            {
                "d": c["date"][:16],
                "sha": c["sha"][:7],
                "app": sum(n for p, n in counts.items() if kind_of(p) == "app"),
                "test": sum(n for p, n in counts.items() if kind_of(p) == "test"),
            }
        )

    last_of_day = {c["date"][:10]: c["sha"] for c in history}
    cx = []
    for day, sha in sorted(last_of_day.items()):
        scores = [f["ccn"] for f in complexity(sha, missing)]
        cx.append(
            {
                "day": day,
                "n": len(scores),
                "avg": round(sum(scores) / len(scores), 2) if scores else 0,
                "over20": sum(1 for s in scores if s > 20),
                "max": max(scores, default=0),
            }
        )
    head = complexity(history[-1]["sha"], missing)
    dist = {band: 0 for band, _ in BANDS}
    for f in head:
        dist[next(band for band, top in BANDS if f["ccn"] <= top)] += 1

    hot: dict[str, int] = collections.Counter()
    for c in work:
        for path in set(c.get("files", [])):
            if kind_of(path) in ("app", "test"):
                hot[path] += 1
    sizes = line_counts(history[-1]["sha"])
    last = loc[-1]
    kinds = collections.Counter(c["kind"] for c in history)
    kind_code: dict[str, int] = collections.Counter()
    for c in work:
        kind_code[c["kind"]] += code(c["churn"], "add") + code(c["churn"], "del")
    sizes_of_changes = sorted(code(c["churn"], "add") + code(c["churn"], "del") for c in work)
    sizes_of_changes = [n for n in sizes_of_changes if n]

    result = {
        "ref": args.ref,
        "tz": args.tz,
        "head": history[-1]["sha"][:7],
        "from": history[0]["date"][:10],
        "to": history[-1]["date"][:10],
        "missing": sorted(missing),
        "figures": {
            "commits": len(history),
            "active_days": len(days),
            "app_lines": last["app"],
            "test_lines": last["test"],
            "test_ratio": round(last["test"] / last["app"], 2) if last["app"] else None,
            "avg_complexity": cx[-1]["avg"] if cx else None,
            "functions": len(head),
            "median_change": sizes_of_changes[len(sizes_of_changes) // 2]
            if sizes_of_changes
            else 0,
            "largest_change": sizes_of_changes[-1] if sizes_of_changes else 0,
            "files_over_size_limit": sorted(
                p for p, n in sizes.items() if n >= SIZE_LIMIT and not p.endswith(".css")
            ),
        },
        "days": list(days.values()),
        "changes": [
            {
                "sha": c["sha"][:7],
                "pr": c["pr"],
                "s": c["subject"],
                "k": c["kind"],
                "d": c["date"][:16],
                "code": code(c["churn"], "add") + code(c["churn"], "del"),
                "other": sum(v for k, v in c["churn"].items() if k.startswith(("docs", "infra"))),
            }
            for c in work
        ],
        "loc": loc,
        "kinds": dict(kinds),
        "kindCode": dict(kind_code),
        "cx": cx,
        "dist": dist,
        "nfuncs": len(head),
        "top": sorted(head, key=lambda f: -f["ccn"])[:8],
        "hot": hot.most_common(10),
        "big": sorted(sizes.items(), key=lambda item: -item[1])[:8],
        "ledger": ledger(args.ref),
        "specs": specs(args.ref),
    }
    text = json.dumps(result)
    if args.out:
        args.out.write_text(text)
    else:
        sys.stdout.write(text)
    for note in sorted(missing):
        print(f"retro_metrics: missing {note}", file=sys.stderr)
    return 0


if __name__ == "__main__":
    sys.exit(main())
