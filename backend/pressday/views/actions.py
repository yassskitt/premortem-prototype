from django.db import IntegrityError, transaction
from django.db.models import Max, Q
from django.http import HttpRequest, JsonResponse
from django.utils import timezone
from django.views.decorators.http import require_http_methods

from config.http import json_object

from ..models import (
    FIRST_PHASE,
    Ballot,
    BoardItem,
    Contributor,
    Note,
    OwnerReply,
    PressDay,
    Question,
    RevoteVote,
    Seat,
    Session,
    Vote,
)
from .access import _own_press_day, _phone_write
from .common import (
    BOARD_PHASE,
    CALLS,
    CLOSING_PHASE,
    CORRECTION_PHASE,
    MAX_ANSWER,
    MAX_CONTRIBUTOR_NAME,
    MAX_FIX,
    MAX_NOTE,
    MAX_ON_ONE,
    MAX_QUESTION,
    MAX_SIGN,
    MAX_TITLE,
    SHARING_PHASE,
    VOTING_PHASE,
    _active,
    _error,
    _locked,
    _printed_error,
    _text,
    _whole_number,
)
from .phases.board import _cut_title, _take_version
from .phases.correction import _watch_items
from .phases.round import ROUND_FIELDS, _available, _move_on, _pieces, _speaker_id, _writing_closed
from .phases.vote import (
    _owing,
    _places,
    _revote_open,
    _revote_owing,
    _settled,
    _tie,
    _votes_due,
)
from .projections import _console_state, _phone_state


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
        session = press_day.session
        if session.phase != SHARING_PHASE or _speaker_id(session) is None:
            return _error("Nobody has the turn.", 409)
        if session.turn_number != turn:
            return _error("The turn has moved on.", 409)
        if not session.turn_chosen:
            session.passes_in_a_row += 1  # the speaker's pass, made for them
        session.turn_number += 1
        _move_on(session, session.speaker_index + 1)
        session.save(update_fields=ROUND_FIELDS)
    return JsonResponse(_console_state(press_day))


@require_http_methods(["POST"])
@_own_press_day
def round_close(_request: HttpRequest, press_day: PressDay) -> JsonResponse:
    with transaction.atomic():
        # Locked, so a Next can't end the round between the check and the close.
        press_day = _locked(press_day)
        session = press_day.session
        if session.phase != SHARING_PHASE:
            return _error("The round can be closed only while it's on the record.", 409)
        if _speaker_id(session) is None:
            return _error("The round is already over.", 409)
        if session.last_pass:
            return _error("The round already closes after this pass.", 409)
        session.last_pass = True
        session.save(update_fields=["last_pass"])
    return JsonResponse(_console_state(press_day))


@require_http_methods(["POST"])
@_own_press_day
def owner_replied(_request: HttpRequest, press_day: PressDay) -> JsonResponse:
    session = press_day.session
    if session.phase != SHARING_PHASE:
        return _error("Owner replies are logged only in the sharing round.", 409)
    speaker_id = _speaker_id(session)
    speaker = "" if speaker_id is None else Contributor.objects.get(pk=speaker_id).name
    OwnerReply.objects.create(session=session, speaker_name=speaker, at=timezone.now())
    return JsonResponse(_console_state(press_day))


@require_http_methods(["POST"])
@_own_press_day
def acknowledge_reply(_request: HttpRequest, press_day: PressDay, reply_id: int) -> JsonResponse:
    with transaction.atomic():
        # Locked, so the reply can't be deleted by a print while this writes it.
        press_day = _locked(press_day)
        acknowledged = press_day.session.owner_replies.filter(pk=reply_id).update(acknowledged=True)
    if not acknowledged:
        return _error("not found", 404)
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


def _board_reply(press_day: PressDay) -> JsonResponse:
    press_day.refresh_from_db()
    return JsonResponse(_console_state(press_day))


PIECES_ERROR = "pieces must be two or more different shared pieces' ids"


