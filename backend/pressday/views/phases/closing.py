from datetime import datetime
from decimal import ROUND_HALF_UP, Decimal

from django.db.models import Sum

from ...models import (
    BUDGET_MINUTES,
    FIRST_PHASE,
    PHASES,
    Ballot,
    BoardItem,
    EditionItem,
    Note,
    PressDay,
    Question,
    Seat,
)
from ..common import _waiting
from .correction import _top_items, _watch_items
from .round import _pieces
from .vote import _item_votes

# A room total is shown only over at least this many people, so it can't expose one answer.
MIN_FOR_TOTAL = 4


def _average(values: list[int], places: str = "0.1") -> str:
    """The mean to `places`, half up, as text, so no client re-rounds it."""
    mean = Decimal(sum(values)) / Decimal(len(values))
    return str(mean.quantize(Decimal(places), rounding=ROUND_HALF_UP))


def _said_count(press_day: PressDay) -> tuple[int, int]:
    """How many have answered "Said everything?", and of how many asked: those who answered,
    a contributor removed since included, and everyone in the room who hasn't."""
    seats = Seat.objects.filter(session__press_day=press_day).select_related("contributor")
    said_in = 0
    unanswered = 0
    for seat in seats:
        if seat.said_everything is not None:
            said_in += 1
        elif not seat.contributor.removed and not _waiting(seat.contributor):
            unanswered += 1
    return said_in, said_in + unanswered


def _confidence_total(both: list[Seat]) -> dict | None:
    """Before and after over those who answered both, with the shift between them in the
    rounded points the room is shown."""
    if len(both) < MIN_FOR_TOTAL:
        return None
    before = _average([c.confidence for c in both], "1")
    after = _average([c.closing_confidence for c in both], "1")
    shift = int(after) - int(before)
    return {"before": before, "after": after, "scale": 100, "of": len(both), "shift": shift}


def _totals(press_day: PressDay) -> dict:
    """The room totals, over everyone who answered, a contributor removed since included. A
    total over fewer than MIN_FOR_TOTAL people is None. Only those who answered the opening
    confidence can answer the closing one, so the confidence totals cover those who answered
    both."""
    everyone = list(Seat.objects.filter(session__press_day=press_day))
    said = [c.said_everything for c in everyone if c.said_everything is not None]
    return {
        "confidence": _confidence_total([c for c in everyone if c.closing_confidence is not None]),
        "said_everything": {
            "average": _average(said),
            "yes": None,
            "of": len(said),
            "asked": _said_count(press_day)[1],
        }
        if len(said) >= MIN_FOR_TOTAL
        else None,
    }


def _raised_by(press_day: PressDay, item: BoardItem) -> list[int]:
    """The ids of the contributors still in the press day whose pieces the item groups, each
    once, in board order. Kept only when the press day was opened from a pre-mortem, as only
    then are the contributors told and does an owner's debrief exist to read them."""
    if press_day.pre_mortem_id is None:
        return []
    authors = [piece.seat.contributor for piece in item.pieces.all()]
    return list(dict.fromkeys(c.id for c in authors if not c.removed))


def _print_edition_items(press_day: PressDay) -> None:
    """Copies each top item, in settled order, into the edition, with its total votes and who
    raised it, then each watch-list item after them, with its sign and votes but no fix, owner
    or authors."""
    votes = _item_votes(press_day)
    top = [
        EditionItem(
            press_day=press_day,
            rank=rank,
            title=item.title,
            fix=item.fix,
            accepted=item.accepted,
            sign=item.sign,
            owner_name=item.fix_owner_name,
            votes=votes.get(item.id, 0),
            raised_by=_raised_by(press_day, item),
        )
        for rank, item in enumerate(_top_items(press_day), start=1)
    ]
    watch = [
        EditionItem(
            press_day=press_day,
            rank=rank,
            title=item.title,
            fix="",
            sign=item.sign,
            owner_name="",
            votes=total,
            watch=True,
        )
        for rank, item, total in _watch_items(press_day)
    ]
    EditionItem.objects.bulk_create(top + watch)


def _phases(press_day: PressDay, printed_at: datetime) -> list[dict]:
    """Each phase entered, with its budget and how long it ran: until the next began, and the
    last until printing."""
    log = press_day.phase_log
    ends = [datetime.fromisoformat(e["started_at"]) for e in log[1:]] + [printed_at]
    return [
        {
            "phase": entry["phase"],
            "name": PHASES[entry["phase"]],
            "budget_minutes": BUDGET_MINUTES[entry["phase"]],
            "seconds": int((end - datetime.fromisoformat(entry["started_at"])).total_seconds()),
        }
        for entry, end in zip(log, ends, strict=True)
    ]


def _metrics(press_day: PressDay, printed_at: datetime) -> dict:
    """How the session went, read before it is deleted: counts and durations only, so no
    name, no text and no one person's answer is kept."""
    contributors = press_day.contributors.all()
    notes = Note.objects.filter(seat__session__press_day=press_day)
    questions = Question.objects.filter(piece__seat__session__press_day=press_day)
    seats = Seat.objects.filter(session__press_day=press_day)
    return {
        "people": {
            "joined": contributors.count(),
            "joined_late": contributors.exclude(joined_phase=FIRST_PHASE).count(),
            "removed": contributors.filter(removed=True).count(),
        },
        "notes": {
            "shared": _pieces(press_day).count(),
            "deleted_unshared": seats.aggregate(n=Sum("deleted_notes"))["n"] or 0,
            "already_said": notes.filter(already_said__isnull=False).count(),
            "after_prompt": press_day.session.notes_after_prompt,
        },
        "board": {
            "items": press_day.session.board_items.count(),
            "questions_asked": questions.count(),
            "questions_answered": questions.filter(answered=True).count(),
        },
        "ballots": {"cast": Ballot.objects.filter(seat__session__press_day=press_day).count()},
        "phases": _phases(press_day, printed_at),
        "new_voices": _new_voices(press_day),
    }


def _new_voices(press_day: PressDay) -> dict | None:
    """Of the contributors other than the owner in the sharing round's order, how many shared
    a piece the owner hadn't marked as already said with a note of their own. None with no
    owner, or over fewer than MIN_FOR_TOTAL, so it can't single anyone out."""
    owner_id = press_day.owner_id
    if owner_id is None:
        return None
    others = [i for i in press_day.session.turn_order if i != owner_id]
    if len(others) < MIN_FOR_TOTAL:
        return None
    raised = (
        _pieces(press_day)
        .filter(seat__contributor_id__in=others)
        .exclude(also_said__seat__contributor_id=owner_id)
        .values("seat__contributor_id")
        .distinct()
        .count()
    )
    return {"raised": raised, "of": len(others)}
