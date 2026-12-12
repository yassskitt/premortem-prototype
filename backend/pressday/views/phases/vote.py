from django.db.models import QuerySet, Sum

from ...models import Ballot, BoardItem, Contributor, PressDay, Vote
from ..common import MAX_ON_ONE, TOP_ITEMS, VOTES, _in_room
from .board import _board_items


def _votes_due(item_count: int) -> int:
    """Each ballot's votes: three, or two on a one-item board, which can hold no more."""
    return min(VOTES, MAX_ON_ONE * item_count)


def _ballots(press_day: PressDay) -> QuerySet[Ballot]:
    """Every ballot cast, a removed contributor's included: once cast, a vote stays counted."""
    return Ballot.objects.filter(seat__session__press_day=press_day)


def _owing(press_day: PressDay) -> QuerySet[Contributor]:
    """Contributors in the room who still owe votes: nobody on an empty board, or once
    revealed."""
    session = press_day.session
    if session.revealed or not session.board_items.exists():
        return Contributor.objects.none()
    return _in_room(press_day).filter(seat__ballot__isnull=True)


def _item_votes(press_day: PressDay) -> dict[int, int]:
    """Each board item's total votes, by id; an item nobody voted for is left out."""
    return dict(
        Vote.objects.filter(item__session__press_day=press_day)
        .values_list("item")
        .annotate(total=Sum("count"))
    )


def _standing(press_day: PressDay) -> tuple[list[tuple[BoardItem, int]], list[list[int]]]:
    """The items with their totals, highest first and in board order among equals, and for
    each top place the items that may fill it: one, or the tied group when equal totals cross
    first or third place."""
    totals = _item_votes(press_day)
    ranked = sorted(
        ((item, totals.get(item.id, 0)) for item in _board_items(press_day)),
        key=lambda pair: -pair[1],
    )
    voted = [item.id for item, total in ranked if total > 0]
    top = min(TOP_ITEMS, len(voted))
    places = []
    for place in range(top):
        total = totals[voted[place]]
        group = [i for i in voted if totals[i] == total]
        start, end = voted.index(group[0]), voted.index(group[-1]) + 1
        tied = (start == 0 and len(group) > 1) or (start < top <= end - 1)
        places.append(group if tied else [voted[place]])
    return ranked, places
