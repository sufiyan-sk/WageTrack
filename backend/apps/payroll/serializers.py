from decimal import Decimal

from rest_framework import serializers

from apps.payroll.models import (
    AdvanceRecovery,
    EmployeeFinancialTransaction,
    PaymentMethodChoices,
    PayrollRecord,
    SalaryPayment,
    TransactionTypeChoices,
)


class EmployeeFinancialTransactionSerializer(serializers.ModelSerializer):
    employee_id = serializers.UUIDField(read_only=True)
    employee_name = serializers.CharField(source="employee.full_name", read_only=True)
    employee_code = serializers.CharField(source="employee.employee_code", read_only=True)
    branch_name = serializers.CharField(source="employee.primary_branch.name", read_only=True)
    payroll_record_id = serializers.UUIDField(read_only=True, allow_null=True)
    reversed_transaction_id = serializers.UUIDField(read_only=True, allow_null=True)
    reversal_transaction_id = serializers.SerializerMethodField()
    outstanding_amount = serializers.DecimalField(
        max_digits=12, decimal_places=2, read_only=True
    )
    recovery_status = serializers.CharField(read_only=True)
    recorded_by_name = serializers.SerializerMethodField()
    reversed_by_name = serializers.SerializerMethodField()

    class Meta:
        model = EmployeeFinancialTransaction
        fields = [
            "id",
            "employee_id",
            "employee_name",
            "employee_code",
            "branch_name",
            "transaction_type",
            "amount",
            "currency",
            "reason",
            "transaction_date",
            "salary_period_start",
            "salary_period_end",
            "payroll_record_id",
            "payment_method",
            "payment_reference",
            "notes",
            "already_paid",
            "recovered_amount",
            "outstanding_amount",
            "recovery_status",
            "status",
            "reversed_transaction_id",
            "reversal_transaction_id",
            "reversal_reason",
            "reversed_by_name",
            "reversed_at",
            "recorded_by_name",
            "created_at",
            "updated_at",
        ]

    def get_reversal_transaction_id(self, obj: EmployeeFinancialTransaction) -> str | None:
        rev = getattr(obj, "reversal_transaction", None)
        return str(rev.id) if rev else None

    def get_recorded_by_name(self, obj: EmployeeFinancialTransaction) -> str | None:
        return obj.created_by.full_name if obj.created_by else None

    def get_reversed_by_name(self, obj: EmployeeFinancialTransaction) -> str | None:
        return obj.reversed_by.full_name if obj.reversed_by else None