@require_http_methods(["POST"])
@_own_press_day
def group(request: HttpRequest, press_day: PressDay) -> JsonResponse:
    data = json_object(request)
    version = _version(data)
    if version is None:
        return _error(VERSION_ERROR, 400)
    ids = data.get("pieces")
    if (
        not isinstance(ids, list)
        or any(_board_number(i) is None for i in ids)
        or len(ids) < 2
        or len(set(ids)) != len(ids)
    ):
        return _error(PIECES_ERROR, 400)
    title = _text(data.get("title"), MAX_TITLE)
    if title is None:
        return _error("title must be 1-120 characters", 400)
    if _pieces(press_day).filter(pk__in=ids).count() != len(ids):
        return _error("not found", 404)
    with transaction.atomic():
        refused = _take_version(press_day, version)
        if refused is not None:
            return refused
        session = press_day.session
        item = BoardItem.objects.create(session=session, title=title)
        Note.objects.filter(pk__in=ids).update(item=item)
        session.board_items.filter(pieces__isnull=True).delete()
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
    if not press_day.session.board_items.filter(pk=item_id).exists():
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
        piece.item = BoardItem.objects.create(
            session=press_day.session, title=_cut_title(piece.text)
        )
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
        if press_day.session.phase != BOARD_PHASE:
            return _error("Questions are asked only while putting it together.", 409)
        if Contributor.objects.get(seat=piece.seat_id).removed:
            return _error("That piece's author has been removed.", 409)
        Question.objects.create(piece=piece, text=text)
    return JsonResponse(_console_state(press_day))


@require_http_methods(["POST"])
@_own_press_day
def reveal(_request: HttpRequest, press_day: PressDay) -> JsonResponse:
    with transaction.atomic():
        # Locked, so no ballot lands between the count and the reveal.
        press_day = _locked(press_day)
        session = press_day.session
        if session.phase != VOTING_PHASE:
            return _error("Votes are revealed only while choosing the lead.", 409)
        if session.revealed:
            return _error("The votes are already revealed.", 409)
        if _owing(press_day).exists():
            return _error("Not everyone has voted.", 409)
        session.revealed = True
        session.top_items = _settled(_places(press_day))
        session.save(update_fields=["revealed", "top_items"])
    return JsonResponse(_console_state(press_day))


TOP_ERROR = "top must be the top items' ids, one for each place, the lead first"


@require_http_methods(["POST"])
@_own_press_day
def tie_break(request: HttpRequest, press_day: PressDay) -> JsonResponse:
    data = json_object(request)
    top = data.get("top") if data else None
    if not isinstance(top, list) or any(_board_number(i) is None for i in top):
        return _error(TOP_ERROR, 400)
    session = press_day.session
    if session.phase != VOTING_PHASE:
        return _error("Ties are broken only while choosing the lead.", 409)
    if not session.revealed:
        return _error("Reveal the votes first.", 409)
    if session.top_items is not None:
        return _error("There is no tie to break.", 409)
    if _revote_open(session):
        return _error(REVOTE_RUNNING, 409)
    places = _places(press_day)
    if (
        len(top) != len(places)
        or len(set(top)) != len(top)
        or any(item not in place for item, place in zip(top, places, strict=False))
    ):
        return _error(TOP_ERROR, 400)
    return _settle(press_day, top)


def _settle(press_day: PressDay, top: list[int]) -> JsonResponse:
    # Conditional, so of two settlements at once only the first is kept, and none lands once a
    # revote has been called.
    settled = (
        Session.objects.filter(press_day=press_day, phase=VOTING_PHASE, top_items__isnull=True)
        .filter(Q(revote_items__isnull=True) | Q(revote_shown=True))
        .update(top_items=top)
    )
    if not settled:
        return _error("There is no tie to break.", 409)
    press_day.refresh_from_db()
    return JsonResponse(_console_state(press_day))


REVOTE_RUNNING = "Wait for the revote."


@require_http_methods(["POST"])
@_own_press_day
def carry(_request: HttpRequest, press_day: PressDay) -> JsonResponse:
    session = press_day.session
    if session.phase != VOTING_PHASE:
        return _error("Ties are broken only while choosing the lead.", 409)
    if _revote_open(session):
        return _error(REVOTE_RUNNING, 409)
    tie = _tie(press_day)
    if tie is None:
        return _error("There is no tie to break.", 409)
    if not tie["carry"]:
        return _error("Only a pair tied at third place can be carried.", 409)
    above = [place[0] for place in _places(press_day) if len(place) == 1]
    return _settle(press_day, above + tie["items"])


