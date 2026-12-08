"""Turns a model's class labels ("1. Dog", "16. train ticket", "Ex. Monsoon") into sign names ("Dog", "Train ticket",
"Monsoon")."""

import re

# Labels whose cleaned form still reads wrong: two words for one sign, or capitals in the middle of a phrase.
NAME_FIXES = {
    "big large": "Big, large",
    "small little": "Small, little",
    "good morning": "Good morning",
    "store or shop": "Store or shop",
    "street or road": "Street or road",
    "train station": "Train station",
    "t-shirt": "T-shirt",
}

PREFIX = re.compile(r"^\s*[0-9A-Za-z]+\.\s+")


def clean_label(raw: str) -> str:
    """Drops the dataset's numbering ("16. ", "Ex. "), trims, and capitalises the first letter only."""
    name = PREFIX.sub("", raw).strip()
    if name.lower() in NAME_FIXES:
        return NAME_FIXES[name.lower()]
    return name[:1].upper() + name[1:]
