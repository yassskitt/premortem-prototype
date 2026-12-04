import math
import re
import secrets
from collections.abc import Callable
from datetime import date, timedelta
from functools import wraps
from pathlib import Path

from django.conf import settings
from django.db.models import Count, F
from django.http import FileResponse, Http404, HttpRequest, JsonResponse
from django.utils import timezone
from django.views.decorators.http import require_http_methods

from config.http import json_object
from config.tunnel import public_url

from .models import (
    FIRST_PHASE,
    LAST_PHASE,
    PHASES,
    Contributor,
    Note,
    PressDay,
    new_join_code,
    new_rejoin_code,
    new_screen_token,
    next_phase,
)

MAX_DECISION_NAME = 120
MAX_STORY = 5000
MAX_CONTRIBUTOR_NAME = 40
MAX_NOTE = 280
WRITING_PHASE = "04"
ISO_DATE = re.compile(r"\d{4}-\d{2}-\d{2}")
# This browser's place in a press day, kept in its Django session.
CONTRIBUTOR_KEY = "contributor_id"
# The rejoin code this browser last saw; once it no longer matches, another browser holds the place.
REJOIN_CODE_KEY = "rejoin_code"
REMOVED_KEY = "removed_from"


def _error(message: str, status: int, **extra: object) -> JsonResponse:
    return JsonResponse({"error": message, **extra}, status=status)


def _text(value: object, max_length: int) -> str | None:
    """The value stripped, if it is a string of 1 to max_length characters."""
    if not isinstance(value, str):
        return None
    value = value.strip()
    return value if 1 <= len(value) <= max_length else None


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


def _seconds_left(press_day: PressDay) -> int | None:
    """Off the record's writing time left, rounded up; 0 once closed, None outside 04."""
    if press_day.phase != WRITING_PHASE:
        return None
    ends = press_day.writing_started_at + timedelta(seconds=settings.WRITING_SECONDS)
    return max(0, math.ceil((ends - timezone.now()).total_seconds()))


def _prompt_at_seconds_left() -> int:
    """When Off the record's prompt about "we" appears: halfway through the writing time."""
    return settings.WRITING_SECONDS // 2


def _console_state(press_day: PressDay) -> dict:
    active = _active(press_day).annotate(note_count=Count("notes"))
    on_time = [c for c in active if c.joined_phase == FIRST_PHASE]
    return {
        "id": press_day.id,
        "decision_name": press_day.decision_name,
        "edition_date": press_day.edition_date.isoformat(),
        "story": press_day.story,
        "join_code": press_day.join_code,
        "screen_url": f"/screen/{press_day.screen_token}/",
        "public_url": public_url(),
        "phase": _phase(press_day.phase),
        "phases": [_phase(code) for code in PHASES],
        "seconds_left": _seconds_left(press_day),
        "prompt_at_seconds_left": _prompt_at_seconds_left(),
        "here": len(active),
        "confidence_sealed": sum(c.confidence is not None for c in on_time),
        "confidence_expected": len(on_time),
        "contributors": [
            {
                "id": c.id,
                "name": c.name,
                "joined_late": c.joined_late,
                "late_acknowledged": c.late_acknowledged,
                "locked": c.locked,
                "notes": c.note_count,
            }
            for c in active
        ],
    }


def _summary(press_day: PressDay) -> dict:
    return {
        "id": press_day.id,
        "decision_name": press_day.decision_name,
        "edition_date": press_day.edition_date.isoformat(),
        "phase": _phase(press_day.phase),
    }


def _phone_state(contributor: Contributor) -> dict:
    if contributor.removed:
        return {"removed": True}
    press_day = contributor.press_day
    return {
        "removed": False,
        "join_code": press_day.join_code,
        "name": contributor.name,
        "rejoin_code": contributor.rejoin_code,
        "decision_name": press_day.decision_name,
        "edition_date": press_day.edition_date.isoformat(),
        "story": press_day.story,
        "phase": _phase(press_day.phase),
        "seconds_left": _seconds_left(press_day),
        "prompt_at_seconds_left": _prompt_at_seconds_left(),
        "confidence_sealed": contributor.confidence is not None,
        "notes": [{"id": n.id, "text": n.text} for n in contributor.notes.all()],
    }


def _signed_in(view: Callable) -> Callable:
    @wraps(view)
    def wrapper(request: HttpRequest, *args, **kwargs) -> JsonResponse:
        if not request.user.is_authenticated:
            return _error("sign in first", 401)
        return view(request, *args, **kwargs)

    return wrapper


