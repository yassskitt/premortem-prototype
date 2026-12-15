"""The demo window's API: where the story stands, "Play", "Next step" and "Restart".

Development only, and only while `manage.py demo --story` runs; otherwise not found. The browser
signs in as nobody: every actor is scripted, so a press only asks the story to move."""

from django.conf import settings
from django.http import HttpRequest, JsonResponse
from django.views.decorators.http import require_http_methods

from ..models import DemoState
from .common import _error

NOT_FOUND = "not found"
FINISHED = "The story is over. Restart to play it again."
BUSY = "The step is still playing."
PLAYED = "This step has played. Press Next step."
NOT_PLAYED = "Play this step first."


def _running() -> DemoState | None:
    return DemoState.objects.first() if settings.DEBUG else None


def _state_json(state: DemoState) -> dict:
    return {
        "step": state.step,
        "of": state.of,
        "actor": state.actor,
        "what": state.what,
        "why": state.why,
        "note": state.note,
        "has_play": state.has_play,
        "busy": state.busy
        or state.play_requested
        or state.next_requested
        or state.restart_requested,
        "played": state.played,
        "finished": state.finished,
        "shown": state.shown,
        "panels": {name: state.panels.get(name) for name in state.shown},
    }


@require_http_methods(["GET"])
def demo_state(_request: HttpRequest) -> JsonResponse:
    state = _running()
    if state is None:
        return _error(NOT_FOUND, 404)
    return JsonResponse(_state_json(state))


def _ask(field: str, **ready: bool) -> JsonResponse:
    """Asks the story for one press, only while nothing else is asked for or running."""
    state = _running()
    if state is None:
        return _error(NOT_FOUND, 404)
    asked = DemoState.objects.filter(
        pk=state.pk,
        play_requested=False,
        next_requested=False,
        restart_requested=False,
        busy=False,
        **ready,
    ).update(**{field: True})
    state.refresh_from_db()
    if asked:
        return JsonResponse(_state_json(state), status=202)
    idle = not (
        state.busy or state.play_requested or state.next_requested or state.restart_requested
    )
    if not idle:
        return _error(BUSY, 409)
    if state.finished:
        return _error(FINISHED, 409)
    return _error(PLAYED if state.played else NOT_PLAYED, 409)


@require_http_methods(["POST"])
def demo_play(_request: HttpRequest) -> JsonResponse:
    """Plays the step shown, once."""
    return _ask("play_requested", played=False)


@require_http_methods(["POST"])
def demo_next(_request: HttpRequest) -> JsonResponse:
    """Lands on the next step, once the one shown has played."""
    return _ask("next_requested", played=True, finished=False)


@require_http_methods(["POST"])
def demo_restart(_request: HttpRequest) -> JsonResponse:
    """Asks for the story to be played again from the start, once the running step finishes."""
    state = _running()
    if state is None:
        return _error(NOT_FOUND, 404)
    DemoState.objects.filter(pk=state.pk).update(restart_requested=True)
    state.refresh_from_db()
    return JsonResponse(_state_json(state), status=202)
