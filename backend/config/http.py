import json

from django.http import HttpRequest


def json_object(request: HttpRequest) -> dict | None:
    """Parse the body as a JSON object, or return None if it is anything else."""
    try:
        data = json.loads(request.body or b"{}")
    except json.JSONDecodeError:
        return None
    return data if isinstance(data, dict) else None
