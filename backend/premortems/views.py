from collections.abc import Callable
from functools import wraps

from django.contrib.auth import get_user_model, login
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError
from django.core.validators import validate_email
from django.db import IntegrityError, transaction
from django.http import HttpRequest, JsonResponse
from django.utils import timezone
from django.views.decorators.http import require_http_methods

from accounts.views import MAX_PASSWORD_LENGTH, MAX_USERNAME_LENGTH
from config.http import json_object

from .check_ins import (
    CLOSED,
    Closed,
    check_ins_progress,
    clean_follow_up,
    clean_gonogo,
    save_follow_up,
    save_gonogo,
)
from .debrief import debrief_json, editions_of, follow_ups, printed_press_day
from .edition_day import (
    clean_edition_day,
    edition_day_json,
    finish,
    save_edition_day,
)
from .invites import first_word, holds, is_invitee
from .models import FacilitatorInvite, PreMortem, RoomMember
from .roles import check_room, clean_roles, expires, invite_state, keeps_invite, needed
from .room import HOLD_AT, clean_room, estimate, people
from .schedule import NOT_CONFIRMED, ROLES_NEEDED, budget, clean_schedule, open_checks
from .story import clean_story

AGREE_TO_BOTH = "agree to both promises"
NOT_IN_ROOM = "Someone in this list was taken out of the room elsewhere. Reload and try again."
EMAIL_TAKEN = "An account with this email already exists. Sign in instead."
ALREADY_SIGNED_IN = "You're already signed in."
SAVED_ELSEWHERE = "The roles were saved elsewhere at the same time. Reload and try again."
INVITE_GONE = "This invite has expired or was replaced."
OTHER_ACCOUNT = "This invite is for another account."
ALREADY_ACCEPTED = "This invite was already accepted."
STORY_LOCKED = "Press day has started; the story is locked."
NOT_PRINTED = "not printed yet"


class StoryLocked(Exception):
    """A press day has been opened from the pre-mortem, so its story and prep are read-only."""


def _error(message: str) -> JsonResponse:
    return JsonResponse({"error": message}, status=400)


def _email(value: object) -> str | None:
    """The email trimmed and lower-cased, or None if it isn't one that fits a username."""
    if not isinstance(value, str):
        return None
    email = get_user_model().normalize_username(value.strip()).lower()
    if len(email) > MAX_USERNAME_LENGTH:
        return None
    try:
        validate_email(email)
    except ValidationError:
        return None
    return email


def _room_progress(pre_mortem: PreMortem) -> dict | None:
    if pre_mortem.room_saved_at is None:
        return None
    return {
        "n": people(pre_mortem.room.count()),
        "saved_at": pre_mortem.room_saved_at.isoformat(),
        "hold_reason": pre_mortem.room_hold_reason,
    }


def _invite(pre_mortem: PreMortem) -> FacilitatorInvite | None:
    """The pre-mortem's invite: each save of the roles keeps one or makes one in its place."""
    return pre_mortem.invites.first()


def _state(invite: FacilitatorInvite) -> str:
    return invite_state(invite.accepted_at, invite.declined_at, invite.expires_at, timezone.now())


def _owner(pre_mortem: PreMortem) -> tuple[str, str]:
    return pre_mortem.owner.first_name, pre_mortem.owner.get_username()


def _when(moment) -> str | None:
    return moment.isoformat() if moment else None


def _roles_progress(pre_mortem: PreMortem, invite: FacilitatorInvite | None) -> dict | None:
    if invite is None:
        return None
    room = list(pre_mortem.room.values_list("name", flat=True))
    return {
        "facilitator": invite.name,
        "skeptic": pre_mortem.skeptic.name if pre_mortem.skeptic else None,
        "outsider": pre_mortem.outsider.name if pre_mortem.outsider else None,
        "skeptic_reason": pre_mortem.skeptic_reason,
        "outsider_reason": pre_mortem.outsider_reason,
        "needed": needed(invite.name, invite.sign_in, _owner(pre_mortem), room),
    }


