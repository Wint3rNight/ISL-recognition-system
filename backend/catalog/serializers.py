from rest_framework import serializers

from .models import Category, Phrase, Sign


class CategoryRefSerializer(serializers.ModelSerializer):
    class Meta:
        model = Category
        fields = ["slug", "name_en", "name_hi"]


class SignRefSerializer(serializers.ModelSerializer):
    class Meta:
        model = Sign
        fields = ["slug", "name_en", "name_hi"]


class SignSummarySerializer(serializers.ModelSerializer):
    category = serializers.SlugRelatedField(slug_field="slug", read_only=True)

    class Meta:
        model = Sign
        fields = ["slug", "name_en", "name_hi", "category"]


class SignDetailSerializer(serializers.ModelSerializer):
    category = CategoryRefSerializer(read_only=True)
    related = SignRefSerializer(many=True, read_only=True)

    class Meta:
        model = Sign
        fields = ["slug", "name_en", "name_hi", "category", "notes", "verification", "related"]


class CategorySerializer(serializers.ModelSerializer):
    sign_count = serializers.IntegerField(read_only=True)

    class Meta:
        model = Category
        fields = ["slug", "name_en", "name_hi", "sign_count"]


class PhraseSerializer(serializers.ModelSerializer):
    situations = serializers.ListField(child=serializers.CharField(), read_only=True)

    class Meta:
        model = Phrase
        fields = ["slug", "text_en", "text_hi", "situations", "is_emergency"]
