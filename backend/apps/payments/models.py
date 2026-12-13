from decimal import Decimal

from django.conf import settings
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import models
from django.db.models import F, Q
from django.utils import timezone

from apps.common.models import TimeStampedModel, UUIDModel


class PaymentTypeChoices(models.TextChoices):
    WAGE_PAYMENT = "WAGE_PAYMENT", "Wage Payment"
    SALARY_PAYMENT = "SALARY_PAYMENT", "Salary Payment"
    ADVANCE_PAYMENT = "ADVANCE_PAYMENT", "Advance Payment"
    BONUS_PAYMENT = "BONUS_PAYMENT", "Bonus Payment"
    OTHER_PAYMENT = "OTHER_PAYMENT", "Other Payment"
    PAYMENT_REVERSAL = "PAYMENT_REVERSAL", "Payment Reversal"


class PaymentMethodChoices(models.TextChoices):
    CASH = "CASH", "Cash"
    UPI = "UPI", "UPI"
    BANK_TRANSFER = "BANK_TRANSFER", "Bank Transfer"
    OTHER = "OTHER", "Other"


class PaymentStatusChoices(models.TextChoices):
    POSTED = "POSTED", "Posted"
    REVERSED = "REVERSED", "Reversed"


class AllocationTypeChoices(models.TextChoices):
    WAGE_SETTLEMENT = "WAGE_SETTLEMENT", "Wage Settlement"
    ADVANCE_OFFSET = "ADVANCE_OFFSET", "Advance Offset"


class AdvanceStatusChoices(models.TextChoices):
    PENDING = "PENDING", "Pending Approval"
    APPROVED = "APPROVED", "Approved"
    DISBURSED = "DISBURSED", "Disbursed"
    PARTIALLY_RECOVERED = "PARTIALLY_RECOVERED", "Partially Recovered"
    RECOVERED = "RECOVERED", "Recovered"
    REJECTED = "REJECTED", "Rejected"
    REVERSED = "REVERSED", "Reversed"


class AdvanceRequest(UUIDModel, TimeStampedModel):
    """Employee advance workflow kept strictly separate from earned wages until recovered."""

    company = models.ForeignKey(
        "companies.Company",
        on_delete=models.RESTRICT,
        related_name="advance_requests",
    )
    employee = models.ForeignKey(
        "employees.EmployeeProfile",
        on_delete=models.RESTRICT,
        related_name="advance_requests",
    )
    requested_amount = models.DecimalField(max_digits=12, decimal_places=2)
    approved_amount = models.DecimalField(
        max_digits=12,
        decimal_places=2,
        null=True,
        blank=True,
    )
    disbursed_amount = models.DecimalField(
        max_digits=12,
        decimal_places=2,
        default=Decimal("0.00"),
    )
    recovered_amount = models.DecimalField(
        max_digits=12,
        decimal_places=2,
        default=Decimal("0.00"),
    )
    request_date = models.DateField(db_index=True)
    reason = models.TextField(blank=True, default="")
    notes = models.TextField(blank=True, default="")
    status = models.CharField(
        max_length=24,
        choices=AdvanceStatusChoices.choices,
        default=AdvanceStatusChoices.PENDING,
    )
    requested_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.RESTRICT,
        related_name="requested_advances",
    )
    approved_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.RESTRICT,
        null=True,
        blank=True,
        related_name="approved_advances",
    )
    approved_at = models.DateTimeField(null=True, blank=True)
    approval_notes = models.TextField(blank=True, default="")

    class Meta:
        db_table = "payments_advancerequest"
        ordering = ("-request_date", "-created_at")
        constraints = [
            models.CheckConstraint(
                condition=Q(requested_amount__gt=Decimal("0.00")),
                name="advance_positive_requested_amount",
            ),
            models.CheckConstraint(
                condition=Q(disbursed_amount__gte=Decimal("0.00")),
                name="advance_non_negative_disbursed",
            ),
            models.CheckConstraint(
                condition=Q(recovered_amount__gte=Decimal("0.00")),
                name="advance_non_negative_recovered",
            ),
            models.CheckConstraint(
                condition=Q(recovered_amount__lte=F("disbursed_amount")),
                name="advance_recovered_lte_disbursed",
            ),
        ]
        indexes = [
            models.Index(
                fields=["company", "employee", "status"],
                name="idx_adv_emp_status",
            ),
        ]

    @property
    def outstanding_advance(self) -> Decimal:
        remaining = (self.disbursed_amount - self.recovered_amount).quantize(Decimal("0.01"))
        return max(Decimal("0.00"), remaining)

    def __str__(self) -> str:
        return f"{self.employee.employee_code} · Advance {self.requested_amount} ({self.status})"


