import json

from django.http import HttpRequest, JsonResponse
from django.views.decorators.csrf import csrf_exempt, ensure_csrf_cookie
from django.views.decorators.http import require_http_methods

from .models import Task

MAX_TITLE_LENGTH = 200


def _serialize(task: Task) -> dict:
    return {"id": task.id, "title": task.title, "done": task.done}


def _json_object(request: HttpRequest) -> dict | None:
    """Parse the body as a JSON object, or return None if it is anything else."""
    try:
        data = json.loads(request.body or b"{}")
    except json.JSONDecodeError:
        return None
    return data if isinstance(data, dict) else None


@ensure_csrf_cookie
@require_http_methods(["GET"])
def csrf(_request: HttpRequest) -> JsonResponse:
    """Sets the CSRF cookie so the single-page app can echo it back in a header."""
    return JsonResponse({"ok": True})


@require_http_methods(["GET", "POST"])
def collection(request: HttpRequest) -> JsonResponse:
    if request.method == "GET":
        return JsonResponse({"tasks": [_serialize(t) for t in Task.objects.all()]})

    data = _json_object(request)
    title = data.get("title") if data else None
    if not isinstance(title, str) or not (1 <= len(title.strip()) <= MAX_TITLE_LENGTH):
        return JsonResponse({"error": "title must be 1-200 characters"}, status=400)
    task = Task.objects.create(title=title.strip())
    return JsonResponse(_serialize(task), status=201)


@csrf_exempt
@require_http_methods(["PATCH"])
def detail(request: HttpRequest, pk: int) -> JsonResponse:
    task = Task.objects.filter(pk=pk).first()
    if task is None:
        return JsonResponse({"error": "not found"}, status=404)

    data = _json_object(request)
    if data is None or not isinstance(data.get("done"), bool):
        return JsonResponse({"error": "done must be a boolean"}, status=400)
    task.done = data["done"]
    task.save(update_fields=["done"])
    return JsonResponse(_serialize(task))
