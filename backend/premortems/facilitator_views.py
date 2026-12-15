"""The facilitator's side of a pre-mortem whose invite they accepted: what they facilitate, the
practice run and confirming the setup. Each answer is built from an allow-list: the room by name
and team, the owner by display name, never a relationship, an email or a username."""

from collections.abc import Callable
from functools import wraps

from django.conf import settings
from django.http import HttpRequest, JsonResponse
from django.utils import timezone
from django.views.decorators.http import require_http_methods

from config.http import json_object

from .access import facilitating
from .invites import holds
from .models import FacilitatorInvite, PreMortem
from .schedule import story_passed
from .views import _budget, _error, _press_fields, _when

PRACTICE = "practice must be done or skipped"
CONFIRM = "confirm must be true"


def _invite_of(pre_mortem: PreMortem, user) -> FacilitatorInvite:
    return pre_mortem.invites.get(accepted_by=user)


def _summary(pre_mortem: PreMortem, user) -> dict:
    start = pre_mortem.press_start
    return {
        "id": pre_mortem.pk,
        "name": pre_mortem.name,
        "owner": pre_mortem.owner.first_name,
        "press_date": _when(pre_mortem.press_date),
        "press_start": start.strftime("%H:%M") if start else None,
        "press_minutes": pre_mortem.press_minutes,
        "n": _budget(pre_mortem)[0],
        "confirmed": _invite_of(pre_mortem, user).confirmed_at is not None,
    }


def _holds(pre_mortem: PreMortem) -> list[dict]:
    """The holds the owner kept, D6, C3, R3 and R4, then S2 and S3 for the press day."""
    skeptic = pre_mortem.skeptic.name if pre_mortem.skeptic else None
    outsider = pre_mortem.outsider.name if pre_mortem.outsider else None
    committed = pre_mortem.status == PreMortem.Status.COMMITTED
    kept = holds(
        pre_mortem.committed_reason if committed else None,
        pre_mortem.room_hold_reason,
        skeptic,
        pre_mortem.skeptic_reason,
        outsider,
        pre_mortem.outsider_reason,
    )
    for check, reason in (("S2", pre_mortem.gap_reason), ("S3", pre_mortem.length_reason)):
        if reason:
            kept.append({"id": check, "reason": reason})
    return kept


def _detail(pre_mortem: PreMortem, user) -> dict:
    invite = _invite_of(pre_mortem, user)
    n, minutes = _budget(pre_mortem)
    return {
        "id": pre_mortem.pk,
        "name": pre_mortem.name,
        "decision": pre_mortem.decision,
        "success": pre_mortem.success,
        "commitment_date": pre_mortem.commitment_date.isoformat(),
        "edition_date": pre_mortem.edition_date.isoformat(),
        "owner": pre_mortem.owner.first_name,
        "pledged": pre_mortem.pledged_at is not None,
        "room": [
            {"name": m.name, "team": m.team} for m in pre_mortem.room.order_by("position", "pk")
        ],
        "skeptic": pre_mortem.skeptic.name if pre_mortem.skeptic else None,
        "outsider": pre_mortem.outsider.name if pre_mortem.outsider else None,
        "holds": _holds(pre_mortem),
        "schedule": {**_press_fields(pre_mortem), "n": n, "budget_minutes": minutes},
        "practice": invite.practice,
        "confirmed_at": _when(invite.confirmed_at),
        "story_passed": story_passed(pre_mortem.commitment_date, timezone.localdate()),
        "writing_seconds": settings.WRITING_SECONDS,
    }


def _facilitated(view: Callable) -> Callable:
    """Passes a pre-mortem this account facilitates to the view; any other is not found."""

    @wraps(view)
    def wrapper(request: HttpRequest, pk: int) -> JsonResponse:
        if not request.user.is_authenticated:
            return JsonResponse({"error": "sign in first"}, status=401)
        pre_mortem = (
            facilitating(request.user)
            .select_related("owner", "skeptic", "outsider")
            .filter(pk=pk)
            .first()
        )
        if pre_mortem is None:
            return JsonResponse({"error": "not found"}, status=404)
        return view(request, pre_mortem)

    return wrapper


@require_http_methods(["GET"])
def collection(request: HttpRequest) -> JsonResponse:
    """The pre-mortems this account facilitates, newest first."""
    if not request.user.is_authenticated:
        return JsonResponse({"error": "sign in first"}, status=401)
    found = facilitating(request.user).select_related("owner").order_by("-created_at", "-pk")
    return JsonResponse({"pre_mortems": [_summary(p, request.user) for p in found]})


@require_http_methods(["GET"])
@_facilitated
def detail(request: HttpRequest, pre_mortem: PreMortem) -> JsonResponse:
    return JsonResponse(_detail(pre_mortem, request.user))


@require_http_methods(["POST"])
@_facilitated
def practice(request: HttpRequest, pre_mortem: PreMortem) -> JsonResponse:
    """Records the practice run done or skipped; either replaces the other."""
    data = json_object(request)
    value = data.get("practice") if data is not None else None
    if value not in FacilitatorInvite.Practice.values:
        return _error(PRACTICE)
    pre_mortem.invites.filter(accepted_by=request.user).update(practice=value)
    return JsonResponse(_detail(pre_mortem, request.user))


@require_http_methods(["POST"])
@_facilitated
def confirm(request: HttpRequest, pre_mortem: PreMortem) -> JsonResponse:
    """Records that the facilitator confirmed the setup; the first time confirmed stays."""
    data = json_object(request)
    if data is None or data.get("confirm") is not True:
        return _error(CONFIRM)
    pre_mortem.invites.filter(accepted_by=request.user, confirmed_at__isnull=True).update(
        confirmed_at=timezone.now()
    )
    return JsonResponse(_detail(pre_mortem, request.user))
