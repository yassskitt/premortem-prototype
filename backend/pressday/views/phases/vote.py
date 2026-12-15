from django.db.models import QuerySet, Sum

from ...models import Ballot, BoardItem, Contributor, PressDay, RevoteVote, Session, Vote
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


def _revotes(press_day: PressDay) -> QuerySet[RevoteVote]:
    """Every revote cast, a removed contributor's included, as with ballots."""
    return RevoteVote.objects.filter(seat__session__press_day=press_day)


def _revote_open(session: Session) -> bool:
    """A revote has been called and not yet shown, and the top items still wait on it."""
    return session.revote_items is not None and not session.revote_shown


def _revote_owing(press_day: PressDay) -> QuerySet[Contributor]:
    """Contributors in the room who still owe a revote: nobody unless one is open."""
    if not _revote_open(press_day.session):
        return Contributor.objects.none()
    return _in_room(press_day).filter(seat__revote__isnull=True)


def _revote_counts(press_day: PressDay) -> dict[int, int]:
    """Each of the pair's revotes, by item id; meant only for once the revote is shown."""
    counts = dict.fromkeys(press_day.session.revote_items or [], 0)
    for item in _revotes(press_day).values_list("item", flat=True):
        counts[item] += 1
    return counts


def _revote_winner(press_day: PressDay) -> list[int] | None:
    """The pair, winner first, once a shown revote has one; None otherwise."""
    session = press_day.session
    if not session.revote_shown:
        return None
    counts = _revote_counts(press_day)
    a, b = session.revote_items
    if counts[a] == counts[b]:
        return None
    return [a, b] if counts[a] > counts[b] else [b, a]


def _places(press_day: PressDay) -> list[list[int]]:
    """`_standing`'s places, with the places a won revote settled filled winner first."""
    _ranked, places = _standing(press_day)
    winner = _revote_winner(press_day)
    if winner is None:
        return places
    pair = set(winner)
    order = iter(winner)
    return [[next(order)] if set(place) == pair else place for place in places]


def _settled(places: list[list[int]]) -> list[int] | None:
    """The top items, when every place has one item; None while a place is tied."""
    if any(len(place) > 1 for place in places):
        return None
    return [place[0] for place in places]


def _tie(press_day: PressDay) -> dict | None:
    """The tie the facilitator settles next, the lead's first; None before the reveal, once the
    top items are settled, or with no place tied. A pair at third place may be carried; any pair
    may be revoted, once per press day."""
    session = press_day.session
    if not session.revealed or session.top_items is not None:
        return None
    places = _places(press_day)
    tied = [(index, place) for index, place in enumerate(places) if len(place) > 1]
    if not tied:
        return None
    index, items = tied[0]
    pair = len(items) == 2
    return {
        "place": "lead" if index == 0 else "third",
        "items": items,
        "votes": _item_votes(press_day)[items[0]],
        "carry": pair and index > 0,
        "revote": pair and session.revote_items is None,
    }