def _invite_progress(invite: FacilitatorInvite | None) -> dict | None:
    if invite is None:
        return None
    return {
        "state": _state(invite),
        "created_at": invite.created_at.isoformat(),
        "accepted_at": _when(invite.accepted_at),
        "expires_at": invite.expires_at.isoformat(),
    }


def _accepted(invite: FacilitatorInvite | None) -> FacilitatorInvite | None:
    return invite if invite is not None and invite.accepted_at is not None else None


def _budget(pre_mortem: PreMortem) -> tuple[int, int]:
    """How many people the room holds, and the minutes they need."""
    n = people(pre_mortem.room.count())
    return n, budget(n, pre_mortem.room_hold_reason)


def _press_fields(pre_mortem: PreMortem) -> dict:
    """The locked press day as the API names it; each value null until it is locked."""
    start = pre_mortem.press_start
    return {
        "date": _when(pre_mortem.press_date),
        "start": start.strftime("%H:%M") if start else None,
        "minutes": pre_mortem.press_minutes,
        "gap_reason": pre_mortem.gap_reason,
        "length_reason": pre_mortem.length_reason,
    }


def schedule_open(pre_mortem: PreMortem) -> list[str]:
    """S1-S3 failing for the locked press day without a reason given; none before it is locked."""
    if pre_mortem.press_date is None:
        return []
    return open_checks(
        pre_mortem.press_date,
        pre_mortem.press_minutes,
        pre_mortem.commitment_date,
        _budget(pre_mortem)[1],
        (pre_mortem.gap_reason, pre_mortem.length_reason),
    )


def _schedule_progress(pre_mortem: PreMortem, invite: FacilitatorInvite | None) -> dict | None:
    accepted = _accepted(invite)
    started = accepted is not None and (accepted.practice or accepted.confirmed_at)
    if not started and pre_mortem.press_date is None:
        return None
    return {
        "confirmed_at": _when(accepted.confirmed_at) if accepted else None,
        "practice": accepted.practice if accepted else "",
        **_press_fields(pre_mortem),
        "open": schedule_open(pre_mortem),
    }


def _press_day_progress(pre_mortem: PreMortem) -> dict | None:
    """Whether a press day was opened from the pre-mortem and whether it has printed; nothing
    else about it, so the owner's laptop shows no one's progress."""
    press_day = pre_mortem.press_days.first()
    if press_day is None:
        return None
    if press_day.printed_at is None:
        # The follow-ups and check-ins come after press day.
        return {"printed": False, "follow_ups": None, "check_ins": None}
    today = timezone.localdate()
    return {
        "printed": True,
        "follow_ups": follow_ups(pre_mortem, today),
        "check_ins": check_ins_progress(pre_mortem, editions_of(pre_mortem, press_day), today),
    }


def _for_edit(pk: int, related: str = "") -> PreMortem:
    """Inside a transaction: takes the pre-mortem's lock and reads it afresh; raises StoryLocked
    once a press day has been opened from it, which takes the same lock."""
    query = PreMortem.objects.select_for_update()
    if related:
        query = query.select_related(related)
    pre_mortem = query.get(pk=pk)
    if pre_mortem.press_days.exists():
        raise StoryLocked
    return pre_mortem


def pre_mortem_json(pre_mortem: PreMortem) -> dict:
    invite = _invite(pre_mortem)
    return {
        "id": pre_mortem.pk,
        "name": pre_mortem.name,
        "decision": pre_mortem.decision,
        "success": pre_mortem.success,
        "commitment_date": pre_mortem.commitment_date.isoformat(),
        "edition_date": pre_mortem.edition_date.isoformat(),
        "status": pre_mortem.status,
        "committed_reason": pre_mortem.committed_reason,
        "pledged_at": pre_mortem.pledged_at.isoformat() if pre_mortem.pledged_at else None,
        "created_at": pre_mortem.created_at.isoformat(),
        # Where the contributor steps (04-07) stand; each is null until that step is saved.
        "progress": {
            "room": _room_progress(pre_mortem),
            "roles": _roles_progress(pre_mortem, invite),
            "invite": _invite_progress(invite),
            "schedule": _schedule_progress(pre_mortem, invite),
        },
        "press_day": _press_day_progress(pre_mortem),
    }


