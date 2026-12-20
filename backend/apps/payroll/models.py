from decimal import Decimal

from django.conf import settings
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import models
from django.db.models import F, Q
from django.utils import timezone

from apps.common.models import TimeStampedModel, UUIDModel


class TransactionTypeChoices(models.TextChoices):
    ADVANCE = "ADVANCE", "Advance"
    BONUS = "BONUS", "Bonus"


class TransactionStatusChoices(models.TextChoices):
    ACTIVE = "ACTIVE", "Active"
    REVERSED = "REVERSED", "Reversed"
    REVERSAL = "REVERSAL", "Reversal"


class PayrollStatusChoices(models.TextChoices):
    DRAFT = "DRAFT", "Draft"
    FINALIZED = "FINALIZED", "Finalized"
    PARTIALLY_PAID = "PARTIALLY_PAID", "Partially Paid"
    PAID = "PAID", "Paid"


class PaymentMethodChoices(models.TextChoices):
    CASH = "CASH", "Cash"
    UPI = "UPI", "UPI"
    BANK_TRANSFER = "BANK_TRANSFER", "Bank Transfer"


class SalaryPaymentStatusChoices(models.TextChoices):
    COMPLETED = "COMPLETED", "Completed"
    REVERSED = "REVERSED", "Reversed"
    REVERSAL = "REVERSAL", "Reversal"


class AdvanceRecoveryStatusChoices(models.TextChoices):
    POSTED = "POSTED", "Posted"
    REVERSED = "REVERSED", "Reversed"


class PayrollRecord(UUIDModel, TimeStampedModel):
    """Immutable salary-period snapshot once finalized, with live DRAFT preview support."""

    company = models.ForeignKey(
        "companies.Company",
        on_delete=models.RESTRICT,
        related_name="payroll_records",
    )
    employee = models.ForeignKey(
        "employees.EmployeeProfile",
        on_delete=models.RESTRICT,
        related_name="payroll_records",
    )
    period_start = models.DateField(db_index=True)
    period_end = models.DateField(db_index=True)
    period_label = models.CharField(max_length=64)
    attendance_summary = models.JSONField(default=dict, blank=True)
    earned_wages = models.DecimalField(max_digits=12, decimal_places=2, default=Decimal("0.00"))
    bonus_total = models.DecimalField(max_digits=12, decimal_places=2, default=Decimal("0.00"))
    paid_separately_bonus_total = models.DecimalField(
        max_digits=12, decimal_places=2, default=Decimal("0.00")
    )
    advance_recovery_total = models.DecimalField(
        max_digits=12, decimal_places=2, default=Decimal("0.00")
    )
    other_deductions = models.DecimalField(max_digits=12, decimal_places=2, default=Decimal("0.00"))
    gross_earnings = models.DecimalField(max_digits=12, decimal_places=2, default=Decimal("0.00"))
    net_salary = models.DecimalField(max_digits=12, decimal_places=2, default=Decimal("0.00"))
    total_payments = models.DecimalField(max_digits=12, decimal_places=2, default=Decimal("0.00"))
    remaining_payable = models.DecimalField(
        max_digits=12, decimal_places=2, default=Decimal("0.00")
    )
    status = models.CharField(
        max_length=20,
        choices=PayrollStatusChoices.choices,
        default=PayrollStatusChoices.DRAFT,
    )
    finalized_at = models.DateTimeField(null=True, blank=True)
    finalized_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.RESTRICT,
        null=True,
        blank=True,
        related_name="finalized_payrolls",
    )
    notes = models.TextField(blank=True, default="")
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.RESTRICT,
        related_name="created_payrolls",
    )

    class Meta:
        db_table = "payroll_payrollrecord"
        ordering = ("-period_end", "employee__full_name")
        constraints = [
            models.UniqueConstraint(
                fields=["company", "employee", "period_start", "period_end"],
                name="payroll_unique_company_emp_period",
            ),
            models.CheckConstraint(
                condition=Q(period_end__gte=F("period_start")),
                name="payroll_valid_period_range",
            ),
            models.CheckConstraint(
                condition=Q(earned_wages__gte=Decimal("0.00"))
                & Q(bonus_total__gte=Decimal("0.00"))
                & Q(paid_separately_bonus_total__gte=Decimal("0.00"))
                & Q(advance_recovery_total__gte=Decimal("0.00"))
                & Q(other_deductions__gte=Decimal("0.00"))
                & Q(gross_earnings__gte=Decimal("0.00"))
                & Q(net_salary__gte=Decimal("0.00"))
                & Q(total_payments__gte=Decimal("0.00"))
                & Q(remaining_payable__gte=Decimal("0.00")),
                name="payroll_non_negative_amounts",
            ),
        ]
        indexes = [
            models.Index(
                fields=["company", "status", "-period_end"],
                name="idx_payroll_company_status",
            ),
            models.Index(
                fields=["company", "employee", "-period_end"],
                name="idx_payroll_emp_period",
            ),
        ]

    def delete(self, *args, **kwargs):  # type: ignore[override]
        if self.status != PayrollStatusChoices.DRAFT:
            raise DjangoValidationError(
                "Finalized payroll records cannot be deleted. Use controlled adjustments."
            )
        return super().delete(*args, **kwargs)

    def __str__(self) -> str:
        return f"{self.employee.employee_code} · {self.period_label} ({self.status})"


