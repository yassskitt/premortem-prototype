import secrets
from collections.abc import Callable
from pathlib import Path

from django.conf import settings
from django.core.exceptions import ValidationError
from django.core.validators import validate_email
from django.db import IntegrityError, transaction
from django.db.models import F
from django.http import FileResponse, Http404, HttpRequest, JsonResponse
from django.utils import timezone
from django.views.decorators.http import require_http_methods

from config.http import json_object

from ..models import (
    PHASES,
    Contributor,
    PressDay,
    Question,
    Seat,
    Session,
    log_entry,
    new_rejoin_code,
    next_phase,
    open_press_day,
)
from .access import (
    MOVED,
    REMOVED_KEY,
    _hold,
    _own_press_day,
    _own_press_day_printing,
    _signed_in,
    _this_browsers_contributor,
)
from .common import (
    BOARD_PHASE,
    CLOSING_PHASE,
    MAX_CONTRIBUTOR_NAME,
    MAX_DECISION_NAME,
    MAX_EMAIL,
    MAX_STORY,
    MAX_SUCCESS,
    OWNER_PHASES,
    SHARING_PHASE,
    WRITING_PHASE,
    Printed,
    _active,
    _edition_date,
    _error,
    _locked,
    _optional_text,
    _printed_error,
    _text,
    _waiting,
    _whole_number,
)
from .joining import (
    EMAIL_TAKEN_ERROR,
    AlreadyHere,
    Create,
    Member,
    Refuse,
    Rejoin,
    is_owners_email,
    join_decision,
)
from .phases.advance import advance_refusals
from .phases.board import _build_board, _close_questions
from .phases.closing import _metrics, _print_edition_items, _totals
from .phases.round import (
    ROUND_FIELDS,
    _count_notes_after_prompt,
    _delete_unshared,
    _move_on,
    _speaker_id,
    _start_round,
)
from .projections import (
    _console_state,
    _past_edition,
    _past_edition_summary,
    _phone_state,
    _screen_state,
    _summary,
)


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
    success = _optional_text(data.get("success"), MAX_SUCCESS)
    if success is None:
        return _error("success must be text of at most 500 characters", 400)

    press_day = open_press_day(request.user, decision_name, edition_date, story, success)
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
    with transaction.atomic():
        press_day = _locked(press_day)
        refusals = advance_refusals(press_day, showing)
        if refusals:
            return _error(refusals[0], 409)
        now = timezone.now()
        changes = {"phase": following, "phase_started_at": now}
        if following == WRITING_PHASE:
            changes["writing_started_at"] = now
        # Conditional, so two requests from the same phase move the press day on only once.
        moved = Session.objects.filter(press_day=press_day, phase=showing).update(**changes)
        if not moved:
            return _error("the press day has already moved on", 409)
        press_day.phase_log = [*press_day.phase_log, log_entry(following, now)]
        press_day.save(update_fields=["phase_log"])
        press_day.refresh_from_db()
        if showing == WRITING_PHASE:
            _count_notes_after_prompt(press_day)
        if following == SHARING_PHASE:
            _start_round(press_day)
        if showing == SHARING_PHASE:
            _delete_unshared(press_day)
        if following == BOARD_PHASE:
            _build_board(press_day)
        if showing == BOARD_PHASE:
            _close_questions(Question.objects.filter(piece__seat__session__press_day=press_day))
    return JsonResponse(_console_state(press_day))


@require_http_methods(["POST"])
@_own_press_day
def owner(request: HttpRequest, press_day: PressDay) -> JsonResponse:
    data = json_object(request)
    contributor_id = _whole_number(data.get("contributor") if data else None)
    if contributor_id is None:
        return _error("contributor must be a contributor's id", 400)
    contributor = _active(press_day).filter(pk=contributor_id).first()
    if contributor is None:
        return _error("not found", 404)
    if _waiting(contributor):
        return _error("Let them in first.", 409)
    if not _mark_owner(press_day, contributor):
        return _error("The owner is fixed once sharing starts.", 409)
    press_day.refresh_from_db()
    return JsonResponse(_console_state(press_day))


@require_http_methods(["POST"])
@_own_press_day_printing
def close(_request: HttpRequest, press_day: PressDay) -> JsonResponse:
    with transaction.atomic():
        # Locked, so no answer lands between the totals and the print.
        press_day = _locked(press_day, printed_ok=True)
        if press_day.printed_at is not None:
            return _error("The corrected edition is already printed.", 409)
        if press_day.session.phase != CLOSING_PHASE:
            return _error("The edition prints only at the corrected edition.", 409)
        press_day.totals = _totals(press_day)
        _print_edition_items(press_day)
        printed_at = timezone.now()
        press_day.metrics = _metrics(press_day, printed_at)
        press_day.printed_at = printed_at
        press_day.save(update_fields=["totals", "metrics", "printed_at"])
        # Everything anyone typed or chose hangs off the session, and goes with it.
        press_day.session.delete()
    press_day = PressDay.objects.get(pk=press_day.pk)
    return JsonResponse(_console_state(press_day))


