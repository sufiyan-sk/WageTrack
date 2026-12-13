from decimal import Decimal
from typing import Any

from rest_framework import serializers

from apps.payments.models import (
    AdvanceRecovery,
    AdvanceRequest,
    PaymentAllocation,
    PaymentMethodChoices,
    PaymentTransaction,
    PaymentTypeChoices,
)


class PaymentAllocationSerializer(serializers.ModelSerializer):
    wage_ledger_entry_id = serializers.UUIDField(read_only=True)
    earning_date = serializers.DateField(source="wage_ledger_entry.earning_date", read_only=True)
    wage_type = serializers.CharField(source="wage_ledger_entry.wage_type", read_only=True)
    entry_final_amount = serializers.DecimalField(
        source="wage_ledger_entry.final_amount",
        max_digits=12,
        decimal_places=2,
        read_only=True,
    )
    entry_paid_amount = serializers.DecimalField(
        source="wage_ledger_entry.paid_amount",
        max_digits=12,
        decimal_places=2,
        read_only=True,
    )

    class Meta:
        model = PaymentAllocation
        fields = [
            "id",
            "wage_ledger_entry_id",
            "earning_date",
            "wage_type",
            "entry_final_amount",
            "entry_paid_amount",
            "allocated_amount",
            "allocation_type",
            "is_reversed",
            "reversed_at",
            "created_at",
        ]


class PaymentTransactionSerializer(serializers.ModelSerializer):
    employee_id = serializers.UUIDField(read_only=True)
    employee_name = serializers.CharField(source="employee.full_name", read_only=True)
    employee_code = serializers.CharField(source="employee.employee_code", read_only=True)
    branch_name = serializers.CharField(source="employee.primary_branch.name", read_only=True)
    advance_id = serializers.UUIDField(read_only=True, allow_null=True)
    reversed_transaction_id = serializers.UUIDField(read_only=True, allow_null=True)
    reversal_transaction_id = serializers.SerializerMethodField()
    created_by_name = serializers.SerializerMethodField()
    reversed_by_name = serializers.SerializerMethodField()
    allocations = serializers.SerializerMethodField()

    class Meta:
        model = PaymentTransaction
        fields = [
            "id",
            "receipt_number",
            "employee_id",
            "employee_name",
            "employee_code",
            "branch_name",
            "advance_id",
            "reversed_transaction_id",
            "reversal_transaction_id",
            "payment_type",
            "payment_method",
            "amount",
            "payment_date",
            "paid_at",
            "reference_number",
            "notes",
            "reversal_reason",
            "status",
            "idempotency_key",
            "created_by_name",
            "reversed_by_name",
            "reversed_at",
            "allocations",
            "created_at",
            "updated_at",
        ]

    def get_reversal_transaction_id(self, obj: PaymentTransaction) -> str | None:
        rev = getattr(obj, "reversal_transaction", None)
        return str(rev.id) if rev else None

    def get_created_by_name(self, obj: PaymentTransaction) -> str | None:
        return obj.created_by.full_name if obj.created_by else None

    def get_reversed_by_name(self, obj: PaymentTransaction) -> str | None:
        return obj.reversed_by.full_name if obj.reversed_by else None

    def get_allocations(self, obj: PaymentTransaction) -> list[dict[str, Any]]:
        qs = obj.allocations.select_related("wage_ledger_entry").all()
        return PaymentAllocationSerializer(qs, many=True).data


class ManualAllocationInputSerializer(serializers.Serializer):
    wage_ledger_entry_id = serializers.UUIDField()
    amount = serializers.DecimalField(max_digits=12, decimal_places=2, min_value=Decimal("0.01"))


