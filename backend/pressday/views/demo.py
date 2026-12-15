"""The demo window's API: where the story stands, "Next step" and "Restart". Development only,
and only while `manage.py demo --story` runs; otherwise not found. The browser signs in as
nobody: every actor is scripted, so a press only asks the story to move."""

from django.conf import settings
from django.http import HttpRequest, JsonResponse
from django.views.decorators.http import require_http_methods

from ..models import DemoState
from .common import _error

NOT_FOUND = "not found"
FINISHED = "The story is over. Restart to play it again."
BUSY = "The last step is still running."
PANELS = ("console", "screen", "phone", "owner")


def _running() -> DemoState | None:
    return DemoState.objects.first() if settings.DEBUG else None


def _state_json(state: DemoState) -> dict:
    return {
        "step": state.step,
        "of": state.of,
        "act": state.act,
        "actor": state.actor,
        "caption": state.label,
        "busy": state.busy or state.next_requested or state.restart_requested,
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
def demo_next(_request: HttpRequest) -> JsonResponse:
    """Asks for the next step, once: a second press waits for the first step to finish."""
    state = _running()
    if state is None:
        return _error(NOT_FOUND, 404)
    asked = DemoState.objects.filter(
        pk=state.pk, next_requested=False, restart_requested=False, busy=False, finished=False
    ).update(next_requested=True)
    state.refresh_from_db()
    if not asked:
        return _error(FINISHED if state.finished else BUSY, 409)
    return JsonResponse(_state_json(state), status=202)


@require_http_methods(["POST"])
def demo_restart(_request: HttpRequest) -> JsonResponse:
    """Asks for the story to be played again from the start, once the running step finishes."""
    state = _running()
    if state is None:
        return _error(NOT_FOUND, 404)
    DemoState.objects.filter(pk=state.pk).update(restart_requested=True)
    state.refresh_from_db()
    return JsonResponse(_state_json(state), status=202)
