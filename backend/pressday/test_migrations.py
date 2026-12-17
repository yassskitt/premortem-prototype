from datetime import date, timedelta

from django.contrib.auth import get_user_model
from django.contrib.sessions.models import Session as BrowserSession
from django.db import connection
from django.db.migrations.executor import MigrationExecutor
from django.db.migrations.loader import MigrationLoader
from django.test import Client
from django.utils import timezone

from .conftest import PASSWORD, VALID, post
from .models import PressDay
from .views.access import CONTRIBUTOR_KEY

BEFORE = [("pressday", "0007_correction_and_corrected_edition")]
AFTER = [("pressday", "0008_live_session")]
RECORD = [("pressday", "0009_record_at_print")]
EMAIL = [("pressday", "0010_contributor_email")]
PERCENT = [("pressday", "0011_confidence_percent")]
ACCEPTED = [("pressday", "0012_correction_accepted")]
SUCCESS = [("pressday", "0013_press_day_success")]
POSITION = [("pressday", "0014_note_position")]
PASSES = [("pressday", "0015_session_passes_in_a_row")]
# Every app's newest migration. Going back to an old pressday migration also
# unapplies the migrations of other apps that depend on a later one, so
# migrating forward to pressday's newest alone would leave their tables behind
# for the next test on this worker.
LATEST = MigrationLoader(None, ignore_no_migrations=True).graph.leaf_nodes()


def migrate(targets):
    executor = MigrationExecutor(connection)
    executor.loader.build_graph()
    executor.migrate(targets)
    return executor.loader.project_state(targets).apps


def test_the_live_session_migration_deletes_every_press_day_and_browser_session(
    transactional_db,
):
    apps = migrate(BEFORE)
    OldPressDay = apps.get_model("pressday", "PressDay")
    OldContributor = apps.get_model("pressday", "Contributor")
    facilitator = get_user_model().objects.create_user("editor", password=PASSWORD)
    press_day = OldPressDay.objects.create(
        facilitator_id=facilitator.id,
        decision_name="Launch in April",
        edition_date=date(2027, 4, 1),
        story="We ship.",
        join_code="ABC234",
        screen_token="tok",
    )
    ana = OldContributor.objects.create(
        press_day=press_day, name="Ana", joined_phase="02", rejoin_code="XYZ789"
    )
    phone = Client()
    browser = phone.session
    browser[CONTRIBUTOR_KEY] = ana.id
    browser.save()

    migrate(AFTER)

    assert not PressDay.objects.exists()
    assert not BrowserSession.objects.exists()
    migrate(LATEST)
    console = Client()
    console.login(username="editor", password=PASSWORD)
    created = post(console, "/api/press-days/", VALID)
    assert created.status_code == 201
    joined = post(
        phone,
        "/api/join/",
        {"code": created.json()["join_code"], "name": "Ben", "email": "ben@example.com"},
    )
    assert joined.status_code == 201


def test_the_record_migration_deletes_every_press_day_and_browser_session(transactional_db):
    apps = migrate(AFTER)
    OldPressDay = apps.get_model("pressday", "PressDay")
    OldSession = apps.get_model("pressday", "Session")
    OldContributor = apps.get_model("pressday", "Contributor")
    OldSeat = apps.get_model("pressday", "Seat")
    facilitator = get_user_model().objects.create_user("editor", password=PASSWORD)
    # Printed before the record was kept: it still has its session and no phase log.
    press_day = OldPressDay.objects.create(
        facilitator_id=facilitator.id,
        decision_name="Launch in April",
        edition_date=date(2027, 4, 1),
        story="We ship.",
        screen_token="tok",
        printed=True,
    )
    session = OldSession.objects.create(press_day=press_day, join_code="ABC234", phase="10")
    ana = OldContributor.objects.create(press_day=press_day, name="Ana", joined_phase="02")
    OldSeat.objects.create(contributor=ana, session=session, rejoin_code="XYZ789")
    phone = Client()
    browser = phone.session
    browser[CONTRIBUTOR_KEY] = ana.id
    browser.save()

    apps = migrate(RECORD)

    assert not apps.get_model("pressday", "PressDay").objects.exists()
    assert not BrowserSession.objects.exists()
    migrate(LATEST)
    console = Client()
    console.login(username="editor", password=PASSWORD)
    created = post(console, "/api/press-days/", VALID)
    assert created.status_code == 201
    assert phone.get("/api/phone/").status_code == 404


