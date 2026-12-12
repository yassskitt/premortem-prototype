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
    console = Client()
    console.login(username="editor", password=PASSWORD)
    created = post(console, "/api/press-days/", VALID)
    assert created.status_code == 201
    joined = post(phone, "/api/join/", {"code": created.json()["join_code"], "name": "Ben"})
    assert joined.status_code == 201
