"""What a facilitator may read: the one place a facilitator is given a pre-mortem."""

from django.contrib.auth.models import AbstractBaseUser
from django.db.models import QuerySet

from .models import PreMortem


def facilitating(user: AbstractBaseUser) -> QuerySet[PreMortem]:
    """The pre-mortems whose invite this signed-in account accepted. A replaced invite is deleted,
    so its pre-mortem drops out at once."""
    return PreMortem.objects.filter(invites__accepted_by=user).distinct()
