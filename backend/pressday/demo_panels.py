"""The demo window's read-only panels: a request from the phone or owner panel is served with that
scripted actor's session, so each panel shows what its actor sees while the window's own browser
stays signed in as the facilitator. Development only, and only for reads: a panel can never act
as the actor it shows.

Sits before SessionMiddleware, which reads the swapped cookie, and strips every cookie from the
response, so the browser's own session is never replaced.
"""

from collections.abc import Callable

from django.conf import settings
from django.http import HttpRequest, HttpResponse, JsonResponse

from .models import DemoState

HEADER = "HTTP_X_DEMO_PANEL"
READS = ("GET", "HEAD")
READ_ONLY = "A demo panel only reads."


class DemoPanelMiddleware:
    def __init__(self, get_response: Callable[[HttpRequest], HttpResponse]) -> None:
        self.get_response = get_response

    def __call__(self, request: HttpRequest) -> HttpResponse:
        panel = request.META.get(HEADER)
        if not settings.DEBUG or panel is None:
            return self.get_response(request)
        state = DemoState.objects.first()
        if state is None:
            return self.get_response(request)
        if request.method not in READS:
            return JsonResponse({"error": READ_ONLY}, status=403)
        key = state.sessions.get(panel)
        if isinstance(key, str):
            request.COOKIES = {**request.COOKIES, settings.SESSION_COOKIE_NAME: key}
        response = self.get_response(request)
        response.cookies.clear()
        return response
