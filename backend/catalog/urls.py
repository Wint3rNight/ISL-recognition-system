from django.urls import path

from . import views

urlpatterns = [
    path("signs", views.SignList.as_view(), name="sign-list"),
    path("signs/<slug:slug>", views.SignDetail.as_view(), name="sign-detail"),
    path("categories", views.CategoryList.as_view(), name="category-list"),
    path("phrases", views.PhraseList.as_view(), name="phrase-list"),
]
