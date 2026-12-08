from django.contrib import admin

from .models import Category, ModelClass, Phrase, Sign


@admin.register(Category)
class CategoryAdmin(admin.ModelAdmin):
    list_display = ["name_en", "name_hi", "order"]
    prepopulated_fields = {"slug": ["name_en"]}


@admin.register(Sign)
class SignAdmin(admin.ModelAdmin):
    list_display = ["name_en", "name_hi", "category", "verification"]
    list_filter = ["category", "verification"]
    search_fields = ["name_en", "name_hi", "slug"]
    prepopulated_fields = {"slug": ["name_en"]}
    filter_horizontal = ["related"]


@admin.register(ModelClass)
class ModelClassAdmin(admin.ModelAdmin):
    list_display = ["model_name", "class_index", "raw_label", "sign"]
    list_filter = ["model_name"]
    search_fields = ["raw_label", "sign__name_en"]
    autocomplete_fields = ["sign"]


@admin.register(Phrase)
class PhraseAdmin(admin.ModelAdmin):
    list_display = ["text_en", "is_emergency", "order"]
    list_filter = ["is_emergency"]
    search_fields = ["text_en", "text_hi"]
