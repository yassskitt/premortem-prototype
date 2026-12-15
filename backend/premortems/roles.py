"""Who runs the room and who is tagged in it: the facilitator, the skeptic and the outsider.

R1 and R2 keep the facilitator neutral: not the owner, and not someone in the room. R3 and R4 ask
for a skeptic and an outsider, or a reason to go without. Takes plain values and returns the
cleaned roles, the checks that fail, or the reason to refuse.
"""

from datetime import datetime, timedelta

from .invites import sign_in_key
from .models import FACILITATOR_MAX, REASON_MAX
from .room import MIN_REASON, people, too_few

INVITE_DAYS = 14

OWN_PLAN = "You can't facilitate your own plan."
CONTRIBUTOR = "{name} is a contributor. Facilitators don't write, vote or rate."
NOT_IN_ROOM = "{role} must be someone in this room."
REMOVE_TAGGED = "{name} is tagged as the {role}. Untag them before removing them."
REMOVE_TOO_FEW = "Removing {name} would leave the room too small. {refusal}"
GO_WITHOUT = "No {role} named. Say why you go without one, in 3 or more characters."


def _key(text: str) -> str:
    return text.strip().casefold()


def is_owner(name: str, sign_in: str, owner_name: str, owner_sign_in: str) -> bool:
    """R1: the sign-in is the owner's, or the name is the owner's full name or first word."""
    if sign_in_key(sign_in) == sign_in_key(owner_sign_in):
        return True
    full = _key(owner_name)
    return bool(full) and _key(name) in (full, full.split()[0])


def contributor(name: str, room: list[str]) -> str | None:
    """R2: the room member whose whole name the facilitator's matches, if any."""
    return next((member for member in room if _key(member) == _key(name)), None)


def needed(name: str, sign_in: str, owner: tuple[str, str], room: list[str]) -> list[str]:
    """The ids of R1 and R2 that fail for this facilitator; `owner` is its name and sign-in."""
    failing = []
    if is_owner(name, sign_in, *owner):
        failing.append("R1")
    if contributor(name, room) is not None:
        failing.append("R2")
    return failing


def invite_state(
    accepted_at: datetime | None, declined_at: datetime | None, expires_at: datetime, now: datetime
) -> str:
    """Accepted and declined stand whatever the date; only an open invite runs out."""
    if accepted_at is not None:
        return "accepted"
    if declined_at is not None:
        return "declined"
    return "expired" if now > expires_at else "invited"


def expires(created_at: datetime) -> datetime:
    return created_at + timedelta(days=INVITE_DAYS)


def keeps_invite(state: str, current: tuple[str, str], facilitator: dict) -> bool:
    """An invite still open or accepted is kept when the same person, by name and sign-in, is
    named again."""
    same = (_key(current[0]), _key(current[1])) == (
        _key(facilitator["name"]),
        _key(facilitator["sign_in"]),
    )
    return same and state in ("invited", "accepted")


def _text(value: object, limit: int) -> str | None:
    if not isinstance(value, str) or not 1 <= len(value.strip()) <= limit:
        return None
    return value.strip()


def _member_id(value: object) -> int | None | str:
    """The id, None when absent, or "bad" when it isn't an integer."""
    if value is None:
        return None
    if not isinstance(value, int) or isinstance(value, bool):
        return "bad"
    return value


def _facilitator(data: object) -> dict | str:
    if not isinstance(data, dict):
        return "facilitator must be a JSON object"
    name = _text(data.get("name"), FACILITATOR_MAX)
    if name is None:
        return f"the facilitator's name must be 1-{FACILITATOR_MAX} characters"
    sign_in = _text(data.get("sign_in"), FACILITATOR_MAX)
    if sign_in is None:
        return f"the facilitator's sign-in must be 1-{FACILITATOR_MAX} characters"
    return {"name": name, "sign_in": sign_in}


def _tag(data: dict, role: str) -> tuple[int | None, str] | str:
    """The member tagged as `role` and the reason to go without, or the error."""
    member = _member_id(data.get(f"{role}_id"))
    if member == "bad":
        return f"{role}_id must be an integer or null"
    reason = data.get(f"{role}_reason")
    if not isinstance(reason, str) or len(reason.strip()) > REASON_MAX:
        return f"{role}_reason must be text of at most {REASON_MAX} characters"
    if member is not None:
        return member, ""  # type: ignore[return-value]
    if len(reason.strip()) < MIN_REASON:
        return GO_WITHOUT.format(role=role)
    return None, reason.strip()


def clean_roles(data: dict) -> dict | str:
    """The roles as sent, trimmed, or the error to refuse them with. Who is in the room is checked
    by `check_room`, against the room as it stands when the save holds its lock."""
    facilitator = _facilitator(data.get("facilitator"))
    if isinstance(facilitator, str):
        return facilitator
    cleaned: dict = {"facilitator": facilitator}
    for role in ("skeptic", "outsider"):
        tag = _tag(data, role)
        if isinstance(tag, str):
            return tag
        cleaned[f"{role}_id"], cleaned[f"{role}_reason"] = tag
    remove = _member_id(data.get("remove_member_id"))
    if remove == "bad":
        return "remove_member_id must be an integer or null"
    cleaned["remove_member_id"] = remove
    return cleaned


def _check_removal(roles: dict, room: dict[int, str]) -> str | None:
    remove = roles["remove_member_id"]
    if remove is None:
        return None
    if remove not in room:
        return NOT_IN_ROOM.format(role="The person to remove")
    for role in ("skeptic", "outsider"):
        if roles[f"{role}_id"] == remove:
            return REMOVE_TAGGED.format(name=room[remove], role=role)
    refusal = too_few(people(len(room) - 1))
    if refusal:
        return REMOVE_TOO_FEW.format(name=room[remove], refusal=refusal)
    return None


def check_room(roles: dict, room: dict[int, str], owner: tuple[str, str]) -> str | None:
    """The reason the roles can't be saved against this room (member id to name) and owner
    (name, sign-in), or None. The member to remove is taken out before R2 is checked."""
    for role in ("skeptic", "outsider"):
        member = roles[f"{role}_id"]
        if member is not None and member not in room:
            return NOT_IN_ROOM.format(role=role.capitalize())
    refused = _check_removal(roles, room)
    if refused:
        return refused
    facilitator = roles["facilitator"]
    if is_owner(facilitator["name"], facilitator["sign_in"], *owner):
        return OWN_PLAN
    staying = [name for pk, name in room.items() if pk != roles["remove_member_id"]]
    match = contributor(facilitator["name"], staying)
    if match is not None:
        return CONTRIBUTOR.format(name=match)
    return None