def _story_from_body(request: HttpRequest) -> dict | str:
    """The cleaned story under the body's "story" key, or the error to refuse it with."""
    data = json_object(request)
    if data is None:
        return "body must be a JSON object"
    return clean_story(data.get("story"), timezone.localdate())


@require_http_methods(["POST"])
def owners(request: HttpRequest) -> JsonResponse:
    """Creates an owner's account and saves their story to it, then signs them in."""
    if request.user.is_authenticated:
        return _error(ALREADY_SIGNED_IN)
    data = json_object(request)
    if data is None:
        return _error("body must be a JSON object")
    name = data.get("name")
    name = name.strip() if isinstance(name, str) else ""
    if not 1 <= len(name) <= MAX_USERNAME_LENGTH:
        return _error(f"name must be 1-{MAX_USERNAME_LENGTH} characters")
    email = _email(data.get("email"))
    if email is None:
        return _error(f"email must be an email address of at most {MAX_USERNAME_LENGTH} characters")
    password = data.get("password")
    if not isinstance(password, str) or not 1 <= len(password) <= MAX_PASSWORD_LENGTH:
        return _error(f"password must be 1-{MAX_PASSWORD_LENGTH} characters")
    User = get_user_model()  # noqa: N806
    try:
        validate_password(password, User(username=email, email=email, first_name=name))
    except ValidationError as refused:
        return _error(" ".join(refused.messages))
    story = clean_story(data.get("story"), timezone.localdate())
    if isinstance(story, str):
        return _error(story)
    if User.objects.filter(username__iexact=email).exists():
        return _error(EMAIL_TAKEN)

    try:
        with transaction.atomic():
            user = User.objects.create_user(email, email=email, password=password, first_name=name)
            pre_mortem = PreMortem.objects.create(owner=user, **story)
    except IntegrityError:
        # Another request took the email after the lookup above.
        return _error(EMAIL_TAKEN)
    login(request, user)
    return JsonResponse(
        {"username": user.get_username(), "name": name, "pre_mortem": pre_mortem_json(pre_mortem)},
        status=201,
    )


def _own_pre_mortem(view: Callable) -> Callable:
    """Passes the signed-in owner's pre-mortem to the view; anyone else's is not found."""

    @wraps(view)
    def wrapper(request: HttpRequest, pk: int, *args, **kwargs) -> JsonResponse:
        if not request.user.is_authenticated:
            return JsonResponse({"error": "sign in first"}, status=401)
        pre_mortem = PreMortem.objects.filter(pk=pk, owner=request.user).first()
        if pre_mortem is None:
            return JsonResponse({"error": "not found"}, status=404)
        try:
            return view(request, pre_mortem, *args, **kwargs)
        except StoryLocked:
            return JsonResponse({"error": STORY_LOCKED}, status=409)

    return wrapper


@require_http_methods(["GET", "POST"])
def collection(request: HttpRequest) -> JsonResponse:
    """The signed-in account's pre-mortems, newest first; a POST adds a new one."""
    if not request.user.is_authenticated:
        return JsonResponse({"error": "sign in first"}, status=401)
    if request.method == "POST":
        story = _story_from_body(request)
        if isinstance(story, str):
            return _error(story)
        pre_mortem = PreMortem.objects.create(owner=request.user, **story)
        return JsonResponse({"pre_mortem": pre_mortem_json(pre_mortem)}, status=201)
    pre_mortems = PreMortem.objects.filter(owner=request.user).order_by("-created_at", "-pk")
    return JsonResponse({"pre_mortems": [pre_mortem_json(p) for p in pre_mortems]})


