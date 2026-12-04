from django.http import HttpRequest, JsonResponse
from django.urls import path

from accounts import views as accounts
from tasks import views


def healthz(_request: HttpRequest) -> JsonResponse:
    return JsonResponse({"status": "ok"})


urlpatterns = [
    path("healthz", healthz),
    path("api/csrf/", views.csrf),
    path("api/auth/me/", accounts.me),
    path("api/auth/sign-in/", accounts.sign_in),
    path("api/auth/sign-out/", accounts.sign_out),
    path("api/tasks/", views.collection),
    path("api/tasks/<int:pk>/", views.detail),
]
