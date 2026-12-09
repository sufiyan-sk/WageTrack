from django.contrib import admin

from apps.attendance.models import (
    AttendanceCorrectionLog,
    AttendanceEvent,
    AttendanceRecord,
)


@admin.register(AttendanceRecord)
class AttendanceRecordAdmin(admin.ModelAdmin):
    list_display = (
        "id",
        "employee",
        "attendance_date",
        "status",
        "branch",
        "worked_minutes",
        "is_overnight",
        "is_approved",
        "version",
    )
    list_filter = ("status", "source", "is_overnight", "is_approved", "attendance_date")
    search_fields = ("employee__full_name", "employee__employee_code", "branch__name")


@admin.register(AttendanceEvent)
class AttendanceEventAdmin(admin.ModelAdmin):
    list_display = ("id", "attendance_record", "employee", "event_type", "event_time", "source")
    list_filter = ("event_type", "source")


@admin.register(AttendanceCorrectionLog)
class AttendanceCorrectionLogAdmin(admin.ModelAdmin):
    list_display = ("id", "attendance_record", "corrected_by", "reason", "created_at")
