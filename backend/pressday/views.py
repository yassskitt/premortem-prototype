import math
import re
import secrets
from collections.abc import Callable
from datetime import date, timedelta
from functools import wraps
from pathlib import Path

from django.conf import settings
from django.db import transaction
from django.db.models import Count, F, Min, Prefetch, QuerySet
from django.http import FileResponse, Http404, HttpRequest, JsonResponse
from django.utils import timezone
from django.views.decorators.http import require_http_methods

from config.http import json_object
from config.tunnel import public_url

from .models import (
    BUDGET_MINUTES,
    FIRST_PHASE,
    LAST_PHASE,
    PHASES,
    BoardItem,
    Contributor,
    Note,
    OwnerReply,
    PressDay,
    Question,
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
SHARING_PHASE = "05"
BOARD_PHASE = "06b"
MAX_TITLE = 120
MAX_QUESTION = 200
MAX_ANSWER = 280
# The owner can be marked, or changed, until sharing starts.
OWNER_PHASES = ("02", "03", "04")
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


def _whole_number(value: object) -> int | None:
    # A JSON integer only: bool is an int in Python, and 3.0 or "3" aren't integers in JSON.
    return value if type(value) is int else None


def _over_time(press_day: PressDay) -> dict | None:
    """L3: the current phase's overrun in whole minutes, once it is at least one."""
    elapsed = (timezone.now() - press_day.phase_started_at).total_seconds()
    minutes = int((elapsed - BUDGET_MINUTES[press_day.phase] * 60) // 60)
    return {"phase": _phase(press_day.phase), "minutes": minutes} if minutes >= 1 else None


# The sharing round (05)


def _available(notes: QuerySet[Note]) -> QuerySet[Note]:
    """Notes neither shared nor marked already said: the ones still off the record."""
    return notes.filter(shared_at__isnull=True, already_said__isnull=True)


def _pieces(press_day: PressDay) -> QuerySet[Note]:
    return Note.objects.filter(contributor__press_day=press_day, shared_at__isnull=False)


def _speaker_id(press_day: PressDay) -> int | None:
    if press_day.speaker_index is None:
        return None
    return press_day.turn_order[press_day.speaker_index]


def _locked(press_day: PressDay) -> PressDay:
    """Inside a transaction: takes the press day's write lock, then reads it afresh, so what
    follows sees every change committed before it and none made while it runs."""
    PressDay.objects.filter(pk=press_day.pk).update(turn_number=F("turn_number"))
    return PressDay.objects.get(pk=press_day.pk)


ROUND_FIELDS = [
    "turn_order",
    "speaker_index",
    "pass_number",
    "turn_number",
    "pass_shared",
    "turn_chosen",
    "current_piece",
]


def _move_on(press_day: PressDay, start: int) -> None:
    """Gives the turn to the first contributor from `start` in the order with a note to share,
    skipping the rest. A pass ends at the end of the order; after one in which nobody shared,
    the round is over and there is no speaker."""
    order = press_day.turn_order
    ready = set(
        _available(
            Note.objects.filter(contributor__in=order, contributor__removed=False)
        ).values_list("contributor_id", flat=True)
    )
    index = start
    while True:
        if index >= len(order):
            if not press_day.pass_shared:
                press_day.speaker_index = None
                break
            press_day.pass_number += 1
            press_day.pass_shared = False
            index = 0
        if order[index] in ready:
            press_day.speaker_index = index
            break
        press_day.turn_number += 1  # a skip
        index += 1
    press_day.turn_chosen = False
    press_day.current_piece = None


def _start_round(press_day: PressDay) -> None:
    """Fixes the order: everyone here now, in join order, with the owner moved last."""
    ids = [c.id for c in _active(press_day) if c.id != press_day.owner_id]
    press_day.turn_order = [*ids, press_day.owner_id]
    press_day.pass_number = 1
    press_day.pass_shared = False
    _move_on(press_day, 0)
    press_day.save(update_fields=ROUND_FIELDS)


def _delete_unshared(press_day: PressDay) -> None:
    """Deletes every note still off the record, keeping each contributor's count."""
    unshared = _available(Note.objects.filter(contributor__press_day=press_day))
    counts = unshared.values("contributor").annotate(n=Count("id"))
    for row in counts:
        Contributor.objects.filter(pk=row["contributor"]).update(deleted_notes=row["n"])
    unshared.delete()


def _round(press_day: PressDay, surface: str) -> dict | None:
    """The sharing round as `surface` ("console", "screen" or "phone") may see it; None before
    05. Shared pieces and notes marked already said are on the record, by name."""
    if press_day.pass_number == 0:
        return None
    everyone = {c.id: c for c in press_day.contributors.all()}
    speaker_id = _speaker_id(press_day)
    pieces = _pieces(press_day).select_related("contributor").order_by("shared_at", "id")
    pieces = pieces.prefetch_related("also_said__contributor")

    def piece(p: Note) -> dict:
        shown = {"id": p.id, "speaker": p.contributor.name, "text": p.text}
        also = list(p.also_said.all())
        if surface == "console":
            shown["also_said"] = [{"name": n.contributor.name, "text": n.text} for n in also]
        elif surface == "screen":
            shown["also_said"] = len(also)
        else:
            shown["speaker_id"] = p.contributor_id
        return shown

    return {
        "order": [
            {"id": i, "name": everyone[i].name, "owner": i == press_day.owner_id}
            for i in press_day.turn_order
            if not everyone[i].removed
        ],
        "speaker": None
        if speaker_id is None
        else {"id": speaker_id, "name": everyone[speaker_id].name},
        "pass": press_day.pass_number,
        "turn": press_day.turn_number,
        "chosen": press_day.turn_chosen,
        "piece": press_day.current_piece_id,
        "over": speaker_id is None,
        "pieces": [piece(p) for p in pieces],
    }


# Putting it together (06b)


def _cut_title(text: str) -> str:
    """The text as an item's first title: whole if it fits, else cut at a word boundary with
    "…", within MAX_TITLE characters in all."""
    if len(text) <= MAX_TITLE:
        return text
    cut = text[: MAX_TITLE - 1]
    space = cut.rfind(" ")
    if space > 0:
        cut = cut[:space]
    return cut.rstrip() + "…"


def _build_board(press_day: PressDay) -> None:
    """One item per piece shared on the record, titled with the piece."""
    for piece in _pieces(press_day).order_by("shared_at", "id"):
        piece.item = BoardItem.objects.create(press_day=press_day, title=_cut_title(piece.text))
        piece.save(update_fields=["item"])


def _close_questions(questions: QuerySet[Question]) -> None:
    questions.filter(answered=False, closed=False).update(closed=True)


def _board(press_day: PressDay, surface: str) -> dict | None:
    """The group board as `surface` ("console" or "screen") may see it; None before 06b.
    Items are in the order of their earliest piece, so columns stay put as the board changes."""
    phases = list(PHASES)
    if phases.index(press_day.phase) < phases.index(BOARD_PHASE):
        return None
    pieces = Note.objects.select_related("contributor").order_by("shared_at", "id")
    pieces = pieces.prefetch_related("also_said__contributor")
    if surface == "console":
        pieces = pieces.prefetch_related("questions")
    items = (
        press_day.board_items.annotate(first=Min("pieces__shared_at"))
        .order_by("first", "id")
        .prefetch_related(Prefetch("pieces", queryset=pieces))
    )

    def piece(p: Note) -> dict:
        also = list(p.also_said.all())
        shown = {"id": p.id, "speaker": p.contributor.name, "text": p.text}
        if surface == "console":
            shown["also_said"] = [{"name": n.contributor.name, "text": n.text} for n in also]
            shown["questions"] = [
                {
                    "id": q.id,
                    "text": q.text,
                    "answer": q.answer if q.answered else None,
                    "closed": q.closed,
                }
                for q in p.questions.all()
            ]
        else:
            shown["also_said"] = len(also)
        return shown

    return {
        "version": press_day.board_version,
        "items": [
            {"id": i.id, "title": i.title, "pieces": [piece(p) for p in i.pieces.all()]}
            for i in items
        ],
    }


def _open_question(contributor: Contributor) -> dict | None:
    """The oldest question to this contributor still waiting for an answer."""
    question = (
        Question.objects.filter(piece__contributor=contributor, answered=False, closed=False)
        .select_related("piece")
        .first()
    )
    if question is None:
        return None
    return {"id": question.id, "piece": question.piece.text, "text": question.text}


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
        "over_time": _over_time(press_day),
        "round": _round(press_day, "console"),
        "board": _board(press_day, "console"),
        "owner_replies": [
            {
                "id": r.id,
                "speaker": r.speaker_name or None,
                "at": r.at.isoformat(),
                "acknowledged": r.acknowledged,
            }
            for r in press_day.owner_replies.all()
        ],
        "contributors": [
            {
                "id": c.id,
                "name": c.name,
                "joined_late": c.joined_late,
                "late_acknowledged": c.late_acknowledged,
                "locked": c.locked,
                "owner": c.id == press_day.owner_id,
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
        "id": contributor.id,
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
        "owner": contributor.id == press_day.owner_id,
        "round": _round(press_day, "phone"),
        "question": _open_question(contributor),
        "notes": [
            {
                "id": n.id,
                "text": n.text,
                "shared": n.shared_at is not None,
                "already_said": n.already_said_id,
            }
            for n in contributor.notes.all()
        ],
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
    with transaction.atomic():
        press_day = _locked(press_day)
        if press_day.phase == showing == WRITING_PHASE and press_day.owner_id is None:
            return _error("Mark the owner first.", 409)
        if press_day.phase == showing == SHARING_PHASE and _speaker_id(press_day) is not None:
            return _error("The sharing round isn't over.", 409)
        now = timezone.now()
        changes = {"phase": following, "phase_started_at": now}
        if following == WRITING_PHASE:
            changes["writing_started_at"] = now
        # Conditional, so two requests from the same phase move the press day on only once.
        moved = PressDay.objects.filter(pk=press_day.pk, phase=showing).update(**changes)
        if not moved:
            return _error("the press day has already moved on", 409)
        press_day.refresh_from_db()
        if following == SHARING_PHASE:
            _start_round(press_day)
        if showing == SHARING_PHASE:
            _delete_unshared(press_day)
        if following == BOARD_PHASE:
            _build_board(press_day)
        if showing == BOARD_PHASE:
            _close_questions(Question.objects.filter(piece__contributor__press_day=press_day))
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
    # Conditional, so the owner can't change once an advance has started the sharing round.
    marked = PressDay.objects.filter(pk=press_day.pk, phase__in=OWNER_PHASES).update(
        owner=contributor
    )
    if not marked:
        return _error("The owner is fixed once sharing starts.", 409)
    press_day.refresh_from_db()
    return JsonResponse(_console_state(press_day))


def _turn_number(request: HttpRequest) -> tuple[dict, int] | None:
    data = json_object(request)
    if data is None:
        return None
    turn = _whole_number(data.get("turn"))
    return None if turn is None else (data, turn)


TURN_ERROR = "turn must be the turn number"


@require_http_methods(["POST"])
@_own_press_day
def turn_next(request: HttpRequest, press_day: PressDay) -> JsonResponse:
    parsed = _turn_number(request)
    if parsed is None:
        return _error(TURN_ERROR, 400)
    _, turn = parsed
    with transaction.atomic():
        press_day = _locked(press_day)
        if press_day.phase != SHARING_PHASE or _speaker_id(press_day) is None:
            return _error("Nobody has the turn.", 409)
        if press_day.turn_number != turn:
            return _error("The turn has moved on.", 409)
        # Before the speaker chose, this counts as their pass.
        press_day.turn_number += 1
        _move_on(press_day, press_day.speaker_index + 1)
        press_day.save(update_fields=ROUND_FIELDS)
    return JsonResponse(_console_state(press_day))


@require_http_methods(["POST"])
@_own_press_day
def owner_replied(_request: HttpRequest, press_day: PressDay) -> JsonResponse:
    if press_day.phase != SHARING_PHASE:
        return _error("Owner replies are logged only in the sharing round.", 409)
    speaker_id = _speaker_id(press_day)
    speaker = "" if speaker_id is None else Contributor.objects.get(pk=speaker_id).name
    OwnerReply.objects.create(press_day=press_day, speaker_name=speaker, at=timezone.now())
    return JsonResponse(_console_state(press_day))


@require_http_methods(["POST"])
@_own_press_day
def acknowledge_reply(_request: HttpRequest, press_day: PressDay, reply_id: int) -> JsonResponse:
    reply = press_day.owner_replies.filter(pk=reply_id).first()
    if reply is None:
        return _error("not found", 404)
    reply.acknowledged = True
    reply.save(update_fields=["acknowledged"])
    return JsonResponse(_console_state(press_day))


VERSION_ERROR = "version must be the board's version number"
# Above any version or id the board reaches, and inside what the database can store.
MAX_BOARD_NUMBER = 2**31 - 1


def _board_number(value: object) -> int | None:
    """A version or an id: a whole number the database can take, with room to add one."""
    value = _whole_number(value)
    return value if value is not None and 0 <= value < MAX_BOARD_NUMBER else None


def _version(data: dict | None) -> int | None:
    return _board_number(data.get("version")) if data else None


def _take_version(press_day: PressDay, version: int) -> JsonResponse | None:
    """Inside a transaction: moves the board on from `version` in one conditional update, so of
    two writes made from the same board only one goes through. Refuses if the board has moved
    on or isn't open to changes."""
    taken = PressDay.objects.filter(
        pk=press_day.pk, phase=BOARD_PHASE, board_version=version
    ).update(board_version=version + 1)
    if taken:
        return None
    if PressDay.objects.filter(pk=press_day.pk, phase=BOARD_PHASE).exists():
        return _error("The board has changed since you loaded it.", 409)
    return _error("The board can change only while putting it together.", 409)


def _board_reply(press_day: PressDay) -> JsonResponse:
    press_day.refresh_from_db()
    return JsonResponse(_console_state(press_day))


@require_http_methods(["POST"])
@_own_press_day
def merge(request: HttpRequest, press_day: PressDay) -> JsonResponse:
    data = json_object(request)
    version = _version(data)
    if version is None:
        return _error(VERSION_ERROR, 400)
    ids = data.get("items")
    if (
        not isinstance(ids, list)
        or any(_board_number(i) is None for i in ids)
        or len(ids) < 2
        or len(set(ids)) != len(ids)
    ):
        return _error("items must be two or more different items' ids", 400)
    if press_day.board_items.filter(pk__in=ids).count() != len(ids):
        return _error("not found", 404)
    into, *rest = ids
    with transaction.atomic():
        refused = _take_version(press_day, version)
        if refused is not None:
            return refused
        Note.objects.filter(item__in=rest).update(item=into)
        BoardItem.objects.filter(pk__in=rest).delete()
    return _board_reply(press_day)


@require_http_methods(["PATCH"])
@_own_press_day
def board_item(request: HttpRequest, press_day: PressDay, item_id: int) -> JsonResponse:
    data = json_object(request)
    version = _version(data)
    if version is None:
        return _error(VERSION_ERROR, 400)
    title = _text(data.get("title"), MAX_TITLE)
    if title is None:
        return _error("title must be 1-120 characters", 400)
    if not press_day.board_items.filter(pk=item_id).exists():
        return _error("not found", 404)
    with transaction.atomic():
        refused = _take_version(press_day, version)
        if refused is not None:
            return refused
        BoardItem.objects.filter(pk=item_id).update(title=title)
    return _board_reply(press_day)


@require_http_methods(["POST"])
@_own_press_day
def split(request: HttpRequest, press_day: PressDay) -> JsonResponse:
    data = json_object(request)
    version = _version(data)
    if version is None:
        return _error(VERSION_ERROR, 400)
    piece_id = _board_number(data.get("piece"))
    if piece_id is None:
        return _error("piece must be a shared piece's id", 400)
    piece = _pieces(press_day).filter(pk=piece_id).first()
    if piece is None:
        return _error("not found", 404)
    with transaction.atomic():
        refused = _take_version(press_day, version)
        if refused is not None:
            return refused
        piece.refresh_from_db()
        if piece.item.pieces.count() == 1:
            transaction.set_rollback(True)
            return _error("That piece is already on its own.", 409)
        piece.item = BoardItem.objects.create(press_day=press_day, title=_cut_title(piece.text))
        piece.save(update_fields=["item"])
    return _board_reply(press_day)


@require_http_methods(["POST"])
@_own_press_day
def ask(request: HttpRequest, press_day: PressDay) -> JsonResponse:
    data = json_object(request)
    piece_id = _board_number(data.get("piece")) if data else None
    if piece_id is None:
        return _error("piece must be a shared piece's id", 400)
    text = _text(data.get("question"), MAX_QUESTION)
    if text is None:
        return _error("question must be 1-200 characters", 400)
    piece = _pieces(press_day).filter(pk=piece_id).first()
    if piece is None:
        return _error("not found", 404)
    with transaction.atomic():
        # Locked, so the question can't slip in after an advance or a removal has closed the rest.
        press_day = _locked(press_day)
        if press_day.phase != BOARD_PHASE:
            return _error("Questions are asked only while putting it together.", 409)
        if Contributor.objects.get(pk=piece.contributor_id).removed:
            return _error("That piece's author has been removed.", 409)
        Question.objects.create(piece=piece, text=text)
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
        press_day.refresh_from_db()
        return JsonResponse({**_console_state(press_day), **(outcome or {})})

    return view


def _remove(contributor: Contributor) -> None:
    with transaction.atomic():
        press_day = _locked(contributor.press_day)
        contributor.removed = True
        contributor.save(update_fields=["removed"])
        _close_questions(Question.objects.filter(piece__contributor=contributor))
        if press_day.owner_id == contributor.id:
            press_day.owner = None
            press_day.save(update_fields=["owner"])
        if _speaker_id(press_day) == contributor.id:
            press_day.turn_number += 1  # their turn is skipped
            _move_on(press_day, press_day.speaker_index + 1)
            press_day.save(update_fields=ROUND_FIELDS)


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
    value = _whole_number(value)
    return value if value is not None and 1 <= value <= 5 else None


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
@_phone_write
def turn(request: HttpRequest, contributor: Contributor) -> JsonResponse:
    parsed = _turn_number(request)
    if parsed is None:
        return _error(TURN_ERROR, 400)
    data, turn_number = parsed
    note_id, passing = data.get("note"), data.get("pass")
    if (note_id is None) == (passing is None):
        return _error("send either a note to share or pass", 400)
    if note_id is not None and _whole_number(note_id) is None:
        return _error("note must be a note's id", 400)
    if passing is not None and passing is not True:
        return _error("pass must be true", 400)
    shared = None
    if note_id is not None:
        shared = contributor.notes.filter(pk=note_id).first()
        if shared is None:
            return _error("not found", 404)
    with transaction.atomic():
        press_day = _locked(contributor.press_day)
        if press_day.turn_number != turn_number:
            return _error("The turn has moved on.", 409)
        if _speaker_id(press_day) != contributor.id or press_day.turn_chosen:
            return _error("It isn't your turn.", 409)
        if shared is not None:
            if not _available(contributor.notes.filter(pk=shared.pk)).exists():
                return _error("That note is already on the record.", 409)
            shared.shared_at = timezone.now()
            shared.save(update_fields=["shared_at"])
            press_day.current_piece = shared
            press_day.pass_shared = True
        press_day.turn_chosen = True
        press_day.turn_number += 1
        press_day.save(update_fields=ROUND_FIELDS)
    contributor.press_day = press_day
    return JsonResponse(_phone_state(contributor))


@require_http_methods(["POST", "DELETE"])
@_phone_write
def already_said(request: HttpRequest, contributor: Contributor, note_id: int) -> JsonResponse:
    marking = request.method == "POST"
    piece_id = None
    if marking:
        data = json_object(request)
        piece_id = _whole_number(data.get("piece") if data else None)
        if piece_id is None:
            return _error("piece must be a shared piece's id", 400)
    found = contributor.notes.filter(pk=note_id).first()
    if found is None:
        return _error("not found", 404)
    piece = None
    if marking:
        piece = _pieces(contributor.press_day).filter(pk=piece_id).first()
        if piece is None:
            return _error("not found", 404)
    with transaction.atomic():
        press_day = _locked(contributor.press_day)
        if press_day.phase != SHARING_PHASE:
            return _error("Already said is only for the sharing round.", 409)
        if _speaker_id(press_day) == contributor.id:
            return _error("It's your turn: share a note or pass.", 409)
        found.refresh_from_db()
        if piece is not None:
            if piece.contributor_id == contributor.id:
                return _error("That piece is your own.", 409)
            if found.shared_at is not None or found.already_said_id is not None:
                return _error("That note is already on the record.", 409)
        elif found.already_said_id is None:
            return _error("That note isn't marked already said.", 409)
        found.already_said = piece
        found.save(update_fields=["already_said"])
    contributor.press_day = press_day
    return JsonResponse(_phone_state(contributor))


@require_http_methods(["POST"])
@_phone_write
def answer(request: HttpRequest, contributor: Contributor, question_id: int) -> JsonResponse:
    data = json_object(request)
    text = _text(data.get("text"), MAX_ANSWER) if data else None
    if text is None:
        return _error("an answer must be 1-280 characters", 400)
    question = Question.objects.filter(pk=question_id, piece__contributor=contributor).first()
    if question is None:
        return _error("not found", 404)
    # Conditional, so a question takes one answer, and none once the board is fixed.
    sent = Question.objects.filter(pk=question.pk, answered=False, closed=False).update(
        answered=True, answer=text
    )
    if not sent:
        question.refresh_from_db()
        if question.answered:
            return _error("You've already answered that question.", 409)
        return _error("The board is fixed. Your answer wasn't sent.", 409)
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
            "round": _round(press_day, "screen"),
            "board": _board(press_day, "screen"),
        }
    )


@require_http_methods(["GET"])
def app_page(_request: HttpRequest, **_route) -> FileResponse:
    """The single-page app's HTML, for pages a browser may load or reload directly."""
    root = getattr(settings, "WHITENOISE_ROOT", None)
    if not root:
        raise Http404("the frontend is served by Vite in development")
    return FileResponse(open(Path(root) / "index.html", "rb"), content_type="text/html")
