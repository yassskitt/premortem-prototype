from unittest import mock

import pytest
from django.test import Client

from .models import FacilitatorInvite, PreMortem
from .test_api import TODAY, VALID, sign_up
from .test_invites import SAVED_AT, account
from .test_roles import roles
from .test_roles import save as save_roles
from .test_room import THREE, body
from .test_room import save as save_room


@pytest.fixture(autouse=True)
def today():
    with mock.patch("django.utils.timezone.localdate", return_value=TODAY) as patched:
        yield patched


@pytest.fixture
def owner() -> Client:
    client = Client()
    assert sign_up(client, VALID).status_code == 201
    return client


@pytest.fixture
def pre_mortem(owner) -> PreMortem:
    return PreMortem.objects.get()


@pytest.fixture
def at():
    """Sets the clock the views read; starts at SAVED_AT."""
    with mock.patch("django.utils.timezone.now", return_value=SAVED_AT) as patched:
        yield patched


@pytest.fixture
def token(owner, pre_mortem, at) -> str:
    """Dana's room of three, Sam tagged skeptic, and Kitt invited to facilitate."""
    members = save_room(owner, pre_mortem.pk, body(THREE)).json()["members"]
    sam = next(m["id"] for m in members if m["name"].startswith("Sam"))
    assert save_roles(owner, pre_mortem.pk, roles(skeptic_id=sam)).status_code == 200
    return FacilitatorInvite.objects.get().token


@pytest.fixture
def kitt() -> Client:
    return account("kitt@example.com", "Kitt Morgan")
