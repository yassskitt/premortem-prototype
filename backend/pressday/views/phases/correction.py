from django.db.models import Prefetch

from ...models import BoardItem, Note, PressDay
from ..common import WATCH_ITEMS
from .vote import _standing


def _top_items(press_day: PressDay) -> list[BoardItem]:
    """The top items in their settled order, the lead first; none until settled."""
    ids = press_day.session.top_items or []
    pieces = Note.objects.select_related("seat__contributor").order_by("shared_at", "id")
    found = press_day.session.board_items.filter(pk__in=ids).prefetch_related(
        Prefetch("pieces", queryset=pieces)
    )
    by_id = {item.id: item for item in found}
    return [by_id[i] for i in ids]


def _watch_items(press_day: PressDay) -> list[tuple[int, BoardItem, int]]:
    """The watch list as (rank, item, votes): up to WATCH_ITEMS items after the top items in
    results order, each with at least one vote, ranked on from them; none until the top items
    are settled. Equal totals keep board order, with no tie-break, as nothing is fixed here."""
    top = press_day.session.top_items
    if top is None:
        return []
    ranked, _places = _standing(press_day)
    rest = [(item, total) for item, total in ranked if total > 0 and item.id not in top]
    return [
        (rank, item, total)
        for rank, (item, total) in enumerate(rest[:WATCH_ITEMS], start=len(top) + 1)
    ]


def _missing(item: BoardItem) -> list[str]:
    """What the item still needs before the edition can print (L4)."""
    have = {"fix": item.fix, "owner": item.fix_owner_name, "sign": item.sign}
    return [part for part, value in have.items() if not value]


def _working_item(press_day: PressDay) -> int | None:
    session = press_day.session
    if session.working_item_id is not None:
        return session.working_item_id
    return (session.top_items or [None])[0]
