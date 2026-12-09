import json
import re
from typing import Any
from uuid import UUID

from django.utils import timezone
from rest_framework import serializers

from apps.companies.models import PaymentScheduleChoices
from apps.employees.models import (
    EmployeeBranchAssignment,
    EmployeeEmploymentHistory,
    EmployeeProfile,
    EmploymentStatusChoices,
)

PHONE_REGEX = re.compile(r"^\+?[1-9]\d{7,14}$")


def _clean_phone(value: str, *, field_label: str = "phone") -> str:
    cleaned = re.sub(r"[\s\-()]", "", value.strip())
    if not PHONE_REGEX.match(cleaned):
        raise serializers.ValidationError(
            f"Enter a valid {field_label} number (e.g. +919820144120)."
        )
    return cleaned


class BranchIdsField(serializers.ListField):
    """Accept JSON arrays, repeated form fields, or JSON-encoded strings in multipart payloads."""

    def to_internal_value(self, data: Any) -> list[UUID]:
        if data is None or data == "":
            return []
        if isinstance(data, str):
            stripped = data.strip()
            if not stripped:
                return []
            if stripped.startswith("["):
                try:
                    data = json.loads(stripped)
                except json.JSONDecodeError as exc:
                    raise serializers.ValidationError("Invalid branch_ids JSON format.") from exc
            else:
                data = [item.strip() for item in stripped.split(",") if item.strip()]
        elif isinstance(data, list) and len(data) == 1 and isinstance(data[0], str):
            first = data[0].strip()
            if first.startswith("["):
                try:
                    data = json.loads(first)
                except json.JSONDecodeError as exc:
                    raise serializers.ValidationError("Invalid branch_ids JSON format.") from exc
        return super().to_internal_value(data)


class EmployeeBranchRefSerializer(serializers.Serializer):
    id = serializers.UUIDField(read_only=True)
    name = serializers.CharField(read_only=True)
    code = serializers.CharField(read_only=True)
    city = serializers.CharField(read_only=True)
    is_active = serializers.BooleanField(read_only=True)


class EmployeeBranchAssignmentSerializer(serializers.ModelSerializer[EmployeeBranchAssignment]):
    branch_id = serializers.UUIDField(source="branch.id", read_only=True)
    branch_name = serializers.CharField(source="branch.name", read_only=True)
    branch_code = serializers.CharField(source="branch.code", read_only=True)

    class Meta:
        model = EmployeeBranchAssignment
        fields = (
            "id",
            "branch_id",
            "branch_name",
            "branch_code",
            "is_primary",
            "assigned_from",
            "assigned_to",
            "is_active",
        )


class EmployeeEmploymentHistorySerializer(serializers.ModelSerializer[EmployeeEmploymentHistory]):
    changed_by_name = serializers.SerializerMethodField()

    class Meta:
        model = EmployeeEmploymentHistory
        fields = (
            "id",
            "event_type",
            "effective_date",
            "previous_value",
            "new_value",
            "notes",
            "changed_by_name",
            "created_at",
        )

    def get_changed_by_name(self, obj: EmployeeEmploymentHistory) -> str | None:
        if not obj.changed_by:
            return None
        return obj.changed_by.full_name or obj.changed_by.email


class _EmployeeBaseSerializer(serializers.ModelSerializer[EmployeeProfile]):
    profile_photo_url = serializers.SerializerMethodField()
    primary_branch = EmployeeBranchRefSerializer(read_only=True)
    assigned_branches = serializers.SerializerMethodField()

    def get_profile_photo_url(self, obj: EmployeeProfile) -> str | None:
        if not obj.profile_photo:
            return None
        request = self.context.get("request")
        url = obj.profile_photo.url
        return request.build_absolute_uri(url) if request else url

    def get_assigned_branches(self, obj: EmployeeProfile) -> list[dict[str, Any]]:
        active_assignments = [a for a in obj.branch_assignments.all() if a.is_active]
        if not active_assignments:
            b = obj.primary_branch
            return [
                {
                    "id": str(b.id),
                    "name": b.name,
                    "code": b.code,
                    "city": b.city,
                    "is_active": b.is_active,
                    "is_primary": True,
                }
            ]
        return [
            {
                "id": str(a.branch.id),
                "name": a.branch.name,
                "code": a.branch.code,
                "city": a.branch.city,
                "is_active": a.branch.is_active,
                "is_primary": a.is_primary,
            }
            for a in active_assignments
        ]


class EmployeeListSerializer(_EmployeeBaseSerializer):
    class Meta:
        model = EmployeeProfile
        fields = (
            "id",
            "employee_code",
            "full_name",
            "phone",
            "email",
            "profile_photo_url",
            "joining_date",
            "designation",
            "department",
            "employment_status",
            "payment_schedule",
            "primary_branch",
            "assigned_branches",
            "created_at",
        )