@require_http_methods(["POST"])
@_own_press_day_printing
def end(_request: HttpRequest, press_day: PressDay) -> JsonResponse:
    if press_day.printed_at is None:
        return _error("Print the corrected edition first.", 409)
    # Conditional, so a press day ends once.
    ended = PressDay.objects.filter(
        pk=press_day.pk, printed_at__isnull=False, ended_at__isnull=True
    ).update(ended_at=timezone.now())
    if not ended:
        return _error("This press day has ended.", 409)
    return JsonResponse(_console_state(PressDay.objects.get(pk=press_day.pk)))


def _mark_owner(press_day: PressDay, contributor: Contributor, **only_if) -> bool:
    """Marks the contributor as the owner; False, changing nothing, once the sharing round has
    started. `only_if` adds conditions the press day must also meet."""
    # Conditional, so the owner can't change once an advance has started the sharing round.
    return bool(
        PressDay.objects.filter(pk=press_day.pk, session__phase__in=OWNER_PHASES, **only_if).update(
            owner=contributor
        )
    )


def _recognise_owner(press_day: PressDay, contributor: Contributor) -> None:
    """Marks a contributor in the room as the owner when they joined with the email of the account
    that prepared the pre-mortem, unless someone is already marked."""
    pre_mortem = press_day.pre_mortem
    if pre_mortem is None or _waiting(contributor):
        return
    if is_owners_email(contributor.email, pre_mortem.owner.get_username()):
        _mark_owner(press_day, contributor, owner__isnull=True)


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
        press_day.refresh_from_db()
        return JsonResponse({**_console_state(press_day), **(outcome or {})})

    return view


def _remove(contributor: Contributor) -> None:
    with transaction.atomic():
        press_day = _locked(contributor.press_day)
        contributor.removed = True
        contributor.save(update_fields=["removed"])
        _close_questions(Question.objects.filter(piece__seat__contributor=contributor))
        if press_day.owner_id == contributor.id:
            press_day.owner = None
            press_day.save(update_fields=["owner"])
        session = press_day.session
        if _speaker_id(session) == contributor.id:
            session.turn_number += 1  # their turn is skipped
            _move_on(session, session.speaker_index + 1)
            session.save(update_fields=ROUND_FIELDS)


def _acknowledge(contributor: Contributor) -> JsonResponse | None:
    if not contributor.joined_late:
        return _error("there is no late join to acknowledge", 400)
    with transaction.atomic():
        # Locked, so the seat can't be deleted by a print while this writes it.
        press_day = _locked(contributor.press_day)
        Seat.objects.filter(contributor=contributor).update(late_acknowledged=True)
        _recognise_owner(press_day, contributor)
    return None


def _admit(contributor: Contributor) -> None:
    with transaction.atomic():
        # Locked, so the seat can't be deleted by a print while this writes it.
        _locked(contributor.press_day)
        Seat.objects.filter(contributor=contributor).update(admitted=True)


def _issue_rejoin_code(contributor: Contributor) -> dict:
    """A new code, which unlocks the place and cuts off whichever browser holds it."""
    code = new_rejoin_code()
    with transaction.atomic():
        # Locked, so the seat can't be deleted by a print while this writes it.
        _locked(contributor.press_day)
        Seat.objects.filter(contributor=contributor).update(rejoin_code=code, wrong_rejoin_codes=0)
    # Only in this reply, so the console shows it once.
    return {"issued_rejoin_code": {"name": contributor.name, "code": code}}


remove = _contributor_action(_remove)


acknowledge = _contributor_action(_acknowledge)


admit = _contributor_action(_admit)


rejoin_code = _contributor_action(_issue_rejoin_code)


