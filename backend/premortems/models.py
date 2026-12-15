from django.conf import settings
from django.db import models

NAME_MAX = 40
DECISION_MAX = 300
SUCCESS_MAX = 500
REASON_MAX = 500
TEAM_MAX = 60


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
