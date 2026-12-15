"""The facilitator's side of a pre-mortem whose invite they accepted: what they facilitate, the
practice run and confirming the setup. Each answer is built from an allow-list: the room by name
and team, the owner by display name, never a relationship, an email or a username."""

from collections.abc import Callable
from functools import wraps

from django.conf import settings
from django.db import IntegrityError, transaction
from django.http import HttpRequest, JsonResponse
from django.utils import timezone
from django.views.decorators.http import require_http_methods

from config.http import json_object
from pressday.models import PressDay, open_press_day

from . import proofs
from .access import facilitating
from .invites import holds
from .models import FacilitatorInvite, PreMortem
from .roles import needed as roles_needed
from .schedule import story_passed
from .views import _budget, _error, _owner, _press_fields, _when, schedule_open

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


def _needed(pre_mortem: PreMortem, invite: FacilitatorInvite) -> list[str]:
    """The prep checks Needed today, as opening the room reruns them."""
    n, minutes = _budget(pre_mortem)
    room = list(pre_mortem.room.values_list("name", flat=True))
    press = None
    if pre_mortem.press_date is not None:
        press = (pre_mortem.press_date, pre_mortem.press_minutes, minutes)
    return proofs.needed(
        timezone.localdate(),
        pre_mortem.commitment_date,
        n,
        roles_needed(invite.name, invite.sign_in, _owner(pre_mortem), room),
        press,
    )


def _press_day(pre_mortem: PreMortem) -> dict | None:
    """The press day opened from this pre-mortem; its join code and phase are null once printed."""
    press_day = PressDay.objects.filter(pre_mortem=pre_mortem).select_related("session").first()
    if press_day is None:
        return None
    session = getattr(press_day, "session", None)
    return {
        "id": press_day.pk,
        "screen_url": f"/screen/{press_day.screen_token}/",
        "phase": session.phase if session else None,
        "join_code": session.join_code if session else None,
    }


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
        "pledged_at": _when(pre_mortem.pledged_at),
        "facilitator_name": invite.name,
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
        "needed": _needed(pre_mortem, invite),
        "open_holds": [c for c in schedule_open(pre_mortem) if c != "S1"],
        "press_day": _press_day(pre_mortem),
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


def _opened(press_day: PressDay, status: int) -> JsonResponse:
    body = {"press_day": press_day.pk, "screen_url": f"/screen/{press_day.screen_token}/"}
    return JsonResponse(body, status=status)


@require_http_methods(["POST"])
@_facilitated
def press_day(request: HttpRequest, pre_mortem: PreMortem) -> JsonResponse:
    """Opens the press day from the pre-mortem's story, once; opening it again answers the same."""
    existing = PressDay.objects.filter(pre_mortem=pre_mortem).first()
    if existing is not None:
        return _opened(existing, 200)
    with transaction.atomic():
        locked = PreMortem.objects.select_for_update().select_related("owner").get(pk=pre_mortem.pk)
        invite = locked.invites.filter(accepted_by=request.user).first()
        if invite is None:
            return JsonResponse({"error": "not found"}, status=404)
        refused = proofs.refusal(
            timezone.localdate(),
            locked.press_date,
            invite.confirmed_at is not None,
            _needed(locked, invite),
        )
        if refused:
            return _error(refused)
        try:
            opened = open_press_day(
                request.user,
                locked.name,
                locked.edition_date,
                locked.decision,
                locked.success,
                pre_mortem=locked,
                facilitator_name=invite.name,
            )
        except IntegrityError:
            opened = None
    if opened is None:
        return _opened(PressDay.objects.get(pre_mortem=pre_mortem), 200)
    return _opened(opened, 201)