@require_http_methods(["POST"])
@_own_press_day
def revote(_request: HttpRequest, press_day: PressDay) -> JsonResponse:
    with transaction.atomic():
        # Locked, so the tie it opens on is still the tie when it opens.
        press_day = _locked(press_day)
        session = press_day.session
        if session.phase != VOTING_PHASE:
            return _error("Ties are broken only while choosing the lead.", 409)
        tie = _tie(press_day)
        if tie is None:
            return _error("There is no tie to break.", 409)
        if session.revote_items is not None:
            return _error("The revote has already been called.", 409)
        if not tie["revote"]:
            return _error("A revote is only between two tied items.", 409)
        session.revote_items = tie["items"]
        session.save(update_fields=["revote_items"])
    return JsonResponse(_console_state(press_day))


@require_http_methods(["POST"])
@_own_press_day
def revote_show(_request: HttpRequest, press_day: PressDay) -> JsonResponse:
    with transaction.atomic():
        # Locked, so no revote lands between the count and the showing.
        press_day = _locked(press_day)
        session = press_day.session
        if session.phase != VOTING_PHASE or not _revote_open(session):
            return _error("There is no revote to show.", 409)
        if _revote_owing(press_day).exists():
            return _error("Not everyone has revoted.", 409)
        session.revote_shown = True
        session.top_items = _settled(_places(press_day))
        session.save(update_fields=["revote_shown", "top_items"])
    return JsonResponse(_console_state(press_day))


CORRECTION_FIELDS = ("fix", "accepted", "sign", "owner_id", "owner_name")


CORRECTION_ERROR = (
    "send exactly one of fix (1-280 characters), accepted (true or false), sign (1-280 "
    "characters), owner_id (an active contributor's id) or owner_name (1-40 characters)"
)


WATCH_ERROR = "A watch-list item takes only a sign to watch."


@require_http_methods(["PATCH"])
@_own_press_day
def correction_item(request: HttpRequest, press_day: PressDay, item_id: int) -> JsonResponse:
    data = json_object(request)
    if data is None or len(data) != 1 or next(iter(data)) not in CORRECTION_FIELDS:
        return _error(CORRECTION_ERROR, 400)
    [(field, value)] = data.items()
    changes: dict
    if field == "owner_id":
        owner_id = _board_number(value)
        owner = None if owner_id is None else _active(press_day).filter(pk=owner_id).first()
        if owner is None:
            return _error(CORRECTION_ERROR, 400)
        changes = {"fix_owner": owner, "fix_owner_name": owner.name}
    elif field == "owner_name":
        name = _text(value, MAX_CONTRIBUTOR_NAME)
        if name is None:
            return _error(CORRECTION_ERROR, 400)
        changes = {"fix_owner": None, "fix_owner_name": name}
    elif field == "accepted":
        if not isinstance(value, bool):
            return _error(CORRECTION_ERROR, 400)
        changes = {"accepted": value}
    else:
        text = _text(value, MAX_FIX if field == "fix" else MAX_SIGN)
        if text is None:
            return _error(CORRECTION_ERROR, 400)
        changes = {field: text}
    if any(item_id == item.id for _rank, item, _votes in _watch_items(press_day)):
        if field != "sign":
            return _error(WATCH_ERROR, 400)
    elif item_id not in (press_day.session.top_items or []):
        return _error("not found", 404)
    with transaction.atomic():
        # Locked, so a save can't land after the advance that locked the correction.
        press_day = _locked(press_day)
        if press_day.session.phase != CORRECTION_PHASE:
            return _error("The correction can change only during the correction.", 409)
        BoardItem.objects.filter(pk=item_id).update(**changes)
    return JsonResponse(_console_state(press_day))


@require_http_methods(["PUT"])
@_own_press_day
def working(request: HttpRequest, press_day: PressDay) -> JsonResponse:
    data = json_object(request)
    item_id = _board_number(data.get("item")) if data else None
    if item_id is None:
        return _error("item must be a top item's id", 400)
    if item_id not in (press_day.session.top_items or []):
        return _error("not found", 404)
    # Conditional, so it can't change once the correction is locked.
    picked = Session.objects.filter(press_day=press_day, phase=CORRECTION_PHASE).update(
        working_item=item_id
    )
    if not picked:
        return _error("The working item can change only during the correction.", 409)
    press_day.refresh_from_db()
    return JsonResponse(_console_state(press_day))


def _has_printed(contributor: Contributor) -> bool:
    return PressDay.objects.filter(pk=contributor.press_day_id, printed_at__isnull=False).exists()


def _in_range(value: object, low: int, high: int) -> int | None:
    value = _whole_number(value)
    return value if value is not None and low <= value <= high else None


