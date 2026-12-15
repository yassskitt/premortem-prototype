"""What makes a story fit to save: its fields and the date and status rules D4-D6.

Takes plain values and returns either the cleaned story or the reason it is refused.
"""

import re
from datetime import date

from .models import DECISION_MAX, NAME_MAX, REASON_MAX, SUCCESS_MAX, PreMortem

ISO_DATE = re.compile(r"\d{4}-\d{2}-\d{2}")
MIN_REASON = 3
TEXT_FIELDS = (("name", NAME_MAX), ("decision", DECISION_MAX), ("success", SUCCESS_MAX))
DATE_FIELDS = ("commitment_date", "edition_date")

COMMIT_NOT_AHEAD = "The commitment date must be after today."
EDITION_NOT_AFTER = "The edition date must be after the commitment date."
REASON_NEEDED = "A committed decision needs a reason of at least 3 characters."


def parse_date(value: object) -> date | None:
    if not isinstance(value, str) or not ISO_DATE.fullmatch(value):
        return None
    try:
        return date.fromisoformat(value)
    except ValueError:  # the right shape, but no such day
        return None


def clean_story(data: object, today: date) -> dict | str:
    """The story's fields, trimmed and parsed, or the error to refuse it with."""
    if not isinstance(data, dict):
        return "story must be a JSON object"
    story: dict = {}
    for field, limit in TEXT_FIELDS:
        value = data.get(field)
        text = value.strip() if isinstance(value, str) else ""
        if not 1 <= len(text) <= limit:
            return f"story.{field} must be 1-{limit} characters"
        story[field] = text
    for field in DATE_FIELDS:
        day = parse_date(data.get(field))
        if day is None:
            return f"story.{field} must be a date as YYYY-MM-DD"
        story[field] = day
    status = data.get("status")
    if status not in PreMortem.Status.values:
        return "story.status must be one of " + ", ".join(PreMortem.Status.values)
    story["status"] = status
    reason = data.get("committed_reason")
    if not isinstance(reason, str) or len(reason.strip()) > REASON_MAX:
        return f"story.committed_reason must be text of at most {REASON_MAX} characters"
    story["committed_reason"] = reason.strip()

    if story["commitment_date"] <= today:
        return COMMIT_NOT_AHEAD
    if story["edition_date"] <= story["commitment_date"]:
        return EDITION_NOT_AFTER
    if status == PreMortem.Status.COMMITTED and len(story["committed_reason"]) < MIN_REASON:
        return REASON_NEEDED
    return story
