import secrets
from datetime import date, datetime

from django.conf import settings
from django.db import models, transaction
from django.utils import timezone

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

# Each phase's time budget in minutes; past it, the console shows the overrun (L3).
BUDGET_MINUTES = {"02": 3, "03": 1, "04": 5, "05": 15, "06b": 7, "07": 3, "08": 15, "10": 5}


def next_phase(phase: str) -> str | None:
    order = list(PHASES)
    index = order.index(phase)
    return order[index + 1] if index + 1 < len(order) else None


def new_join_code() -> str:
    while True:
        code = "".join(secrets.choice(JOIN_CODE_ALPHABET) for _ in range(JOIN_CODE_LENGTH))
        if not Session.objects.filter(join_code=code).exists():
            return code


def new_rejoin_code() -> str:
    return "".join(secrets.choice(JOIN_CODE_ALPHABET) for _ in range(REJOIN_CODE_LENGTH))


def new_screen_token() -> str:
    return secrets.token_urlsafe(32)


class PressDay(models.Model):
    """What a press day keeps for its printed record. Everything that matters only while it
    runs is on its Session."""

    facilitator = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="press_days"
    )
    # The name the owner invited the facilitator by, for a press day opened from a pre-mortem.
    facilitator_name = models.CharField(max_length=150, blank=True, default="")
    # The pre-mortem the press day was opened from; null for one made by hand on the console.
    pre_mortem = models.ForeignKey(
        "premortems.PreMortem",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="press_days",
    )
    decision_name = models.CharField(max_length=120)
    edition_date = models.DateField()
    story = models.TextField()
    # What a good outcome looks like, if the facilitator wrote one with the story.
    success = models.CharField(max_length=500, blank=True, default="")
    screen_token = models.CharField(max_length=64, unique=True)
    owner = models.ForeignKey(
        "Contributor", on_delete=models.SET_NULL, null=True, blank=True, related_name="+"
    )
    # Corrected edition (10). The owner's call stands if the owner is removed after making it.
    owners_call = models.CharField(max_length=10, blank=True)
    # Set once, at print, when the session and everything under it is deleted.
    printed_at = models.DateTimeField(null=True, blank=True)
    # Set once, after print, when the facilitator ends the press day for everyone.
    ended_at = models.DateTimeField(null=True, blank=True)
    # The room totals, computed once at print; a total over too few people is null.
    totals = models.JSONField(null=True, blank=True)
    # Each phase entered, as {"phase": code, "started_at": ISO time}, oldest first.
    phase_log = models.JSONField(default=list)
    # Counts and durations of how the session went, computed once at print; never a name, a
    # text or one person's answer.
    metrics = models.JSONField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at", "-id"]
        constraints = [
            models.UniqueConstraint(
                fields=["pre_mortem"],
                condition=models.Q(pre_mortem__isnull=False),
                name="one_press_day_per_pre_mortem",
            )
        ]

    def __str__(self) -> str:
        return self.decision_name


class Session(models.Model):
    """A press day while it runs: everything the room types or chooses hangs off this row."""

    press_day = models.OneToOneField(PressDay, on_delete=models.CASCADE, related_name="session")
    join_code = models.CharField(max_length=JOIN_CODE_LENGTH, unique=True)
    phase = models.CharField(max_length=3, default=FIRST_PHASE)
    writing_started_at = models.DateTimeField(null=True, blank=True)
    phase_started_at = models.DateTimeField(default=timezone.now)
    # On the record (05). The order is contributor ids, fixed on entering 05, the owner last.
    turn_order = models.JSONField(default=list)
    # Index into turn_order of the current speaker; None before 05 and once the round is over.
    speaker_index = models.PositiveSmallIntegerField(null=True, blank=True)
    pass_number = models.PositiveSmallIntegerField(default=0)
    # Goes up on every share, pass, Next and skip, so a stale choice can be refused.
    turn_number = models.PositiveIntegerField(default=0)
    # Turns in a row that ended without a share: a pass, a Next before choosing, or a skip.
    passes_in_a_row = models.PositiveSmallIntegerField(default=0)
    # The number of passes in a row that ended the round, frozen when it ended; null until then.
    round_ends_at = models.PositiveSmallIntegerField(null=True, blank=True)
    # The facilitator closed the round: it ends at the end of the current pass, after the
    # owner's turn, instead of starting another.
    last_pass = models.BooleanField(default=False)
    # The current speaker has shared or passed; the turn waits for the facilitator's Next.
    turn_chosen = models.BooleanField(default=False)
    current_piece = models.ForeignKey(
        "Note", on_delete=models.SET_NULL, null=True, blank=True, related_name="+"
    )
    # Putting it together (06b). Goes up on every group, split and retitle, so a write made from
    # an old board is refused.
    board_version = models.PositiveIntegerField(default=0)
    # Choosing the lead (07). No total is shown anywhere until the facilitator reveals the votes.
    revealed = models.BooleanField(default=False)
    # The board item ids the correction works on, the lead first; null until settled, which is at
    # the reveal, or at the tie-break when a tie decides them.
    top_items = models.JSONField(null=True, blank=True)
    # A quick revote between two tied items, once per press day: the pair, null until called;
    # each phone's choice stays hidden until the facilitator shows the revote.
    revote_items = models.JSONField(null=True, blank=True)
    revote_shown = models.BooleanField(default=False)
    # The correction (08). The top item the screen and phones show; the lead when unset.
    working_item = models.ForeignKey(
        "BoardItem", on_delete=models.SET_NULL, null=True, blank=True, related_name="+"
    )
    # Notes written from Off the record's prompt on and still there when 04 ended; a count only,
    # taken before the sharing round deletes any. Null until 04 ends.
    notes_after_prompt = models.PositiveIntegerField(null=True, blank=True)


