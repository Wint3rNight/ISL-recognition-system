"""The model's class labels as names: "16. train ticket" becomes "Train ticket", "Ex. Monsoon" becomes "Monsoon"."""

import re

PREFIX = re.compile(r"^\s*(\d+|Ex)\.\s*")


def clean_label(raw: str) -> str:
    name = PREFIX.sub("", raw).strip()
    return name[:1].upper() + name[1:]