class EmployeeFinancialTransaction(UUIDModel, TimeStampedModel):
    """Unified employee transaction model supporting only ADVANCE and BONUS (plus reversals)."""

    company = models.ForeignKey(
        "companies.Company",
        on_delete=models.RESTRICT,
        related_name="financial_transactions",
    )
    employee = models.ForeignKey(
        "employees.EmployeeProfile",
        on_delete=models.RESTRICT,
        related_name="financial_transactions",
    )
    transaction_type = models.CharField(
        max_length=16,
        choices=TransactionTypeChoices.choices,
    )
    amount = models.DecimalField(max_digits=12, decimal_places=2)
    currency = models.CharField(max_length=3, default="INR")
    reason = models.TextField()
    transaction_date = models.DateField(db_index=True)
    salary_period_start = models.DateField(null=True, blank=True)
    salary_period_end = models.DateField(null=True, blank=True)
    payroll_record = models.ForeignKey(
        PayrollRecord,
        on_delete=models.RESTRICT,
        null=True,
        blank=True,
        related_name="financial_transactions",
    )
    payment_method = models.CharField(
        max_length=20,
        choices=PaymentMethodChoices.choices,
        blank=True,
        default="",
    )
    payment_reference = models.CharField(max_length=100, blank=True, default="")
    notes = models.TextField(blank=True, default="")
    already_paid = models.BooleanField(default=False)
    recovered_amount = models.DecimalField(
        max_digits=12,
        decimal_places=2,
        default=Decimal("0.00"),
    )
    status = models.CharField(
        max_length=16,
        choices=TransactionStatusChoices.choices,
        default=TransactionStatusChoices.ACTIVE,
    )
    reversed_transaction = models.OneToOneField(
        "self",
        on_delete=models.RESTRICT,
        null=True,
        blank=True,
        related_name="reversal_transaction",
    )
    reversal_reason = models.TextField(blank=True, default="")
    reversed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.RESTRICT,
        null=True,
        blank=True,
        related_name="reversed_financial_transactions",
    )
    reversed_at = models.DateTimeField(null=True, blank=True)
    idempotency_key = models.CharField(max_length=128, blank=True, default="")
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.RESTRICT,
        related_name="created_financial_transactions",
    )

    class Meta:
        db_table = "payroll_employeefinancialtransaction"
        ordering = ("-transaction_date", "-created_at")
        constraints = [
            models.CheckConstraint(
                condition=Q(amount__gt=Decimal("0.00")),
                name="fin_tx_positive_amount",
            ),
            models.CheckConstraint(
                condition=Q(recovered_amount__gte=Decimal("0.00"))
                & Q(recovered_amount__lte=F("amount")),
                name="fin_tx_valid_recovered",
            ),
            models.CheckConstraint(
                condition=(
                    Q(
                        status=TransactionStatusChoices.REVERSAL,
                        reversed_transaction__isnull=False,
                    )
                    | (
                        ~Q(status=TransactionStatusChoices.REVERSAL)
                        & Q(reversed_transaction__isnull=True)
                    )
                ),
                name="fin_tx_reversal_consistency",
            ),
            models.UniqueConstraint(
                fields=["company", "idempotency_key"],
                condition=~Q(idempotency_key=""),
                name="fin_tx_unique_company_idempotency",
            ),
        ]
        indexes = [
            models.Index(
                fields=["company", "employee", "transaction_type", "status"],
                name="idx_fin_tx_emp_type",
            ),
            models.Index(
                fields=["company", "transaction_type", "-transaction_date"],
                name="idx_fin_tx_company_date",
            ),
        ]

    @property
    def outstanding_amount(self) -> Decimal:
        if (
            self.transaction_type != TransactionTypeChoices.ADVANCE
            or self.status != TransactionStatusChoices.ACTIVE
        ):
            return Decimal("0.00")
        return max(Decimal("0.00"), (self.amount - self.recovered_amount).quantize(Decimal("0.01")))

    @property
    def recovery_status(self) -> str:
        if self.status != TransactionStatusChoices.ACTIVE:
            return self.status
        if self.transaction_type == TransactionTypeChoices.BONUS:
            return "PAID_SEPARATELY" if self.already_paid else "INCLUDED_IN_SALARY"
        if self.recovered_amount <= Decimal("0.00"):
            return "PENDING_RECOVERY"
        if self.recovered_amount < self.amount:
            return "PARTIALLY_RECOVERED"
        return "FULLY_RECOVERED"

    def delete(self, *args, **kwargs):  # type: ignore[override]
        raise DjangoValidationError(
            "Financial transactions cannot be deleted. Create a reversal instead."
        )

    def __str__(self) -> str:
        return f"{self.employee.employee_code} · {self.transaction_type} · {self.amount}"