def _confidence(value: object) -> int | None:
    """A confidence, in whole percent."""
    return _in_range(value, 0, 100)


@require_http_methods(["POST"])
@_phone_write
def confidence(request: HttpRequest, contributor: Contributor) -> JsonResponse:
    data = json_object(request)
    value = _confidence(data.get("confidence") if data else None)
    if value is None:
        return _error("confidence must be a whole number from 0 to 100", 400)
    if contributor.press_day.session.phase != FIRST_PHASE:
        return _error("Confidence is asked only before the press day starts.", 409)
    # Conditional, so of two answers at once only the first is kept.
    sealed = Seat.objects.filter(
        contributor=contributor, confidence__isnull=True, session__phase=FIRST_PHASE
    ).update(confidence=value)
    if not sealed:
        return _error("Your confidence is already sealed.", 409)
    contributor.refresh_from_db()
    return JsonResponse(_phone_state(contributor), status=201)


def _note_text(request: HttpRequest) -> str | None:
    data = json_object(request)
    return _text(data.get("text"), MAX_NOTE) if data else None


NOTE_LENGTH_ERROR = "a note must be 1-280 characters"


@require_http_methods(["POST"])
@_phone_write
def notes(request: HttpRequest, contributor: Contributor) -> JsonResponse:
    text = _note_text(request)
    if text is None:
        return _error(NOTE_LENGTH_ERROR, 400)
    with transaction.atomic():
        # Locked, so the writing check and the new note see one state of the session.
        contributor.press_day = _locked(contributor.press_day)
        refused = _writing_closed(contributor)
        if refused is not None:
            return refused
        last = contributor.seat.notes.aggregate(last=Max("position"))["last"] or 0
        Note.objects.create(seat=contributor.seat, text=text, position=last + 1)
    return JsonResponse(_phone_state(contributor), status=201)


@require_http_methods(["PATCH", "DELETE"])
@_phone_write
def note(request: HttpRequest, contributor: Contributor, note_id: int) -> JsonResponse:
    found = contributor.seat.notes.filter(pk=note_id).first()
    if found is None:
        return _error("not found", 404)
    text = None
    if request.method == "PATCH":
        text = _note_text(request)
        if text is None:
            return _error(NOTE_LENGTH_ERROR, 400)
    with transaction.atomic():
        # Locked, so the writing check and the change see one state of the session.
        contributor.press_day = _locked(contributor.press_day)
        refused = _writing_closed(contributor)
        if refused is not None:
            return refused
        if text is None:
            found.delete()
        else:
            found.text = text
            found.save(update_fields=["text"])
    return JsonResponse(_phone_state(contributor))


POSITION_ERROR = "position must be a whole number from 1 to the number of your notes"


@require_http_methods(["POST"])
@_phone_write
def note_position(request: HttpRequest, contributor: Contributor, note_id: int) -> JsonResponse:
    data = json_object(request)
    position = _whole_number(data.get("position")) if data is not None else None
    if position is None:
        return _error(POSITION_ERROR, 400)
    with transaction.atomic():
        # Locked, so the move and the writing check see one state of the session.
        contributor.press_day = _locked(contributor.press_day)
        mine = list(contributor.seat.notes.order_by("position", "id"))
        moved = next((n for n in mine if n.pk == note_id), None)
        if moved is None:
            return _error("not found", 404)
        if not 1 <= position <= len(mine):
            return _error(POSITION_ERROR, 400)
        refused = _writing_closed(contributor)
        if refused is not None:
            return refused
        mine.remove(moved)
        mine.insert(position - 1, moved)
        for place, n in enumerate(mine, start=1):
            n.position = place
        Note.objects.bulk_update(mine, ["position"])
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
        shared = contributor.seat.notes.filter(pk=note_id).first()
        if shared is None:
            return _error("not found", 404)
    with transaction.atomic():
        press_day = _locked(contributor.press_day)
        session = press_day.session
        if session.turn_number != turn_number:
            return _error("The turn has moved on.", 409)
        if _speaker_id(session) != contributor.id or session.turn_chosen:
            return _error("It isn't your turn.", 409)
        if shared is not None:
            if not _available(contributor.seat.notes.filter(pk=shared.pk)).exists():
                return _error("That note is already on the record.", 409)
            shared.shared_at = timezone.now()
            shared.save(update_fields=["shared_at"])
            session.current_piece = shared
            session.passes_in_a_row = 0
        else:
            session.passes_in_a_row += 1
        session.turn_chosen = True
        session.turn_number += 1
        session.save(update_fields=ROUND_FIELDS)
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
    found = contributor.seat.notes.filter(pk=note_id).first()
    if found is None:
        return _error("not found", 404)
    piece = None
    if marking:
        piece = _pieces(contributor.press_day).filter(pk=piece_id).first()
        if piece is None:
            return _error("not found", 404)
    with transaction.atomic():
        press_day = _locked(contributor.press_day)
        if press_day.session.phase != SHARING_PHASE:
            return _error("Already said is only for the sharing round.", 409)
        if _speaker_id(press_day.session) == contributor.id:
            return _error("It's your turn: share a note or pass.", 409)
        found.refresh_from_db()
        if piece is not None:
            if piece.seat.contributor_id == contributor.id:
                return _error("That piece is your own.", 409)
            if found.shared_at is not None or found.already_said_id is not None:
                return _error("That note is already on the record.", 409)
        elif found.already_said_id is None:
            return _error("That note isn't marked already said.", 409)
        found.already_said = piece
        found.save(update_fields=["already_said"])
    contributor.press_day = press_day
    return JsonResponse(_phone_state(contributor))


