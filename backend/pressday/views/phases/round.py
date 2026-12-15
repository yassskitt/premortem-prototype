from django.db.models import Count, QuerySet
from django.http import JsonResponse

from ...models import Contributor, Note, PressDay, Seat, Session
from ..common import _error, _in_room, _prompt_moment, _seconds_left


def _available(notes: QuerySet[Note]) -> QuerySet[Note]:
    """Notes neither shared nor marked already said: the ones still off the record."""
    return notes.filter(shared_at__isnull=True, already_said__isnull=True)


def _pieces(press_day: PressDay) -> QuerySet[Note]:
    return Note.objects.filter(seat__session__press_day=press_day, shared_at__isnull=False)


def _speaker_id(session: Session) -> int | None:
    """The contributor id of whoever has the turn."""
    if session.speaker_index is None:
        return None
    return session.turn_order[session.speaker_index]


ROUND_FIELDS = [
    "turn_order",
    "speaker_index",
    "pass_number",
    "turn_number",
    "passes_in_a_row",
    "round_ends_at",
    "turn_chosen",
    "current_piece",
]


def _move_on(session: Session, start: int) -> None:
    """Gives the turn to the first contributor from `start` in the order with a note to share,
    skipping the rest; each skip counts as a pass. Removed people are skipped without counting.
    Once everyone still in the order has passed in a row, the round is over and there is no
    speaker. A pass begins each time the order wraps, unless the facilitator closed the round:
    then it ends there, with the passes in a row as they stood."""
    order = session.turn_order
    removed = set(
        Contributor.objects.filter(id__in=order, removed=True).values_list("id", flat=True)
    )
    ready = set(
        _available(
            Note.objects.filter(seat__contributor__in=order, seat__contributor__removed=False)
        ).values_list("seat__contributor_id", flat=True)
    )
    needed = len(order) - len(removed)
    index = start
    closed = False
    while session.passes_in_a_row < needed:
        if index >= len(order):
            if session.last_pass:
                closed = True
                break
            session.pass_number += 1
            index = 0
        if order[index] in ready:
            session.speaker_index = index
            break
        session.turn_number += 1  # a skip
        if order[index] not in removed:
            session.passes_in_a_row += 1
        index += 1
    else:
        session.passes_in_a_row = needed
    if closed or session.passes_in_a_row == needed:
        session.speaker_index = None
        session.round_ends_at = needed
    session.turn_chosen = False
    session.current_piece = None


def _turn_order(press_day: PressDay) -> list[int]:
    """The contributor ids in turn order: everyone in the room now, in join order, with the
    owner, once marked, moved last."""
    ids = [c.id for c in _in_room(press_day) if c.id != press_day.owner_id]
    return ids if press_day.owner_id is None else [*ids, press_day.owner_id]


def _start_round(press_day: PressDay) -> None:
    """Fixes the order the round is taken in."""
    session = press_day.session
    session.turn_order = _turn_order(press_day)
    session.pass_number = 1
    session.passes_in_a_row = 0
    session.round_ends_at = None
    _move_on(session, 0)
    session.save(update_fields=ROUND_FIELDS)


def _count_notes_after_prompt(press_day: PressDay) -> None:
    """Keeps how many notes, of those still there as Off the record ends, were written from its
    prompt on: the count outlives the notes the sharing round deletes."""
    session = press_day.session
    session.notes_after_prompt = Note.objects.filter(
        seat__session=session, created_at__gte=_prompt_moment(press_day)
    ).count()
    session.save(update_fields=["notes_after_prompt"])


def _delete_unshared(press_day: PressDay) -> None:
    """Deletes every note still off the record, keeping each seat's count."""
    unshared = _available(Note.objects.filter(seat__session__press_day=press_day))
    counts = unshared.values("seat").annotate(n=Count("id"))
    for row in counts:
        Seat.objects.filter(pk=row["seat"]).update(deleted_notes=row["n"])
    unshared.delete()


def _writing_closed(contributor: Contributor) -> JsonResponse | None:
    if not _seconds_left(contributor.press_day):
        return _error("Writing time is over", 409)
    return None