class AdvanceRecovery(UUIDModel):
    """Links an advance recovery deduction directly to its original advance and payroll record."""

    company = models.ForeignKey(
        "companies.Company",
        on_delete=models.RESTRICT,
        related_name="advance_recoveries",
    )
    employee = models.ForeignKey(
        "employees.EmployeeProfile",
        on_delete=models.RESTRICT,
        related_name="advance_recoveries",
    )
    original_advance = models.ForeignKey(
        EmployeeFinancialTransaction,
        on_delete=models.RESTRICT,
        related_name="recoveries",
    )
    payroll_record = models.ForeignKey(
        PayrollRecord,
        on_delete=models.RESTRICT,
        related_name="advance_recoveries",
    )
    recovery_amount = models.DecimalField(max_digits=12, decimal_places=2)
    recovery_date = models.DateField(db_index=True)
    status = models.CharField(
        max_length=16,
        choices=AdvanceRecoveryStatusChoices.choices,
        default=AdvanceRecoveryStatusChoices.POSTED,
    )
    reversed_recovery = models.OneToOneField(
        "self",
        on_delete=models.RESTRICT,
        null=True,
        blank=True,
        related_name="reversal_recovery",
    )
    reversal_reason = models.TextField(blank=True, default="")
    reversed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.RESTRICT,
        null=True,
        blank=True,
        related_name="reversed_advance_recoveries",
    )
    reversed_at = models.DateTimeField(null=True, blank=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.RESTRICT,
        related_name="created_advance_recoveries",
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "payroll_advancerecovery"
        ordering = ("-recovery_date", "-created_at")
        constraints = [
            models.CheckConstraint(
                condition=Q(recovery_amount__gt=Decimal("0.00")),
                name="adv_recovery_positive_amount",
            ),
        ]
        indexes = [
            models.Index(
                fields=["company", "employee", "-recovery_date"],
                name="idx_adv_rec_emp_date",
            ),
            models.Index(
                fields=["original_advance", "status"],
                name="idx_adv_rec_orig",
            ),
        ]

    def delete(self, *args, **kwargs):  # type: ignore[override]
        raise DjangoValidationError("Advance recovery records cannot be deleted.")

    def __str__(self) -> str:
        return f"Recovery {self.recovery_amount} ({self.employee.employee_code})"


class SalaryPayment(UUIDModel, TimeStampedModel):
    """Salary payment disbursement linked directly to an employee's PayrollRecord."""

    company = models.ForeignKey(
        "companies.Company",
        on_delete=models.RESTRICT,
        related_name="salary_payments",
    )
    employee = models.ForeignKey(
        "employees.EmployeeProfile",
        on_delete=models.RESTRICT,
        related_name="salary_payments",
    )
    payroll_record = models.ForeignKey(
        PayrollRecord,
        on_delete=models.RESTRICT,
        related_name="salary_payments",
    )
    receipt_number = models.CharField(max_length=40, db_index=True)
    amount = models.DecimalField(max_digits=12, decimal_places=2)
    payment_method = models.CharField(
        max_length=20,
        choices=PaymentMethodChoices.choices,
        default=PaymentMethodChoices.CASH,
    )
    payment_reference = models.CharField(max_length=100, blank=True, default="")
    payment_date = models.DateField(db_index=True)
    paid_at = models.DateTimeField(default=timezone.now)
    notes = models.TextField(blank=True, default="")
    status = models.CharField(
        max_length=16,
        choices=SalaryPaymentStatusChoices.choices,
        default=SalaryPaymentStatusChoices.COMPLETED,
    )
    reversed_payment = models.OneToOneField(
        "self",
        on_delete=models.RESTRICT,
        null=True,
        blank=True,
        related_name="reversal_payment",
    )
    reversal_reason = models.TextField(blank=True, default="")
    reversed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.RESTRICT,
        null=True,
        blank=True,
        related_name="reversed_salary_payments",
    )
    reversed_at = models.DateTimeField(null=True, blank=True)
    idempotency_key = models.CharField(max_length=128, blank=True, default="")
    recorded_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.RESTRICT,
        related_name="recorded_salary_payments",
    )

    class Meta:
        db_table = "payroll_salarypayment"
        ordering = ("-payment_date", "-created_at")
        constraints = [
            models.CheckConstraint(
                condition=Q(amount__gt=Decimal("0.00")),
                name="sal_pay_positive_amount",
            ),
            models.CheckConstraint(
                condition=(
                    Q(
                        status=SalaryPaymentStatusChoices.REVERSAL,
                        reversed_payment__isnull=False,
                    )
                    | (
                        ~Q(status=SalaryPaymentStatusChoices.REVERSAL)
                        & Q(reversed_payment__isnull=True)
                    )
                ),
                name="sal_pay_reversal_consistency",
            ),
            models.UniqueConstraint(
                fields=["company", "receipt_number"],
                name="sal_pay_unique_company_receipt",
            ),
            models.UniqueConstraint(
                fields=["company", "idempotency_key"],
                condition=~Q(idempotency_key=""),
                name="sal_pay_unique_company_idempotency",
            ),
        ]
        indexes = [
            models.Index(
                fields=["company", "employee", "-payment_date"],
                name="idx_sal_pay_emp_date",
            ),
            models.Index(
                fields=["payroll_record", "status"],
                name="idx_sal_pay_payroll",
            ),
        ]

    def delete(self, *args, **kwargs):  # type: ignore[override]
        raise DjangoValidationError(
            "Salary payment records cannot be deleted. Create a reversal instead."
        )

    def __str__(self) -> str:
        return f"{self.receipt_number} · {self.employee.employee_code} · {self.amount}"
