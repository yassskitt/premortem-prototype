from django.conf import settings
from django.db.models import Count, Prefetch

from config.tunnel import public_url

from ..models import (
    FIRST_PHASE,
    PHASES,
    Ballot,
    BoardItem,
    Contributor,
    Note,
    PressDay,
    Question,
    Seat,
)
from .common import (
    BOARD_PHASE,
    CLOSING_PHASE,
    CORRECTION_PHASE,
    VOTING_PHASE,
    WRITING_PHASE,
    _active,
    _over_time,
    _phase,
    _reached,
    _seconds_left,
)
from .phases.board import _board_items
from .phases.correction import _missing, _top_items, _working_item
from .phases.round import _pieces, _speaker_id
from .phases.vote import _ballots, _owing, _standing, _votes_due


def _round(press_day: PressDay, surface: str) -> dict | None:
    """The sharing round as `surface` ("console", "screen" or "phone") may see it; None before
    05. Shared pieces and notes marked already said are on the record, by name."""
    session = press_day.session
    if session.pass_number == 0:
        return None
    everyone = {c.id: c for c in press_day.contributors.all()}
    speaker_id = _speaker_id(session)
    pieces = _pieces(press_day).select_related("seat__contributor").order_by("shared_at", "id")
    pieces = pieces.prefetch_related("also_said__seat__contributor")

    def piece(p: Note) -> dict:
        shown = {"id": p.id, "speaker": p.seat.contributor.name, "text": p.text}
        also = list(p.also_said.all())
        if surface == "console":
            shown["also_said"] = [{"name": n.seat.contributor.name, "text": n.text} for n in also]
        elif surface == "screen":
            shown["also_said"] = len(also)
        else:
            shown["speaker_id"] = p.seat.contributor_id
        return shown

    return {
        "order": [
            {"id": i, "name": everyone[i].name, "owner": i == press_day.owner_id}
            for i in session.turn_order
            if not everyone[i].removed
        ],
        "speaker": None
        if speaker_id is None
        else {"id": speaker_id, "name": everyone[speaker_id].name},
        "pass": session.pass_number,
        "turn": session.turn_number,
        "chosen": session.turn_chosen,
        "piece": session.current_piece_id,
        "over": speaker_id is None,
        "pieces": [piece(p) for p in pieces],
    }


def _board(press_day: PressDay, surface: str) -> dict | None:
    """The group board as `surface` ("console" or "screen") may see it; None before 06b."""
    if not _reached(press_day, BOARD_PHASE):
        return None
    pieces = Note.objects.select_related("seat__contributor").order_by("shared_at", "id")
    pieces = pieces.prefetch_related("also_said__seat__contributor")
    if surface == "console":
        pieces = pieces.prefetch_related("questions")
    items = _board_items(press_day).prefetch_related(Prefetch("pieces", queryset=pieces))

    def piece(p: Note) -> dict:
        also = list(p.also_said.all())
        shown = {"id": p.id, "speaker": p.seat.contributor.name, "text": p.text}
        if surface == "console":
            shown["also_said"] = [{"name": n.seat.contributor.name, "text": n.text} for n in also]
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
        "version": press_day.session.board_version,
        "items": [
            {"id": i.id, "title": i.title, "pieces": [piece(p) for p in i.pieces.all()]}
            for i in items
        ],
    }


