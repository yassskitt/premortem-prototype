from django.http import HttpRequest, JsonResponse
from django.urls import path

from tasks import views


def healthz(_request: HttpRequest) -> JsonResponse:
    return JsonResponse({"status": "ok"})


urlpatterns = [
    path("healthz", healthz),
    path("api/csrf/", views.csrf),
    path("api/tasks/", views.collection),
    path("api/tasks/<int:pk>/", views.detail),
]
