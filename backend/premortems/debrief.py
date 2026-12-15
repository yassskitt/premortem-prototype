"""The owner's private debrief of a printed press day: the edition, the room's totals and counts,
who raised each top item, and the dates of the next editions."""

from datetime import date, datetime, timedelta

from pressday.models import EditionItem, PressDay

from .check_ins import check_ins_json
from .edition_day import edition_day_json
from .invites import first_word
from .models import PreMortem
from .schedule import LEAD_DAYS

# Follow-ups go out the day after press day; the follow-up edition is two weeks on.
FOLLOW_UPS_AFTER_DAYS = 1
FOLLOW_UP_EDITION_AFTER_DAYS = 14


def follow_up_edition(press_date: date) -> date:
    return press_date + timedelta(days=FOLLOW_UP_EDITION_AFTER_DAYS)


def next_editions(press_date: date, commitment_date: date, edition_date: date) -> dict:
    """The four dates after press day, counted from the locked press date so they read the same
    in every time zone."""
    return {
        "follow_ups": (press_date + timedelta(days=FOLLOW_UPS_AFTER_DAYS)).isoformat(),
        "follow_up_edition": follow_up_edition(press_date).isoformat(),
        "go_no_go": (commitment_date - timedelta(days=LEAD_DAYS)).isoformat(),
        "edition_day": edition_date.isoformat(),
    }


def editions_of(pre_mortem: PreMortem, press_day: PressDay) -> dict:
    return next_editions(pre_mortem.press_date, pre_mortem.commitment_date, press_day.edition_date)


def follow_ups_late(press_date: date, sent_at: datetime | None, today: date) -> bool:
    """K1: the follow-ups are due by the end of the day after press day."""
    return sent_at is None and today > press_date + timedelta(days=FOLLOW_UPS_AFTER_DAYS)


def follow_ups(pre_mortem: PreMortem, today: date) -> dict:
    """Whether the owner has marked the follow-ups as sent, whether K1 is up, and the date of
    the follow-up edition that comes next."""
    sent_at = pre_mortem.follow_ups_sent_at
    press_date = pre_mortem.press_date
    return {
        "sent_at": sent_at.isoformat() if sent_at else None,
        "late": follow_ups_late(press_date, sent_at, today),
        "follow_up_edition": follow_up_edition(press_date).isoformat(),
    }


def owner_join_name(press_day: PressDay, pre_mortem: PreMortem) -> str:
    """The name the owner joined press day with, which fixes were assigned by; the first word of
    the account's name when no contributor is marked as the owner any more."""
    if press_day.owner is not None:
        return press_day.owner.name
    return first_word(pre_mortem.owner.first_name, "")


def _item(item: EditionItem, names: dict[int, str]) -> dict:
    return {
        "id": item.id,
        "rank": item.rank,
        "title": item.title,
        "fix": item.fix,
        "accepted": item.accepted,
        "sign": item.sign,
        "owner_name": item.owner_name,
        "watch": item.watch,
        "raised_by": [{"id": i, "name": names[i]} for i in item.raised_by],
    }


def printed_press_day(pre_mortem: PreMortem) -> PressDay | None:
    """The press day opened from the pre-mortem, once it has printed."""
    return pre_mortem.press_days.filter(printed_at__isnull=False).first()


def debrief_json(pre_mortem: PreMortem, press_day: PressDay, today: date) -> dict:
    """The debrief of a printed press day. Only counts and totals of how the room went; the
    one thing kept by person is who raised each top item, for the owner alone."""
    items = list(press_day.edition_items.all())
    names = dict(press_day.contributors.values_list("id", "name"))
    kept = press_day.contributors.filter(removed=False).count()
    metrics = press_day.metrics
    return {
        "decision_name": press_day.decision_name,
        "commitment_date": pre_mortem.commitment_date.isoformat(),
        "press_date": pre_mortem.press_date.isoformat(),
        "owner_name": owner_join_name(press_day, pre_mortem),
        "call": press_day.owners_call or None,
        "items": [_item(i, names) for i in items],
        "totals": press_day.totals,
        "off_the_record": metrics["notes"]["deleted_unshared"],
        "shared": metrics["notes"]["shared"],
        "contributors": kept,
        "measures": {
            # Records printed before this count was kept have none.
            "after_prompt": metrics["notes"].get("after_prompt"),
            "new_voices": metrics["new_voices"],
            "plan_changes": sum(not i.watch and not i.accepted for i in items),
        },
        "dates": editions_of(pre_mortem, press_day),
        "follow_ups": follow_ups(pre_mortem, today),
        "check_ins": check_ins_json(pre_mortem),
        "edition_day": edition_day_json(pre_mortem, press_day),
    }
