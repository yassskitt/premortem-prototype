import secrets

from django.conf import settings
from django.db import models

# The phases a press day moves through, in order, with the names every surface shows.
PHASES = {
    "02": "Before we start",
    "03": "The headline",
    "04": "Off the record",
    "05": "On the record",
    "06b": "Putting it together",
    "07": "Choosing the lead",
    "08": "The correction",
    "10": "Corrected edition",
}
FIRST_PHASE = "02"
LAST_PHASE = "10"

# Read aloud and typed on phones, so no characters that look alike (0/O, 1/I).
JOIN_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
JOIN_CODE_LENGTH = 6
REJOIN_CODE_LENGTH = 6
# Wrong rejoin codes before a contributor's place is locked until the facilitator issues a new one.
MAX_WRONG_REJOIN_CODES = 5

# Off the record: how long the room writes, and when the prompt about "we" appears.
WRITING_SECONDS = 300
PROMPT_AT_SECONDS_LEFT = 150


def next_phase(phase: str) -> str | None:
    order = list(PHASES)
    index = order.index(phase)
    return order[index + 1] if index + 1 < len(order) else None


def new_join_code() -> str:
    while True:
        code = "".join(secrets.choice(JOIN_CODE_ALPHABET) for _ in range(JOIN_CODE_LENGTH))
        if not PressDay.objects.filter(join_code=code).exists():
            return code


def new_rejoin_code() -> str:
    return "".join(secrets.choice(JOIN_CODE_ALPHABET) for _ in range(REJOIN_CODE_LENGTH))


def new_screen_token() -> str:
    return secrets.token_urlsafe(32)


class PressDay(models.Model):
    facilitator = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="press_days"
    )
    decision_name = models.CharField(max_length=120)
    edition_date = models.DateField()
    story = models.TextField()
    join_code = models.CharField(max_length=JOIN_CODE_LENGTH, unique=True)
    screen_token = models.CharField(max_length=64, unique=True)
    phase = models.CharField(max_length=3, default=FIRST_PHASE)
    writing_started_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at", "-id"]

    def __str__(self) -> str:
        return self.decision_name


class Contributor(models.Model):
    press_day = models.ForeignKey(PressDay, on_delete=models.CASCADE, related_name="contributors")
    name = models.CharField(max_length=40)
    joined_phase = models.CharField(max_length=3)
    removed = models.BooleanField(default=False)
    late_acknowledged = models.BooleanField(default=False)
    # Shown only on this contributor's own phone; another browser needs it to take the place.
    rejoin_code = models.CharField(max_length=REJOIN_CODE_LENGTH)
    wrong_rejoin_codes = models.PositiveSmallIntegerField(default=0)
    # True while the code is the one given to a contributor who joined before rejoin codes
    # existed, whose browser's session holds no code yet.
    code_from_migration = models.BooleanField(default=False)
    # Private: only this contributor's own phone learns even whether it is set.
    confidence = models.PositiveSmallIntegerField(null=True, blank=True)
    joined_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["joined_at", "id"]

    def __str__(self) -> str:
        return self.name

    @property
    def locked(self) -> bool:
        return self.wrong_rejoin_codes >= MAX_WRONG_REJOIN_CODES

    @property
    def joined_late(self) -> bool:
        return self.joined_phase != FIRST_PHASE


class Note(models.Model):
    """A reason written off the record; only its author sees the text."""

    contributor = models.ForeignKey(Contributor, on_delete=models.CASCADE, related_name="notes")
    text = models.CharField(max_length=280)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["created_at", "id"]

    def __str__(self) -> str:
        return f"note {self.pk}"
