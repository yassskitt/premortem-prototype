"""The owner's two check-ins after press day: the follow-up edition, which marks where each fix
stands, and go/no-go, which also checks the signs to watch and records the call for the
commitment. Each stage keeps its own answers, and saving a stage again replaces them."""

from datetime import date, datetime

from django.db import transaction

from pressday.models import EditionItem

from .models import GONOGO_NOTE_MAX, FixStatus, GoNoGoCall, PreMortem, SignCheck

CLOSED = "edition day is closed"

# Longer than any item id; refused before int(), which won't read more than 4,300 digits.
ID_DIGITS_MAX = 18

NOT_AN_OBJECT = "{name} must map each item's id to a status"
NOT_IN_EDITION = "{name}: item {key} isn't one of this edition's {name}"
MISSING = "{name}: every item needs a status"
UNKNOWN_STATUS = "{name}: unknown status"
PICK_A_CALL = "pick a call: go, modify or pause"
NOTE_TOO_LONG = f"the note can be at most {GONOGO_NOTE_MAX} characters"
NOTE_NOT_TEXT = "the note must be text"


def fix_items(items: list[EditionItem]) -> list[EditionItem]:
    """The fixes to check: the top items that aren't accepted risks."""
    return [i for i in items if not i.watch and not i.accepted]


def item_id(key: str) -> int | None:
    """The item id a JSON key names, or None when it can't name one."""
    return int(key) if key.isascii() and key.isdigit() and len(key) <= ID_DIGITS_MAX else None


def clean_statuses(
    name: str, value: object, items: list[EditionItem], allowed: list[str], *, every: bool = True
) -> dict[int, str] | str:
    """A status for each of `items` (or, when not `every`, for some of them) and nothing else,
    by item id; or why not."""
    if not isinstance(value, dict):
        return NOT_AN_OBJECT.format(name=name)
    ids = {i.id for i in items}
    cleaned: dict[int, str] = {}
    for key, status in value.items():
        found = item_id(key)
        if found not in ids:
            return NOT_IN_EDITION.format(name=name, key=key)
        if status not in allowed:
            return UNKNOWN_STATUS.format(name=name)
        cleaned[found] = status
    if every and len(cleaned) < len(ids):
        return MISSING.format(name=name)
    return cleaned


def clean_follow_up(body: dict, items: list[EditionItem]) -> dict[int, str] | str:
    return clean_statuses("fixes", body.get("fixes"), fix_items(items), FixStatus.Status.values)


def clean_gonogo(body: dict, items: list[EditionItem]) -> dict | str:
    """The signs (every item, watch list included), the fixes, the call and the note."""
    signs = clean_statuses("signs", body.get("signs"), items, SignCheck.Status.values)
    if isinstance(signs, str):
        return signs
    fixes = clean_statuses("fixes", body.get("fixes"), fix_items(items), FixStatus.Status.values)
    if isinstance(fixes, str):
        return fixes
    call = body.get("call")
    if call not in GoNoGoCall.values:
        return PICK_A_CALL
    note = body.get("note", "")
    if not isinstance(note, str):
        return NOTE_NOT_TEXT
    note = note.strip()
    if len(note) > GONOGO_NOTE_MAX:
        return NOTE_TOO_LONG
    return {"signs": signs, "fixes": fixes, "call": call, "note": note}


class Closed(Exception):
    """The pre-mortem was closed on edition day, so it takes no more writes."""


def locked_open(pre_mortem: PreMortem) -> PreMortem:
    """Inside a transaction: the pre-mortem locked and read afresh; raises Closed once edition
    day has closed it. Every write after press day goes through here."""
    locked = PreMortem.objects.select_for_update().get(pk=pre_mortem.pk)
    if locked.closed_at is not None:
        raise Closed
    return locked


def _replace(model: type[FixStatus] | type[SignCheck], pre_mortem: PreMortem, stage: str, statuses):
    model.objects.filter(pre_mortem=pre_mortem, stage=stage).delete()
    model.objects.bulk_create(
        model(pre_mortem=pre_mortem, edition_item_id=i, stage=stage, status=s)
        for i, s in statuses.items()
    )


@transaction.atomic
def save_follow_up(pre_mortem: PreMortem, fixes: dict[int, str], now: datetime) -> None:
    locked = locked_open(pre_mortem)
    _replace(FixStatus, locked, FixStatus.Stage.FOLLOW_UP, fixes)
    locked.follow_up_saved_at = now
    locked.save(update_fields=["follow_up_saved_at"])


@transaction.atomic
def save_gonogo(pre_mortem: PreMortem, cleaned: dict, now: datetime) -> None:
    locked = locked_open(pre_mortem)
    _replace(FixStatus, locked, FixStatus.Stage.GONOGO, cleaned["fixes"])
    _replace(SignCheck, locked, SignCheck.Stage.GONOGO, cleaned["signs"])
    locked.gonogo_call = cleaned["call"]
    locked.gonogo_note = cleaned["note"]
    locked.gonogo_saved_at = now
    locked.save(update_fields=["gonogo_call", "gonogo_note", "gonogo_saved_at"])


def _by_item(model: type[FixStatus] | type[SignCheck], pre_mortem: PreMortem, stage: str) -> dict:
    rows = model.objects.filter(pre_mortem=pre_mortem, stage=stage)
    return {str(r.edition_item_id): r.status for r in rows.order_by("edition_item_id")}


def _when(moment: datetime | None) -> str | None:
    return moment.isoformat() if moment else None


def check_ins_json(pre_mortem: PreMortem) -> dict:
    """What the owner saved at each check-in, for the check-in pages."""
    return {
        "follow_up": {
            "saved_at": _when(pre_mortem.follow_up_saved_at),
            "fixes": _by_item(FixStatus, pre_mortem, FixStatus.Stage.FOLLOW_UP),
        },
        "gonogo": {
            "saved_at": _when(pre_mortem.gonogo_saved_at),
            "call": pre_mortem.gonogo_call or None,
            "note": pre_mortem.gonogo_note,
            "signs": _by_item(SignCheck, pre_mortem, SignCheck.Stage.GONOGO),
            "fixes": _by_item(FixStatus, pre_mortem, FixStatus.Stage.GONOGO),
        },
    }


def gonogo_late(go_no_go: date, saved_at: datetime | None, today: date) -> bool:
    """Go/no-go is due on its day and late once that day has ended unsaved."""
    return saved_at is None and today > go_no_go


def check_ins_progress(pre_mortem: PreMortem, dates: dict, today: date) -> dict:
    """Where the check-ins stand, for the owner's home."""
    return {
        "follow_up_edition": dates["follow_up_edition"],
        "follow_up_saved_at": _when(pre_mortem.follow_up_saved_at),
        "go_no_go": dates["go_no_go"],
        "gonogo_saved_at": _when(pre_mortem.gonogo_saved_at),
        "gonogo_call": pre_mortem.gonogo_call or None,
        "gonogo_late": gonogo_late(
            date.fromisoformat(dates["go_no_go"]), pre_mortem.gonogo_saved_at, today
        ),
        "edition_day": dates["edition_day"],
        "closed_at": _when(pre_mortem.closed_at),
    }