class Contributor(models.Model):
    """Someone who took part in a press day, as its printed record will name them."""

    press_day = models.ForeignKey(PressDay, on_delete=models.CASCADE, related_name="contributors")
    name = models.CharField(max_length=40)
    # Trimmed and lower-cased. Who the person is within this press day; never enough to take
    # their place, which needs the rejoin code.
    email = models.EmailField(max_length=254)
    joined_phase = models.CharField(max_length=3)
    removed = models.BooleanField(default=False)
    joined_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["joined_at", "id"]
        constraints = [
            models.UniqueConstraint(fields=["press_day", "email"], name="one_place_per_email")
        ]

    def __str__(self) -> str:
        return self.name

    @property
    def joined_late(self) -> bool:
        return self.joined_phase != FIRST_PHASE


class Seat(models.Model):
    """A contributor's private, live answers in a session."""

    contributor = models.OneToOneField(Contributor, on_delete=models.CASCADE, related_name="seat")
    session = models.ForeignKey(Session, on_delete=models.CASCADE, related_name="seats")
    late_acknowledged = models.BooleanField(default=False)
    # The facilitator let in someone who joined with the code but isn't on the owner's room list.
    admitted = models.BooleanField(default=False)
    # Shown only on this contributor's own phone; another browser needs it to take the place.
    rejoin_code = models.CharField(max_length=REJOIN_CODE_LENGTH)
    wrong_rejoin_codes = models.PositiveSmallIntegerField(default=0)
    # Private, 0-100 percent: only this contributor's own phone learns even whether it is set.
    confidence = models.PositiveSmallIntegerField(null=True, blank=True)
    # Private, like confidence: asked in 10 only of those who answered confidence in 02.
    closing_confidence = models.PositiveSmallIntegerField(null=True, blank=True)
    # Private: "Said everything?", 1 (held a lot back) to 5 (said it all).
    said_everything = models.PositiveSmallIntegerField(null=True, blank=True)
    # Notes deleted unshared at the end of the sharing round; only the count is kept.
    deleted_notes = models.PositiveSmallIntegerField(default=0)

    @property
    def locked(self) -> bool:
        return self.wrong_rejoin_codes >= MAX_WRONG_REJOIN_CODES


class OwnerReply(models.Model):
    """L2: the facilitator recorded that the owner replied during the sharing round."""

    session = models.ForeignKey(Session, on_delete=models.CASCADE, related_name="owner_replies")
    # Who had the turn; blank between turns.
    speaker_name = models.CharField(max_length=40, blank=True)
    at = models.DateTimeField(default=timezone.now)
    acknowledged = models.BooleanField(default=False)

    class Meta:
        ordering = ["at", "id"]


class BoardItem(models.Model):
    """One item on the group board: one or more pieces that say the same thing."""

    session = models.ForeignKey(Session, on_delete=models.CASCADE, related_name="board_items")
    title = models.CharField(max_length=120)
    # The correction (08), for a top item: its fix, its owner and its sign to watch. When the
    # risk is accepted, `fix` holds the reason for accepting it instead.
    fix = models.CharField(max_length=280, blank=True)
    accepted = models.BooleanField(default=False)
    sign = models.CharField(max_length=280, blank=True)
    # Kept by name, so an owner removed later still owns the fix; someone not in the room has
    # only a name.
    fix_owner = models.ForeignKey(
        Contributor, on_delete=models.SET_NULL, null=True, blank=True, related_name="+"
    )
    fix_owner_name = models.CharField(max_length=40, blank=True)


class Note(models.Model):
    """A reason written off the record; only its author sees the text until it goes on the
    record, by being shared as a piece or marked already said against one."""

    seat = models.ForeignKey(Seat, on_delete=models.CASCADE, related_name="notes")
    text = models.CharField(max_length=280)
    created_at = models.DateTimeField(auto_now_add=True)
    # Its place in its author's list, 1 first; only the phone orders by it.
    position = models.PositiveIntegerField(default=0)
    # Set when its author shares it on their turn: it is then a piece.
    shared_at = models.DateTimeField(null=True, blank=True)
    # The piece someone else shared that this note says already.
    already_said = models.ForeignKey(
        "self", on_delete=models.CASCADE, null=True, blank=True, related_name="also_said"
    )
    # The board item this piece is in, from 06b.
    item = models.ForeignKey(
        BoardItem, on_delete=models.SET_NULL, null=True, blank=True, related_name="pieces"
    )

    class Meta:
        ordering = ["created_at", "id"]

    def __str__(self) -> str:
        return f"note {self.pk}"


