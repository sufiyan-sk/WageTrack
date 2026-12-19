from decimal import Decimal
from typing import Any

from rest_framework import serializers

from apps.companies.models import PaymentScheduleChoices
from apps.wages.models import (
    CompensationProfile,
    CompensationTypeChoices,
    HalfDayPolicyChoices,
    OvertimePolicyChoices,
    WageLedgerEntry,
    WageTypeChoices,
    WorkingDayPolicyChoices,
)


class CompensationProfileSerializer(serializers.ModelSerializer):
    employee_id = serializers.UUIDField(read_only=True)
    employee_name = serializers.CharField(source="employee.full_name", read_only=True)
    employee_code = serializers.CharField(source="employee.employee_code", read_only=True)
    branch_name = serializers.CharField(source="employee.primary_branch.name", read_only=True)
    created_by_name = serializers.SerializerMethodField()
    can_edit_in_place = serializers.SerializerMethodField()

    class Meta:
        model = CompensationProfile
        fields = [
            "id",
            "employee_id",
            "employee_name",
            "employee_code",
            "branch_name",
            "compensation_type",
            "rate",
            "effective_start_date",
            "effective_end_date",
            "payment_frequency",
            "standard_work_hours",
            "overtime_policy",
            "overtime_multiplier",
            "overtime_hourly_rate",
            "half_day_policy",
            "half_day_ratio",
            "half_day_fixed_amount",
            "pay_on_holiday",
            "pay_on_weekly_off",
            "pay_on_leave",
            "deduct_breaks",
            "working_day_policy",
            "monthly_working_days",
            "deduct_unpaid_absence",
            "applicable_attendance_policy_id",
            "notes",
            "is_active",
            "can_edit_in_place",
            "created_by_name",
            "created_at",
            "updated_at",
        ]

    def get_created_by_name(self, obj: CompensationProfile) -> str | None:
        return obj.created_by.full_name if obj.created_by else None

    def get_can_edit_in_place(self, obj: CompensationProfile) -> bool:
        if not obj.is_active or obj.effective_end_date is not None:
            return False
        has_entries = getattr(obj, "_has_wage_entries", None)
        if has_entries is None:
            has_entries = obj.wage_entries.exists()
        return not bool(has_entries)


class CompensationProfileCreateSerializer(serializers.Serializer):
    employee_id = serializers.UUIDField()
    compensation_type = serializers.ChoiceField(choices=CompensationTypeChoices.choices)
    rate = serializers.DecimalField(max_digits=12, decimal_places=2, min_value=Decimal("0.01"))
    effective_start_date = serializers.DateField()
    effective_end_date = serializers.DateField(required=False, allow_null=True)
    payment_frequency = serializers.ChoiceField(
        choices=PaymentScheduleChoices.choices,
        required=False,
    )
    standard_work_hours = serializers.DecimalField(
        max_digits=4,
        decimal_places=2,
        min_value=Decimal("0.50"),
        max_value=Decimal("24.00"),
        required=False,
        default=Decimal("8.00"),
    )
    overtime_policy = serializers.ChoiceField(
        choices=OvertimePolicyChoices.choices,
        required=False,
        default=OvertimePolicyChoices.MULTIPLIER,
    )
    overtime_multiplier = serializers.DecimalField(
        max_digits=4,
        decimal_places=2,
        min_value=Decimal("1.00"),
        max_value=Decimal("5.00"),
        required=False,
        default=Decimal("1.50"),
    )
    overtime_hourly_rate = serializers.DecimalField(
        max_digits=12,
        decimal_places=2,
        min_value=Decimal("0.00"),
        required=False,
        allow_null=True,
    )
    half_day_policy = serializers.ChoiceField(
        choices=HalfDayPolicyChoices.choices,
        required=False,
        default=HalfDayPolicyChoices.RATIO,
    )
    half_day_ratio = serializers.DecimalField(
        max_digits=4,
        decimal_places=3,
        min_value=Decimal("0.010"),
        max_value=Decimal("1.000"),
        required=False,
        default=Decimal("0.500"),
    )
    half_day_fixed_amount = serializers.DecimalField(
        max_digits=12,
        decimal_places=2,
        min_value=Decimal("0.00"),
        required=False,
        allow_null=True,
    )
    pay_on_holiday = serializers.BooleanField(required=False, default=True)
    pay_on_weekly_off = serializers.BooleanField(required=False, default=True)
    pay_on_leave = serializers.BooleanField(required=False, default=False)
    deduct_breaks = serializers.BooleanField(required=False, default=True)
    working_day_policy = serializers.ChoiceField(
        choices=WorkingDayPolicyChoices.choices,
        required=False,
        default=WorkingDayPolicyChoices.FIXED_30_DAYS,
    )
    monthly_working_days = serializers.IntegerField(
        min_value=1,
        max_value=31,
        required=False,
        default=30,
    )
    deduct_unpaid_absence = serializers.BooleanField(required=False, default=True)
    applicable_attendance_policy_id = serializers.UUIDField(required=False, allow_null=True)
    notes = serializers.CharField(required=False, allow_blank=True, default="")

    def validate(self, attrs: dict[str, Any]) -> dict[str, Any]:
        end_date = attrs.get("effective_end_date")
        if end_date is not None and end_date < attrs["effective_start_date"]:
            raise serializers.ValidationError(
                {"effective_end_date": ["Effective end date cannot precede effective start date."]}
            )
        if (
            attrs.get("overtime_policy") == OvertimePolicyChoices.FIXED_HOURLY
            and attrs.get("overtime_hourly_rate") is None
        ):
            raise serializers.ValidationError(
                {
                    "overtime_hourly_rate": [
                        "Overtime hourly rate is required when overtime policy is FIXED_HOURLY."
                    ]
                }
            )
        if (
            attrs.get("half_day_policy") == HalfDayPolicyChoices.FIXED_AMOUNT
            and attrs.get("half_day_fixed_amount") is None
        ):
            raise serializers.ValidationError(
                {
                    "half_day_fixed_amount": [
                        "Fixed half-day amount is required when half-day policy is FIXED_AMOUNT."
                    ]
                }
            )
        return attrs