def test_the_email_migration_deletes_every_press_day_and_browser_session(transactional_db):
    apps = migrate(RECORD)
    OldPressDay = apps.get_model("pressday", "PressDay")
    OldSession = apps.get_model("pressday", "Session")
    OldContributor = apps.get_model("pressday", "Contributor")
    OldSeat = apps.get_model("pressday", "Seat")
    facilitator = get_user_model().objects.create_user("editor", password=PASSWORD)
    press_day = OldPressDay.objects.create(
        facilitator_id=facilitator.id,
        decision_name="Launch in April",
        edition_date=date(2027, 4, 1),
        story="We ship.",
        screen_token="tok",
    )
    session = OldSession.objects.create(press_day=press_day, join_code="ABC234")
    # No email to be unique on or to rejoin by.
    ana = OldContributor.objects.create(press_day=press_day, name="Ana", joined_phase="02")
    OldSeat.objects.create(contributor=ana, session=session, rejoin_code="XYZ789")
    phone = Client()
    browser = phone.session
    browser[CONTRIBUTOR_KEY] = ana.id
    browser.save()

    migrate(LATEST)

    assert not PressDay.objects.exists()
    assert not BrowserSession.objects.exists()
    console = Client()
    console.login(username="editor", password=PASSWORD)
    created = post(console, "/api/press-days/", VALID)
    assert created.status_code == 201
    assert phone.get("/api/phone/").status_code == 404


def test_the_percent_migration_rescales_live_confidence_and_keeps_printed_totals(
    transactional_db,
):
    apps = migrate(EMAIL)
    OldPressDay = apps.get_model("pressday", "PressDay")
    OldSession = apps.get_model("pressday", "Session")
    OldContributor = apps.get_model("pressday", "Contributor")
    OldSeat = apps.get_model("pressday", "Seat")
    facilitator = get_user_model().objects.create_user("editor", password=PASSWORD)

    def press_day(name: str, totals: dict | None = None):
        return OldPressDay.objects.create(
            facilitator_id=facilitator.id,
            decision_name=name,
            edition_date=date(2027, 4, 1),
            story="We ship.",
            screen_token=name,
            totals=totals,
        )

    live = press_day("Live")
    session = OldSession.objects.create(press_day=live, join_code="ABC234", phase="10")
    seats = {}
    for name, opening, closing, said in [
        ("Ana", 1, 5, True),
        ("Ben", 3, None, False),
        ("Cy", None, None, None),
    ]:
        contributor = OldContributor.objects.create(
            press_day=live, name=name, email=f"{name}@example.com", joined_phase="02"
        )
        seats[name] = OldSeat.objects.create(
            contributor=contributor,
            session=session,
            rejoin_code=f"{name}XYZ",
            confidence=opening,
            closing_confidence=closing,
            said_everything=said,
        ).pk
    full = {
        "confidence": {"before": "3.4", "after": "2.9"},
        "said_everything": {"yes": 3, "of": 5},
    }
    both = press_day("Both", full)
    neither = press_day("Neither", {"confidence": None, "said_everything": None})
    unprinted = press_day("Unprinted")

    apps = migrate(LATEST)
    Seat = apps.get_model("pressday", "Seat")
    PressDay = apps.get_model("pressday", "PressDay")
    answers = {
        name: tuple(
            Seat.objects.filter(pk=pk).values_list(
                "confidence", "closing_confidence", "said_everything"
            )[0]
        )
        for name, pk in seats.items()
    }
    # 1 is 0% and 5 is 100%; a yes or no has no 1-5 value, so it is asked again.
    assert answers == {
        "Ana": (0, 100, None),
        "Ben": (50, None, None),
        "Cy": (None, None, None),
    }
    assert PressDay.objects.get(pk=both.pk).totals == {
        "confidence": {"before": "3.4", "after": "2.9", "scale": 5},
        "said_everything": {"average": None, "yes": 3, "of": 5},
    }
    assert PressDay.objects.get(pk=neither.pk).totals == {
        "confidence": None,
        "said_everything": None,
    }
    assert PressDay.objects.get(pk=unprinted.pk).totals is None


def test_the_accepted_migration_keeps_every_item_as_a_fix(transactional_db):
    apps = migrate(PERCENT)
    OldPressDay = apps.get_model("pressday", "PressDay")
    OldSession = apps.get_model("pressday", "Session")
    facilitator = get_user_model().objects.create_user("editor", password=PASSWORD)

    def press_day(name: str):
        return OldPressDay.objects.create(
            facilitator_id=facilitator.id,
            decision_name=name,
            edition_date=date(2027, 4, 1),
            story="We ship.",
            screen_token=name,
        )

    live = OldSession.objects.create(press_day=press_day("Live"), join_code="ABC234", phase="08")
    item = apps.get_model("pressday", "BoardItem").objects.create(
        session=live, title="Lead", fix="Hire earlier"
    )
    printed = apps.get_model("pressday", "EditionItem").objects.create(
        press_day=press_day("Printed"), rank=1, title="Lead", fix="F", sign="S",
        owner_name="Ben", votes=4,
    )  # fmt: skip

    apps = migrate(LATEST)

    BoardItem = apps.get_model("pressday", "BoardItem")
    EditionItem = apps.get_model("pressday", "EditionItem")
    assert list(BoardItem.objects.values_list("pk", "fix", "accepted")) == [
        (item.pk, "Hire earlier", False)
    ]
    assert list(EditionItem.objects.values_list("pk", "fix", "accepted")) == [
        (printed.pk, "F", False)
    ]


