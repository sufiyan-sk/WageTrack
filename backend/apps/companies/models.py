from datetime import time
from decimal import Decimal

from django.conf import settings
from django.db import models

from apps.common.models import TimeStampedModel, UUIDModel


class CompanyStatusChoices(models.TextChoices):
    ACTIVE = "ACTIVE", "Active"
    SUSPENDED = "SUSPENDED", "Suspended"
    INACTIVE = "INACTIVE", "Inactive"


class BranchStatusChoices(models.TextChoices):
    ACTIVE = "ACTIVE", "Active"
    INACTIVE = "INACTIVE", "Inactive"


class PaymentScheduleChoices(models.TextChoices):
    DAILY = "DAILY", "Daily"
    WEEKLY = "WEEKLY", "Weekly"
    BIWEEKLY = "BIWEEKLY", "Biweekly"
    MONTHLY = "MONTHLY", "Monthly"
    FLEXIBLE = "FLEXIBLE", "Flexible"


class Company(UUIDModel, TimeStampedModel):
    """Tenant root representing a company using WageTrack."""

    name = models.CharField(max_length=150)
    slug = models.SlugField(max_length=100, unique=True)
    logo = models.ImageField(upload_to="company_logos/", null=True, blank=True)
    industry = models.CharField(max_length=120, blank=True, default="")
    phone = models.CharField(max_length=25, blank=True, default="")
    email = models.EmailField(max_length=255, blank=True, default="")
    address = models.TextField(blank=True, default="")
    country = models.CharField(max_length=100, default="India")
    state = models.CharField(max_length=100, blank=True, default="")
    city = models.CharField(max_length=100, blank=True, default="")
    postal_code = models.CharField(max_length=20, blank=True, default="")
    currency_code = models.CharField(max_length=3, default="INR")
    timezone = models.CharField(max_length=64, default="Asia/Kolkata")
    default_language = models.CharField(max_length=10, default="en")
    status = models.CharField(
        max_length=20,
        choices=CompanyStatusChoices.choices,
        default=CompanyStatusChoices.ACTIVE,
    )
    is_active = models.BooleanField(default=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.RESTRICT,
        null=True,
        blank=True,
        related_name="created_companies",
    )

    class Meta:
        db_table = "companies_company"
        verbose_name_plural = "companies"
        indexes = [
            models.Index(fields=["is_active"], name="idx_company_active"),
            models.Index(fields=["status"], name="idx_company_status"),
        ]

    def save(self, *args, **kwargs) -> None:
        self.is_active = self.status == CompanyStatusChoices.ACTIVE and self.is_active
        super().save(*args, **kwargs)

    def __str__(self) -> str:
        return self.name


class Branch(UUIDModel, TimeStampedModel):
    """Operational branch/workplace belonging to a Company."""

    company = models.ForeignKey(
        Company,
        on_delete=models.RESTRICT,
        related_name="branches",
    )
    name = models.CharField(max_length=150)
    code = models.CharField(max_length=32)
    address = models.TextField(blank=True, default="")
    city = models.CharField(max_length=100, blank=True, default="")
    state = models.CharField(max_length=100, blank=True, default="")
    postal_code = models.CharField(max_length=20, blank=True, default="")
    latitude = models.DecimalField(max_digits=9, decimal_places=6, null=True, blank=True)
    longitude = models.DecimalField(max_digits=9, decimal_places=6, null=True, blank=True)
    geofence_radius_meters = models.PositiveIntegerField(null=True, blank=True, default=200)
    is_primary = models.BooleanField(default=False)
    status = models.CharField(
        max_length=20,
        choices=BranchStatusChoices.choices,
        default=BranchStatusChoices.ACTIVE,
    )
    is_active = models.BooleanField(default=True)

    class Meta:
        db_table = "companies_branch"
        verbose_name_plural = "branches"
        constraints = [
            models.UniqueConstraint(
                fields=["company", "code"],
                name="companies_branch_unique_company_code",
            ),
        ]
        indexes = [
            models.Index(fields=["company", "is_active"], name="idx_branch_company_active"),
        ]

    def save(self, *args, **kwargs) -> None:
        self.is_active = self.status == BranchStatusChoices.ACTIVE
        super().save(*args, **kwargs)

    def __str__(self) -> str:
        return f"{self.name} ({self.company.name})"


class CompanySettings(UUIDModel, TimeStampedModel):
    """Default operational and payroll configuration created during company onboarding."""

    company = models.OneToOneField(
        Company,
        on_delete=models.RESTRICT,
        related_name="settings",
    )
    default_work_hours = models.DecimalField(
        max_digits=4,
        decimal_places=2,
        default=Decimal("8.00"),
    )
    default_payment_schedule = models.CharField(
        max_length=20,
        choices=PaymentScheduleChoices.choices,
        default=PaymentScheduleChoices.MONTHLY,
    )
    require_gps_for_employee_checkin = models.BooleanField(default=True)
    max_advance_recovery_percent = models.DecimalField(
        max_digits=5,
        decimal_places=2,
        default=Decimal("50.00"),
    )
    require_payment_reference = models.BooleanField(default=False)
    date_format = models.CharField(max_length=20, default="DD MMM YYYY")

    class Meta:
        db_table = "companies_companysettings"

    def __str__(self) -> str:
        return f"Settings ({self.company.name})"


class AttendancePolicy(UUIDModel, TimeStampedModel):
    """Default attendance rules initialized atomically during company onboarding."""

    company = models.OneToOneField(
        Company,
        on_delete=models.RESTRICT,
        related_name="attendance_policy",
    )
    work_start_time = models.TimeField(default=time(9, 0))
    work_end_time = models.TimeField(default=time(18, 0))
    late_grace_minutes = models.PositiveSmallIntegerField(default=15)
    half_day_threshold_minutes = models.PositiveSmallIntegerField(default=240)
    overtime_enabled = models.BooleanField(default=True)
    allow_multiple_checkins = models.BooleanField(default=True)

    class Meta:
        db_table = "companies_attendancepolicy"

    def __str__(self) -> str:
        return f"Attendance Policy ({self.company.name})"