class CompensationProfileUpdateSerializer(serializers.Serializer):
    compensation_type = serializers.ChoiceField(
        choices=CompensationTypeChoices.choices, required=False
    )
    rate = serializers.DecimalField(
        max_digits=12, decimal_places=2, min_value=Decimal("0.01"), required=False
    )
    effective_start_date = serializers.DateField(required=False)
    payment_frequency = serializers.ChoiceField(
        choices=PaymentScheduleChoices.choices,
        required=False,
    )
    standard_work_hours = serializers.DecimalField(
        max_digits=4,
        decimal_places=2,
        min_value=Decimal("0.50"),
        max_value=Decimal("24.00"),
        required=False,
    )
    overtime_policy = serializers.ChoiceField(
        choices=OvertimePolicyChoices.choices,
        required=False,
    )
    overtime_multiplier = serializers.DecimalField(
        max_digits=4,
        decimal_places=2,
        min_value=Decimal("1.00"),
        max_value=Decimal("5.00"),
        required=False,
    )
    overtime_hourly_rate = serializers.DecimalField(
        max_digits=12,
        decimal_places=2,
        min_value=Decimal("0.00"),
        required=False,
        allow_null=True,
    )
    half_day_policy = serializers.ChoiceField(
        choices=HalfDayPolicyChoices.choices,
        required=False,
    )
    half_day_ratio = serializers.DecimalField(
        max_digits=4,
        decimal_places=3,
        min_value=Decimal("0.010"),
        max_value=Decimal("1.000"),
        required=False,
    )
    half_day_fixed_amount = serializers.DecimalField(
        max_digits=12,
        decimal_places=2,
        min_value=Decimal("0.00"),
        required=False,
        allow_null=True,
    )
    pay_on_holiday = serializers.BooleanField(required=False)
    pay_on_weekly_off = serializers.BooleanField(required=False)
    pay_on_leave = serializers.BooleanField(required=False)
    deduct_breaks = serializers.BooleanField(required=False)
    working_day_policy = serializers.ChoiceField(
        choices=WorkingDayPolicyChoices.choices,
        required=False,
    )
    monthly_working_days = serializers.IntegerField(
        min_value=1,
        max_value=31,
        required=False,
    )
    deduct_unpaid_absence = serializers.BooleanField(required=False)
    applicable_attendance_policy_id = serializers.UUIDField(required=False, allow_null=True)
    notes = serializers.CharField(required=False, allow_blank=True)