@require_http_methods(["GET", "PUT"])
@_own_pre_mortem
def detail(request: HttpRequest, pre_mortem: PreMortem) -> JsonResponse:
    """The owner's pre-mortem; a PUT replaces its story, keeping when it was pledged and made."""
    if request.method == "PUT":
        story = _story_from_body(request)
        if isinstance(story, str):
            return _error(story)
        with transaction.atomic():
            _for_edit(pre_mortem.pk)
            PreMortem.objects.filter(pk=pre_mortem.pk).update(**story)
        pre_mortem.refresh_from_db()
    return JsonResponse({"pre_mortem": pre_mortem_json(pre_mortem)})


@require_http_methods(["POST"])
@_own_pre_mortem
def pledge(request: HttpRequest, pre_mortem: PreMortem) -> JsonResponse:
    """Records that the owner agreed to go last and not to rebut; the first time agreed stays."""
    data = json_object(request)
    if data is None or data.get("go_last") is not True or data.get("no_rebuttal") is not True:
        return _error(AGREE_TO_BOTH)
    PreMortem.objects.filter(pk=pre_mortem.pk, pledged_at__isnull=True).update(
        pledged_at=timezone.now()
    )
    pre_mortem.refresh_from_db()
    return JsonResponse({"pre_mortem": pre_mortem_json(pre_mortem)})


def _room_json(pre_mortem: PreMortem) -> dict:
    members = pre_mortem.room.order_by("position", "pk")
    return {
        "members": [
            {"id": m.pk, "name": m.name, "team": m.team, "relationship": m.relationship}
            for m in members
        ],
        "hold_reason": pre_mortem.room_hold_reason,
        "saved_at": pre_mortem.room_saved_at.isoformat() if pre_mortem.room_saved_at else None,
    }


def _replace_room(pk: int, room: dict) -> bool:
    """Saves the room's list in place of the last one; False, changing nothing, if a member sent by
    id isn't in this room."""
    with transaction.atomic():
        pre_mortem = _for_edit(pk)
        current = set(pre_mortem.room.values_list("pk", flat=True))
        kept = {m["id"] for m in room["members"] if m["id"] is not None}
        if not kept <= current:
            return False
        pre_mortem.room.exclude(pk__in=kept).delete()
        for position, member in enumerate(room["members"]):
            fields = {k: member[k] for k in ("name", "team", "relationship")}
            if member["id"] is None:
                RoomMember.objects.create(pre_mortem=pre_mortem, position=position, **fields)
            else:
                RoomMember.objects.filter(pk=member["id"]).update(position=position, **fields)
        pre_mortem.room_saved_at = timezone.now()
        pre_mortem.room_hold_reason = room["hold_reason"]
        pre_mortem.save(update_fields=["room_saved_at", "room_hold_reason"])
    return True


@require_http_methods(["GET", "PUT"])
@_own_pre_mortem
def room(request: HttpRequest, pre_mortem: PreMortem) -> JsonResponse:
    """The people the owner listed for the room; a PUT saves the list in place of the last one."""
    if request.method == "PUT":
        data = json_object(request)
        if data is None:
            return _error("body must be a JSON object")
        cleaned = clean_room(data, request.user.first_name)
        if isinstance(cleaned, str):
            return _error(cleaned)
        if not _replace_room(pre_mortem.pk, cleaned):
            return _error(NOT_IN_ROOM)
        pre_mortem.refresh_from_db()
    return JsonResponse(_room_json(pre_mortem))