class PaymentTransaction(UUIDModel, TimeStampedModel):
    """Immutable financial disbursement & reversal log. Completed rows cannot be deleted."""

    company = models.ForeignKey(
        "companies.Company",
        on_delete=models.RESTRICT,
        related_name="payment_transactions",
    )
    employee = models.ForeignKey(
        "employees.EmployeeProfile",
        on_delete=models.RESTRICT,
        related_name="payment_transactions",
    )
    advance = models.ForeignKey(
        AdvanceRequest,
        on_delete=models.RESTRICT,
        null=True,
        blank=True,
        related_name="payment_transactions",
    )
    reversed_transaction = models.OneToOneField(
        "self",
        on_delete=models.RESTRICT,
        null=True,
        blank=True,
        related_name="reversal_transaction",
    )
    receipt_number = models.CharField(max_length=40, db_index=True)
    payment_type = models.CharField(
        max_length=24,
        choices=PaymentTypeChoices.choices,
        default=PaymentTypeChoices.WAGE_PAYMENT,
    )
    payment_method = models.CharField(
        max_length=20,
        choices=PaymentMethodChoices.choices,
        default=PaymentMethodChoices.CASH,
    )
    amount = models.DecimalField(max_digits=12, decimal_places=2)
    payment_date = models.DateField(db_index=True)
    paid_at = models.DateTimeField(default=timezone.now)
    reference_number = models.CharField(max_length=100, blank=True, default="")
    notes = models.TextField(blank=True, default="")
    reversal_reason = models.TextField(blank=True, default="")
    status = models.CharField(
        max_length=16,
        choices=PaymentStatusChoices.choices,
        default=PaymentStatusChoices.POSTED,
    )
    idempotency_key = models.CharField(max_length=128, blank=True, default="")
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.RESTRICT,
        related_name="created_payments",
    )
    reversed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.RESTRICT,
        null=True,
        blank=True,
        related_name="reversed_payments",
    )
    reversed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "payments_paymenttransaction"
        ordering = ("-payment_date", "-created_at")
        constraints = [
            models.CheckConstraint(
                condition=Q(amount__gt=Decimal("0.00")),
                name="pay_tx_positive_amount",
            ),
            models.CheckConstraint(
                condition=(
                    Q(
                        payment_type=PaymentTypeChoices.PAYMENT_REVERSAL,
                        reversed_transaction__isnull=False,
                    )
                    | (
                        ~Q(payment_type=PaymentTypeChoices.PAYMENT_REVERSAL)
                        & Q(reversed_transaction__isnull=True)
                    )
                ),
                name="pay_tx_reversal_link_consistency",
            ),
            models.UniqueConstraint(
                fields=["company", "receipt_number"],
                name="pay_tx_unique_company_receipt",
            ),
            models.UniqueConstraint(
                fields=["company", "idempotency_key"],
                condition=~Q(idempotency_key=""),
                name="pay_tx_unique_company_idempotency",
            ),
        ]
        indexes = [
            models.Index(
                fields=["company", "employee", "-payment_date"],
                name="idx_pay_emp_date",
            ),
            models.Index(
                fields=["company", "status", "-payment_date"],
                name="idx_pay_company_status",
            ),
        ]

    def delete(self, *args, **kwargs):  # type: ignore[override]
        raise DjangoValidationError(
            "Completed payment transactions cannot be deleted. Create a reversal instead."
        )

    def __str__(self) -> str:
        return f"{self.receipt_number} · {self.employee.employee_code} · {self.amount}"


class PaymentAllocation(UUIDModel):
    """Links each wage disbursement to specific WageLedgerEntry items (FIFO or manual)."""

    company = models.ForeignKey(
        "companies.Company",
        on_delete=models.RESTRICT,
        related_name="payment_allocations",
    )
    payment_transaction = models.ForeignKey(
        PaymentTransaction,
        on_delete=models.RESTRICT,
        related_name="allocations",
    )
    wage_ledger_entry = models.ForeignKey(
        "wages.WageLedgerEntry",
        on_delete=models.RESTRICT,
        related_name="payment_allocations",
    )
    allocated_amount = models.DecimalField(max_digits=12, decimal_places=2)
    allocation_type = models.CharField(
        max_length=24,
        choices=AllocationTypeChoices.choices,
        default=AllocationTypeChoices.WAGE_SETTLEMENT,
    )
    is_reversed = models.BooleanField(default=False)
    reversed_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "payments_paymentallocation"
        ordering = ("created_at",)
        constraints = [
            models.CheckConstraint(
                condition=Q(allocated_amount__gt=Decimal("0.00")),
                name="pay_alloc_positive_amount",
            ),
        ]
        indexes = [
            models.Index(
                fields=["payment_transaction", "is_reversed"],
                name="idx_alloc_payment",
            ),
            models.Index(
                fields=["wage_ledger_entry", "is_reversed"],
                name="idx_alloc_ledger",
            ),
            models.Index(
                fields=["company", "-created_at"],
                name="idx_alloc_company",
            ),
        ]

    def delete(self, *args, **kwargs):  # type: ignore[override]
        raise DjangoValidationError(
            "Payment allocations are immutable and cannot be deleted."
        )

    def __str__(self) -> str:
        return f"{self.payment_transaction.receipt_number} -> {self.allocated_amount}"


class AdvanceRecovery(UUIDModel):
    """Audit link between an AdvanceRequest recovery and its approved deduction ledger entry."""

    company = models.ForeignKey(
        "companies.Company",
        on_delete=models.RESTRICT,
        related_name="advance_recoveries",
    )
    advance = models.ForeignKey(
        AdvanceRequest,
        on_delete=models.RESTRICT,
        related_name="recoveries",
    )
    deduction_entry = models.ForeignKey(
        "wages.WageLedgerEntry",
        on_delete=models.RESTRICT,
        related_name="advance_recoveries",
    )
    recovered_amount = models.DecimalField(max_digits=12, decimal_places=2)
    recovery_date = models.DateField()
    notes = models.TextField(blank=True, default="")
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.RESTRICT,
        related_name="created_advance_recoveries",
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "payments_advancerecovery"
        ordering = ("-recovery_date", "-created_at")
        constraints = [
            models.CheckConstraint(
                condition=Q(recovered_amount__gt=Decimal("0.00")),
                name="adv_rec_positive_amount",
            ),
        ]

    def __str__(self) -> str:
        return f"Recovery {self.recovered_amount} for {self.advance_id}"