def _own_press_day(view: Callable) -> Callable:
    """Passes the signed-in facilitator's press day; anyone else's is not found."""

    @_signed_in
    @wraps(view)
    def wrapper(request: HttpRequest, pk: int, *args, **kwargs) -> JsonResponse:
        press_day = PressDay.objects.filter(pk=pk, facilitator=request.user).first()
        if press_day is None:
            return _error("not found", 404)
        return view(request, press_day, *args, **kwargs)

    return wrapper


@require_http_methods(["GET", "POST"])
@_signed_in
def collection(request: HttpRequest) -> JsonResponse:
    if request.method == "GET":
        own = PressDay.objects.filter(facilitator=request.user)
        return JsonResponse({"press_days": [_summary(p) for p in own]})

    data = json_object(request)
    if data is None:
        return _error("body must be a JSON object", 400)
    decision_name = _text(data.get("decision_name"), MAX_DECISION_NAME)
    if decision_name is None:
        return _error("decision_name must be 1-120 characters", 400)
    edition_date = _edition_date(data.get("edition_date"))
    if edition_date is None:
        return _error("edition_date must be a date as YYYY-MM-DD", 400)
    story = _text(data.get("story"), MAX_STORY)
    if story is None:
        return _error("story must be 1-5000 characters", 400)

    press_day = PressDay.objects.create(
        facilitator=request.user,
        decision_name=decision_name,
        edition_date=edition_date,
        story=story,
        join_code=new_join_code(),
        screen_token=new_screen_token(),
    )
    return JsonResponse(_console_state(press_day), status=201)


@require_http_methods(["GET"])
@_own_press_day
def detail(_request: HttpRequest, press_day: PressDay) -> JsonResponse:
    return JsonResponse(_console_state(press_day))


@require_http_methods(["POST"])
@_own_press_day
def advance(request: HttpRequest, press_day: PressDay) -> JsonResponse:
    data = json_object(request)
    showing = data.get("phase") if data else None
    if not isinstance(showing, str) or showing not in PHASES:
        return _error("phase must be one of " + ", ".join(PHASES), 400)
    following = next_phase(showing)
    if following is None:
        return _error("this is the last phase", 409)
    if showing == WRITING_PHASE and _seconds_left(press_day):
        return _error("Writing time isn't over.", 409)
    changes = {"phase": following}
    if following == WRITING_PHASE:
        changes["writing_started_at"] = timezone.now()
    # Conditional, so two requests from the same phase move the press day on only once.
    moved = PressDay.objects.filter(pk=press_day.pk, phase=showing).update(**changes)
    if not moved:
        return _error("the press day has already moved on", 409)
    press_day.refresh_from_db()
    return JsonResponse(_console_state(press_day))


def _contributor_action(change: Callable[[Contributor], JsonResponse | dict | None]) -> Callable:
    """A console action on one contributor. `change` refuses with a response, or returns what
    to add to the console's state in the reply."""

    @require_http_methods(["POST"])
    @_own_press_day
    def view(_request: HttpRequest, press_day: PressDay, contributor_id: int) -> JsonResponse:
        contributor = _active(press_day).filter(pk=contributor_id).first()
        if contributor is None:
            return _error("not found", 404)
        outcome = change(contributor)
        if isinstance(outcome, JsonResponse):
            return outcome
        return JsonResponse({**_console_state(press_day), **(outcome or {})})

    return view


def _remove(contributor: Contributor) -> None:
    contributor.removed = True
    contributor.save(update_fields=["removed"])


def _acknowledge(contributor: Contributor) -> JsonResponse | None:
    if not contributor.joined_late:
        return _error("there is no late join to acknowledge", 400)
    contributor.late_acknowledged = True
    contributor.save(update_fields=["late_acknowledged"])
    return None


def _issue_rejoin_code(contributor: Contributor) -> dict:
    """A new code, which unlocks the place and cuts off whichever browser holds it."""
    contributor.rejoin_code = new_rejoin_code()
    contributor.wrong_rejoin_codes = 0
    contributor.code_from_migration = False
    contributor.save(update_fields=["rejoin_code", "wrong_rejoin_codes", "code_from_migration"])
    # Only in this reply, so the console shows it once.
    return {"issued_rejoin_code": {"name": contributor.name, "code": contributor.rejoin_code}}