def test_the_position_migration_numbers_each_seats_notes_in_writing_order(transactional_db):
    apps = migrate(SUCCESS)
    OldPressDay = apps.get_model("pressday", "PressDay")
    OldSession = apps.get_model("pressday", "Session")
    OldContributor = apps.get_model("pressday", "Contributor")
    OldSeat = apps.get_model("pressday", "Seat")
    OldNote = apps.get_model("pressday", "Note")
    facilitator = get_user_model().objects.create_user("editor", password=PASSWORD)
    press_day = OldPressDay.objects.create(
        facilitator_id=facilitator.id,
        decision_name="Launch in April",
        edition_date=date(2027, 4, 1),
        story="We ship.",
        screen_token="token",
    )
    session = OldSession.objects.create(press_day=press_day, join_code="ABC234", phase="04")
    seats = []
    for name, code in (("Ana", "XYZ789"), ("Ben", "XYZ788")):
        contributor = OldContributor.objects.create(
            press_day=press_day, name=name, email=f"{name}@example.com", joined_phase="02"
        )
        seats.append(
            OldSeat.objects.create(session=session, contributor=contributor, rejoin_code=code)
        )
    ana, ben = seats
    early = timezone.now()
    a2 = OldNote.objects.create(seat=ana, text="A2")
    OldNote.objects.create(seat=ben, text="B1")
    a1 = OldNote.objects.create(seat=ana, text="A1")
    a3 = OldNote.objects.create(seat=ana, text="A3")
    # A1 was written first; A2 and A3 share a moment and fall back to their ids.
    OldNote.objects.filter(pk=a1.pk).update(created_at=early - timedelta(minutes=1))
    OldNote.objects.filter(pk__in=[a2.pk, a3.pk]).update(created_at=early)

    apps = migrate(LATEST)

    Note = apps.get_model("pressday", "Note")
    positions = dict(Note.objects.values_list("text", "position"))
    assert positions == {"A1": 1, "A2": 2, "A3": 3, "B1": 1}


def test_the_success_migration_leaves_an_existing_press_day_without_one(transactional_db):
    apps = migrate(ACCEPTED)
    OldPressDay = apps.get_model("pressday", "PressDay")
    facilitator = get_user_model().objects.create_user("editor", password=PASSWORD)
    old = OldPressDay.objects.create(
        facilitator_id=facilitator.id,
        decision_name="Launch in April",
        edition_date=date(2027, 4, 1),
        story="We ship.",
        screen_token="token",
    )

    apps = migrate(LATEST)

    press_day = apps.get_model("pressday", "PressDay").objects.get(pk=old.pk)
    assert (press_day.story, press_day.success) == ("We ship.", "")


def test_the_passes_migration_starts_a_live_round_with_no_passes_in_a_row(transactional_db):
    apps = migrate(POSITION)
    OldPressDay = apps.get_model("pressday", "PressDay")
    OldSession = apps.get_model("pressday", "Session")
    facilitator = get_user_model().objects.create_user("editor", password=PASSWORD)
    press_day = OldPressDay.objects.create(
        facilitator_id=facilitator.id,
        decision_name="Launch in April",
        edition_date=date(2027, 4, 1),
        story="We ship.",
        screen_token="token",
    )
    old = OldSession.objects.create(
        press_day=press_day, join_code="ABC234", phase="05", pass_number=2, pass_shared=True
    )

    apps = migrate(LATEST)

    Session = apps.get_model("pressday", "Session")
    session = Session.objects.get(pk=old.pk)
    assert (session.pass_number, session.passes_in_a_row, session.round_ends_at) == (2, 0, None)
    assert not hasattr(session, "pass_shared")


def test_the_aloud_migration_leaves_every_question_answered_as_it_was(transactional_db):
    apps = migrate(PASSES)
    OldPressDay = apps.get_model("pressday", "PressDay")
    OldSession = apps.get_model("pressday", "Session")
    OldContributor = apps.get_model("pressday", "Contributor")
    OldSeat = apps.get_model("pressday", "Seat")
    OldNote = apps.get_model("pressday", "Note")
    OldQuestion = apps.get_model("pressday", "Question")
    facilitator = get_user_model().objects.create_user("editor", password=PASSWORD)
    press_day = OldPressDay.objects.create(
        facilitator_id=facilitator.id,
        decision_name="Launch in April",
        edition_date=date(2027, 4, 1),
        story="We ship.",
        screen_token="token",
    )
    session = OldSession.objects.create(press_day=press_day, join_code="ABC234", phase="06b")
    contributor = OldContributor.objects.create(press_day=press_day, name="Ana")
    seat = OldSeat.objects.create(session=session, contributor=contributor)
    piece = OldNote.objects.create(seat=seat, text="We rushed", shared_at=timezone.now())
    answered = OldQuestion.objects.create(piece=piece, text="Why?", answer="Because", answered=True)

    apps = migrate(LATEST)

    question = apps.get_model("pressday", "Question").objects.get(pk=answered.pk)
    assert (question.answer, question.answered, question.aloud) == ("Because", True, False)
