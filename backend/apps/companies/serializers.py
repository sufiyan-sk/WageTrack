from decimal import Decimal
from zoneinfo import available_timezones

from rest_framework import serializers

from apps.companies.models import (
    AttendancePolicy,
    Branch,
    BranchStatusChoices,
    Company,
    CompanySettings,
    CompanyStatusChoices,
)

_VALID_TIMEZONES = available_timezones()


def validate_timezone_value(value: str) -> str:
    cleaned = value.strip()
    if cleaned not in _VALID_TIMEZONES:
        raise serializers.ValidationError("Enter a valid IANA timezone (e.g. Asia/Kolkata).")
    return cleaned


def validate_currency_value(value: str) -> str:
    cleaned = value.strip().upper()
    if len(cleaned) != 3 or not cleaned.isalpha():
        raise serializers.ValidationError("Currency code must be a 3-letter ISO code (e.g. INR).")
    return cleaned


class CompanySettingsSerializer(serializers.ModelSerializer[CompanySettings]):
    default_work_hours = serializers.DecimalField(
        max_digits=4,
        decimal_places=2,
        min_value=Decimal("0.50"),
        max_value=Decimal("24.00"),
    )
    max_advance_recovery_percent = serializers.DecimalField(
        max_digits=5,
        decimal_places=2,
        min_value=Decimal("0.00"),
        max_value=Decimal("100.00"),
        required=False,
    )

    class Meta:
        model = CompanySettings
        fields = (
            "default_work_hours",
            "default_payment_schedule",
            "require_gps_for_employee_checkin",
            "max_advance_recovery_percent",
            "require_payment_reference",
            "date_format",
        )


class AttendancePolicySerializer(serializers.ModelSerializer[AttendancePolicy]):
    class Meta:
        model = AttendancePolicy
        fields = (
            "work_start_time",
            "work_end_time",
            "late_grace_minutes",
            "half_day_threshold_minutes",
            "overtime_enabled",
            "allow_multiple_checkins",
        )

    def validate(self, attrs: dict) -> dict:
        start = attrs.get("work_start_time") or (
            self.instance.work_start_time if self.instance else None
        )
        end = attrs.get("work_end_time") or (
            self.instance.work_end_time if self.instance else None
        )
        if start and end and start >= end:
            raise serializers.ValidationError(
                {"work_end_time": ["Work end time must be after work start time."]}
            )
        return attrs


class CompanySerializer(serializers.ModelSerializer[Company]):
    settings = CompanySettingsSerializer(read_only=True)
    attendance_policy = AttendancePolicySerializer(read_only=True)
    logo_url = serializers.SerializerMethodField()
    branches_count = serializers.IntegerField(read_only=True, default=0)
    active_employees_count = serializers.IntegerField(read_only=True, default=0)

    class Meta:
        model = Company
        fields = (
            "id",
            "name",
            "slug",
            "logo_url",
            "industry",
            "phone",
            "email",
            "address",
            "country",
            "state",
            "city",
            "postal_code",
            "currency_code",
            "timezone",
            "default_language",
            "status",
            "is_active",
            "settings",
            "attendance_policy",
            "branches_count",
            "active_employees_count",
            "created_at",
            "updated_at",
        )

    def get_logo_url(self, obj: Company) -> str | None:
        if not obj.logo:
            return None
        request = self.context.get("request")
        url = obj.logo.url
        return request.build_absolute_uri(url) if request else url


class CompanyCreateSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=150)
    industry = serializers.CharField(max_length=120, required=False, allow_blank=True, default="")
    phone = serializers.CharField(max_length=25, required=False, allow_blank=True, default="")
    email = serializers.EmailField(max_length=255, required=False, allow_blank=True, default="")
    address = serializers.CharField(required=False, allow_blank=True, default="")
    country = serializers.CharField(max_length=100, required=False, default="India")
    state = serializers.CharField(max_length=100, required=False, allow_blank=True, default="")
    city = serializers.CharField(max_length=100, required=False, allow_blank=True, default="")
    postal_code = serializers.CharField(max_length=20, required=False, allow_blank=True, default="")
    currency_code = serializers.CharField(max_length=3, required=False, default="INR")
    timezone = serializers.CharField(max_length=64, required=False, default="Asia/Kolkata")
    default_language = serializers.ChoiceField(choices=["en", "hi"], required=False, default="en")
    logo = serializers.ImageField(required=False, allow_null=True)
    primary_branch_name = serializers.CharField(
        max_length=150, required=False, allow_blank=True, default=""
    )

    def validate_timezone(self, value: str) -> str:
        return validate_timezone_value(value)

    def validate_currency_code(self, value: str) -> str:
        return validate_currency_value(value)


class CompanyUpdateSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=150, required=False)
    industry = serializers.CharField(max_length=120, required=False, allow_blank=True)
    phone = serializers.CharField(max_length=25, required=False, allow_blank=True)
    email = serializers.EmailField(max_length=255, required=False, allow_blank=True)
    address = serializers.CharField(required=False, allow_blank=True)
    country = serializers.CharField(max_length=100, required=False)
    state = serializers.CharField(max_length=100, required=False, allow_blank=True)
    city = serializers.CharField(max_length=100, required=False, allow_blank=True)
    postal_code = serializers.CharField(max_length=20, required=False, allow_blank=True)
    currency_code = serializers.CharField(max_length=3, required=False)
    timezone = serializers.CharField(max_length=64, required=False)
    default_language = serializers.ChoiceField(choices=["en", "hi"], required=False)
    status = serializers.ChoiceField(choices=CompanyStatusChoices.choices, required=False)
    logo = serializers.ImageField(required=False, allow_null=True)
    settings = CompanySettingsSerializer(required=False, partial=True)
    attendance_policy = AttendancePolicySerializer(required=False, partial=True)

    def validate_timezone(self, value: str) -> str:
        return validate_timezone_value(value)

    def validate_currency_code(self, value: str) -> str:
        return validate_currency_value(value)


class BranchSerializer(serializers.ModelSerializer[Branch]):
    employees_count = serializers.IntegerField(read_only=True, default=0)

    class Meta:
        model = Branch
        fields = (
            "id",
            "name",
            "code",
            "address",
            "city",
            "state",
            "postal_code",
            "latitude",
            "longitude",
            "geofence_radius_meters",
            "is_primary",
            "status",
            "is_active",
            "employees_count",
            "created_at",
            "updated_at",
        )


class BranchWriteSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=150, required=False)
    code = serializers.CharField(max_length=32, required=False, allow_blank=True)
    address = serializers.CharField(required=False, allow_blank=True)
    city = serializers.CharField(max_length=100, required=False, allow_blank=True)
    state = serializers.CharField(max_length=100, required=False, allow_blank=True)
    postal_code = serializers.CharField(max_length=20, required=False, allow_blank=True)
    latitude = serializers.DecimalField(
        max_digits=9,
        decimal_places=6,
        required=False,
        allow_null=True,
        min_value=Decimal("-90"),
        max_value=Decimal("90"),
    )
    longitude = serializers.DecimalField(
        max_digits=9,
        decimal_places=6,
        required=False,
        allow_null=True,
        min_value=Decimal("-180"),
        max_value=Decimal("180"),
    )
    geofence_radius_meters = serializers.IntegerField(
        required=False,
        allow_null=True,
        min_value=1,
    )
    is_primary = serializers.BooleanField(required=False)
    status = serializers.ChoiceField(choices=BranchStatusChoices.choices, required=False)
    is_active = serializers.BooleanField(required=False)

    def validate_code(self, value: str) -> str:
        return value.strip().upper()
