from django.contrib import admin

from apps.payroll.models import (
    AdvanceRecovery,
    EmployeeFinancialTransaction,
    PayrollRecord,
    SalaryPayment,
)


@admin.register(PayrollRecord)
class PayrollRecordAdmin(admin.ModelAdmin):
    list_display = (
        "employee",
        "company",
        "period_label",
        "earned_wages",
        "bonus_total",
        "advance_recovery_total",
        "net_salary",
        "total_payments",
        "remaining_payable",
        "status",
    )
    list_filter = ("status", "period_start", "period_end")
    search_fields = ("employee__full_name", "employee__employee_code", "period_label")
    readonly_fields = ("id", "created_at", "updated_at", "finalized_at")


@admin.register(EmployeeFinancialTransaction)
class EmployeeFinancialTransactionAdmin(admin.ModelAdmin):
    list_display = (
        "employee",
        "company",
        "transaction_type",
        "amount",
        "recovered_amount",
        "transaction_date",
        "status",
    )
    list_filter = ("transaction_type", "status", "transaction_date")
    search_fields = ("employee__full_name", "employee__employee_code", "reason")
    readonly_fields = ("id", "created_at", "updated_at", "reversed_at")


@admin.register(AdvanceRecovery)
class AdvanceRecoveryAdmin(admin.ModelAdmin):
    list_display = (
        "employee",
        "company",
        "original_advance",
        "payroll_record",
        "recovery_amount",
        "recovery_date",
        "status",
    )
    list_filter = ("status", "recovery_date")
    readonly_fields = ("id", "created_at", "reversed_at")


@admin.register(SalaryPayment)
class SalaryPaymentAdmin(admin.ModelAdmin):
    list_display = (
        "receipt_number",
        "employee",
        "payroll_record",
        "amount",
        "payment_method",
        "payment_date",
        "status",
    )
    list_filter = ("status", "payment_method", "payment_date")
    search_fields = ("receipt_number", "employee__full_name", "payment_reference")
    readonly_fields = ("id", "created_at", "updated_at", "reversed_at")
