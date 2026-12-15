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

from .models import FacilitatorInvite, PreMortem, RoomMember
from .roles import check_room, clean_roles, expires, invite_state, keeps_invite, needed
from .room import HOLD_AT, clean_room, people
from .story import clean_story

AGREE_TO_BOTH = "agree to both promises"
NOT_IN_ROOM = "Someone in this list was taken out of the room elsewhere. Reload and try again."
EMAIL_TAKEN = "An account with this email already exists. Sign in instead."
ALREADY_SIGNED_IN = "You're already signed in."
SAVED_ELSEWHERE = "The roles were saved elsewhere at the same time. Reload and try again."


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
            "schedule": None,
        },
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
        return view(request, pre_mortem, *args, **kwargs)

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
        pre_mortem = PreMortem.objects.select_for_update().get(pk=pk)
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
        pre_mortem = PreMortem.objects.select_for_update().select_related("owner").get(pk=pk)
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