def _roles_json(pre_mortem: PreMortem) -> dict:
    invite = _invite(pre_mortem)
    facilitator = None
    if invite is not None:
        facilitator = {
            "name": invite.name,
            "sign_in": invite.sign_in,
            "state": _state(invite),
            "invite_url": f"/invites/{invite.token}/",
            "created_at": invite.created_at.isoformat(),
            "expires_at": invite.expires_at.isoformat(),
            "accepted_at": _when(invite.accepted_at),
        }
    return {
        "facilitator": facilitator,
        "skeptic_id": pre_mortem.skeptic_id,
        "outsider_id": pre_mortem.outsider_id,
        "skeptic_reason": pre_mortem.skeptic_reason,
        "outsider_reason": pre_mortem.outsider_reason,
    }


def _replace_invite(pre_mortem: PreMortem, facilitator: dict) -> None:
    """Keeps the invite when the same person is named and it is still open or accepted; otherwise
    deletes it, so its link stops working, and makes a fresh one."""
    invite = _invite(pre_mortem)
    if invite is not None:
        if keeps_invite(_state(invite), (invite.name, invite.sign_in), facilitator):
            return
        invite.delete()
    now = timezone.now()
    FacilitatorInvite.objects.create(
        pre_mortem=pre_mortem, created_at=now, expires_at=expires(now), **facilitator
    )


def _save_roles(pk: int, roles: dict) -> str | None:
    """Checks the roles against the room under the pre-mortem's lock, then saves them; the reason
    they were refused, changing nothing, or None."""
    with transaction.atomic():
        pre_mortem = _for_edit(pk, related="owner")
        room = dict(pre_mortem.room.values_list("pk", "name"))
        refused = check_room(roles, room, _owner(pre_mortem))
        if refused:
            return refused
        if roles["remove_member_id"] is not None:
            RoomMember.objects.filter(pk=roles["remove_member_id"]).delete()
            if people(len(room) - 1) < HOLD_AT:
                pre_mortem.room_hold_reason = ""
        _replace_invite(pre_mortem, roles["facilitator"])
        pre_mortem.skeptic_id = roles["skeptic_id"]
        pre_mortem.outsider_id = roles["outsider_id"]
        pre_mortem.skeptic_reason = roles["skeptic_reason"]
        pre_mortem.outsider_reason = roles["outsider_reason"]
        pre_mortem.save(
            update_fields=[
                "room_hold_reason",
                "skeptic",
                "outsider",
                "skeptic_reason",
                "outsider_reason",
            ]
        )
    return None


@require_http_methods(["GET", "PUT"])
@_own_pre_mortem
def roles(request: HttpRequest, pre_mortem: PreMortem) -> JsonResponse:
    """Who facilitates and who is tagged skeptic and outsider; a PUT saves them and keeps or
    replaces the facilitator's invite."""
    if request.method == "PUT":
        data = json_object(request)
        if data is None:
            return _error("body must be a JSON object")
        cleaned = clean_roles(data)
        if isinstance(cleaned, str):
            return _error(cleaned)
        try:
            refused = _save_roles(pre_mortem.pk, cleaned)
        except IntegrityError:
            # Another save made the invite between this one's read and its write.
            refused = SAVED_ELSEWHERE
        if refused:
            return _error(refused)
        pre_mortem.refresh_from_db()
    return JsonResponse(_roles_json(pre_mortem))


def _schedule_json(pre_mortem: PreMortem) -> dict:
    accepted = _accepted(_invite(pre_mortem))
    facilitator = None
    if accepted is not None:
        facilitator = {
            "name": accepted.name,
            "confirmed_at": _when(accepted.confirmed_at),
            "practice": accepted.practice,
        }
    n, minutes = _budget(pre_mortem)
    return {
        "facilitator": facilitator,
        **_press_fields(pre_mortem),
        "n": n,
        "budget_minutes": minutes,
    }


