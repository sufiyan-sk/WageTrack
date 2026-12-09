from django.conf import settings
from django.db import models
from django.db.models import F, Q

from apps.common.models import TimeStampedModel, UUIDModel
from apps.companies.models import PaymentScheduleChoices


class EmploymentStatusChoices(models.TextChoices):
    ACTIVE = "ACTIVE", "Active"
    INACTIVE = "INACTIVE", "Inactive"
    TERMINATED = "TERMINATED", "Terminated"


class HistoryEventTypeChoices(models.TextChoices):
    JOINED = "JOINED", "Joined"
    PROFILE_UPDATED = "PROFILE_UPDATED", "Profile Updated"
    BRANCH_CHANGED = "BRANCH_CHANGED", "Branch Changed"
    ROLE_CHANGED = "ROLE_CHANGED", "Role / Department Changed"
    STATUS_CHANGED = "STATUS_CHANGED", "Status Changed"


class EmployeeProfile(UUIDModel, TimeStampedModel):
    """Worker profile scoped to a company, optionally linked to an Employee User login."""

    company = models.ForeignKey(
        "companies.Company",
        on_delete=models.RESTRICT,
        related_name="employees",
    )
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="employee_profiles",
    )
    employee_code = models.CharField(max_length=32)
    full_name = models.CharField(max_length=150)
    phone = models.CharField(max_length=20)
    email = models.EmailField(max_length=255, blank=True, default="")
    address = models.TextField(blank=True, default="")
    profile_photo = models.ImageField(upload_to="employee_photos/", null=True, blank=True)
    joining_date = models.DateField()
    designation = models.CharField(max_length=100, blank=True, default="")
    department = models.CharField(max_length=100, blank=True, default="")
    primary_branch = models.ForeignKey(
        "companies.Branch",
        on_delete=models.RESTRICT,
        related_name="primary_employees",
    )
    employment_status = models.CharField(
        max_length=20,
        choices=EmploymentStatusChoices.choices,
        default=EmploymentStatusChoices.ACTIVE,
    )
    payment_schedule = models.CharField(
        max_length=20,
        choices=PaymentScheduleChoices.choices,
        default=PaymentScheduleChoices.MONTHLY,
    )
    emergency_contact_name = models.CharField(max_length=120, blank=True, default="")
    emergency_contact_phone = models.CharField(max_length=20, blank=True, default="")
    emergency_contact_relation = models.CharField(max_length=60, blank=True, default="")
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.RESTRICT,
        related_name="created_employees",
    )

    class Meta:
        db_table = "employees_employeeprofile"
        ordering = ("full_name", "-created_at")
        constraints = [
            models.UniqueConstraint(
                fields=["company", "employee_code"],
                name="employees_unique_company_code",
            ),
            models.UniqueConstraint(
                fields=["company", "phone"],
                name="employees_unique_company_phone",
            ),
            models.UniqueConstraint(
                fields=["company", "user"],
                condition=Q(user__isnull=False),
                name="employees_unique_company_user",
            ),
        ]
        indexes = [
            models.Index(
                fields=["company", "employment_status"],
                name="idx_emp_company_status",
            ),
            models.Index(
                fields=["company", "primary_branch"],
                name="idx_emp_company_branch",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.employee_code} - {self.full_name}"


class EmployeeBranchAssignment(UUIDModel, TimeStampedModel):
    """Multi-branch work authorization for an EmployeeProfile."""

    company = models.ForeignKey(
        "companies.Company",
        on_delete=models.RESTRICT,
        related_name="branch_assignments",
    )
    employee = models.ForeignKey(
        EmployeeProfile,
        on_delete=models.RESTRICT,
        related_name="branch_assignments",
    )
    branch = models.ForeignKey(
        "companies.Branch",
        on_delete=models.RESTRICT,
        related_name="branch_assignments",
    )
    is_primary = models.BooleanField(default=False)
    assigned_from = models.DateField()
    assigned_to = models.DateField(null=True, blank=True)
    is_active = models.BooleanField(default=True)

    class Meta:
        db_table = "employees_employeebranchassignment"
        constraints = [
            models.CheckConstraint(
                condition=Q(assigned_to__isnull=True) | Q(assigned_to__gte=F("assigned_from")),
                name="emp_branch_valid_dates",
            ),
        ]
        indexes = [
            models.Index(
                fields=["company", "employee", "branch", "is_active"],
                name="idx_emp_branch_lookup",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.employee.full_name} @ {self.branch.name}"


class EmployeeEmploymentHistory(UUIDModel):
    """Immutable timeline of hiring, branch transfers, role changes, and status updates."""

    company = models.ForeignKey(
        "companies.Company",
        on_delete=models.RESTRICT,
        related_name="employee_histories",
    )
    employee = models.ForeignKey(
        EmployeeProfile,
        on_delete=models.RESTRICT,
        related_name="employment_history",
    )
    event_type = models.CharField(max_length=32, choices=HistoryEventTypeChoices.choices)
    effective_date = models.DateField()
    previous_value = models.JSONField(null=True, blank=True)
    new_value = models.JSONField(null=True, blank=True)
    notes = models.TextField(blank=True, default="")
    changed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.RESTRICT,
        null=True,
        blank=True,
        related_name="employee_history_changes",
    )
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        db_table = "employees_employmenthistory"
        ordering = ("-effective_date", "-created_at")
        indexes = [
            models.Index(
                fields=["company", "employee", "-created_at"],
                name="idx_emp_history_lookup",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.employee.employee_code} · {self.event_type}"
