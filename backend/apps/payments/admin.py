from django.contrib import admin

from apps.payments.models import (
    AdvanceRecovery,
    AdvanceRequest,
    PaymentAllocation,
    PaymentTransaction,
)


@admin.register(AdvanceRequest)
class AdvanceRequestAdmin(admin.ModelAdmin):
    list_display = (
        "employee",
        "company",
        "requested_amount",
        "approved_amount",
        "disbursed_amount",
        "recovered_amount",
        "status",
        "request_date",
    )
    list_filter = ("status", "request_date")
    search_fields = ("employee__full_name", "employee__employee_code", "reason")
    readonly_fields = ("id", "created_at", "updated_at")


@admin.register(PaymentTransaction)
class PaymentTransactionAdmin(admin.ModelAdmin):
    list_display = (
        "receipt_number",
        "employee",
        "company",
        "payment_type",
        "payment_method",
        "amount",
        "payment_date",
        "status",
    )
    list_filter = ("payment_type", "payment_method", "status", "payment_date")
    search_fields = (
        "receipt_number",
        "employee__full_name",
        "employee__employee_code",
        "reference_number",
    )
    readonly_fields = ("id", "created_at", "updated_at")


@admin.register(PaymentAllocation)
class PaymentAllocationAdmin(admin.ModelAdmin):
    list_display = (
        "payment_transaction",
        "wage_ledger_entry",
        "allocated_amount",
        "allocation_type",
        "is_reversed",
        "created_at",
    )
    list_filter = ("allocation_type", "is_reversed")
    readonly_fields = ("id", "created_at")


@admin.register(AdvanceRecovery)
class AdvanceRecoveryAdmin(admin.ModelAdmin):
    list_display = (
        "advance",
        "deduction_entry",
        "recovered_amount",
        "recovery_date",
        "created_at",
    )
    readonly_fields = ("id", "created_at")