def _rejoin(request: HttpRequest, contributor: Contributor, code: str) -> JsonResponse:
    seat = contributor.seat
    if seat.locked:
        return _error("Ask the facilitator for a new rejoin code", 409)
    if not secrets.compare_digest(code.encode(), seat.rejoin_code.encode()):
        Seat.objects.filter(pk=seat.pk).update(wrong_rejoin_codes=F("wrong_rejoin_codes") + 1)
        return _error("That rejoin code doesn't match.", 400)
    # Conditional, so the code works once: of two browsers sending it at once, one gets the place.
    fresh = new_rejoin_code()
    taken = Seat.objects.filter(pk=seat.pk, rejoin_code=code).update(rejoin_code=fresh)
    if not taken:
        return _error("That rejoin code doesn't match.", 400)
    seat.rejoin_code = fresh
    _hold(request, contributor)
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
    email = _email(data.get("email"))
    if email is None:
        return _error("email must be an email address", 400)
    given_rejoin_code = data.get("rejoin_code")
    if given_rejoin_code is not None and not isinstance(given_rejoin_code, str):
        return _error("rejoin_code must be text", 400)
    # A blank code field counts as no code, so a new email can still join.
    given_rejoin_code = (given_rejoin_code or "").strip().upper() or None

    press_day = (
        PressDay.objects.select_related("session")
        .filter(session__join_code=code.strip().upper())
        .first()
    )
    if press_day is None:
        return _error("No press day has that code.", 404)

    current = _this_browsers_contributor(request)
    if current is MOVED:
        current = None
    removed_from = set(request.session.get(REMOVED_KEY, []))
    if current is not None and current.removed:
        removed_from.add(current.press_day_id)
    try:
        with transaction.atomic():
            # Locked, so the room decided on is the room the contributor joins: of two joins
            # with one new name, the second sees the first and is refused.
            press_day = _locked(press_day)
            everyone = list(press_day.contributors.select_related("seat"))
            decision = join_decision(
                press_day_id=press_day.id,
                current_id=None if current is None else current.id,
                removed_from=removed_from,
                room=[Member(c.id, c.name, c.email, c.removed) for c in everyone],
                phase=press_day.session.phase,
                name=name,
                email=email,
                rejoin_code=given_rejoin_code,
            )
            if isinstance(decision, Create):
                contributor = Contributor.objects.create(
                    press_day=press_day,
                    name=name,
                    email=email,
                    joined_phase=press_day.session.phase,
                )
                Seat.objects.create(
                    contributor=contributor,
                    session=press_day.session,
                    rejoin_code=new_rejoin_code(),
                )
                _recognise_owner(press_day, contributor)
    except Printed:
        return _printed_error()
    except IntegrityError:
        # A backstop: under the lock the room already holds any earlier join with this email.
        return _needs_rejoin_code()
    if isinstance(decision, AlreadyHere):
        return JsonResponse(_phone_state(current))
    if isinstance(decision, Refuse) and not decision.remembers_removed:
        return _refusal(decision)
    # Remembered even after this browser joins another press day, so it can't come back here.
    request.session[REMOVED_KEY] = sorted(removed_from)
    if isinstance(decision, Refuse):
        return _refusal(decision)
    if isinstance(decision, Rejoin):
        holder = next(c for c in everyone if c.id == decision.contributor_id)
        return _rejoin(request, holder, given_rejoin_code)
    _hold(request, contributor)
    return JsonResponse(_phone_state(contributor), status=201)


def _refusal(refusal: Refuse) -> JsonResponse:
    if refusal.needs_rejoin_code:
        return _error(refusal.error, refusal.status, needs_rejoin_code=True)
    return _error(refusal.error, refusal.status)


def _needs_rejoin_code() -> JsonResponse:
    return _error(EMAIL_TAKEN_ERROR, 400, needs_rejoin_code=True)


def _email(value: object) -> str | None:
    """The email trimmed and lower-cased, or None if it isn't one."""
    if not isinstance(value, str):
        return None
    email = value.strip().lower()
    if len(email) > MAX_EMAIL:
        return None
    try:
        validate_email(email)
    except ValidationError:
        return None
    return email


@require_http_methods(["GET"])
def phone(request: HttpRequest) -> JsonResponse:
    contributor = _this_browsers_contributor(request)
    if contributor is MOVED:
        return JsonResponse({"moved": True})
    if contributor is None:
        return _error("not joined", 404)
    return JsonResponse(_phone_state(contributor))


def _editions_of(request: HttpRequest):
    """The printed press days this browser's person took part in and wasn't removed from,
    newest first; None for a browser that holds no contributor."""
    contributor = _this_browsers_contributor(request)
    if not isinstance(contributor, Contributor):
        return None
    return PressDay.objects.filter(
        printed_at__isnull=False,
        contributors__email=contributor.email,
        contributors__removed=False,
    ).order_by("-printed_at", "-id")


@require_http_methods(["GET"])
def editions(request: HttpRequest) -> JsonResponse:
    press_days = _editions_of(request)
    if press_days is None:
        return _error("not joined", 404)
    return JsonResponse({"editions": [_past_edition_summary(p) for p in press_days]})


@require_http_methods(["GET"])
def edition(request: HttpRequest, pk: int) -> JsonResponse:
    press_days = _editions_of(request)
    press_day = None if press_days is None else press_days.filter(pk=pk).first()
    if press_day is None:
        return _error("not found", 404)
    return JsonResponse(_past_edition(press_day))


@require_http_methods(["GET"])
def screen(_request: HttpRequest, token: str) -> JsonResponse:
    press_day = PressDay.objects.select_related("session").filter(screen_token=token).first()
    if press_day is None:
        return _error("No press day here.", 404)
    return JsonResponse(_screen_state(press_day))


@require_http_methods(["GET"])
def app_page(_request: HttpRequest, **_route) -> FileResponse:
    """The single-page app's HTML, for pages a browser may load or reload directly."""
    root = getattr(settings, "WHITENOISE_ROOT", None)
    if not root:
        raise Http404("the frontend is served by Vite in development")
    return FileResponse(open(Path(root) / "index.html", "rb"), content_type="text/html")