remove = _contributor_action(_remove)
acknowledge = _contributor_action(_acknowledge)
rejoin_code = _contributor_action(_issue_rejoin_code)


class _Moved:
    """This browser had a place, and another browser has since taken it with the rejoin code."""


MOVED = _Moved()


def _this_browsers_contributor(request: HttpRequest) -> Contributor | _Moved | None:
    """The contributor this browser holds. Every phone endpoint finds it through here."""
    contributor_id = request.session.get(CONTRIBUTOR_KEY)
    if contributor_id is None:
        return None
    contributor = Contributor.objects.select_related("press_day").filter(pk=contributor_id).first()
    if contributor is None:
        return None
    seen = request.session.get(REJOIN_CODE_KEY)
    if seen is None and contributor.code_from_migration:
        # Joined before rejoin codes existed: take the code the migration gave this place.
        request.session[REJOIN_CODE_KEY] = seen = contributor.rejoin_code
    if seen != contributor.rejoin_code:
        return MOVED
    return contributor


def _hold(request: HttpRequest, contributor: Contributor) -> None:
    request.session[CONTRIBUTOR_KEY] = contributor.id
    request.session[REJOIN_CODE_KEY] = contributor.rejoin_code


def _rejoin(request: HttpRequest, contributor: Contributor, code: str) -> JsonResponse:
    if contributor.locked:
        return _error("Ask the facilitator for a new rejoin code", 409)
    if not secrets.compare_digest(code.encode(), contributor.rejoin_code.encode()):
        Contributor.objects.filter(pk=contributor.pk).update(
            wrong_rejoin_codes=F("wrong_rejoin_codes") + 1
        )
        return _error("That rejoin code doesn't match.", 400)
    # Conditional, so the code works once: of two browsers sending it at once, one gets the place.
    fresh = new_rejoin_code()
    taken = Contributor.objects.filter(pk=contributor.pk, rejoin_code=code).update(
        rejoin_code=fresh, code_from_migration=False
    )
    if not taken:
        return _error("That rejoin code doesn't match.", 400)
    contributor.rejoin_code = fresh
    _hold(request, contributor)
    return JsonResponse(_phone_state(contributor))


def _phone_write(view: Callable) -> Callable:
    """Passes this browser's contributor; a browser without an active one is not found."""

    @wraps(view)
    def wrapper(request: HttpRequest, *args, **kwargs) -> JsonResponse:
        contributor = _this_browsers_contributor(request)
        # MOVED too: a browser cut off by a rejoin holds no contributor.
        if not isinstance(contributor, Contributor) or contributor.removed:
            return _error("not joined", 404)
        return view(request, contributor, *args, **kwargs)

    return wrapper


def _confidence(value: object) -> int | None:
    # A JSON integer only: bool is an int in Python, and 3.0 or "3" aren't integers in JSON.
    return value if type(value) is int and 1 <= value <= 5 else None


@require_http_methods(["POST"])
@_phone_write
def confidence(request: HttpRequest, contributor: Contributor) -> JsonResponse:
    data = json_object(request)
    value = _confidence(data.get("confidence") if data else None)
    if value is None:
        return _error("confidence must be a whole number from 1 to 5", 400)
    if contributor.press_day.phase != FIRST_PHASE:
        return _error("Confidence is asked only before the press day starts.", 409)
    # Conditional, so of two answers at once only the first is kept.
    sealed = Contributor.objects.filter(
        pk=contributor.pk, confidence__isnull=True, press_day__phase=FIRST_PHASE
    ).update(confidence=value)
    if not sealed:
        return _error("Your confidence is already sealed.", 409)
    contributor.refresh_from_db()
    return JsonResponse(_phone_state(contributor), status=201)


def _note_text(request: HttpRequest) -> str | None:
    data = json_object(request)
    return _text(data.get("text"), MAX_NOTE) if data else None


def _writing_closed(contributor: Contributor) -> JsonResponse | None:
    if not _seconds_left(contributor.press_day):
        return _error("Writing time is over", 409)
    return None


NOTE_LENGTH_ERROR = "a note must be 1-280 characters"


@require_http_methods(["POST"])
@_phone_write
def notes(request: HttpRequest, contributor: Contributor) -> JsonResponse:
    text = _note_text(request)
    if text is None:
        return _error(NOTE_LENGTH_ERROR, 400)
    refused = _writing_closed(contributor)
    if refused is not None:
        return refused
    Note.objects.create(contributor=contributor, text=text)
    return JsonResponse(_phone_state(contributor), status=201)


