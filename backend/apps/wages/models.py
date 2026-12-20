from decimal import Decimal

from django.conf import settings
from django.db import models
from django.db.models import F, Q

from apps.common.models import TimeStampedModel, UUIDModel
from apps.companies.models import PaymentScheduleChoices


class CompensationTypeChoices(models.TextChoices):
    DAILY = "DAILY", "Daily"
    WEEKLY = "WEEKLY", "Weekly"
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
