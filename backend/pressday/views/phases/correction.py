from django.db.models import Prefetch

from ...models import BoardItem, Note, PressDay


def _top_items(press_day: PressDay) -> list[BoardItem]:
    """The top items in their settled order, the lead first; none until settled."""
    ids = press_day.session.top_items or []
    pieces = Note.objects.select_related("seat__contributor").order_by("shared_at", "id")
    found = press_day.session.board_items.filter(pk__in=ids).prefetch_related(
        Prefetch("pieces", queryset=pieces)
    )
    by_id = {item.id: item for item in found}
    return [by_id[i] for i in ids]


def _missing(item: BoardItem) -> list[str]:
    """What the item still needs before the edition can print (L4)."""
    have = {"fix": item.fix, "owner": item.fix_owner_name, "sign": item.sign}
    return [part for part, value in have.items() if not value]


def _working_item(press_day: PressDay) -> int | None:
    session = press_day.session
    if session.working_item_id is not None:
        return session.working_item_id
    return (session.top_items or [None])[0]