def _schedule_refusal(pre_mortem: PreMortem) -> str | None:
    """F1 until the facilitator has accepted and confirmed, then R1 and R2."""
    invite = _invite(pre_mortem)
    if invite is None or invite.accepted_at is None or invite.confirmed_at is None:
        name = invite.name if invite is not None else "the facilitator"
        return NOT_CONFIRMED.format(name=name)
    room = list(pre_mortem.room.values_list("name", flat=True))
    if needed(invite.name, invite.sign_in, _owner(pre_mortem), room):
        return ROLES_NEEDED
    return None


def _save_schedule(pk: int, data: dict) -> str | None:
    """Checks the schedule under the pre-mortem's lock, so a facilitator replaced or a room changed
    meanwhile is seen, then saves it; the reason it was refused, changing nothing, or None."""
    with transaction.atomic():
        pre_mortem = _for_edit(pk, related="owner")
        refused = _schedule_refusal(pre_mortem)
        if refused:
            return refused
        n, minutes = _budget(pre_mortem)
        cleaned = clean_schedule(data, timezone.localdate(), pre_mortem.commitment_date, n, minutes)
        if isinstance(cleaned, str):
            return cleaned
        for field, value in cleaned.items():
            setattr(pre_mortem, field, value)
        pre_mortem.save(update_fields=list(cleaned))
    return None


@require_http_methods(["GET", "PUT"])
@_own_pre_mortem
def schedule(request: HttpRequest, pre_mortem: PreMortem) -> JsonResponse:
    """When press day is and how long; a PUT locks it, or moves it once locked."""
    if request.method == "PUT":
        data = json_object(request)
        if data is None:
            return _error("body must be a JSON object")
        refused = _save_schedule(pre_mortem.pk, data)
        if refused:
            return _error(refused)
        pre_mortem.refresh_from_db()
    return JsonResponse(_schedule_json(pre_mortem))


# The facilitator's invite, opened from its link. The token is the secret: anyone holding it sees
# the plan's name, who asks and who it is for; only the invited account, signed in, sees the rest.

INVITE_INVITEE = (
    "pre_mortem_id",
    "facilitator_name",
    "decision",
    "success",
    "commitment_date",
    "edition_date",
    "n",
    "estimate_minutes",
    "room",
    "skeptic",
    "outsider",
    "pledged",
    "holds",
)


def _live_invite(token: str) -> FacilitatorInvite | None:
    """The invite with this token, unless unknown, replaced (deleted) or run out unanswered."""
    invite = (
        FacilitatorInvite.objects.select_related(
            "pre_mortem__owner", "pre_mortem__skeptic", "pre_mortem__outsider"
        )
        .filter(token=token)
        .first()
    )
    if invite is None or _state(invite) == "expired":
        return None
    return invite


def _is_invitee(invite: FacilitatorInvite, user) -> bool:
    """Once accepted, the invite is for the account that accepted it; until then, for the account
    whose username matches its sign-in."""
    if not user.is_authenticated:
        return False
    if invite.accepted_at is not None:
        return invite.accepted_by_id == user.pk
    return is_invitee(user.get_username(), invite.sign_in)


def _invitee_fields(invite: FacilitatorInvite) -> dict:
    pre_mortem = invite.pre_mortem
    room = list(pre_mortem.room.order_by("position", "pk").values_list("name", flat=True))
    n = people(len(room))
    skeptic = pre_mortem.skeptic.name if pre_mortem.skeptic else None
    outsider = pre_mortem.outsider.name if pre_mortem.outsider else None
    committed = pre_mortem.status == PreMortem.Status.COMMITTED
    return {
        "pre_mortem_id": pre_mortem.pk,
        "facilitator_name": invite.name,
        "decision": pre_mortem.decision,
        "success": pre_mortem.success,
        "commitment_date": pre_mortem.commitment_date.isoformat(),
        "edition_date": pre_mortem.edition_date.isoformat(),
        "n": n,
        "estimate_minutes": estimate(n),
        "room": room,
        "skeptic": skeptic,
        "outsider": outsider,
        "pledged": pre_mortem.pledged_at is not None,
        "holds": holds(
            pre_mortem.committed_reason if committed else None,
            pre_mortem.room_hold_reason,
            skeptic,
            pre_mortem.skeptic_reason,
            outsider,
            pre_mortem.outsider_reason,
        ),
    }


