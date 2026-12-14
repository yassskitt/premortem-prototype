"""The backend's size budget, and proof that ruff enforces its complexity limit.

No Python file under the apps reaches 1,111 lines, tests included and migrations excluded. A file
over that is listed below, capped at its size when it was listed; the list may only shrink.
"""

import subprocess
from pathlib import Path

BACKEND = Path(__file__).resolve().parent.parent
APPS = ("pressday", "premortems", "accounts", "config")
MAX_FILE_LINES = 1110
MAX_COMPLEXITY = 20

# Keyed by path under backend/.
FILE_LINE_EXCEPTIONS = {
    "pressday/test_api.py": 1845,
    "pressday/test_correction.py": 1186,
}


def line_figures(root: Path) -> dict[str, int]:
    figures = {}
    for app in APPS:
        for path in (root / app).rglob("*.py"):
            if "migrations" in path.relative_to(root).parts:
                continue
            with path.open(encoding="utf-8") as f:
                figures[path.relative_to(root).as_posix()] = sum(1 for _ in f)
    return figures


def over_budget(figures: dict[str, int], limit: int, exceptions: dict[str, int]) -> list[str]:
    """An unlisted figure over the limit fails; a listed one fails past its cap, or once it is
    back within the limit but still listed."""
    problems = []
    for key, figure in figures.items():
        cap = exceptions.get(key)
        if cap is None:
            if figure > limit:
                problems.append(f"{key} is {figure}, over the limit of {limit}")
        elif figure > cap:
            problems.append(f"{key} is {figure}, over its cap of {cap}")
        elif figure <= limit:
            problems.append(f"{key} is {figure}, within the limit of {limit}: remove its exception")
    problems += [
        f"{key} is listed as an exception but no longer exists"
        for key in exceptions
        if key not in figures
    ]
    return problems


def test_no_file_reaches_the_size_limit_beyond_its_capped_exception():
    figures = line_figures(BACKEND)
    assert "pressday/models.py" in figures
    assert over_budget(figures, MAX_FILE_LINES, FILE_LINE_EXCEPTIONS) == []


def test_a_file_of_1111_lines_fails_and_migrations_are_not_counted(tmp_path):
    (tmp_path / "pressday" / "migrations").mkdir(parents=True)
    (tmp_path / "accounts").mkdir()
    (tmp_path / "config").mkdir()
    (tmp_path / "pressday" / "test_long.py").write_text("x = 1\n" * 1111)
    (tmp_path / "accounts" / "short.py").write_text("x = 1\n" * 1110)
    (tmp_path / "pressday" / "migrations" / "0001_initial.py").write_text("x = 1\n" * 5000)
    assert over_budget(line_figures(tmp_path), MAX_FILE_LINES, {}) == [
        "pressday/test_long.py is 1111, over the limit of 1110"
    ]


def test_an_exception_fails_past_its_cap_and_once_back_within_the_limit():
    exceptions = {"over": 30, "within": 30, "held": 30, "gone": 30}
    assert over_budget({"over": 31, "within": 20, "held": 30}, 20, exceptions) == [
        "over is 31, over its cap of 30",
        "within is 20, within the limit of 20: remove its exception",
        "gone is listed as an exception but no longer exists",
    ]


def _ruff_complexity_findings(tmp_path: Path, branches: int) -> str:
    body = "\n".join(f"    if a == {i}:\n        return {i}" for i in range(branches))
    sample = tmp_path / "sample.py"
    sample.write_text(f"def sample(a):\n{body}\n    return -1\n")
    result = subprocess.run(  # noqa: S603
        [str(BACKEND / ".venv" / "bin" / "ruff"), "check", "--config", "pyproject.toml", sample],
        cwd=BACKEND,
        capture_output=True,
        text=True,
        check=False,
    )
    return result.stdout


def test_ruff_fails_a_function_over_the_complexity_limit(tmp_path):
    over = _ruff_complexity_findings(tmp_path, MAX_COMPLEXITY)
    assert f"C901 `sample` is too complex ({MAX_COMPLEXITY + 1} > {MAX_COMPLEXITY})" in over
    assert "C901" not in _ruff_complexity_findings(tmp_path, MAX_COMPLEXITY - 1)