def _vote(press_day: PressDay, surface: str, contributor: Contributor | None = None) -> dict | None:
    """Choosing the lead as `surface` ("console", "screen" or "phone") may see it; None before
    07. Until the reveal no surface gets a total: only how many have voted, and on a phone its
    own votes."""
    if not _reached(press_day, VOTING_PHASE):
        return None
    session = press_day.session
    ballots = _ballots(press_day)
    cast = len(ballots)
    items = list(_board_items(press_day))
    shown: dict = {
        "due": _votes_due(len(items)),
        "in": cast,
        "of": cast + _owing(press_day).count(),
        "revealed": session.revealed,
        "results": None,
        "top": session.top_items,
    }
    if surface == "console":
        voters = ballots.select_related("seat__contributor")
        shown["voted"] = [b.seat.contributor.name for b in voters]
    if surface == "phone":
        shown["items"] = [{"id": i.id, "title": i.title} for i in items]
        ballot = Ballot.objects.filter(seat__contributor=contributor).first()
        shown["mine"] = (
            None
            if ballot is None
            else [{"item": v.item_id, "votes": v.count} for v in ballot.votes.order_by("id")]
        )
    if session.revealed:
        ranked, places = _standing(press_day)
        undecided = session.top_items is None
        tied = {i for place in places if len(place) > 1 for i in place} if undecided else set()
        if not undecided:
            # The settled top items first, in the order the tie-break gave them.
            order = {item: place for place, item in enumerate(session.top_items)}
            ranked.sort(key=lambda pair: order.get(pair[0].id, len(order)))
        shown["results"] = [
            {"id": i.id, "title": i.title, "votes": total, "tied": i.id in tied}
            for i, total in ranked
        ]
        if surface == "console" and undecided:
            shown["places"] = places
    return shown


def _correction(press_day: PressDay, surface: str) -> dict | None:
    """The top items with their fixes, owners and signs to watch; None before 08. The console
    also gets each owner's contributor id, to show who in the room was picked."""
    if not _reached(press_day, CORRECTION_PHASE):
        return None

    def item(i: BoardItem) -> dict:
        shown = {
            "id": i.id,
            "title": i.title,
            "pieces": [
                {"id": p.id, "speaker": p.seat.contributor.name, "text": p.text}
                for p in i.pieces.all()
            ],
            "fix": i.fix,
            "owner": i.fix_owner_name,
            "sign": i.sign,
            "missing": _missing(i),
        }
        if surface == "console":
            shown["owner_id"] = i.fix_owner_id
        return shown

    return {"working": _working_item(press_day), "items": [item(i) for i in _top_items(press_day)]}


def _closing(press_day: PressDay, surface: str, contributor: Contributor | None = None):
    """Corrected edition as `surface` may see it; None before 10. Before printing the console
    gets only how many have answered each question, and a phone only whether it has; nobody
    gets anyone's answer. From printing, every surface gets the call and the totals."""
    if not _reached(press_day, CLOSING_PHASE):
        return None
    printed = press_day.printed
    shown: dict = {
        "printed": printed,
        "call": (press_day.owners_call or None) if printed else None,
        "totals": press_day.totals if printed else None,
    }
    if surface == "console":
        seats = Seat.objects.filter(session__press_day=press_day).select_related("contributor")
        everyone = list(seats)
        active = [s for s in everyone if not s.contributor.removed]
        confidence_in = sum(c.closing_confidence is not None for c in everyone)
        said_in = sum(c.said_everything is not None for c in everyone)
        shown |= {
            "confidence_in": confidence_in,
            "confidence_of": confidence_in
            + sum(c.confidence is not None and c.closing_confidence is None for c in active),
            "said_in": said_in,
            "said_of": said_in + sum(c.said_everything is None for c in active),
            "call_made": bool(press_day.owners_call),
        }
    if surface == "phone":
        is_owner = contributor.id == press_day.owner_id
        seat = contributor.seat
        shown |= {
            "ask_confidence": seat.confidence is not None,
            "confidence_sealed": seat.closing_confidence is not None,
            "said_sealed": seat.said_everything is not None,
            "call_made": bool(press_day.owners_call) if is_owner else None,
        }
    return shown


def _open_question(contributor: Contributor) -> dict | None:
    """The oldest question to this contributor still waiting for an answer."""
    question = (
        Question.objects.filter(piece__seat__contributor=contributor, answered=False, closed=False)
        .select_related("piece")
        .first()
    )
    if question is None:
        return None
    return {"id": question.id, "piece": question.piece.text, "text": question.text}


def _prompt_at_seconds_left() -> int:
    """When Off the record's prompt about "we" appears: halfway through the writing time."""
    return settings.WRITING_SECONDS // 2


