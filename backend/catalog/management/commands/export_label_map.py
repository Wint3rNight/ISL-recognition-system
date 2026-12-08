"""Writes the label map the model service reads: each class index of a model and the slug of the sign it means."""

import json
from pathlib import Path

from django.core.management.base import BaseCommand, CommandError

from catalog.models import ModelClass


class Command(BaseCommand):
    help = 'Write {"<class index>": "<sign slug>"} for one model.'

    def add_arguments(self, parser):
        parser.add_argument("--model", default="isl-bilstm-include")
        parser.add_argument("--out", type=Path, required=True)

    def handle(self, *args, model: str, out: Path, **options):
        rows = ModelClass.objects.filter(model_name=model).select_related("sign").order_by("class_index")
        if not rows.exists():
            raise CommandError(f"No classes stored for {model}: run seed_catalog first")
        mapping = {str(row.class_index): row.sign.slug if row.sign else None for row in rows}
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(json.dumps(mapping, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
        self.stdout.write(f"{len(mapping)} classes written to {out}")
