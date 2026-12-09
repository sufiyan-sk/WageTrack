from django.conf import settings
from django.db import models
from django.db.models import F, Q

from apps.common.models import TimeStampedModel, UUIDModel


class AttendanceStatusChoices(models.TextChoices):
    PRESENT = "PRESENT", "Present"
    ABSENT = "ABSENT", "Absent"
    HALF_DAY = "HALF_DAY", "Half Day"
    LEAVE = "LEAVE", "Leave"
    HOLIDAY = "HOLIDAY", "Holiday"
    WEEKLY_OFF = "WEEKLY_OFF", "Weekly Off"
    NOT_MARKED = "NOT_MARKED", "Not Marked"


class AttendanceSourceChoices(models.TextChoices):
    ADMIN_MANUAL = "ADMIN_MANUAL", "Admin Manual"
    ADMIN_BULK = "ADMIN_BULK", "Admin Bulk"
    EMPLOYEE_APP = "EMPLOYEE_APP", "Employee App"


class AttendanceEventTypeChoices(models.TextChoices):
    MARKED = "MARKED", "Marked"
    CHECK_IN = "CHECK_IN", "Check In"
    CHECK_OUT = "CHECK_OUT", "Check Out"
    CORRECTED = "CORRECTED", "Corrected"


class AttendanceRecord(UUIDModel, TimeStampedModel):
    """Single daily attendance record per employee per attendance_date within a company."""

    company = models.ForeignKey(
        "companies.Company",
        on_delete=models.RESTRICT,
        related_name="attendance_records",
    )
    employee = models.ForeignKey(
        "employees.EmployeeProfile",
        on_delete=models.RESTRICT,
        related_name="attendance_records",
    )
    branch = models.ForeignKey(
        "companies.Branch",
        on_delete=models.RESTRICT,
        related_name="attendance_records",
    )
    attendance_date = models.DateField(db_index=True)
    status = models.CharField(
        max_length=20,
        choices=AttendanceStatusChoices.choices,
        default=AttendanceStatusChoices.NOT_MARKED,
    )
    check_in_at = models.DateTimeField(null=True, blank=True)
    check_out_at = models.DateTimeField(null=True, blank=True)
    break_minutes = models.PositiveIntegerField(default=0)
    worked_minutes = models.PositiveIntegerField(default=0)
    overtime_minutes = models.PositiveIntegerField(default=0)
    is_overnight = models.BooleanField(default=False)
    source = models.CharField(
        max_length=20,
        choices=AttendanceSourceChoices.choices,
        default=AttendanceSourceChoices.ADMIN_MANUAL,
    )
    notes = models.TextField(blank=True, default="")
    is_approved = models.BooleanField(default=False)
    is_locked = models.BooleanField(default=False)
    version = models.PositiveIntegerField(default=1)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.RESTRICT,
        related_name="created_attendance_records",
    )
    updated_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.RESTRICT,
        related_name="updated_attendance_records",
    )

    class Meta:
        db_table = "attendance_attendancerecord"
        ordering = ("-attendance_date", "employee__full_name")
        constraints = [
            models.UniqueConstraint(
                fields=["company", "employee", "attendance_date"],
                name="attendance_unique_company_emp_date",
            ),
            models.CheckConstraint(
                condition=Q(check_out_at__isnull=True)
                | Q(check_in_at__isnull=True)
                | Q(check_out_at__gt=F("check_in_at")),
                name="attendance_valid_checkout_after_checkin",
            ),
            models.CheckConstraint(
                condition=Q(worked_minutes__lte=1440),
                name="attendance_worked_minutes_cap",
            ),
        ]
        indexes = [
            models.Index(
                fields=["company", "-attendance_date", "branch"],
                name="idx_att_company_date_branch",
            ),
            models.Index(
                fields=["company", "employee", "-attendance_date"],
                name="idx_att_emp_date",
            ),
            models.Index(
                fields=["company", "attendance_date", "status"],
                name="idx_att_company_date_status",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.employee.employee_code} @ {self.attendance_date} ({self.status})"


class AttendanceEvent(UUIDModel):
    """Append-only chronological event log (check-in, check-out, manual mark, correction)."""

    company = models.ForeignKey(
        "companies.Company",
        on_delete=models.RESTRICT,
        related_name="attendance_events",
    )
    attendance_record = models.ForeignKey(
        AttendanceRecord,
        on_delete=models.RESTRICT,
        related_name="events",
    )
    employee = models.ForeignKey(
        "employees.EmployeeProfile",
        on_delete=models.RESTRICT,
        related_name="attendance_events",
    )
    branch = models.ForeignKey(
        "companies.Branch",
        on_delete=models.RESTRICT,
        related_name="attendance_events",
    )
    event_type = models.CharField(max_length=20, choices=AttendanceEventTypeChoices.choices)
    event_time = models.DateTimeField()
    source = models.CharField(
        max_length=20,
        choices=AttendanceSourceChoices.choices,
        default=AttendanceSourceChoices.ADMIN_MANUAL,
    )
    notes = models.TextField(blank=True, default="")
    metadata = models.JSONField(default=dict, blank=True)
    recorded_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.RESTRICT,
        related_name="recorded_attendance_events",
    )
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        db_table = "attendance_attendanceevent"
        ordering = ("event_time", "created_at")
        indexes = [
            models.Index(
                fields=["company", "attendance_record", "event_time"],
                name="idx_att_event_record_time",
            ),
            models.Index(
                fields=["company", "employee", "-event_time"],
                name="idx_att_event_emp_time",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.employee.employee_code} {self.event_type} @ {self.event_time}"


class AttendanceCorrectionLog(UUIDModel):
    """Immutable audit log of every attendance edit/correction with mandatory reason."""

    company = models.ForeignKey(
        "companies.Company",
        on_delete=models.RESTRICT,
        related_name="attendance_correction_logs",
    )
    attendance_record = models.ForeignKey(
        AttendanceRecord,
        on_delete=models.RESTRICT,
        related_name="correction_logs",
    )
    corrected_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.RESTRICT,
        related_name="attendance_corrections",
    )
    previous_state = models.JSONField()
    new_state = models.JSONField()
    reason = models.TextField()
    wage_adjustment_triggered = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        db_table = "attendance_attendancecorrectionlog"
        ordering = ("-created_at",)
        indexes = [
            models.Index(
                fields=["company", "attendance_record", "-created_at"],
                name="idx_att_corr_record",
            ),
        ]

    def __str__(self) -> str:
        return f"Correction for {self.attendance_record_id}"
