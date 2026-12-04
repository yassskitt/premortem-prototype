import json

import pytest
from django.test import Client

from .models import Task

pytestmark = pytest.mark.django_db


def post(client: Client, url: str, payload: object, method: str = "post"):
    return getattr(client, method)(url, data=json.dumps(payload), content_type="application/json")


def test_healthz():
    assert Client().get("/healthz").json() == {"status": "ok"}


def test_create_and_list_task():
    client = Client()
    created = post(client, "/api/tasks/", {"title": "  write the spec  "})
    assert created.status_code == 201
    assert created.json()["title"] == "write the spec"

    listed = client.get("/api/tasks/").json()["tasks"]
    assert [t["title"] for t in listed] == ["write the spec"]


@pytest.mark.parametrize("payload", [{}, {"title": ""}, {"title": "   "}, {"title": 5}, []])
def test_create_rejects_invalid_titles(payload):
    assert post(Client(), "/api/tasks/", payload).status_code == 400
    assert Task.objects.count() == 0


def test_create_rejects_overlong_title():
    assert post(Client(), "/api/tasks/", {"title": "x" * 201}).status_code == 400


def test_create_rejects_malformed_json():
    response = Client().post("/api/tasks/", data="{nope", content_type="application/json")
    assert response.status_code == 400


def test_toggle_done():
    task = Task.objects.create(title="ship it")
    response = post(Client(), f"/api/tasks/{task.id}/", {"done": True}, method="patch")
    assert response.status_code == 200
    task.refresh_from_db()
    assert task.done is True


def test_toggle_rejects_non_boolean_and_unknown_task():
    task = Task.objects.create(title="ship it")
    bad_value = post(Client(), f"/api/tasks/{task.id}/", {"done": "yes"}, method="patch")
    unknown = post(Client(), "/api/tasks/9999/", {"done": True}, method="patch")
    assert bad_value.status_code == 400
    assert unknown.status_code == 404


def test_writes_require_a_csrf_token():
    """The guardrail the single-page app depends on: no token, no write."""
    strict = Client(enforce_csrf_checks=True)
    assert post(strict, "/api/tasks/", {"title": "nope"}).status_code == 403

    strict.get("/api/csrf/")
    token = strict.cookies["csrftoken"].value
    response = strict.post(
        "/api/tasks/",
        data=json.dumps({"title": "ok"}),
        content_type="application/json",
        HTTP_X_CSRFTOKEN=token,
    )
    assert response.status_code == 201


def test_updates_require_a_csrf_token():
    """The same guardrail on PATCH: no token, no change."""
    task = Task.objects.create(title="keep me open")
    strict = Client(enforce_csrf_checks=True)
    assert post(strict, f"/api/tasks/{task.pk}/", {"done": True}, method="patch").status_code == 403
    task.refresh_from_db()
    assert task.done is False

    strict.get("/api/csrf/")
    token = strict.cookies["csrftoken"].value
    response = strict.patch(
        f"/api/tasks/{task.pk}/",
        data=json.dumps({"done": True}),
        content_type="application/json",
        HTTP_X_CSRFTOKEN=token,
    )
    assert response.status_code == 200