class EmployeeDetailSerializer(_EmployeeBaseSerializer):
    branch_assignments = EmployeeBranchAssignmentSerializer(many=True, read_only=True)
    employment_history = EmployeeEmploymentHistorySerializer(many=True, read_only=True)

    class Meta:
        model = EmployeeProfile
        fields = (
            "id",
            "user_id",
            "employee_code",
            "full_name",
            "phone",
            "email",
            "address",
            "profile_photo_url",
            "joining_date",
            "designation",
            "department",
            "employment_status",
            "payment_schedule",
            "emergency_contact_name",
            "emergency_contact_phone",
            "emergency_contact_relation",
            "primary_branch",
            "assigned_branches",
            "branch_assignments",
            "employment_history",
            "created_at",
            "updated_at",
        )


class EmployeeCreateSerializer(serializers.Serializer):
    employee_code = serializers.CharField(
        max_length=32, required=False, allow_blank=True, default=""
    )
    full_name = serializers.CharField(max_length=150)
    phone = serializers.CharField(max_length=20)
    email = serializers.EmailField(max_length=255, required=False, allow_blank=True, default="")
    address = serializers.CharField(required=False, allow_blank=True, default="")
    profile_photo = serializers.ImageField(required=False, allow_null=True)
    joining_date = serializers.DateField(required=False, default=timezone.localdate)
    designation = serializers.CharField(
        max_length=100, required=False, allow_blank=True, default=""
    )
    department = serializers.CharField(
        max_length=100, required=False, allow_blank=True, default=""
    )
    primary_branch_id = serializers.UUIDField()
    branch_ids = BranchIdsField(child=serializers.UUIDField(), required=False, default=list)
    employment_status = serializers.ChoiceField(
        choices=EmploymentStatusChoices.choices,
        required=False,
        default=EmploymentStatusChoices.ACTIVE,
    )
    payment_schedule = serializers.ChoiceField(
        choices=PaymentScheduleChoices.choices,
        required=False,
        default=PaymentScheduleChoices.MONTHLY,
    )
    emergency_contact_name = serializers.CharField(
        max_length=120, required=False, allow_blank=True, default=""
    )
    emergency_contact_phone = serializers.CharField(
        max_length=20, required=False, allow_blank=True, default=""
    )
    emergency_contact_relation = serializers.CharField(
        max_length=60, required=False, allow_blank=True, default=""
    )

    def validate_phone(self, value: str) -> str:
        return _clean_phone(value, field_label="phone")

    def validate_emergency_contact_phone(self, value: str) -> str:
        if not value.strip():
            return ""
        return _clean_phone(value, field_label="emergency contact phone")


class EmployeeUpdateSerializer(serializers.Serializer):
    employee_code = serializers.CharField(max_length=32, required=False)
    full_name = serializers.CharField(max_length=150, required=False)
    phone = serializers.CharField(max_length=20, required=False)
    email = serializers.EmailField(max_length=255, required=False, allow_blank=True)
    address = serializers.CharField(required=False, allow_blank=True)
    profile_photo = serializers.ImageField(required=False, allow_null=True)
    joining_date = serializers.DateField(required=False)
    designation = serializers.CharField(max_length=100, required=False, allow_blank=True)
    department = serializers.CharField(max_length=100, required=False, allow_blank=True)
    primary_branch_id = serializers.UUIDField(required=False)
    branch_ids = BranchIdsField(child=serializers.UUIDField(), required=False)
    employment_status = serializers.ChoiceField(
        choices=EmploymentStatusChoices.choices, required=False
    )
    payment_schedule = serializers.ChoiceField(
        choices=PaymentScheduleChoices.choices, required=False
    )
    emergency_contact_name = serializers.CharField(
        max_length=120, required=False, allow_blank=True
    )
    emergency_contact_phone = serializers.CharField(
        max_length=20, required=False, allow_blank=True
    )
    emergency_contact_relation = serializers.CharField(
        max_length=60, required=False, allow_blank=True
    )
    notes = serializers.CharField(required=False, allow_blank=True, default="")

    def validate_phone(self, value: str) -> str:
        return _clean_phone(value, field_label="phone")

    def validate_emergency_contact_phone(self, value: str) -> str:
        if not value.strip():
            return ""
        return _clean_phone(value, field_label="emergency contact phone")


class EmployeeStatusUpdateSerializer(serializers.Serializer):
    status = serializers.ChoiceField(choices=EmploymentStatusChoices.choices)
    reason = serializers.CharField(required=False, allow_blank=True, default="")
    effective_date = serializers.DateField(required=False, default=timezone.localdate)
