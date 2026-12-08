"""The sign catalog. A Sign is one word in Indian Sign Language; a ModelClass is one output of a recognition model,
pointing at the sign it means; a Phrase is a ready-made sentence for the quick board."""

from django.db import models


class Category(models.Model):
    slug = models.SlugField(unique=True)
    name_en = models.CharField(max_length=80)
    name_hi = models.CharField(max_length=80, blank=True)
    order = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["order", "name_en"]
        verbose_name_plural = "categories"

    def __str__(self) -> str:
        return self.name_en


class Sign(models.Model):
    class Verification(models.TextChoices):
        UNVERIFIED = "unverified", "Unverified"
        VERIFIED = "verified", "Verified by a signer"

    slug = models.SlugField(unique=True)
    name_en = models.CharField(max_length=120)
    name_hi = models.CharField(max_length=120, blank=True)
    category = models.ForeignKey(Category, null=True, blank=True, on_delete=models.SET_NULL, related_name="signs")
    notes = models.TextField(blank=True)
    verification = models.CharField(max_length=12, choices=Verification.choices, default=Verification.UNVERIFIED)
    related = models.ManyToManyField("self", blank=True, symmetrical=True)
    created = models.DateTimeField(auto_now_add=True)
    updated = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["name_en"]
        indexes = [models.Index(fields=["name_en"])]

    def __str__(self) -> str:
        return self.name_en


class ModelClass(models.Model):
    """One output of a recognition model (by its class index) and the sign it stands for."""

    model_name = models.CharField(max_length=80)
    class_index = models.PositiveIntegerField()
    raw_label = models.CharField(max_length=120)
    sign = models.ForeignKey(Sign, null=True, blank=True, on_delete=models.SET_NULL, related_name="model_classes")

    class Meta:
        ordering = ["model_name", "class_index"]
        constraints = [models.UniqueConstraint(fields=["model_name", "class_index"], name="unique_model_class")]

    def __str__(self) -> str:
        return f"{self.model_name} #{self.class_index}: {self.raw_label}"


class Phrase(models.Model):
    slug = models.SlugField(unique=True)
    text_en = models.CharField(max_length=240)
    text_hi = models.CharField(max_length=240, blank=True)
    situations = models.JSONField(default=list, blank=True)  # tags such as "everyday", "clinic", "travel"
    is_emergency = models.BooleanField(default=False)
    order = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["order", "text_en"]

    def __str__(self) -> str:
        return self.text_en