ANSWER_ERROR = 'send either text (1-280 characters) or "aloud": true'


def _answer(data: dict) -> dict | None:
    """The fields an answer sets: its text, or that it was given out loud; never both."""
    if "aloud" in data:
        return {"aloud": True} if data["aloud"] is True and "text" not in data else None
    text = _text(data.get("text"), MAX_ANSWER)
    return None if text is None else {"answer": text}


@require_http_methods(["POST"])
@_phone_write
def answer(request: HttpRequest, contributor: Contributor, question_id: int) -> JsonResponse:
    data = json_object(request)
    answer = _answer(data) if data else None
    if answer is None:
        # The phone sends text alone, so its contributor reads the text case's error.
        aloud_sent = data is not None and "aloud" in data
        return _error(ANSWER_ERROR if aloud_sent else "an answer must be 1-280 characters", 400)
    question = Question.objects.filter(pk=question_id, piece__seat__contributor=contributor).first()
    if question is None:
        return _error("not found", 404)
    # Conditional, so a question takes one answer, and none once the board is fixed.
    sent = Question.objects.filter(pk=question.pk, answered=False, closed=False).update(
        answered=True, **answer
    )
    if not sent:
        if _has_printed(contributor):
            return _printed_error()
        question.refresh_from_db()
        if question.answered:
            return _error("You've already answered that question.", 409)
        return _error("The board is fixed. Your answer wasn't sent.", 409)
    return JsonResponse(_phone_state(contributor))


CLOSING_ERROR = (
    "send said_everything (a whole number from 1 to 5), with confidence (a whole number from"
    " 0 to 100) only when the closing confidence is asked"
)


@require_http_methods(["POST"])
@_phone_write
def closing(request: HttpRequest, contributor: Contributor) -> JsonResponse:
    seat = contributor.seat
    # Before the body is read, so a repeated seal is told it is sealed, not that it is malformed.
    if seat.said_everything is not None:
        return _error("Your answers are already sealed.", 409)
    data = json_object(request)
    ask_confidence = seat.confidence is not None and seat.closing_confidence is None
    expected = {"said_everything", "confidence"} if ask_confidence else {"said_everything"}
    if data is None or set(data) != expected:
        return _error(CLOSING_ERROR, 400)
    answers = {"said_everything": _in_range(data["said_everything"], 1, 5)}
    if ask_confidence:
        answers["closing_confidence"] = _confidence(data["confidence"])
    if None in answers.values():
        return _error(CLOSING_ERROR, 400)
    # Conditional, so both answers are sealed together and once, and none lands after printing.
    sealed = Seat.objects.filter(
        pk=seat.pk,
        **{f"{field}__isnull": True for field in answers},
        session__phase=CLOSING_PHASE,
        session__press_day__printed_at__isnull=True,
    ).update(**answers)
    # A print deletes the seat, so one that lost the race is told so before the seat is read.
    if not sealed and _has_printed(contributor):
        return _printed_error()
    seat.refresh_from_db()
    if not sealed:
        if seat.said_everything is not None:
            return _error("Your answers are already sealed.", 409)
        return _error("Answers are taken only before the corrected edition prints.", 409)
    return JsonResponse(_phone_state(contributor), status=201)


