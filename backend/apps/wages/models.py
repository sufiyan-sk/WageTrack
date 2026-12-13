from decimal import Decimal

from django.conf import settings
from django.db import models
from django.db.models import F, Q

from apps.common.models import TimeStampedModel, UUIDModel
from apps.companies.models import PaymentScheduleChoices


class CompensationTypeChoices(models.TextChoices):
    DAILY = "DAILY", "Daily"
    HOURLY = "HOURLY", "Hourly"
    MONTHLY = "MONTHLY", "Monthly"


class OvertimePolicyChoices(models.TextChoices):
    DISABLED = "DISABLED", "No Overtime"
    MULTIPLIER = "MULTIPLIER", "Rate Multiplier"
    FIXED_HOURLY = "FIXED_HOURLY", "Fixed Hourly Rate"


class HalfDayPolicyChoices(models.TextChoices):
    RATIO = "RATIO", "Percentage / Ratio of Full Day"
    FIXED_AMOUNT = "FIXED_AMOUNT", "Fixed Half-Day Amount"


class WorkingDayPolicyChoices(models.TextChoices):
    CALENDAR_DAYS = "CALENDAR_DAYS", "Actual Calendar Days in Month"
    FIXED_30_DAYS = "FIXED_30_DAYS", "Fixed 30-Day Basis"
    FIXED_WORKING_DAYS = "FIXED_WORKING_DAYS", "Custom Working Days per Month"


class WageTypeChoices(models.TextChoices):
    DAILY_WAGE = "DAILY_WAGE", "Daily Wage"
    HOURLY_WAGE = "HOURLY_WAGE", "Hourly Wage"
    MONTHLY_SALARY = "MONTHLY_SALARY", "Monthly Salary"
    OVERTIME = "OVERTIME", "Overtime"
    BONUS = "BONUS", "Bonus"
    DEDUCTION = "DEDUCTION", "Deduction"
    ATTENDANCE_ADJUSTMENT = "ATTENDANCE_ADJUSTMENT", "Attendance Adjustment"
    REVERSAL = "REVERSAL", "Reversal"


class LedgerDirectionChoices(models.TextChoices):
    CREDIT = "CREDIT", "Credit (Earning)"
    DEBIT = "DEBIT", "Debit (Deduction / Adjustment)"


class WageLedgerStatusChoices(models.TextChoices):
    GENERATED = "GENERATED", "Generated"
    APPROVED = "APPROVED", "Approved"
    PARTIALLY_PAID = "PARTIALLY_PAID", "Partially Paid"
    PAID = "PAID", "Paid"
    ADJUSTED = "ADJUSTED", "Adjusted"
    VOIDED = "VOIDED", "Voided"


