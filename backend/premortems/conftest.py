from unittest import mock

import pytest
from django.test import Client

from .models import PreMortem
from .test_api import TODAY, VALID, sign_up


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
