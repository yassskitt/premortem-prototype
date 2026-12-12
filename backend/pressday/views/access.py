from collections.abc import Callable
from functools import wraps

from django.http import HttpRequest, JsonResponse

from ..models import Contributor, PressDay
from .common import WAITING_ERROR, Printed, _error, _printed_error, _waiting

# This browser's place in a press day, kept in its Django session.
CONTRIBUTOR_KEY = "contributor_id"


# The rejoin code this browser last saw; once it no longer matches, another browser holds the place.
REJOIN_CODE_KEY = "rejoin_code"


REMOVED_KEY = "removed_from"


def _signed_in(view: Callable) -> Callable:
    @wraps(view)
    def wrapper(request: HttpRequest, *args, **kwargs) -> JsonResponse:
        if not request.user.is_authenticated:
            return _error("sign in first", 401)
        return view(request, *args, **kwargs)

    return wrapper


def _facilitator_view(view: Callable, *, writes_after_print: bool) -> Callable:
    @_signed_in
    @wraps(view)
    def wrapper(request: HttpRequest, pk: int, *args, **kwargs) -> JsonResponse:
        press_day = (
            PressDay.objects.select_related("session")
            .filter(pk=pk, facilitator=request.user)
            .first()
        )
        if press_day is None:
            return _error("not found", 404)
        # A printed press day is final: no write reaches it, and one that raced the print and
        # finds it printed once it holds the lock is refused the same way.
        if request.method != "GET" and press_day.printed_at is not None and not writes_after_print:
            return _printed_error()
        try:
            return view(request, press_day, *args, **kwargs)
        except Printed:
            return _printed_error()

    return wrapper


def _own_press_day(view: Callable) -> Callable:
    """Passes the signed-in facilitator's press day; anyone else's is not found. Every write to
    a printed one is refused."""
    return _facilitator_view(view, writes_after_print=False)


def _own_press_day_printing(view: Callable) -> Callable:
    """`_own_press_day` for printing, which answers a second print itself."""
    return _facilitator_view(view, writes_after_print=True)


class _Moved:
    """This browser had a place, and another browser has since taken it with the rejoin code."""


MOVED = _Moved()


def _this_browsers_contributor(request: HttpRequest) -> Contributor | _Moved | None:
    """The contributor this browser holds. Every phone endpoint finds it through here."""
    contributor_id = request.session.get(CONTRIBUTOR_KEY)
    if contributor_id is None:
        return None
    contributor = (
        Contributor.objects.select_related("press_day__session", "seat")
        .filter(pk=contributor_id)
        .first()
    )
    if contributor is None:
        return None
    # Once printed the seat and its rejoin code are gone, and any browser that held the place
    # belonged to the same person, so the id alone finds the edition.
    if contributor.press_day.printed_at is not None:
        return contributor
    if request.session.get(REJOIN_CODE_KEY) != contributor.seat.rejoin_code:
        return MOVED
    return contributor


def _hold(request: HttpRequest, contributor: Contributor) -> None:
    request.session[CONTRIBUTOR_KEY] = contributor.id
    request.session[REJOIN_CODE_KEY] = contributor.seat.rejoin_code


def _phone_write(view: Callable) -> Callable:
    """Passes this browser's contributor; a browser without an active one is not found, and one
    still waiting to be let in is refused."""

    @wraps(view)
    def wrapper(request: HttpRequest, *args, **kwargs) -> JsonResponse:
        contributor = _this_browsers_contributor(request)
        # MOVED too: a browser cut off by a rejoin holds no contributor.
        if not isinstance(contributor, Contributor) or contributor.removed:
            return _error("not joined", 404)
        if contributor.press_day.printed_at is not None:
            return _printed_error()
        if _waiting(contributor):
            return _error(WAITING_ERROR, 409)
        try:
            return view(request, contributor, *args, **kwargs)
        except Printed:
            return _printed_error()

    return wrapper