class WageLedgerEntrySerializer(serializers.ModelSerializer):
    employee_id = serializers.UUIDField(read_only=True)
    employee_name = serializers.CharField(source="employee.full_name", read_only=True)
    employee_code = serializers.CharField(source="employee.employee_code", read_only=True)
    branch_id = serializers.UUIDField(read_only=True, allow_null=True)
    branch_name = serializers.SerializerMethodField()
    attendance_record_id = serializers.UUIDField(read_only=True, allow_null=True)
    attendance_status = serializers.SerializerMethodField()
    compensation_profile_id = serializers.UUIDField(read_only=True, allow_null=True)
    reference_entry_id = serializers.UUIDField(read_only=True, allow_null=True)
    outstanding_amount = serializers.DecimalField(
        max_digits=12,
        decimal_places=2,
        read_only=True,
    )
    created_by_name = serializers.SerializerMethodField()

    class Meta:
        model = WageLedgerEntry
        fields = [
            "id",
            "employee_id",
            "employee_name",
            "employee_code",
            "branch_id",
            "branch_name",
            "attendance_record_id",
            "attendance_status",
            "compensation_profile_id",
            "reference_entry_id",
            "earning_date",
            "period_start",
            "period_end",
            "wage_type",
            "direction",
            "quantity",
            "rate",
            "gross_amount",
            "adjustments",
            "final_amount",
            "paid_amount",
            "outstanding_amount",
            "status",
            "description",
            "calculation_meta",
            "created_by_name",
            "created_at",
            "updated_at",
        ]

    def get_branch_name(self, obj: WageLedgerEntry) -> str | None:
        return obj.branch.name if obj.branch else None

    def get_attendance_status(self, obj: WageLedgerEntry) -> str | None:
        return obj.attendance_record.status if obj.attendance_record else None

    def get_created_by_name(self, obj: WageLedgerEntry) -> str | None:
        return obj.created_by.full_name if obj.created_by else None


class WageGenerateSerializer(serializers.Serializer):
    attendance_date = serializers.DateField(required=False)
    date_from = serializers.DateField(required=False)
    date_to = serializers.DateField(required=False)
    month = serializers.RegexField(regex=r"^\d{4}-\d{2}$", required=False)
    employee_id = serializers.UUIDField(required=False)
    branch_id = serializers.UUIDField(required=False)
    attendance_record_id = serializers.UUIDField(required=False)
    include_monthly = serializers.BooleanField(required=False, default=False)
    strict = serializers.BooleanField(required=False, default=False)

    def validate(self, attrs: dict[str, Any]) -> dict[str, Any]:
        date_from = attrs.get("date_from")
        date_to = attrs.get("date_to")
        if date_from and date_to and date_to < date_from:
            raise serializers.ValidationError(
                {"date_to": ["End date cannot precede start date."]}
            )
        if date_from and not date_to:
            attrs["date_to"] = date_from
        elif date_to and not date_from:
            attrs["date_from"] = date_to
        return attrs


class BonusDeductionCreateSerializer(serializers.Serializer):
    employee_id = serializers.UUIDField()
    branch_id = serializers.UUIDField(required=False, allow_null=True)
    earning_date = serializers.DateField(required=False)
    amount = serializers.DecimalField(max_digits=12, decimal_places=2, min_value=Decimal("0.01"))
    description = serializers.CharField(max_length=500)
    idempotency_key = serializers.CharField(max_length=128, required=False, allow_blank=True)


class WageRecalculateSerializer(serializers.Serializer):
    attendance_record_id = serializers.UUIDField()
    reason = serializers.CharField(max_length=500, required=False, default="")


class EmployeeWageAdjustmentEntrySerializer(serializers.Serializer):
    employee_id = serializers.UUIDField()
    reference_entry_id = serializers.UUIDField(required=False, allow_null=True)
    earning_date = serializers.DateField(required=False)
    direction = serializers.ChoiceField(choices=["CREDIT", "DEBIT"])
    amount = serializers.DecimalField(max_digits=12, decimal_places=2, min_value=Decimal("0.01"))
    wage_type = serializers.ChoiceField(
        choices=[WageTypeChoices.ATTENDANCE_ADJUSTMENT, WageTypeChoices.REVERSAL],
        required=False,
        default=WageTypeChoices.ATTENDANCE_ADJUSTMENT,
    )
    description = serializers.CharField(max_length=500)
