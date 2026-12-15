from django.contrib.auth import authenticate, get_user_model, login, logout
from django.http import HttpRequest, JsonResponse
from django.views.decorators.csrf import ensure_csrf_cookie
from django.views.decorators.http import require_http_methods

from config.http import json_object

MAX_USERNAME_LENGTH = 150
MAX_PASSWORD_LENGTH = 1024
# One message for a wrong password, an unknown user and an inactive one, so a failed sign-in
# doesn't reveal which usernames exist.
WRONG_DETAILS = "Username or password is wrong."


def _is_text(value: object, max_length: int) -> bool:
    return isinstance(value, str) and 1 <= len(value) <= max_length


def _signed_in_as(request: HttpRequest) -> str | None:
    return request.user.get_username() if request.user.is_authenticated else None


@ensure_csrf_cookie
@require_http_methods(["GET"])
def csrf(_request: HttpRequest) -> JsonResponse:
    """Sets the CSRF cookie so the single-page app can echo it back in a header."""
    return JsonResponse({"ok": True})


def _is_facilitator(request: HttpRequest) -> bool:
    """Staff (what `make facilitator` creates) or anyone who has created a press day."""
    user = request.user
    return user.is_authenticated and (user.is_staff or user.press_days.exists())


@require_http_methods(["GET"])
def me(request: HttpRequest) -> JsonResponse:
    name = request.user.first_name if request.user.is_authenticated else ""
    return JsonResponse(
        {
            "username": _signed_in_as(request),
            "name": name or None,
            "facilitator": _is_facilitator(request),
        }
    )


@require_http_methods(["POST"])
def sign_in(request: HttpRequest) -> JsonResponse:
    data = json_object(request)
    if data is None:
        return JsonResponse({"error": "body must be a JSON object"}, status=400)
    username, password = data.get("username"), data.get("password")
    if not _is_text(username, MAX_USERNAME_LENGTH):
        return JsonResponse({"error": "username must be 1-150 characters"}, status=400)
    if not _is_text(password, MAX_PASSWORD_LENGTH):
        return JsonResponse({"error": "password must be 1-1024 characters"}, status=400)

    # Accounts store usernames NFKC-normalised, so normalise what was typed the same way.
    username = get_user_model().normalize_username(username)
    user = authenticate(request, username=username, password=password)
    if user is None:
        return JsonResponse({"error": WRONG_DETAILS}, status=401)
    login(request, user)
    return JsonResponse({"username": user.get_username()})


@require_http_methods(["POST"])
def sign_out(request: HttpRequest) -> JsonResponse:
    logout(request)
    return JsonResponse({"username": None})
