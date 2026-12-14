"""The backend's size budget, and proof that ruff enforces its complexity limit.

No Python file under the apps reaches 1,111 lines, tests included and migrations excluded.
"""

import subprocess
from pathlib import Path

BACKEND = Path(__file__).resolve().parent.parent
APPS = ("pressday", "premortems", "accounts", "config")
MAX_FILE_LINES = 1110
MAX_COMPLEXITY = 20


def line_figures(root: Path) -> dict[str, int]:
    figures = {}
    for app in APPS:
        for path in (root / app).rglob("*.py"):
            if "migrations" in path.relative_to(root).parts:
                continue
            with path.open(encoding="utf-8") as f:
                figures[path.relative_to(root).as_posix()] = sum(1 for _ in f)
    return figures


def over_budget(figures: dict[str, int], limit: int) -> list[str]:
    """Each figure over the limit, as a problem to report."""
    return [
        f"{key} is {figure}, over the limit of {limit}"
        for key, figure in figures.items()
        if figure > limit
    ]


def test_no_file_reaches_the_size_limit():
    figures = line_figures(BACKEND)
    assert "pressday/models.py" in figures
    assert over_budget(figures, MAX_FILE_LINES) == []


def test_a_file_of_1111_lines_fails_and_migrations_are_not_counted(tmp_path):
    (tmp_path / "pressday" / "migrations").mkdir(parents=True)
    (tmp_path / "accounts").mkdir()
    (tmp_path / "config").mkdir()
    (tmp_path / "pressday" / "test_long.py").write_text("x = 1\n" * 1111)
    (tmp_path / "accounts" / "short.py").write_text("x = 1\n" * 1110)
    (tmp_path / "pressday" / "migrations" / "0001_initial.py").write_text("x = 1\n" * 5000)
    assert over_budget(line_figures(tmp_path), MAX_FILE_LINES) == [
        "pressday/test_long.py is 1111, over the limit of 1110"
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
