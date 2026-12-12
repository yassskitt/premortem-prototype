from datetime import date

import pytest
from django.contrib.auth import get_user_model
from django.db import connection
from django.db.migrations.executor import MigrationExecutor
from django.test import Client

from .models import JOIN_CODE_ALPHABET, Contributor
from .views.access import CONTRIBUTOR_KEY

BEFORE = [("pressday", "0001_initial")]
AFTER = [("pressday", "0003_merge_0002_headline_off_the_record_0002_rejoin_code")]


def latest() -> list[tuple[str, str]]:
    executor = MigrationExecutor(connection)
    executor.loader.build_graph()
    return executor.loader.graph.leaf_nodes()


def migrate(targets):
    executor = MigrationExecutor(connection)
    executor.loader.build_graph()
    executor.migrate(targets)
    return executor.loader.project_state(targets).apps


@pytest.fixture
def joined_before_rejoin_codes(transactional_db):
    """Three contributors who joined before rejoin codes existed, and Ana's browser."""
    apps = migrate(BEFORE)
    PressDay = apps.get_model("pressday", "PressDay")
    OldContributor = apps.get_model("pressday", "Contributor")
    facilitator = get_user_model().objects.create_user("editor", password="unused password")
    press_day = PressDay.objects.create(
        facilitator_id=facilitator.id,
        decision_name="Launch in April",
        edition_date=date(2027, 4, 1),
        story="We ship.",
        join_code="ABC234",
        screen_token="tok",
    )
    ana, *_ = (
        OldContributor.objects.create(press_day=press_day, name=name, joined_phase="02")
        for name in ("Ana", "Ben", "Cy")
    )
    phone = Client()
    session = phone.session
    session[CONTRIBUTOR_KEY] = ana.id
    session.save()
    migrate(AFTER)
    # The rest of the schema, so the views can read these contributors.
    migrate(latest())
    return phone


def test_the_migration_gives_each_contributor_their_own_code(joined_before_rejoin_codes):
    codes = list(Contributor.objects.values_list("rejoin_code", flat=True))
    assert len(set(codes)) == 3
    for code in codes:
        assert len(code) == 6
        assert set(code) <= set(JOIN_CODE_ALPHABET)


def test_a_browser_that_joined_before_the_migration_keeps_its_place(joined_before_rejoin_codes):
    phone = joined_before_rejoin_codes
    ana = Contributor.objects.get(name="Ana")
    assert phone.get("/api/phone/").json()["rejoin_code"] == ana.rejoin_code


def test_but_not_once_its_code_has_been_used_by_another_browser(joined_before_rejoin_codes):
    phone = joined_before_rejoin_codes
    ana = Contributor.objects.get(name="Ana")
    payload = {"code": "ABC234", "name": "Ana", "rejoin_code": ana.rejoin_code}
    assert Client().post("/api/join/", payload, content_type="application/json").status_code == 200
    assert phone.get("/api/phone/").json() == {"moved": True}
