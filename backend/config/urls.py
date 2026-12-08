"""The API's routes. Everything public lives under /api/v1/."""

from django.contrib import admin
from django.urls import include, path
from drf_spectacular.views import SpectacularAPIView

from core.views import health

urlpatterns = [
    path("api/v1/health", health, name="health"),
    path("api/v1/schema", SpectacularAPIView.as_view(), name="schema"),
    path("api/v1/", include("catalog.urls")),
    path("admin/", admin.site.urls),
]
