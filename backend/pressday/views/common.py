import math
import re
from datetime import date, datetime, timedelta

from django.conf import settings
from django.db.models import F, Q
from django.http import JsonResponse
from django.utils import timezone

from ..models import BUDGET_MINUTES, FIRST_PHASE, LAST_PHASE, PHASES, Contributor, PressDay

MAX_DECISION_NAME = 120


MAX_STORY = 5000


MAX_SUCCESS = 500


MAX_CONTRIBUTOR_NAME = 40


MAX_EMAIL = 254


MAX_NOTE = 280


WRITING_PHASE = "04"


SHARING_PHASE = "05"


BOARD_PHASE = "06b"


MAX_TITLE = 120


MAX_QUESTION = 200


MAX_ANSWER = 280


VOTING_PHASE = "07"


# Each ballot's votes, and the most it may put on one item.
VOTES = 3


MAX_ON_ONE = 2


# How many items the correction works on, the lead first.
TOP_ITEMS = 3


# How many items the watch list holds, after the top items.
WATCH_ITEMS = 2


CORRECTION_PHASE = "08"


CLOSING_PHASE = LAST_PHASE


MAX_FIX = 280


MAX_SIGN = 280


CALLS = ("proceed", "modify", "reconsider")


# The owner can be marked, or changed, until sharing starts.
OWNER_PHASES = ("02", "03", "04")


ISO_DATE = re.compile(r"\d{4}-\d{2}-\d{2}")


def _error(message: str, status: int, **extra: object) -> JsonResponse:
    return JsonResponse({"error": message, **extra}, status=status)


def _text(value: object, max_length: int) -> str | None:
    """The value stripped, if it is a string of 1 to max_length characters."""
    if not isinstance(value, str):
        return None
    value = value.strip()
    return value if 1 <= len(value) <= max_length else None


def _optional_text(value: object, max_length: int) -> str | None:
    """The value stripped, if it is absent, null or a string of at most max_length characters
    once stripped; "" stands for absent."""
    if value is None:
        return ""
    if not isinstance(value, str):
        return None
    value = value.strip()
    return value if len(value) <= max_length else None


def _edition_date(value: object) -> date | None:
    if not isinstance(value, str) or not ISO_DATE.fullmatch(value):
        return None
    try:
        return date.fromisoformat(value)
    except ValueError:
        return None


def _phase(code: str) -> dict:
    return {"code": code, "name": PHASES[code]}


def _active(press_day: PressDay):
    return press_day.contributors.filter(removed=False)


WAITING_ERROR = "Wait for the facilitator to let you in."


def _waiting(contributor: Contributor) -> bool:
    """Joined after 02 and not yet let in: in the press day, but not yet in the room."""
    return contributor.joined_late and not contributor.seat.late_acknowledged


def _in_room(press_day: PressDay):
    """The active contributors who are in the room: on time, or let in after joining late.
    Once printed the seats are gone, and with them who was let in, so it is everyone active."""
    if press_day.printed_at is not None:
        return _active(press_day)
    return _active(press_day).filter(Q(joined_phase=FIRST_PHASE) | Q(seat__late_acknowledged=True))


def _prompt_at_seconds_left() -> int:
    """When Off the record's prompt about "we" appears: halfway through the writing time."""
    return settings.WRITING_SECONDS // 2


def _prompt_moment(press_day: PressDay) -> datetime:
    """The moment Off the record's prompt appears; a note written then or later is since the
    prompt. Writing must have started."""
    open_seconds = settings.WRITING_SECONDS - _prompt_at_seconds_left()
    return press_day.session.writing_started_at + timedelta(seconds=open_seconds)


def _seconds_left(press_day: PressDay) -> int | None:
    """Off the record's writing time left, rounded up; 0 once closed, None outside 04."""
    if press_day.printed_at is not None:
        return None
    session = press_day.session
    if session.phase != WRITING_PHASE:
        return None
    ends = session.writing_started_at + timedelta(seconds=settings.WRITING_SECONDS)
    return max(0, math.ceil((ends - timezone.now()).total_seconds()))


def _whole_number(value: object) -> int | None:
    # A JSON integer only: bool is an int in Python, and 3.0 or "3" aren't integers in JSON.
    return value if type(value) is int else None


def _phase_clock(press_day: PressDay) -> dict | None:
    """The live phase's budget and the whole seconds spent in it; none once printed."""
    if press_day.printed_at is not None:
        return None
    session = press_day.session
    elapsed = (timezone.now() - session.phase_started_at).total_seconds()
    return {
        "budget_seconds": BUDGET_MINUTES[session.phase] * 60,
        "elapsed_seconds": math.floor(elapsed),
    }


def _over_time(press_day: PressDay) -> dict | None:
    """L3: the current phase's overrun in whole minutes, once it is at least one; none once
    printed, when the press day is over."""
    clock = _phase_clock(press_day)
    if clock is None:
        return None
    minutes = _overrun(clock["elapsed_seconds"], press_day.session.phase)
    if minutes < 1:
        return None
    return {
        "phase": _phase(press_day.session.phase),
        "minutes": minutes,
        "correction_minutes": _correction_minutes(press_day),
    }


def _overrun(seconds: int, phase: str) -> int:
    """Whole minutes a phase that ran `seconds` went past its budget; 0 or less when it didn't."""
    return (seconds - BUDGET_MINUTES[phase] * 60) // 60


def _correction_minutes(press_day: PressDay) -> dict | None:
    """The correction's budget less every earlier phase's overrun so far, the live one's
    included, never below 0; time saved in a phase doesn't add to it. None from 08 on."""
    if _reached(press_day, CORRECTION_PHASE):
        return None
    log = press_day.phase_log
    starts = [datetime.fromisoformat(entry["started_at"]) for entry in log]
    ends = [*starts[1:], timezone.now()]
    over = sum(
        max(0, _overrun(math.floor((end - start).total_seconds()), entry["phase"]))
        for entry, start, end in zip(log, starts, ends, strict=True)
    )
    budget = BUDGET_MINUTES[CORRECTION_PHASE]
    return {"left": max(0, budget - over), "of": budget}


PRINTED_ERROR = "The edition has printed."


class Printed(Exception):
    """The press day printed, so its session is gone; the write is refused with PRINTED_ERROR,
    by whichever view or wrapper took the lock."""


def _printed_error() -> JsonResponse:
    return _error(PRINTED_ERROR, 409)


def _locked(press_day: PressDay, *, printed_ok: bool = False) -> PressDay:
    """Inside a transaction: takes the press day's write lock, then reads it and its session
    afresh, so what follows sees every change committed before it and none made while it runs.
    Raises Printed if it has printed, unless `printed_ok`, as only printing itself may be."""
    PressDay.objects.filter(pk=press_day.pk).update(printed_at=F("printed_at"))
    press_day = PressDay.objects.select_related("session").get(pk=press_day.pk)
    if press_day.printed_at is not None and not printed_ok:
        raise Printed
    return press_day


def _phase_code(press_day: PressDay) -> str:
    """The phase the press day is in: a printed one has no session and stays in the last."""
    return LAST_PHASE if press_day.printed_at is not None else press_day.session.phase


def _reached(press_day: PressDay, phase: str) -> bool:
    phases = list(PHASES)
    return phases.index(press_day.session.phase) >= phases.index(phase)
