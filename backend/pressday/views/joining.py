"""Who may join a press day: the rule alone, on plain values, apart from the request and the
database that the join route reads and writes."""

from collections.abc import Collection, Iterable
from dataclasses import dataclass

from ..models import LAST_PHASE

REMOVED_ERROR = "The facilitator removed you from this press day."
EMAIL_TAKEN_ERROR = "That email already has a place here. If it's yours, enter your rejoin code."


@dataclass(frozen=True)
class Member:
    """A contributor of the room, as the rule sees them."""

    id: int
    name: str
    email: str
    removed: bool


@dataclass(frozen=True)
class AlreadyHere:
    """This browser already holds a place in the room."""


@dataclass(frozen=True)
class Refuse:
    status: int
    error: str
    # The taken-email answer, which asks the phone for a rejoin code.
    needs_rejoin_code: bool = False
    # Whether the route stores the browser's removed list before answering.
    remembers_removed: bool = False


@dataclass(frozen=True)
class Rejoin:
    """The email has a place here and a rejoin code came with it."""

    contributor_id: int


@dataclass(frozen=True)
class Create:
    """A new contributor joins."""


Decision = AlreadyHere | Refuse | Rejoin | Create


def join_decision(
    *,
    press_day_id: int,
    current_id: int | None,
    removed_from: Collection[int],
    room: Iterable[Member],
    phase: str,
    name: str,
    email: str,
    rejoin_code: str | None,
) -> Decision:
    """Whether this browser joins, rejoins or is refused. `removed_from` holds every press day
    this browser was removed from, its current contributor's included."""
    everyone = list(room)
    if press_day_id in removed_from:
        return Refuse(403, REMOVED_ERROR)
    if current_id is not None and any(m.id == current_id for m in everyone):
        return AlreadyHere()

    holder = next((m for m in everyone if m.email == email), None)
    # From any browser: the email is who the facilitator removed.
    if holder is not None and holder.removed:
        return Refuse(403, REMOVED_ERROR)
    if rejoin_code is not None and holder is None:
        return Refuse(400, "Nobody here has that email")
    if holder is not None and rejoin_code is None:
        return Refuse(400, EMAIL_TAKEN_ERROR, needs_rejoin_code=True)
    if holder is not None:
        return Rejoin(holder.id)

    if any(not m.removed and m.name.casefold() == name.casefold() for m in everyone):
        return Refuse(
            400, "Someone here already has that name. Add an initial.", remembers_removed=True
        )
    if phase == LAST_PHASE:
        return Refuse(409, "This press day has finished.", remembers_removed=True)
    return Create()


def is_owners_email(email: str, owner_username: str) -> bool:
    """Whether a contributor's email is the account that prepared the pre-mortem. Both are stored
    lower-cased; an owner's username is their email."""
    return email.lower() == owner_username.lower()


def _name_keys(name: str) -> set[str]:
    full = name.strip().casefold()
    return {full, full.split()[0]} if full else set()


def is_listed(name: str, room: list[str]) -> bool:
    """Whether a joiner's name, or its first word, matches a room-list name or its first word,
    ignoring case."""
    keys = _name_keys(name)
    return any(keys & _name_keys(member) for member in room)
