"""Whether a pre-mortem is fit to open as a press day: the prep checks rerun on the day, and the
refusals that keep the room closed. Takes plain values and returns check ids or the reason."""

from datetime import date

from .room import too_few
from .schedule import STORY_CHECKS, failing, story_passed

NOT_SCHEDULED = "Press day isn't scheduled yet."
NOT_TODAY = "Press day is {day}. The room opens on the day."
NOT_CONFIRMED = "Confirm the setup before opening the room."
NEEDED = "Prep has {ids} Needed. The owner fixes it before the room opens."
OPENS_WITHIN_DAYS = 1


def needed(
    today: date,
    commitment_date: date,
    n: int,
    roles_needed: list[str],
    press: tuple[date, int, int] | None,
) -> list[str]:
    """The prep checks Needed today: D4 once the commitment date is no longer ahead, C1, R1 and R2
    as `roles_needed` gives them, and S1. `press` is the locked date, minutes and minutes needed."""
    found = []
    if story_passed(commitment_date, today) < STORY_CHECKS:
        found.append("D4")
    if too_few(n):
        found.append("C1")
    found.extend(roles_needed)
    if press is not None and "S1" in failing(press[0], press[1], commitment_date, press[2]):
        found.append("S1")
    return found


def refusal(today: date, press_date: date | None, confirmed: bool, needed_now: list[str]) -> str:
    """Why the press day can't be opened now, or "" when it can. The server's date can be a day
    off the room's, so a day either side is let through."""
    if press_date is None:
        return NOT_SCHEDULED
    if abs((press_date - today).days) > OPENS_WITHIN_DAYS:
        return NOT_TODAY.format(day=press_date.isoformat())
    if not confirmed:
        return NOT_CONFIRMED
    if needed_now:
        return NEEDED.format(ids=", ".join(needed_now))
    return ""
