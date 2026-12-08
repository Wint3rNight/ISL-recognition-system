"""The health route: lets the web app and the host check the API is up, and which build is running."""

import os
import subprocess
from functools import cache

from drf_spectacular.utils import extend_schema, inline_serializer
from rest_framework import serializers
from rest_framework.decorators import api_view, authentication_classes, permission_classes, throttle_classes
from rest_framework.permissions import AllowAny
from rest_framework.request import Request
from rest_framework.response import Response


@cache
def app_version() -> str:
    """The build's version: APP_VERSION if the host sets it, else the git commit, else "dev"."""
    if version := os.environ.get("APP_VERSION"):
        return version
    try:
        out = subprocess.run(["git", "rev-parse", "--short", "HEAD"], capture_output=True, text=True, timeout=2, check=True)
        return out.stdout.strip() or "dev"
    except (OSError, subprocess.SubprocessError):
        return "dev"


@extend_schema(
    responses=inline_serializer("Health", {"ok": serializers.BooleanField(), "version": serializers.CharField()}),
)
@api_view(["GET"])
@authentication_classes([])
@permission_classes([AllowAny])
@throttle_classes([])
def health(request: Request) -> Response:
    return Response({"ok": True, "version": app_version()})
