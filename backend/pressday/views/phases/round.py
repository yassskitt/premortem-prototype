from django.db.models import Count, QuerySet
from django.http import JsonResponse

from ...models import Contributor, Note, PressDay
from ..common import _active, _error, _seconds_left


def _available(notes: QuerySet[Note]) -> QuerySet[Note]:
    """Notes neither shared nor marked already said: the ones still off the record."""
    return notes.filter(shared_at__isnull=True, already_said__isnull=True)


def _pieces(press_day: PressDay) -> QuerySet[Note]:
    return Note.objects.filter(contributor__press_day=press_day, shared_at__isnull=False)


def _speaker_id(press_day: PressDay) -> int | None:
    if press_day.speaker_index is None:
        return None
    return press_day.turn_order[press_day.speaker_index]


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


def _writing_closed(contributor: Contributor) -> JsonResponse | None:
    if not _seconds_left(contributor.press_day):
        return _error("Writing time is over", 409)
    return None
