from django.apps import AppConfig


class CoreConfig(AppConfig):
    """Things every part of the API shares: for now, the health route."""

    name = "core"
