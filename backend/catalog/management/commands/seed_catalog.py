"""Fills the catalog from a model's class list plus the seed files: one Sign per class name, each class mapped to its
sign, the categories, and the quick-board phrases. Safe to run again: it only adds what's missing and never overwrites
a name or category someone has edited."""

import json
from pathlib import Path

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils.text import slugify

from catalog.labels import clean_label
from catalog.models import Category, ModelClass, Phrase, Sign

SEED_DIR = Path(__file__).resolve().parents[2] / "seed"
DEFAULT_CLASSES = settings.BASE_DIR.parent / "ml" / "data" / "processed" / "class_mapping.json"


class Command(BaseCommand):
    help = "Seed signs, categories, model classes and phrases. Safe to run more than once."

    def add_arguments(self, parser):
        parser.add_argument("--classes", type=Path, default=DEFAULT_CLASSES, help="The model's class_mapping.json")
        parser.add_argument("--model", default="isl-bilstm-include", help="Name the model's classes are stored under")

    @transaction.atomic
    def handle(self, *args, classes: Path, model: str, **options):
        if not classes.is_file():
            raise CommandError(f"No class list at {classes}")
        labels = json.loads(classes.read_text(encoding="utf-8"))

        seed = json.loads((SEED_DIR / "categories.json").read_text(encoding="utf-8"))
        category_of: dict[str, Category] = {}
        new_categories = 0
        for order, spec in enumerate(seed["categories"]):
            category, created = Category.objects.update_or_create(
                slug=spec["slug"], defaults={"name_en": spec["name_en"], "name_hi": spec.get("name_hi", ""), "order": order}
            )
            new_categories += created
            for name in spec["signs"]:
                category_of[name.lower()] = category

        new_signs = new_classes = 0
        uncategorised = []
        for index, raw in sorted(labels.items(), key=lambda item: int(item[0])):
            name = clean_label(raw)
            category = category_of.get(name.lower())
            if category is None:
                uncategorised.append(name)
            # Two labels that clean to the same name share one sign.
            sign, created = Sign.objects.get_or_create(slug=slugify(name), defaults={"name_en": name, "category": category})
            new_signs += created
            if not created and sign.category is None and category is not None:
                sign.category = category
                sign.save(update_fields=["category", "updated"])
            _, created = ModelClass.objects.update_or_create(
                model_name=model, class_index=int(index), defaults={"raw_label": raw, "sign": sign}
            )
            new_classes += created

        phrases = json.loads((SEED_DIR / "phrases.json").read_text(encoding="utf-8"))
        new_phrases = 0
        for order, spec in enumerate(phrases):
            _, created = Phrase.objects.update_or_create(
                slug=spec["slug"],
                defaults={
                    "text_en": spec["text_en"],
                    "text_hi": spec.get("text_hi", ""),
                    "situations": spec.get("situations", []),
                    "is_emergency": spec.get("is_emergency", False),
                    "order": order,
                },
            )
            new_phrases += created

        signs = ModelClass.objects.filter(model_name=model).values("sign").distinct().count()
        self.stdout.write(
            f"{len(labels)} classes ({new_classes} new), {signs} signs ({new_signs} new), "
            f"{len(phrases)} phrases ({new_phrases} new), {len(seed['categories'])} categories ({new_categories} new)"
        )
        if uncategorised:
            self.stdout.write(self.style.WARNING(f"No category for: {', '.join(uncategorised)}"))
