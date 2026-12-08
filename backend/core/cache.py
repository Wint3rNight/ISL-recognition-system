"""Caching headers for public, read-only API responses."""

from functools import wraps

PUBLIC_CACHE = "public, max-age=300, stale-while-revalidate=86400"


def cache_public(view):
    """Lets browsers and the PWA keep a successful response for 5 minutes and reuse it for a day while refreshing it.
    The ETag comes from ConditionalGetMiddleware, so a repeat request gets a 304 when nothing changed."""

    @wraps(view)
    def wrapped(request, *args, **kwargs):
        response = view(request, *args, **kwargs)
        if response.status_code == 200:
            response["Cache-Control"] = PUBLIC_CACHE
        return response

    return wrapped