@require_http_methods(["POST"])
@_phone_write
def owners_call(request: HttpRequest, contributor: Contributor) -> JsonResponse:
    data = json_object(request)
    call = data.get("call") if data else None
    if call not in CALLS:
        return _error("call must be one of " + ", ".join(CALLS), 400)
    press_day = contributor.press_day
    if press_day.owner_id != contributor.id:
        return _error("Only the owner makes the call.", 403)
    # Conditional, so the call is made only by the owner, before printing: first made (201),
    # then changed (200) until print.
    open_to_call = PressDay.objects.filter(
        pk=press_day.pk, owner=contributor, session__phase=CLOSING_PHASE, printed_at__isnull=True
    )
    if open_to_call.filter(owners_call="").update(owners_call=call):
        status = 201
    elif open_to_call.exclude(owners_call="").update(owners_call=call):
        status = 200
    else:
        return _error("The call is made only before the corrected edition prints.", 409)
    contributor.refresh_from_db()
    return JsonResponse(_phone_state(contributor), status=status)


VOTES_ERROR = (
    "votes must give each item you vote for 1 or 2 votes, by the item's id, "
    "adding up to the votes due"
)


def _ballot(data: dict | None, items: set[str], due: int) -> dict[int, int] | None:
    """The votes by item id, if `data` holds a valid ballot for a board of `items`."""
    votes = data.get("votes") if data else None
    if not isinstance(votes, dict):
        return None
    if any(key not in items for key in votes):
        return None
    counts = list(votes.values())
    if any(_whole_number(n) is None or not 1 <= n <= MAX_ON_ONE for n in counts):
        return None
    if sum(counts) != due:
        return None
    return {int(key): n for key, n in votes.items()}


@require_http_methods(["POST"])
@_phone_write
def votes(request: HttpRequest, contributor: Contributor) -> JsonResponse:
    press_day = contributor.press_day
    session = press_day.session
    if session.phase != VOTING_PHASE:
        return _error("Voting is open only while choosing the lead.", 409)
    items = {str(i) for i in session.board_items.values_list("id", flat=True)}
    if not items:
        return _error("There's nothing to vote on.", 409)
    if session.revealed:
        return _error("The votes have been revealed.", 409)
    if Ballot.objects.filter(seat__contributor=contributor).exists():
        return _error("Your votes are already in.", 409)
    ballot = _ballot(json_object(request), items, _votes_due(len(items)))
    if ballot is None:
        return _error(VOTES_ERROR, 400)
    with transaction.atomic():
        # Locked, so the ballot can't land after a reveal or an advance has counted the rest.
        press_day = _locked(press_day)
        if press_day.session.phase != VOTING_PHASE or press_day.session.revealed:
            return _error("Voting has closed.", 409)
        try:
            with transaction.atomic():
                cast = Ballot.objects.create(seat=contributor.seat)
        except IntegrityError:
            return _error("Your votes are already in.", 409)
        Vote.objects.bulk_create(
            Vote(ballot=cast, item_id=item, count=n) for item, n in ballot.items()
        )
    contributor.press_day = press_day
    return JsonResponse(_phone_state(contributor), status=201)


NO_REVOTE = "No revote is open."


@require_http_methods(["POST"])
@_phone_write
def revote_cast(request: HttpRequest, contributor: Contributor) -> JsonResponse:
    session = contributor.press_day.session
    if session.phase != VOTING_PHASE or not _revote_open(session):
        return _error(NO_REVOTE, 409)
    data = json_object(request)
    item = _board_number(data.get("item")) if data else None
    if item not in session.revote_items:
        return _error("item must be one of the two tied items' ids", 400)
    if RevoteVote.objects.filter(seat__contributor=contributor).exists():
        return _error("Your revote is already in.", 409)
    with transaction.atomic():
        # Locked, so the revote can't land after the facilitator has shown it.
        press_day = _locked(contributor.press_day)
        if press_day.session.phase != VOTING_PHASE or not _revote_open(press_day.session):
            return _error(NO_REVOTE, 409)
        try:
            with transaction.atomic():
                RevoteVote.objects.create(seat=contributor.seat, item_id=item)
        except IntegrityError:
            return _error("Your revote is already in.", 409)
    contributor.press_day = press_day
    return JsonResponse(_phone_state(contributor), status=201)