def _invite_json(invite: FacilitatorInvite, user) -> dict:
    owner = invite.pre_mortem.owner
    public = {
        "name": invite.pre_mortem.name,
        "owner_first_name": first_word(owner.first_name, owner.get_username()),
        "sign_in": invite.sign_in,
        "state": _state(invite),
        "expires_at": invite.expires_at.isoformat(),
    }
    if not _is_invitee(invite, user):
        return {**public, **dict.fromkeys(INVITE_INVITEE)}
    return {**public, **_invitee_fields(invite)}


def _gone() -> JsonResponse:
    return JsonResponse({"error": INVITE_GONE}, status=404)


def _read_after_write(token: str, user) -> JsonResponse:
    """The invite as it reads after a write; replaced since, it is gone."""
    found = _live_invite(token)
    return _gone() if found is None else JsonResponse(_invite_json(found, user))


def _unanswered(now) -> dict:
    """The conditional update's filter: a row not yet accepted, not declined and not run out."""
    return {"accepted_at__isnull": True, "declined_at__isnull": True, "expires_at__gte": now}


@require_http_methods(["GET"])
def invite(request: HttpRequest, token: str) -> JsonResponse:
    """What the invite's link shows; accepted and declined invites keep answering once run out."""
    found = _live_invite(token)
    if found is None:
        return _gone()
    return JsonResponse(_invite_json(found, request.user))


def _accept_refusal(found: FacilitatorInvite | None, user) -> JsonResponse | None:
    """Why this account can't accept: a gone or declined invite before sign-in, so a stale link
    asks no one to sign in, then the sign-in, then the account."""
    if found is None or _state(found) == "declined":
        return _gone()
    if not user.is_authenticated:
        return JsonResponse({"error": "sign in first"}, status=401)
    if not _is_invitee(found, user):
        return JsonResponse({"error": OTHER_ACCOUNT}, status=403)
    return None


@require_http_methods(["POST"])
def accept_invite(request: HttpRequest, token: str) -> JsonResponse:
    """The invited account accepts; accepting again as the same account changes nothing."""
    found = _live_invite(token)
    refused = _accept_refusal(found, request.user)
    if refused:
        return refused
    if found.accepted_at is None:
        now = timezone.now()
        written = FacilitatorInvite.objects.filter(pk=found.pk, **_unanswered(now)).update(
            accepted_by=request.user, accepted_at=now
        )
        if not written:
            # Declined, replaced or run out since the read: answer by what is there now.
            refused = _accept_refusal(_live_invite(token), request.user)
            if refused:
                return refused
    return _read_after_write(token, request.user)


def _decline_refusal(found: FacilitatorInvite | None) -> JsonResponse | None:
    if found is None or _state(found) == "declined":
        return _gone()
    if _state(found) == "accepted":
        return JsonResponse({"error": ALREADY_ACCEPTED}, status=409)
    return None


@require_http_methods(["POST"])
def decline_invite(request: HttpRequest, token: str) -> JsonResponse:
    """Anyone holding the link may decline an invite nobody has answered yet."""
    found = _live_invite(token)
    refused = _decline_refusal(found)
    if refused:
        return refused
    written = FacilitatorInvite.objects.filter(pk=found.pk, **_unanswered(timezone.now())).update(
        declined_at=timezone.now()
    )
    if not written:
        refused = _decline_refusal(_live_invite(token))
        if refused:
            return refused
    return _read_after_write(token, request.user)


