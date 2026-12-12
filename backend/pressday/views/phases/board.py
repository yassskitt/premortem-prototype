from django.db.models import Min, QuerySet
from django.http import JsonResponse

from ...models import BoardItem, PressDay, Question
from ..common import BOARD_PHASE, MAX_TITLE, _error
from .round import _pieces


def _cut_title(text: str) -> str:
    """The text as an item's first title: whole if it fits, else cut at a word boundary with
    "…", within MAX_TITLE characters in all."""
    if len(text) <= MAX_TITLE:
        return text
    cut = text[: MAX_TITLE - 1]
    space = cut.rfind(" ")
    if space > 0:
        cut = cut[:space]
    return cut.rstrip() + "…"


def _build_board(press_day: PressDay) -> None:
    """One item per piece shared on the record, titled with the piece."""
    for piece in _pieces(press_day).order_by("shared_at", "id"):
        piece.item = BoardItem.objects.create(press_day=press_day, title=_cut_title(piece.text))
        piece.save(update_fields=["item"])


def _close_questions(questions: QuerySet[Question]) -> None:
    questions.filter(answered=False, closed=False).update(closed=True)


def _board_items(press_day: PressDay) -> QuerySet[BoardItem]:
    """The board's items in board order: that of their earliest piece, so columns stay put as
    the board changes."""
    return press_day.board_items.annotate(first=Min("pieces__shared_at")).order_by("first", "id")


def _take_version(press_day: PressDay, version: int) -> JsonResponse | None:
    """Inside a transaction: moves the board on from `version` in one conditional update, so of
    two writes made from the same board only one goes through. Refuses if the board has moved
    on or isn't open to changes."""
    taken = PressDay.objects.filter(
        pk=press_day.pk, phase=BOARD_PHASE, board_version=version
    ).update(board_version=version + 1)
    if taken:
        return None
    if PressDay.objects.filter(pk=press_day.pk, phase=BOARD_PHASE).exists():
        return _error("The board has changed since you loaded it.", 409)
    return _error("The board can change only while putting it together.", 409)
