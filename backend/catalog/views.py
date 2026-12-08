"""Read-only catalog routes: signs (searchable, paginated), one sign in full, categories, and phrases."""

from django.db.models import Count, Q
from django.utils.decorators import method_decorator
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import generics

from core.cache import cache_public

from .models import Category, Phrase, Sign
from .serializers import CategorySerializer, PhraseSerializer, SignDetailSerializer, SignSummarySerializer


@extend_schema(
    parameters=[
        OpenApiParameter("search", str, description="Part of the English or Hindi name"),
        OpenApiParameter("category", str, description="A category slug"),
    ]
)
# Every route here is public and needs no login, so each sets authentication_classes = [] and never reads the session
# cookie: that would make every response vary by cookie and stop shared caches from reusing it.


@method_decorator(cache_public, name="dispatch")
class SignList(generics.ListAPIView):
    authentication_classes = []
    serializer_class = SignSummarySerializer

    def get_queryset(self):
        signs = Sign.objects.select_related("category")
        if search := self.request.query_params.get("search", "").strip():
            signs = signs.filter(Q(name_en__icontains=search) | Q(name_hi__icontains=search))
        if category := self.request.query_params.get("category", "").strip():
            signs = signs.filter(category__slug=category)
        return signs


@method_decorator(cache_public, name="dispatch")
class SignDetail(generics.RetrieveAPIView):
    authentication_classes = []
    serializer_class = SignDetailSerializer
    lookup_field = "slug"
    queryset = Sign.objects.select_related("category").prefetch_related("related")


@method_decorator(cache_public, name="dispatch")
class CategoryList(generics.ListAPIView):
    authentication_classes = []
    serializer_class = CategorySerializer
    pagination_class = None
    queryset = Category.objects.annotate(sign_count=Count("signs")).order_by("order", "name_en")


@extend_schema(parameters=[OpenApiParameter("situation", str, description="Only phrases tagged with this situation")])
@method_decorator(cache_public, name="dispatch")
class PhraseList(generics.ListAPIView):
    authentication_classes = []
    serializer_class = PhraseSerializer
    pagination_class = None

    def get_queryset(self):
        phrases = Phrase.objects.all()
        # There are only a handful of phrases, so the tag filter runs in Python (it works the same on SQLite and Postgres).
        if situation := self.request.query_params.get("situation", "").strip():
            return [phrase for phrase in phrases if situation in phrase.situations]
        return phrases