@require_http_methods(["GET"])
@_own_pre_mortem
def debrief(_request: HttpRequest, pre_mortem: PreMortem) -> JsonResponse:
    """The owner's private debrief, once the press day opened from the pre-mortem has printed."""
    press_day = printed_press_day(pre_mortem)
    if press_day is None:
        return JsonResponse({"error": NOT_PRINTED}, status=409)
    return JsonResponse(debrief_json(pre_mortem, press_day, timezone.localdate()))


@require_http_methods(["POST"])
@_own_pre_mortem
def follow_ups_sent(_request: HttpRequest, pre_mortem: PreMortem) -> JsonResponse:
    """Records that the follow-ups went out, once: a second Done keeps the first time."""
    press_day = printed_press_day(pre_mortem)
    if press_day is None:
        return JsonResponse({"error": NOT_PRINTED}, status=409)
    PreMortem.objects.filter(pk=pre_mortem.pk, follow_ups_sent_at__isnull=True).update(
        follow_ups_sent_at=timezone.now()
    )
    pre_mortem.refresh_from_db()
    return JsonResponse(debrief_json(pre_mortem, press_day, timezone.localdate()))


def _check_in(request: HttpRequest, pre_mortem: PreMortem, clean, save) -> JsonResponse:
    """Saves one check-in of a printed press day and answers with the debrief."""
    press_day = printed_press_day(pre_mortem)
    if press_day is None:
        return JsonResponse({"error": NOT_PRINTED}, status=409)
    body = json_object(request)
    if body is None:
        return _error("body must be a JSON object")
    cleaned = clean(body, list(press_day.edition_items.all()))
    if isinstance(cleaned, str):
        return _error(cleaned)
    try:
        save(pre_mortem, cleaned, timezone.now())
    except Closed:
        return JsonResponse({"error": CLOSED}, status=409)
    pre_mortem.refresh_from_db()
    return JsonResponse(debrief_json(pre_mortem, press_day, timezone.localdate()))


@require_http_methods(["PUT"])
@_own_pre_mortem
def follow_up_edition(request: HttpRequest, pre_mortem: PreMortem) -> JsonResponse:
    """Where each fix stands two weeks after press day."""
    return _check_in(request, pre_mortem, clean_follow_up, save_follow_up)


@require_http_methods(["PUT"])
@_own_pre_mortem
def go_no_go(request: HttpRequest, pre_mortem: PreMortem) -> JsonResponse:
    """The signs seen so far, the fixes going in, and the call for the commitment."""
    return _check_in(request, pre_mortem, clean_gonogo, save_gonogo)


@require_http_methods(["GET", "PUT"])
@_own_pre_mortem
def edition_day(request: HttpRequest, pre_mortem: PreMortem) -> JsonResponse:
    """What the owner has marked on edition day; a PUT replaces it until the story is closed."""
    press_day = printed_press_day(pre_mortem)
    if press_day is None:
        return JsonResponse({"error": NOT_PRINTED}, status=409)
    if request.method == "PUT":
        body = json_object(request)
        if body is None:
            return _error("body must be a JSON object")
        cleaned = clean_edition_day(body, list(press_day.edition_items.all()))
        if isinstance(cleaned, str):
            return _error(cleaned)
        try:
            save_edition_day(pre_mortem, cleaned)
        except Closed:
            return JsonResponse({"error": CLOSED}, status=409)
        pre_mortem.refresh_from_db()
    return JsonResponse(edition_day_json(pre_mortem, press_day))


@require_http_methods(["POST"])
@_own_pre_mortem
def edition_day_finish(_request: HttpRequest, pre_mortem: PreMortem) -> JsonResponse:
    """Closes the story, once."""
    press_day = printed_press_day(pre_mortem)
    if press_day is None:
        return JsonResponse({"error": NOT_PRINTED}, status=409)
    try:
        finish(pre_mortem, timezone.now())
    except Closed:
        return JsonResponse({"error": CLOSED}, status=409)
    pre_mortem.refresh_from_db()
    return JsonResponse(edition_day_json(pre_mortem, press_day))
