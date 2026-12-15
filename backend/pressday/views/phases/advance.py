from ...models import PressDay
from ..common import (
    CORRECTION_PHASE,
    SHARING_PHASE,
    VOTING_PHASE,
    WRITING_PHASE,
    _prompt_at_seconds_left,
    _seconds_left,
)
from .correction import _missing, _top_items
from .round import _speaker_id


def advance_refusals(press_day: PressDay, showing: str) -> list[str]:
    """Why the facilitator may not move on from `showing`, in the order the console lists them;
    empty when the phase may end. Reads the press day as given, so a caller about to advance
    passes it locked."""
    session = press_day.session
    if session.phase != showing:
        return []
    refusals = []
    if showing == WRITING_PHASE:
        # From the prompt on, writing may end early; before it, everyone still gets the prompt.
        if (_seconds_left(press_day) or 0) > _prompt_at_seconds_left():
            refusals.append("Writing time isn't over")
        if press_day.owner_id is None:
            refusals.append("Mark the owner first")
    if showing == SHARING_PHASE and _speaker_id(session) is not None:
        refusals.append("The sharing round isn't over")
    if showing == VOTING_PHASE:
        if not session.revealed:
            refusals.append("Reveal the votes first")
        elif session.top_items is None:
            refusals.append("Break the tie first")
    if showing == CORRECTION_PHASE and any(_missing(item) for item in _top_items(press_day)):
        refusals.append("Not ready to print")
    return refusals