@require_http_methods(["PATCH", "DELETE"])
@_phone_write
def note(request: HttpRequest, contributor: Contributor, note_id: int) -> JsonResponse:
    found = contributor.notes.filter(pk=note_id).first()
    if found is None:
        return _error("not found", 404)
    if request.method == "DELETE":
        refused = _writing_closed(contributor)
        if refused is not None:
            return refused
        found.delete()
        return JsonResponse(_phone_state(contributor))

    text = _note_text(request)
    if text is None:
        return _error(NOTE_LENGTH_ERROR, 400)
    refused = _writing_closed(contributor)
    if refused is not None:
        return refused
    found.text = text
    found.save(update_fields=["text"])
    return JsonResponse(_phone_state(contributor))


@require_http_methods(["POST"])
def join(request: HttpRequest) -> JsonResponse:
    data = json_object(request)
    if data is None:
        return _error("body must be a JSON object", 400)
    code = data.get("code")
    if not isinstance(code, str):
        return _error("code must be text", 400)
    name = _text(data.get("name"), MAX_CONTRIBUTOR_NAME)
    if name is None:
        return _error("name must be 1-40 characters", 400)
    given_rejoin_code = data.get("rejoin_code")
    if given_rejoin_code is not None and not isinstance(given_rejoin_code, str):
        return _error("rejoin_code must be text", 400)
    # A blank code field counts as no code, so a new name can still join.
    given_rejoin_code = (given_rejoin_code or "").strip().upper() or None

    press_day = PressDay.objects.filter(join_code=code.strip().upper()).first()
    if press_day is None:
        return _error("No press day has that code.", 404)

    current = _this_browsers_contributor(request)
    if current is MOVED:
        current = None
    removed_from = set(request.session.get(REMOVED_KEY, []))
    if current is not None and current.removed:
        removed_from.add(current.press_day_id)
    if press_day.id in removed_from:
        return _error("The facilitator removed you from this press day.", 403)
    if current is not None and current.press_day_id == press_day.id:
        return JsonResponse(_phone_state(current))

    holder = next((c for c in _active(press_day) if c.name.casefold() == name.casefold()), None)
    if given_rejoin_code is not None and holder is None:
        return _error("Nobody here has that name", 400)
    if holder is not None and given_rejoin_code is None:
        return _error(
            "That name is taken. If it's yours, enter your rejoin code.",
            400,
            needs_rejoin_code=True,
        )
    # Remembered even after this browser joins another press day, so it can't come back here.
    request.session[REMOVED_KEY] = sorted(removed_from)
    if holder is not None:
        return _rejoin(request, holder, given_rejoin_code)

    if press_day.phase == LAST_PHASE:
        return _error("This press day has finished.", 409)
    contributor = Contributor.objects.create(
        press_day=press_day,
        name=name,
        joined_phase=press_day.phase,
        rejoin_code=new_rejoin_code(),
    )
    _hold(request, contributor)
    return JsonResponse(_phone_state(contributor), status=201)


@require_http_methods(["GET"])
def phone(request: HttpRequest) -> JsonResponse:
    contributor = _this_browsers_contributor(request)
    if contributor is MOVED:
        return JsonResponse({"moved": True})
    if contributor is None:
        return _error("not joined", 404)
    return JsonResponse(_phone_state(contributor))


@require_http_methods(["GET"])
def screen(_request: HttpRequest, token: str) -> JsonResponse:
    press_day = PressDay.objects.filter(screen_token=token).first()
    if press_day is None:
        return _error("No press day here.", 404)
    return JsonResponse(
        {
            "decision_name": press_day.decision_name,
            "edition_date": press_day.edition_date.isoformat(),
            "story": press_day.story,
            "join_code": press_day.join_code,
            "phase": _phase(press_day.phase),
            "seconds_left": _seconds_left(press_day),
            "here": _active(press_day).count(),
        }
    )


@require_http_methods(["GET"])
def app_page(_request: HttpRequest, **_route) -> FileResponse:
    """The single-page app's HTML, for pages a browser may load or reload directly."""
    root = getattr(settings, "WHITENOISE_ROOT", None)
    if not root:
        raise Http404("the frontend is served by Vite in development")
    return FileResponse(open(Path(root) / "index.html", "rb"), content_type="text/html")
