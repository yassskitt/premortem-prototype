"""Edition day, the last check-in: on the date the story was printed for, the owner marks each
sign to watch, notes what nobody predicted, and sees who raised the pieces that came true.
Finishing closes the pre-mortem, and nothing about it can be saved after that."""

from datetime import datetime

from django.db import transaction

from pressday.models import EditionItem, PressDay

from .check_ins import NOT_IN_EDITION, clean_statuses, item_id
from .models import LINE_MAX, SUMMARY_MAX, UNPREDICTED_MAX, PreMortem, SignCheck

CLOSED = "edition day is closed"
NOTES_NOT_TEXT = "notes must map an answered sign's id to text"
NOTE_TOO_LONG = f"a note can be at most {LINE_MAX} characters"
UNPREDICTED_NOT_A_LIST = "unpredicted must be a list of text"
TOO_MANY_UNPREDICTED = f"at most {UNPREDICTED_MAX} unpredicted problems"
UNPREDICTED_TOO_LONG = f"an unpredicted problem can be at most {LINE_MAX} characters"
SUMMARY_NOT_TEXT = "the summary must be text"
SUMMARY_TOO_LONG = f"the summary can be at most {SUMMARY_MAX} characters"

CAME_TRUE = (SignCheck.Status.YES, SignCheck.Status.PARTLY)


class Closed(Exception):
    """The pre-mortem was closed on edition day, so it takes no more writes."""


def _clean_notes(value: object, signs: dict[int, str]) -> dict[int, str] | str:
    """What the owner saw, by the id of a sign answered in the same save."""
    if not isinstance(value, dict):
        return NOTES_NOT_TEXT
    notes: dict[int, str] = {}
    for key, note in value.items():
        found = item_id(key)
        if found not in signs:
            return NOT_IN_EDITION.format(name="notes", key=key)
        if not isinstance(note, str):
            return NOTES_NOT_TEXT
        note = note.strip()
        if len(note) > LINE_MAX:
            return NOTE_TOO_LONG
        notes[found] = note
    return notes


def _clean_unpredicted(value: object) -> list[str] | str:
    if not isinstance(value, list) or not all(isinstance(v, str) for v in value):
        return UNPREDICTED_NOT_A_LIST
    lines = [v.strip() for v in value if v.strip()]
    if len(lines) > UNPREDICTED_MAX:
        return TOO_MANY_UNPREDICTED
    if any(len(v) > LINE_MAX for v in lines):
        return UNPREDICTED_TOO_LONG
    return lines


def clean_edition_day(body: dict, items: list[EditionItem]) -> dict | str:
    """The signs answered so far (any of the edition's items, the watch list included), a note
    on each, what nobody predicted and the summary; or why not."""
    signs = clean_statuses("signs", body.get("signs"), items, SignCheck.Status.values, every=False)
    if isinstance(signs, str):
        return signs
    notes = _clean_notes(body.get("notes", {}), signs)
    if isinstance(notes, str):
        return notes
    unpredicted = _clean_unpredicted(body.get("unpredicted", []))
    if isinstance(unpredicted, str):
        return unpredicted
    summary = body.get("summary", "")
    if not isinstance(summary, str):
        return SUMMARY_NOT_TEXT
    summary = summary.strip()
    if len(summary) > SUMMARY_MAX:
        return SUMMARY_TOO_LONG
    return {"signs": signs, "notes": notes, "unpredicted": unpredicted, "summary": summary}


def _open(pre_mortem: PreMortem) -> PreMortem:
    """Inside a transaction: the pre-mortem locked and read afresh; raises Closed once closed."""
    locked = PreMortem.objects.select_for_update().get(pk=pre_mortem.pk)
    if locked.closed_at is not None:
        raise Closed
    return locked


@transaction.atomic
def save_edition_day(pre_mortem: PreMortem, cleaned: dict) -> None:
    """Replaces the earlier save; raises Closed once the pre-mortem is closed."""
    locked = _open(pre_mortem)
    stage = SignCheck.Stage.EDITION_DAY
    SignCheck.objects.filter(pre_mortem=locked, stage=stage).delete()
    SignCheck.objects.bulk_create(
        SignCheck(
            pre_mortem=locked,
            edition_item_id=i,
            stage=stage,
            status=s,
            note=cleaned["notes"].get(i, ""),
        )
        for i, s in cleaned["signs"].items()
    )
    locked.unpredicted = cleaned["unpredicted"]
    locked.edition_day_summary = cleaned["summary"]
    locked.save(update_fields=["unpredicted", "edition_day_summary"])


@transaction.atomic
def finish(pre_mortem: PreMortem, now: datetime) -> None:
    """Closes the pre-mortem; raises Closed when it already is."""
    locked = _open(pre_mortem)
    locked.closed_at = now
    locked.save(update_fields=["closed_at"])


def _people(items: list[EditionItem], checks: dict[int, SignCheck], names: dict[int, str]):
    """Each contributor who raised an item whose sign came true at least partly, once, with those
    items in rank order. Only top items have authors; the watch list has none."""
    people: dict[int, list[int]] = {}
    for item in items:
        check = checks.get(item.id)
        if check is None or check.status not in CAME_TRUE:
            continue
        for person in item.raised_by:
            people.setdefault(person, []).append(item.id)
    return [{"id": p, "name": names[p], "items": ids} for p, ids in people.items()]


def edition_day_json(pre_mortem: PreMortem, press_day: PressDay) -> dict:
    """What the owner has marked on edition day, and the people behind the pieces that came
    true, for the owner alone."""
    items = list(press_day.edition_items.all())
    rows = SignCheck.objects.filter(pre_mortem=pre_mortem, stage=SignCheck.Stage.EDITION_DAY)
    checks = {r.edition_item_id: r for r in rows}
    names = dict(press_day.contributors.values_list("id", "name"))
    return {
        "closed_at": pre_mortem.closed_at.isoformat() if pre_mortem.closed_at else None,
        "signs": {
            str(i.id): {"status": checks[i.id].status, "note": checks[i.id].note}
            for i in items
            if i.id in checks
        },
        "unpredicted": pre_mortem.unpredicted,
        "summary": pre_mortem.edition_day_summary,
        "people": _people(items, checks, names),
    }