class Question(models.Model):
    """The facilitator's clarifying question to a piece's author, asked in 06b."""

    piece = models.ForeignKey(Note, on_delete=models.CASCADE, related_name="questions")
    text = models.CharField(max_length=200)
    answer = models.CharField(max_length=280, blank=True)
    answered = models.BooleanField(default=False)
    # Answered out loud in the room, so `answer` stays empty.
    aloud = models.BooleanField(default=False)
    # Closed unanswered when the board is fixed or the author is removed.
    closed = models.BooleanField(default=False)
    asked_at = models.DateTimeField(default=timezone.now)

    class Meta:
        ordering = ["asked_at", "id"]


class Ballot(models.Model):
    """A seat's votes in 07, sealed once cast. One each: a second is refused."""

    seat = models.OneToOneField(Seat, on_delete=models.CASCADE, related_name="ballot")
    cast_at = models.DateTimeField(default=timezone.now)

    class Meta:
        ordering = ["cast_at", "id"]


class Vote(models.Model):
    """The votes, 1 or 2, a ballot puts on one board item."""

    ballot = models.ForeignKey(Ballot, on_delete=models.CASCADE, related_name="votes")
    item = models.ForeignKey(BoardItem, on_delete=models.CASCADE, related_name="votes")
    count = models.PositiveSmallIntegerField()


class RevoteVote(models.Model):
    """A seat's one vote in the quick revote, for one of the two tied items."""

    seat = models.OneToOneField(Seat, on_delete=models.CASCADE, related_name="revote")
    item = models.ForeignKey(BoardItem, on_delete=models.CASCADE, related_name="+")


class EditionItem(models.Model):
    """A top item or a watch-list item as the corrected edition printed it, copied from the
    board at print. A watch-list item keeps its title, sign and votes, with no fix and no
    owner."""

    press_day = models.ForeignKey(PressDay, on_delete=models.CASCADE, related_name="edition_items")
    # 1 is the lead.
    rank = models.PositiveSmallIntegerField()
    title = models.CharField(max_length=120)
    fix = models.CharField(max_length=280)
    # `fix` is the reason the risk was accepted, not a fix.
    accepted = models.BooleanField(default=False)
    sign = models.CharField(max_length=280)
    owner_name = models.CharField(max_length=40)
    votes = models.PositiveIntegerField()
    # On the watch list: ranked after the top items, watched for a sign but not corrected.
    watch = models.BooleanField(default=False)
    # A top item's authors, for the owner to follow up with: the ids of the contributors, still
    # in the room at print, whose pieces it groups, in board order. Kept only for a press day
    # opened from a pre-mortem, whose contributors are told; empty otherwise and on the watch list.
    raised_by = models.JSONField(default=list)

    class Meta:
        ordering = ["rank"]


def log_entry(phase: str, started_at: datetime) -> dict:
    return {"phase": phase, "started_at": started_at.isoformat()}


def open_press_day(
    facilitator, decision_name: str, edition_date: date, story: str, success: str, **extra
) -> PressDay:
    """A new press day and the session it runs in, in the first phase with a fresh join code.
    `extra` sets the fields only some press days have: where it came from and who runs it."""
    with transaction.atomic():
        press_day = PressDay.objects.create(
            facilitator=facilitator,
            decision_name=decision_name,
            edition_date=edition_date,
            story=story,
            success=success,
            screen_token=new_screen_token(),
            phase_log=[log_entry(FIRST_PHASE, timezone.now())],
            **extra,
        )
        Session.objects.create(press_day=press_day, join_code=new_join_code())
    return press_day


class DemoState(models.Model):
    """Where the demo window's story stands: one row, written by `manage.py demo --story` and read
    by the demo window's API and the panel sessions. Only a demo database ever holds one."""

    step = models.PositiveSmallIntegerField(default=0)
    of = models.PositiveSmallIntegerField(default=0)
    # The step the window shows: whose turn it is (owner, facilitator or room), what happens and
    # why it matters.
    actor = models.CharField(max_length=11, default="owner")
    what = models.CharField(max_length=300)
    why = models.CharField(max_length=300)
    # The part of the step playing, or played last; and whether the step has a Play (a step of
    # one part plays as it lands).
    note = models.CharField(max_length=300, default="")
    has_play = models.BooleanField(default=True)
    busy = models.BooleanField(default=False)
    # The step shown has been played; the last one played is the end of the story.
    played = models.BooleanField(default=False)
    finished = models.BooleanField(default=False)
    # The window asked to play the step shown, to land on the next one, or for a replay; the demo
    # clears each once it takes it.
    play_requested = models.BooleanField(default=False)
    next_requested = models.BooleanField(default=False)
    restart_requested = models.BooleanField(default=False)
    # The one or two panels the step shows, in order, and each one's page.
    shown = models.JSONField(default=list)
    panels = models.JSONField(default=dict)
    # The session key each panel borrows: console, phone and owner.
    sessions = models.JSONField(default=dict)
