from django.conf import settings
from django.db import models

NAME_MAX = 40
DECISION_MAX = 300
SUCCESS_MAX = 500
REASON_MAX = 500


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
    created_at = models.DateTimeField(auto_now_add=True)