class PaymentCreateSerializer(serializers.Serializer):
    employee_id = serializers.UUIDField()
    payment_type = serializers.ChoiceField(
        choices=[
            PaymentTypeChoices.WAGE_PAYMENT,
            PaymentTypeChoices.SALARY_PAYMENT,
            PaymentTypeChoices.ADVANCE_PAYMENT,
            PaymentTypeChoices.BONUS_PAYMENT,
            PaymentTypeChoices.OTHER_PAYMENT,
        ]
    )
    payment_method = serializers.ChoiceField(choices=PaymentMethodChoices.choices)
    amount = serializers.DecimalField(max_digits=12, decimal_places=2, min_value=Decimal("0.01"))
    payment_date = serializers.DateField(required=False)
    reference_number = serializers.CharField(
        max_length=100, required=False, allow_blank=True, default=""
    )
    notes = serializers.CharField(required=False, allow_blank=True, default="")
    idempotency_key = serializers.CharField(
        max_length=128, required=False, allow_blank=True, default=""
    )
    advance_id = serializers.UUIDField(required=False, allow_null=True)
    wage_ledger_entry_ids = serializers.ListField(
        child=serializers.UUIDField(),
        required=False,
        allow_empty=True,
    )
    allocations = ManualAllocationInputSerializer(many=True, required=False)


class PaymentReverseSerializer(serializers.Serializer):
    reason = serializers.CharField(max_length=500, allow_blank=False)

    def validate_reason(self, value: str) -> str:
        trimmed = value.strip()
        if not trimmed:
            raise serializers.ValidationError("A reversal reason is required.")
        return trimmed


class AdvanceRecoverySerializer(serializers.ModelSerializer):
    deduction_entry_id = serializers.UUIDField(read_only=True)
    created_by_name = serializers.SerializerMethodField()

    class Meta:
        model = AdvanceRecovery
        fields = [
            "id",
            "deduction_entry_id",
            "recovered_amount",
            "recovery_date",
            "notes",
            "created_by_name",
            "created_at",
        ]

    def get_created_by_name(self, obj: AdvanceRecovery) -> str | None:
        return obj.created_by.full_name if obj.created_by else None


class AdvanceRequestSerializer(serializers.ModelSerializer):
    employee_id = serializers.UUIDField(read_only=True)
    employee_name = serializers.CharField(source="employee.full_name", read_only=True)
    employee_code = serializers.CharField(source="employee.employee_code", read_only=True)
    branch_name = serializers.CharField(source="employee.primary_branch.name", read_only=True)
    outstanding_advance = serializers.DecimalField(
        max_digits=12,
        decimal_places=2,
        read_only=True,
    )
    requested_by_name = serializers.SerializerMethodField()
    approved_by_name = serializers.SerializerMethodField()
    recoveries = AdvanceRecoverySerializer(many=True, read_only=True)

    class Meta:
        model = AdvanceRequest
        fields = [
            "id",
            "employee_id",
            "employee_name",
            "employee_code",
            "branch_name",
            "requested_amount",
            "approved_amount",
            "disbursed_amount",
            "recovered_amount",
            "outstanding_advance",
            "request_date",
            "reason",
            "notes",
            "status",
            "requested_by_name",
            "approved_by_name",
            "approved_at",
            "approval_notes",
            "recoveries",
            "created_at",
            "updated_at",
        ]

    def get_requested_by_name(self, obj: AdvanceRequest) -> str | None:
        return obj.requested_by.full_name if obj.requested_by else None

    def get_approved_by_name(self, obj: AdvanceRequest) -> str | None:
        return obj.approved_by.full_name if obj.approved_by else None


class AdvanceCreateSerializer(serializers.Serializer):
    employee_id = serializers.UUIDField()
    requested_amount = serializers.DecimalField(
        max_digits=12, decimal_places=2, min_value=Decimal("0.01")
    )
    request_date = serializers.DateField(required=False)
    reason = serializers.CharField(max_length=500, required=False, allow_blank=True, default="")
    notes = serializers.CharField(max_length=500, required=False, allow_blank=True, default="")


class AdvanceApproveSerializer(serializers.Serializer):
    action = serializers.ChoiceField(
        choices=["APPROVE", "REJECT"], required=False, default="APPROVE"
    )
    approved_amount = serializers.DecimalField(
        max_digits=12,
        decimal_places=2,
        min_value=Decimal("0.01"),
        required=False,
        allow_null=True,
    )
    approval_notes = serializers.CharField(
        max_length=500, required=False, allow_blank=True, default=""
    )


class AdvanceRecoverSerializer(serializers.Serializer):
    amount = serializers.DecimalField(max_digits=12, decimal_places=2, min_value=Decimal("0.01"))
    recovery_date = serializers.DateField(required=False)
    notes = serializers.CharField(max_length=500, required=False, allow_blank=True, default="")
