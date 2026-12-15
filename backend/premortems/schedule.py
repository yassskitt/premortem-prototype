"""When press day is: the length it needs, and the checks S1-S3 on a date and a length.

S1 refuses a press day on or after the commitment date. S2 asks for a reason when it leaves under
two weeks before the commitment, S3 when the slot is shorter than the budget. Takes plain values
and returns the cleaned schedule, the checks still open, or the reason to refuse.
"""

import re
from datetime import date, time, timedelta

from .models import REASON_MAX
from .room import MIN_REASON, estimate, is_hold
from .story import parse_date

LENGTHS = (45, 60, 75, 90)
LEAD_DAYS = 14
HOLD_BUDGET = 90
STORY_CHECKS = 8
CLOCK = re.compile(r"\d{2}:\d{2}")

PAST = "Press day can't be in the past."
AFTER_COMMIT = "Press day is after you commit. It can't change the decision then."
GAP_REASON = "Only {days} days before commitment. Say why it works anyway, in 3 or more characters."
LENGTH_REASON = (
    "{minutes} min is short for {n} people. Say why it works anyway, in 3 or more characters."
)
NOT_CONFIRMED = "Scheduling opens once {name} accepts and confirms the story."
ROLES_NEEDED = "The roles need fixing before press day can be scheduled."


def budget(n: int, hold_reason: str) -> int:
    """The minutes a room of `n` needs; a big room kept with its reason (C3) gets the longest."""
    if is_hold(n) and hold_reason:
        return HOLD_BUDGET
    return estimate(n)


def days_before(press_date: date, commitment_date: date) -> int:
    return (commitment_date - press_date).days


def failing(press_date: date, minutes: int, commitment_date: date, n_budget: int) -> list[str]:
    """The ids of S1-S3 that fail for this date and length, acknowledged or not."""
    if press_date >= commitment_date:
        failed = ["S1"]
    elif days_before(press_date, commitment_date) < LEAD_DAYS:
        failed = ["S2"]
    else:
        failed = []
    if minutes < n_budget:
        failed.append("S3")
    return failed


def open_checks(
    press_date: date,
    minutes: int,
    commitment_date: date,
    n_budget: int,
    reasons: tuple[str, str],
) -> list[str]:
    """S1-S3 failing now without a reason given: S1 always, S2 and S3 unless their reason (gap,
    length) was given."""
    gap_reason, length_reason = reasons
    acknowledged = {"S2": gap_reason, "S3": length_reason}
    return [
        c
        for c in failing(press_date, minutes, commitment_date, n_budget)
        if not acknowledged.get(c)
    ]


def story_passed(commitment_date: date, today: date) -> int:
    """How many of the story checks D0-D7 a saved story passes. Saving refuses every other failure,
    so only the commitment date passing since (D4 Needed, D7 waiting on it) takes any away."""
    return STORY_CHECKS if commitment_date > today else STORY_CHECKS - 2


def _start(value: object) -> time | None:
    if not isinstance(value, str) or not CLOCK.fullmatch(value):
        return None
    try:
        return time.fromisoformat(value)
    except ValueError:
        return None


def _reason(value: object) -> str | None:
    if not isinstance(value, str) or len(value.strip()) > REASON_MAX:
        return None
    return value.strip()


def _fields(data: dict, today: date) -> dict | str:
    press_date = parse_date(data.get("date"))
    if press_date is None:
        return "date must be a date as YYYY-MM-DD"
    if press_date < today - timedelta(days=1):
        return PAST
    start = _start(data.get("start"))
    if start is None:
        return "start must be a time as HH:MM"
    minutes = data.get("minutes")
    if isinstance(minutes, bool) or minutes not in LENGTHS:
        return "minutes must be one of " + ", ".join(str(m) for m in LENGTHS)
    cleaned = {"press_date": press_date, "press_start": start, "press_minutes": minutes}
    for field in ("gap_reason", "length_reason"):
        reason = _reason(data.get(field))
        if reason is None:
            return f"{field} must be text of at most {REASON_MAX} characters"
        cleaned[field] = reason
    return cleaned


def clean_schedule(
    data: dict, today: date, commitment_date: date, n: int, n_budget: int
) -> dict | str:
    """The schedule as it is stored, with a reason kept only while its check fails, or the error to
    refuse it with. `today` is the server's, a day behind some owners, so only the day before it is
    let through."""
    cleaned = _fields(data, today)
    if isinstance(cleaned, str):
        return cleaned
    failed = failing(cleaned["press_date"], cleaned["press_minutes"], commitment_date, n_budget)
    if "S1" in failed:
        return AFTER_COMMIT
    for check, field in (("S2", "gap_reason"), ("S3", "length_reason")):
        if check not in failed:
            cleaned[field] = ""
        elif len(cleaned[field]) < MIN_REASON:
            if check == "S2":
                return GAP_REASON.format(days=days_before(cleaned["press_date"], commitment_date))
            return LENGTH_REASON.format(minutes=cleaned["press_minutes"], n=n)
    return cleaned
