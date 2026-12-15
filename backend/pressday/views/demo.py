"""The demo window's API: where the story stands, and the window's "Next step". Development only,
and only while `manage.py demo --story` runs; otherwise not found."""

from django.conf import settings
from django.http import HttpRequest, JsonResponse
from django.views.decorators.http import require_http_methods

from ..demo import FACILITATOR
from ..models import DemoState
from .common import _error

NOT_FOUND = "not found"
SIGN_IN = f"Sign in as {FACILITATOR} in the console first."
WAITING = "The console's turn: carry on there."
FINISHED = "The story is over."
BUSY = "The owner is still on the last step."
PANELS = ("console", "screen", "phone", "owner")


def _running() -> DemoState | None:
    return DemoState.objects.first() if settings.DEBUG else None


def _state_json(state: DemoState) -> dict:
    return {
        "step": state.step,
        "label": state.label,
        "waiting_on_console": state.waiting_on_console,
        "finished": state.finished,
        "panels": {name: state.panels.get(name) for name in PANELS},
    }


@require_http_methods(["GET"])
def demo_state(_request: HttpRequest) -> JsonResponse:
    state = _running()
    if state is None:
        return _error(NOT_FOUND, 404)
    return JsonResponse(_state_json(state))


@require_http_methods(["POST"])
def demo_next(request: HttpRequest) -> JsonResponse:
    """Asks for the owner's next step, once: a second press waits for the first to be done."""
    state = _running()
    if state is None:
        return _error(NOT_FOUND, 404)
    if request.user.get_username() != FACILITATOR:
        return _error(SIGN_IN, 403)
    asked = DemoState.objects.filter(
        pk=state.pk, next_requested=False, waiting_on_console=False, finished=False
    ).update(next_requested=True)
    if not asked:
        state.refresh_from_db()
        reason = FINISHED if state.finished else WAITING if state.waiting_on_console else BUSY
        return _error(reason, 409)
    state.refresh_from_db()
    return JsonResponse(_state_json(state), status=202)
