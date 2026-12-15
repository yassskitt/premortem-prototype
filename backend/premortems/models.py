import secrets

from django.conf import settings
from django.db import models

NAME_MAX = 40
DECISION_MAX = 300
SUCCESS_MAX = 500
REASON_MAX = 500
TEAM_MAX = 60
FACILITATOR_MAX = 150


class PreMortem(models.Model):
    """An owner's story: the decision they want to test, kept until they delete it."""

    class Status(models.TextChoices):
        EXPLORING = "exploring"
        DRAFTED = "drafted"
        APPROVED = "approved"
        COMMITTED = "committed"

    owner = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="pre_mortems"
    )
    name = models.CharField(max_length=NAME_MAX)
    decision = models.CharField(max_length=DECISION_MAX)
    success = models.CharField(max_length=SUCCESS_MAX)
    commitment_date = models.DateField()
    edition_date = models.DateField()
    status = models.CharField(max_length=9, choices=Status.choices)
    committed_reason = models.CharField(max_length=REASON_MAX, blank=True)
    pledged_at = models.DateTimeField(null=True)
    room_saved_at = models.DateTimeField(null=True)
    room_hold_reason = models.CharField(max_length=REASON_MAX, blank=True)
    skeptic = models.ForeignKey(
        "RoomMember", null=True, on_delete=models.SET_NULL, related_name="skeptic_of"
    )
    outsider = models.ForeignKey(
        "RoomMember", null=True, on_delete=models.SET_NULL, related_name="outsider_of"
    )
    skeptic_reason = models.CharField(max_length=REASON_MAX, blank=True)
    outsider_reason = models.CharField(max_length=REASON_MAX, blank=True)
    press_date = models.DateField(null=True)
    press_start = models.TimeField(null=True)
    press_minutes = models.PositiveSmallIntegerField(null=True)
    gap_reason = models.CharField(max_length=REASON_MAX, blank=True)
    length_reason = models.CharField(max_length=REASON_MAX, blank=True)
    # Set once, when the owner marks the follow-ups after press day as sent.
    follow_ups_sent_at = models.DateTimeField(null=True)
    created_at = models.DateTimeField(auto_now_add=True)


class RoomMember(models.Model):
    """Someone the owner lists for their pre-mortem's room, by name only."""

    class Relationship(models.TextChoices):
        REPORTS = "reports"
        PEER = "peer"
        OTHER = "other"

    pre_mortem = models.ForeignKey(PreMortem, on_delete=models.CASCADE, related_name="room")
    name = models.CharField(max_length=NAME_MAX)
    team = models.CharField(max_length=TEAM_MAX, blank=True)
    relationship = models.CharField(max_length=7, choices=Relationship.choices)
    position = models.PositiveSmallIntegerField()


def new_token() -> str:
    return secrets.token_urlsafe(24)


class FacilitatorInvite(models.Model):
    """The link the owner copies to ask someone to facilitate; one live invite per pre-mortem."""

    pre_mortem = models.ForeignKey(PreMortem, on_delete=models.CASCADE, related_name="invites")
    name = models.CharField(max_length=FACILITATOR_MAX)
    sign_in = models.CharField(max_length=FACILITATOR_MAX)
    token = models.CharField(max_length=64, unique=True, default=new_token)
    created_at = models.DateTimeField()
    expires_at = models.DateTimeField()
    accepted_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name="+"
    )
    accepted_at = models.DateTimeField(null=True)
    declined_at = models.DateTimeField(null=True)

    class Practice(models.TextChoices):
        DONE = "done"
        SKIPPED = "skipped"

    practice = models.CharField(max_length=7, choices=Practice.choices, blank=True)
    confirmed_at = models.DateTimeField(null=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["pre_mortem"],
                condition=models.Q(declined_at__isnull=True),
                name="one_live_invite_per_pre_mortem",
            )
        ]