def _notes_written(contributor: Contributor, kept: int) -> int | None:
    """Notes written in Off the record: the `kept` ones and those deleted unshared at the end of
    the sharing round. None for someone who joined after it, who had no chance to write."""
    phases = list(PHASES)
    if phases.index(contributor.joined_phase) > phases.index(WRITING_PHASE):
        return None
    return kept + contributor.seat.deleted_notes


def _console_state(press_day: PressDay) -> dict:
    active = _active(press_day).select_related("seat").annotate(note_count=Count("seat__notes"))
    on_time = [c for c in active if c.joined_phase == FIRST_PHASE]
    return {
        "id": press_day.id,
        "decision_name": press_day.decision_name,
        "edition_date": press_day.edition_date.isoformat(),
        "story": press_day.story,
        "join_code": press_day.session.join_code,
        "screen_url": f"/screen/{press_day.screen_token}/",
        "public_url": public_url(),
        "phase": _phase(press_day.session.phase),
        "phases": [_phase(code) for code in PHASES],
        "seconds_left": _seconds_left(press_day),
        "prompt_at_seconds_left": _prompt_at_seconds_left(),
        "here": len(active),
        "confidence_sealed": sum(c.seat.confidence is not None for c in on_time),
        "confidence_expected": len(on_time),
        "over_time": _over_time(press_day),
        "round": _round(press_day, "console"),
        "board": _board(press_day, "console"),
        "vote": _vote(press_day, "console"),
        "correction": _correction(press_day, "console"),
        "closing": _closing(press_day, "console"),
        "owner_replies": [
            {
                "id": r.id,
                "speaker": r.speaker_name or None,
                "at": r.at.isoformat(),
                "acknowledged": r.acknowledged,
            }
            for r in press_day.session.owner_replies.all()
        ],
        "contributors": [
            {
                "id": c.id,
                "name": c.name,
                "joined_late": c.joined_late,
                "late_acknowledged": c.seat.late_acknowledged,
                "locked": c.seat.locked,
                "owner": c.id == press_day.owner_id,
                "notes": c.note_count,
                "notes_written": _notes_written(c, c.note_count),
            }
            for c in active
        ],
    }


def _summary(press_day: PressDay) -> dict:
    return {
        "id": press_day.id,
        "decision_name": press_day.decision_name,
        "edition_date": press_day.edition_date.isoformat(),
        "phase": _phase(press_day.session.phase),
    }


def _phone_state(contributor: Contributor) -> dict:
    if contributor.removed:
        return {"removed": True}
    press_day = contributor.press_day
    seat = contributor.seat
    return {
        "removed": False,
        "id": contributor.id,
        "join_code": press_day.session.join_code,
        "name": contributor.name,
        "rejoin_code": seat.rejoin_code,
        "decision_name": press_day.decision_name,
        "edition_date": press_day.edition_date.isoformat(),
        "story": press_day.story,
        "phase": _phase(press_day.session.phase),
        "seconds_left": _seconds_left(press_day),
        "prompt_at_seconds_left": _prompt_at_seconds_left(),
        "confidence_sealed": seat.confidence is not None,
        "owner": contributor.id == press_day.owner_id,
        "round": _round(press_day, "phone"),
        "question": _open_question(contributor),
        "vote": _vote(press_day, "phone", contributor),
        "correction": _correction(press_day, "phone"),
        "closing": _closing(press_day, "phone", contributor),
        "notes": [
            {
                "id": n.id,
                "text": n.text,
                "shared": n.shared_at is not None,
                "already_said": n.already_said_id,
            }
            for n in seat.notes.all()
        ],
    }


def _screen_state(press_day: PressDay) -> dict:
    return {
        "decision_name": press_day.decision_name,
        "edition_date": press_day.edition_date.isoformat(),
        "story": press_day.story,
        "join_code": press_day.session.join_code,
        "phase": _phase(press_day.session.phase),
        "seconds_left": _seconds_left(press_day),
        "here": _active(press_day).count(),
        "round": _round(press_day, "screen"),
        "board": _board(press_day, "screen"),
        "vote": _vote(press_day, "screen"),
        "correction": _correction(press_day, "screen"),
        "closing": _closing(press_day, "screen"),
    }
