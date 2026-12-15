import secrets

from django.conf import settings
from django.db import models

NAME_MAX = 40
DECISION_MAX = 300
SUCCESS_MAX = 500
REASON_MAX = 500
TEAM_MAX = 60
FACILITATOR_MAX = 150
GONOGO_NOTE_MAX = 1000
SUMMARY_MAX = 1000
UNPREDICTED_MAX = 10
LINE_MAX = 280


class GoNoGoCall(models.TextChoices):
    GO = "go"
    MODIFY = "modify"
    PAUSE = "pause"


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
    # The check-ins after press day, private to the owner. A later save replaces the earlier one.
    follow_up_saved_at = models.DateTimeField(null=True)
    gonogo_call = models.CharField(max_length=6, choices=GoNoGoCall.choices, blank=True)
    gonogo_note = models.CharField(max_length=GONOGO_NOTE_MAX, blank=True)
    gonogo_saved_at = models.DateTimeField(null=True)
    # Edition day: what nobody predicted, the owner's summary, and when the story was closed.
    edition_day_summary = models.CharField(max_length=SUMMARY_MAX, blank=True)
    unpredicted = models.JSONField(default=list)
    closed_at = models.DateTimeField(null=True)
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


class FixStatus(models.Model):
    """Where one fix of the printed edition stood at a check-in, as the owner marked it. Each
    stage keeps its own answer, so go/no-go never overwrites the follow-up edition's."""

    class Stage(models.TextChoices):
        FOLLOW_UP = "follow_up"
        GONOGO = "gonogo"

    class Status(models.TextChoices):
        DONE = "done"
        UNDER_WAY = "under_way"
        NOT_STARTED = "not_started"

    pre_mortem = models.ForeignKey(PreMortem, on_delete=models.CASCADE, related_name="fix_statuses")
    edition_item = models.ForeignKey(
        "pressday.EditionItem", on_delete=models.CASCADE, related_name="+"
    )
    stage = models.CharField(max_length=9, choices=Stage.choices)
    status = models.CharField(max_length=11, choices=Status.choices)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["edition_item", "stage"], name="fix_status_per_stage")
        ]


class SignCheck(models.Model):
    """Whether one sign to watch of the printed edition had shown up at a check-in."""

    class Stage(models.TextChoices):
        GONOGO = "gonogo"
        EDITION_DAY = "edition_day"

    class Status(models.TextChoices):
        YES = "yes"
        PARTLY = "partly"
        NO = "no"
        EARLY = "early"

    pre_mortem = models.ForeignKey(PreMortem, on_delete=models.CASCADE, related_name="sign_checks")
    edition_item = models.ForeignKey(
        "pressday.EditionItem", on_delete=models.CASCADE, related_name="+"
    )
    stage = models.CharField(max_length=11, choices=Stage.choices)
    status = models.CharField(max_length=6, choices=Status.choices)
    # What the owner saw, kept on edition day only.
    note = models.CharField(max_length=LINE_MAX, blank=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["edition_item", "stage"], name="sign_check_per_stage")
        ]