class CreateFinancialTransactionSerializer(serializers.Serializer):
    employee_id = serializers.UUIDField()
    transaction_type = serializers.ChoiceField(choices=TransactionTypeChoices.choices)
    amount = serializers.DecimalField(max_digits=12, decimal_places=2, min_value=Decimal("0.01"))
    reason = serializers.CharField(max_length=500, allow_blank=False)
    transaction_date = serializers.DateField(required=False)
    salary_period_start = serializers.DateField(required=False, allow_null=True)
    salary_period_end = serializers.DateField(required=False, allow_null=True)
    payment_method = serializers.ChoiceField(
        choices=[*PaymentMethodChoices.choices, ("", "None")],
        required=False,
        default="",
    )
    payment_reference = serializers.CharField(
        max_length=100, required=False, allow_blank=True, default=""
    )
    notes = serializers.CharField(required=False, allow_blank=True, default="")
    already_paid = serializers.BooleanField(required=False, default=False)
    idempotency_key = serializers.CharField(
        max_length=128, required=False, allow_blank=True, default=""
    )

    def validate_reason(self, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise serializers.ValidationError("Reason is required.")
        return cleaned

    def validate(self, attrs: dict) -> dict:
        p_start = attrs.get("salary_period_start")
        p_end = attrs.get("salary_period_end")
        if (p_start is None) ^ (p_end is None):
            raise serializers.ValidationError(
                {"salary_period_end": ["Provide both salary_period_start and salary_period_end."]}
            )
        if p_start and p_end and p_end < p_start:
            raise serializers.ValidationError(
                {"salary_period_end": ["Period end cannot precede period start."]}
            )
        return attrs


class ReverseReasonSerializer(serializers.Serializer):
    reason = serializers.CharField(max_length=500, allow_blank=False)

    def validate_reason(self, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise serializers.ValidationError("A correction/reversal reason is required.")
        return cleaned


class AdvanceRecoverySerializer(serializers.ModelSerializer):
    original_advance_id = serializers.UUIDField(read_only=True)
    payroll_record_id = serializers.UUIDField(read_only=True)
    created_by_name = serializers.SerializerMethodField()

    class Meta:
        model = AdvanceRecovery
        fields = [
            "id",
            "original_advance_id",
            "payroll_record_id",
            "recovery_amount",
            "recovery_date",
            "status",
            "created_by_name",
            "created_at",
        ]

    def get_created_by_name(self, obj: AdvanceRecovery) -> str | None:
        return obj.created_by.full_name if obj.created_by else None


class PayrollRecordSerializer(serializers.ModelSerializer):
    employee_id = serializers.UUIDField(read_only=True)
    employee_name = serializers.CharField(source="employee.full_name", read_only=True)
    employee_code = serializers.CharField(source="employee.employee_code", read_only=True)
    branch_name = serializers.CharField(source="employee.primary_branch.name", read_only=True)
    finalized_by_name = serializers.SerializerMethodField()
    advance_recoveries = AdvanceRecoverySerializer(many=True, read_only=True)

    class Meta:
        model = PayrollRecord
        fields = [
            "id",
            "employee_id",
            "employee_name",
            "employee_code",
            "branch_name",
            "period_start",
            "period_end",
            "period_label",
            "attendance_summary",
            "earned_wages",
            "bonus_total",
            "paid_separately_bonus_total",
            "advance_recovery_total",
            "other_deductions",
            "gross_earnings",
            "net_salary",
            "total_payments",
            "remaining_payable",
            "status",
            "finalized_at",
            "finalized_by_name",
            "notes",
            "advance_recoveries",
            "created_at",
            "updated_at",
        ]

    def get_finalized_by_name(self, obj: PayrollRecord) -> str | None:
        return obj.finalized_by.full_name if obj.finalized_by else None


class PayrollPreviewSerializer(serializers.Serializer):
    employee_id = serializers.UUIDField()
    month = serializers.RegexField(regex=r"^\d{4}-\d{2}$", required=False, allow_blank=True)
    period_start = serializers.DateField(required=False)
    period_end = serializers.DateField(required=False)
    advance_recovery_amount = serializers.DecimalField(
        max_digits=12,
        decimal_places=2,
        min_value=Decimal("0.00"),
        required=False,
        allow_null=True,
    )
    other_deductions = serializers.DecimalField(
        max_digits=12,
        decimal_places=2,
        min_value=Decimal("0.00"),
        required=False,
        allow_null=True,
    )
    notes = serializers.CharField(required=False, allow_blank=True, default="")


class PayrollFinalizeSerializer(serializers.Serializer):
    advance_recovery_amount = serializers.DecimalField(
        max_digits=12,
        decimal_places=2,
        min_value=Decimal("0.00"),
        required=False,
        allow_null=True,
    )
    other_deductions = serializers.DecimalField(
        max_digits=12,
        decimal_places=2,
        min_value=Decimal("0.00"),
        required=False,
        allow_null=True,
    )
    notes = serializers.CharField(required=False, allow_blank=True, default="")


class SalaryPaymentSerializer(serializers.ModelSerializer):
    employee_id = serializers.UUIDField(read_only=True)
    employee_name = serializers.CharField(source="employee.full_name", read_only=True)
    employee_code = serializers.CharField(source="employee.employee_code", read_only=True)
    branch_name = serializers.CharField(source="employee.primary_branch.name", read_only=True)
    payroll_record_id = serializers.UUIDField(read_only=True)
    period_label = serializers.CharField(source="payroll_record.period_label", read_only=True)
    reversed_payment_id = serializers.UUIDField(read_only=True, allow_null=True)
    recorded_by_name = serializers.SerializerMethodField()
    reversed_by_name = serializers.SerializerMethodField()

    class Meta:
        model = SalaryPayment
        fields = [
            "id",
            "receipt_number",
            "employee_id",
            "employee_name",
            "employee_code",
            "branch_name",
            "payroll_record_id",
            "period_label",
            "amount",
            "payment_method",
            "payment_reference",
            "payment_date",
            "paid_at",
            "notes",
            "status",
            "reversed_payment_id",
            "reversal_reason",
            "reversed_by_name",
            "reversed_at",
            "recorded_by_name",
            "created_at",
            "updated_at",
        ]

    def get_recorded_by_name(self, obj: SalaryPayment) -> str | None:
        return obj.recorded_by.full_name if obj.recorded_by else None

    def get_reversed_by_name(self, obj: SalaryPayment) -> str | None:
        return obj.reversed_by.full_name if obj.reversed_by else None


class CreateSalaryPaymentSerializer(serializers.Serializer):
    payroll_record_id = serializers.UUIDField()
    employee_id = serializers.UUIDField(required=False, allow_null=True)
    amount = serializers.DecimalField(max_digits=12, decimal_places=2, min_value=Decimal("0.01"))
    payment_method = serializers.ChoiceField(choices=PaymentMethodChoices.choices)
    payment_reference = serializers.CharField(
        max_length=100, required=False, allow_blank=True, default=""
    )
    payment_date = serializers.DateField(required=False)
    notes = serializers.CharField(required=False, allow_blank=True, default="")
    idempotency_key = serializers.CharField(
        max_length=128, required=False, allow_blank=True, default=""
    )
