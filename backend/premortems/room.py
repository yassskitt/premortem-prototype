"""What makes a room fit to save: its people, and the size rules C1 and C3 with the estimate.

Takes plain values and returns either the cleaned room or the reason it is refused. The owner is
one of the people, so a room's size counts them as well as everyone listed.
"""

from .models import NAME_MAX, REASON_MAX, TEAM_MAX, RoomMember

MAX_MEMBERS = 30
MIN_PEOPLE = 4
HOLD_AT = 9
MIN_REASON = 3
BASE_MINUTES = 31
MINUTES_EACH = 4

OWNERS_NAME = "You're already in the room as its owner. List the other people."
HOLD_NEEDS_REASON = "A room of {n} is a Hold. Say why you keep everyone, in 3 or more characters."


def people(members: int) -> int:
    """How many are in the room: everyone listed and the owner."""
    return members + 1


def estimate(n: int) -> int:
    """The session's estimated length in minutes for `n` people."""
    return BASE_MINUTES + MINUTES_EACH * n


def too_few(n: int) -> str | None:
    """C1: under 4 people, the reason the room can't be saved yet."""
    if n >= MIN_PEOPLE:
        return None
    return f"Totals need 4 or more answers. Add {MIN_PEOPLE - n} more."


def is_hold(n: int) -> bool:
    """C3: 9 or more people won't fit in an hour."""
    return n >= HOLD_AT


def _text(value: object) -> str | None:
    return value.strip() if isinstance(value, str) else None


def _member(data: object) -> dict | str:
    if not isinstance(data, dict):
        return "each member must be a JSON object"
    name = _text(data.get("name"))
    if name is None or not 1 <= len(name) <= NAME_MAX:
        return f"each member's name must be 1-{NAME_MAX} characters"
    team = data.get("team")
    if not isinstance(team, str) or len(team.strip()) > TEAM_MAX:
        return f"each member's team must be text of at most {TEAM_MAX} characters"
    relationship = data.get("relationship")
    if relationship not in RoomMember.Relationship.values:
        return "each member's relationship must be one of " + ", ".join(
            RoomMember.Relationship.values
        )
    member_id = data.get("id")
    if member_id is not None and (not isinstance(member_id, int) or isinstance(member_id, bool)):
        return "each member's id must be an integer"
    return {"id": member_id, "name": name, "team": team.strip(), "relationship": relationship}


def _members(data: object, owner_name: str) -> list[dict] | str:
    if not isinstance(data, list) or len(data) > MAX_MEMBERS:
        return f"members must be a list of at most {MAX_MEMBERS}"
    members = []
    names = set()
    ids = set()
    for item in data:
        member = _member(item)
        if isinstance(member, str):
            return member
        key = member["name"].casefold()
        if key == owner_name.strip().casefold():
            return OWNERS_NAME
        if key in names:
            return f"{member['name']} is in the room twice."
        if member["id"] is not None and member["id"] in ids:
            return "each member's id may appear only once"
        names.add(key)
        ids.add(member["id"])
        members.append(member)
    return members


def clean_room(data: dict, owner_name: str) -> dict | str:
    """The room's members, trimmed and in order, and its hold reason, or the error to refuse it."""
    members = _members(data.get("members"), owner_name)
    if isinstance(members, str):
        return members
    reason = data.get("hold_reason")
    if not isinstance(reason, str) or len(reason.strip()) > REASON_MAX:
        return f"hold_reason must be text of at most {REASON_MAX} characters"
    n = people(len(members))
    refused = too_few(n)
    if refused:
        return refused
    if not is_hold(n):
        return {"members": members, "hold_reason": ""}
    if len(reason.strip()) < MIN_REASON:
        return HOLD_NEEDS_REASON.format(n=n)
    return {"members": members, "hold_reason": reason.strip()}
