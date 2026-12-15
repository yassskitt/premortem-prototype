from datetime import datetime
from decimal import ROUND_HALF_UP, Decimal

from django.db.models import Sum

from ...models import (
    BUDGET_MINUTES,
    FIRST_PHASE,
    PHASES,
    Ballot,
    EditionItem,
    Note,
    PressDay,
    Question,
    Seat,
)
from .correction import _top_items, _watch_items
from .round import _pieces
from .vote import _item_votes

# A room total is shown only over at least this many people, so it can't expose one answer.
MIN_FOR_TOTAL = 4


def _average(values: list[int], places: str = "0.1") -> str:
    """The mean to `places`, half up, as text, so no client re-rounds it."""
    mean = Decimal(sum(values)) / Decimal(len(values))
    return str(mean.quantize(Decimal(places), rounding=ROUND_HALF_UP))


def _totals(press_day: PressDay) -> dict:
    """The room totals, over everyone who answered, a contributor removed since included. A
    total over fewer than MIN_FOR_TOTAL people is None. Only those who answered the opening
    confidence can answer the closing one, so the confidence totals cover those who answered
    both."""
    everyone = list(Seat.objects.filter(session__press_day=press_day))
    both = [c for c in everyone if c.closing_confidence is not None]
    said = [c.said_everything for c in everyone if c.said_everything is not None]
    return {
        "confidence": {
            "before": _average([c.confidence for c in both], "1"),
            "after": _average([c.closing_confidence for c in both], "1"),
            "scale": 100,
        }
        if len(both) >= MIN_FOR_TOTAL
        else None,
        "said_everything": {"average": _average(said), "yes": None, "of": len(said)}
        if len(said) >= MIN_FOR_TOTAL
        else None,
    }


def _print_edition_items(press_day: PressDay) -> None:
    """Copies each top item, in settled order, into the edition, with its total votes, then
    each watch-list item after them, with its sign and votes but no fix or owner."""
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
        },
        "board": {
            "items": press_day.session.board_items.count(),
            "questions_asked": questions.count(),
            "questions_answered": questions.filter(answered=True).count(),
        },
        "ballots": {"cast": Ballot.objects.filter(seat__session__press_day=press_day).count()},
        "phases": _phases(press_day, printed_at),
    }