class CompensationProfile(UUIDModel, TimeStampedModel):
    """Effective-dated employee compensation configuration; history is never overwritten."""

    company = models.ForeignKey(
        "companies.Company",
        on_delete=models.RESTRICT,
        related_name="compensation_profiles",
    )
    employee = models.ForeignKey(
        "employees.EmployeeProfile",
        on_delete=models.RESTRICT,
        related_name="compensation_profiles",
    )
    compensation_type = models.CharField(
        max_length=20,
        choices=CompensationTypeChoices.choices,
    )
    rate = models.DecimalField(max_digits=12, decimal_places=2)
    effective_start_date = models.DateField(db_index=True)
    effective_end_date = models.DateField(null=True, blank=True, db_index=True)
    payment_frequency = models.CharField(
        max_length=20,
        choices=PaymentScheduleChoices.choices,
        default=PaymentScheduleChoices.MONTHLY,
    )
    standard_work_hours = models.DecimalField(
        max_digits=4,
        decimal_places=2,
        default=Decimal("8.00"),
    )
    overtime_policy = models.CharField(
        max_length=20,
        choices=OvertimePolicyChoices.choices,
        default=OvertimePolicyChoices.MULTIPLIER,
    )
    overtime_multiplier = models.DecimalField(
        max_digits=4,
        decimal_places=2,
        default=Decimal("1.50"),
    )
    overtime_hourly_rate = models.DecimalField(
        max_digits=12,
        decimal_places=2,
        null=True,
        blank=True,
    )
    half_day_policy = models.CharField(
        max_length=20,
        choices=HalfDayPolicyChoices.choices,
        default=HalfDayPolicyChoices.RATIO,
    )
    half_day_ratio = models.DecimalField(
        max_digits=4,
        decimal_places=3,
        default=Decimal("0.500"),
    )
    half_day_fixed_amount = models.DecimalField(
        max_digits=12,
        decimal_places=2,
        null=True,
        blank=True,
    )
    pay_on_holiday = models.BooleanField(default=True)
    pay_on_weekly_off = models.BooleanField(default=True)
    pay_on_leave = models.BooleanField(default=False)
    deduct_breaks = models.BooleanField(default=True)
    working_day_policy = models.CharField(
        max_length=24,
        choices=WorkingDayPolicyChoices.choices,
        default=WorkingDayPolicyChoices.FIXED_30_DAYS,
    )
    monthly_working_days = models.PositiveSmallIntegerField(default=30)
    deduct_unpaid_absence = models.BooleanField(default=True)
    applicable_attendance_policy = models.ForeignKey(
        "companies.AttendancePolicy",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="compensation_profiles",
    )
    notes = models.TextField(blank=True, default="")
    is_active = models.BooleanField(default=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.RESTRICT,
        related_name="created_compensation_profiles",
    )

    class Meta:
        db_table = "wages_compensationprofile"
        ordering = ("-effective_start_date", "-created_at")
        constraints = [
            models.CheckConstraint(
                condition=Q(rate__gt=Decimal("0.00")),
                name="comp_profile_positive_rate",
            ),
            models.CheckConstraint(
                condition=Q(effective_end_date__isnull=True)
                | Q(effective_end_date__gte=F("effective_start_date")),
                name="comp_profile_valid_date_range",
            ),
            models.CheckConstraint(
                condition=Q(half_day_ratio__gt=Decimal("0.000"))
                & Q(half_day_ratio__lte=Decimal("1.000")),
                name="comp_profile_valid_half_day_ratio",
            ),
            models.UniqueConstraint(
                fields=["employee"],
                condition=Q(effective_end_date__isnull=True, is_active=True),
                name="comp_profile_single_open_active",
            ),
        ]
        indexes = [
            models.Index(
                fields=["company", "employee", "-effective_start_date"],
                name="idx_comp_emp_dates",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.employee.employee_code} · {self.compensation_type} ({self.rate})"


class WageLedgerEntry(UUIDModel, TimeStampedModel):
    """Append-only employee wage ledger preserving earned rates independently from payments."""

    company = models.ForeignKey(
        "companies.Company",
        on_delete=models.RESTRICT,
        related_name="wage_ledger_entries",
    )
    employee = models.ForeignKey(
        "employees.EmployeeProfile",
        on_delete=models.RESTRICT,
        related_name="wage_ledger_entries",
    )
    branch = models.ForeignKey(
        "companies.Branch",
        on_delete=models.RESTRICT,
        null=True,
        blank=True,
        related_name="wage_ledger_entries",
    )
    attendance_record = models.ForeignKey(
        "attendance.AttendanceRecord",
        on_delete=models.RESTRICT,
        null=True,
        blank=True,
        related_name="wage_entries",
    )
    compensation_profile = models.ForeignKey(
        CompensationProfile,
        on_delete=models.RESTRICT,
        null=True,
        blank=True,
        related_name="wage_entries",
    )
    reference_entry = models.ForeignKey(
        "self",
        on_delete=models.RESTRICT,
        null=True,
        blank=True,
        related_name="adjustment_entries",
    )
    earning_date = models.DateField(db_index=True)
    period_start = models.DateField(null=True, blank=True)
    period_end = models.DateField(null=True, blank=True)
    wage_type = models.CharField(
        max_length=32,
        choices=WageTypeChoices.choices,
    )
    direction = models.CharField(
        max_length=10,
        choices=LedgerDirectionChoices.choices,
        default=LedgerDirectionChoices.CREDIT,
    )
    quantity = models.DecimalField(
        max_digits=8,
        decimal_places=2,
        default=Decimal("1.00"),
    )
    rate = models.DecimalField(
        max_digits=12,
        decimal_places=2,
        default=Decimal("0.00"),
    )
    gross_amount = models.DecimalField(max_digits=12, decimal_places=2)
    adjustments = models.DecimalField(
        max_digits=12,
        decimal_places=2,
        default=Decimal("0.00"),
    )
    final_amount = models.DecimalField(max_digits=12, decimal_places=2)
    paid_amount = models.DecimalField(
        max_digits=12,
        decimal_places=2,
        default=Decimal("0.00"),
    )
    status = models.CharField(
        max_length=20,
        choices=WageLedgerStatusChoices.choices,
        default=WageLedgerStatusChoices.GENERATED,
    )
    description = models.TextField(blank=True, default="")
    calculation_meta = models.JSONField(default=dict, blank=True)
    idempotency_key = models.CharField(max_length=128, blank=True, default="")
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.RESTRICT,
        related_name="created_wage_entries",
    )

    class Meta:
        db_table = "wages_wageledgerentry"
        ordering = ("-earning_date", "-created_at")
        constraints = [
            models.CheckConstraint(
                condition=Q(gross_amount__gte=Decimal("0.00")),
                name="wage_ledger_non_negative_gross",
            ),
            models.CheckConstraint(
                condition=Q(final_amount__gte=Decimal("0.00")),
                name="wage_ledger_non_negative_final",
            ),
            models.CheckConstraint(
                condition=Q(paid_amount__gte=Decimal("0.00")),
                name="wage_ledger_non_negative_paid",
            ),
            models.UniqueConstraint(
                fields=["attendance_record", "wage_type"],
                condition=Q(
                    attendance_record__isnull=False,
                    wage_type__in=[
                        WageTypeChoices.DAILY_WAGE,
                        WageTypeChoices.HOURLY_WAGE,
                        WageTypeChoices.OVERTIME,
                    ],
                ),
                name="wage_unique_attendance_base_type",
            ),
            models.UniqueConstraint(
                fields=["employee", "wage_type", "period_start", "period_end"],
                condition=Q(
                    period_start__isnull=False,
                    period_end__isnull=False,
                    wage_type=WageTypeChoices.MONTHLY_SALARY,
                ),
                name="wage_unique_monthly_period",
            ),
            models.UniqueConstraint(
                fields=["company", "idempotency_key"],
                condition=~Q(idempotency_key=""),
                name="wage_unique_company_idempotency",
            ),
        ]
        indexes = [
            models.Index(
                fields=["company", "employee", "-earning_date"],
                name="idx_wage_emp_date",
            ),
            models.Index(
                fields=["company", "branch", "-earning_date"],
                name="idx_wage_branch_date",
            ),
            models.Index(
                fields=["company", "status", "-earning_date"],
                name="idx_wage_company_status",
            ),
        ]

    @property
    def outstanding_amount(self) -> Decimal:
        if self.direction == LedgerDirectionChoices.DEBIT:
            return Decimal("0.00")
        remaining = (self.final_amount - self.paid_amount).quantize(Decimal("0.01"))
        return max(Decimal("0.00"), remaining)

    def __str__(self) -> str:
        return (
            f"{self.employee.employee_code} · {self.wage_type} · "
            f"{self.final_amount} ({self.earning_date})"
        )
