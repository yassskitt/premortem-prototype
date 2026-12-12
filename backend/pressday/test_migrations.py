from datetime import date

from django.contrib.auth import get_user_model
from django.contrib.sessions.models import Session as BrowserSession
from django.db import connection
from django.db.migrations.executor import MigrationExecutor
from django.test import Client

from .models import PressDay
from .test_api import PASSWORD, VALID, post
from .views.access import CONTRIBUTOR_KEY

BEFORE = [("pressday", "0007_correction_and_corrected_edition")]
AFTER = [("pressday", "0008_live_session")]
RECORD = [("pressday", "0009_record_at_print")]
LATEST = [("pressday", "0010_contributor_email")]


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
