from datetime import datetime
from typing import Any
from zoneinfo import ZoneInfo

from rest_framework import serializers

from apps.attendance.models import (
    AttendanceCorrectionLog,
    AttendanceEvent,
    AttendanceRecord,
    AttendanceStatusChoices,
)


def _company_tz(company: Any) -> ZoneInfo:
    try:
        return ZoneInfo(company.timezone)
    except Exception:
        return ZoneInfo("Asia/Kolkata")


def format_in_company_tz(dt: datetime | None, company: Any) -> str | None:
    if dt is None:
        return None
    return dt.astimezone(_company_tz(company)).isoformat()


def format_time_display(dt: datetime | None, company: Any) -> str | None:
    if dt is None:
        return None
    return dt.astimezone(_company_tz(company)).strftime("%I:%M %p")


class AttendanceEventSerializer(serializers.ModelSerializer[AttendanceEvent]):
    event_time_local = serializers.SerializerMethodField()
    event_time_display = serializers.SerializerMethodField()
    branch_name = serializers.CharField(source="branch.name", read_only=True)
    recorded_by_name = serializers.SerializerMethodField()

    class Meta:
        model = AttendanceEvent
        fields = (
            "id",
            "event_type",
            "event_time",
            "event_time_local",
            "event_time_display",
            "source",
            "branch_name",
            "notes",
            "metadata",
            "recorded_by_name",
            "created_at",
        )

    def get_event_time_local(self, obj: AttendanceEvent) -> str | None:
        return format_in_company_tz(obj.event_time, obj.company)

    def get_event_time_display(self, obj: AttendanceEvent) -> str | None:
        return format_time_display(obj.event_time, obj.company)

    def get_recorded_by_name(self, obj: AttendanceEvent) -> str | None:
        return obj.recorded_by.full_name or obj.recorded_by.email


class AttendanceCorrectionLogSerializer(serializers.ModelSerializer[AttendanceCorrectionLog]):
    corrected_by_name = serializers.SerializerMethodField()

    class Meta:
        model = AttendanceCorrectionLog
        fields = (
            "id",
            "previous_state",
            "new_state",
            "reason",
            "wage_adjustment_triggered",
            "corrected_by_name",
            "created_at",
        )

    def get_corrected_by_name(self, obj: AttendanceCorrectionLog) -> str | None:
        return obj.corrected_by.full_name or obj.corrected_by.email


class AttendanceRecordSerializer(serializers.ModelSerializer[AttendanceRecord]):
    employee_id = serializers.UUIDField(source="employee.id", read_only=True)
    employee_code = serializers.CharField(source="employee.employee_code", read_only=True)
    employee_name = serializers.CharField(source="employee.full_name", read_only=True)
    designation = serializers.CharField(source="employee.designation", read_only=True)
    branch_id = serializers.UUIDField(source="branch.id", read_only=True)
    branch_name = serializers.CharField(source="branch.name", read_only=True)
    company_timezone = serializers.CharField(source="company.timezone", read_only=True)
    check_in_local = serializers.SerializerMethodField()
    check_out_local = serializers.SerializerMethodField()
    check_in_display = serializers.SerializerMethodField()
    check_out_display = serializers.SerializerMethodField()
    events_count = serializers.SerializerMethodField()
    corrections_count = serializers.SerializerMethodField()

    class Meta:
        model = AttendanceRecord
        fields = (
            "id",
            "employee_id",
            "employee_code",
            "employee_name",
            "designation",
            "branch_id",
            "branch_name",
            "attendance_date",
            "status",
            "company_timezone",
            "check_in_at",
            "check_out_at",
            "check_in_local",
            "check_out_local",
            "check_in_display",
            "check_out_display",
            "break_minutes",
            "worked_minutes",
            "overtime_minutes",
            "is_overnight",
            "source",
            "notes",
            "is_approved",
            "is_locked",
            "version",
            "events_count",
            "corrections_count",
            "created_at",
            "updated_at",
        )

    def get_check_in_local(self, obj: AttendanceRecord) -> str | None:
        return format_in_company_tz(obj.check_in_at, obj.company)

    def get_check_out_local(self, obj: AttendanceRecord) -> str | None:
        return format_in_company_tz(obj.check_out_at, obj.company)

    def get_check_in_display(self, obj: AttendanceRecord) -> str | None:
        return format_time_display(obj.check_in_at, obj.company)

    def get_check_out_display(self, obj: AttendanceRecord) -> str | None:
        return format_time_display(obj.check_out_at, obj.company)

    def get_events_count(self, obj: AttendanceRecord) -> int:
        return obj.events.count()

    def get_corrections_count(self, obj: AttendanceRecord) -> int:
        return obj.correction_logs.count()


class AttendanceRecordDetailSerializer(AttendanceRecordSerializer):
    events = AttendanceEventSerializer(many=True, read_only=True)
    correction_logs = AttendanceCorrectionLogSerializer(many=True, read_only=True)

    class Meta(AttendanceRecordSerializer.Meta):
        fields = AttendanceRecordSerializer.Meta.fields + ("events", "correction_logs")


class AttendanceSessionInputSerializer(serializers.Serializer):
    check_in_at = serializers.DateTimeField(required=False, allow_null=True)
    check_out_at = serializers.DateTimeField(required=False, allow_null=True)
    check_in_time = serializers.TimeField(required=False, allow_null=True)
    check_out_time = serializers.TimeField(required=False, allow_null=True)
    is_overnight = serializers.BooleanField(required=False, default=False)
    notes = serializers.CharField(required=False, allow_blank=True, default="")


class ManualAttendanceCreateSerializer(serializers.Serializer):
    employee_id = serializers.UUIDField()
    attendance_date = serializers.DateField()
    branch_id = serializers.UUIDField(required=False, allow_null=True)
    status = serializers.ChoiceField(choices=AttendanceStatusChoices.choices)
    check_in_at = serializers.DateTimeField(required=False, allow_null=True)
    check_out_at = serializers.DateTimeField(required=False, allow_null=True)
    check_in_time = serializers.TimeField(required=False, allow_null=True)
    check_out_time = serializers.TimeField(required=False, allow_null=True)
    break_minutes = serializers.IntegerField(required=False, min_value=0, max_value=720, default=0)
    is_overnight = serializers.BooleanField(required=False, default=False)
    notes = serializers.CharField(required=False, allow_blank=True, default="")
    sessions = AttendanceSessionInputSerializer(many=True, required=False, default=list)


class BulkAttendanceItemSerializer(serializers.Serializer):
    employee_id = serializers.UUIDField()
    status = serializers.ChoiceField(choices=AttendanceStatusChoices.choices)
    branch_id = serializers.UUIDField(required=False, allow_null=True)
    check_in_at = serializers.DateTimeField(required=False, allow_null=True)
    check_out_at = serializers.DateTimeField(required=False, allow_null=True)
    check_in_time = serializers.TimeField(required=False, allow_null=True)
    check_out_time = serializers.TimeField(required=False, allow_null=True)
    break_minutes = serializers.IntegerField(required=False, min_value=0, max_value=720, default=0)
    is_overnight = serializers.BooleanField(required=False, default=False)
    notes = serializers.CharField(required=False, allow_blank=True, default="")


class BulkAttendanceSerializer(serializers.Serializer):
    attendance_date = serializers.DateField()
    mark_all_unmarked = serializers.BooleanField(required=False, default=False)
    branch_id = serializers.UUIDField(required=False, allow_null=True)
    status = serializers.ChoiceField(
        choices=AttendanceStatusChoices.choices,
        required=False,
        default=AttendanceStatusChoices.PRESENT,
    )
    check_in_at = serializers.DateTimeField(required=False, allow_null=True)
    check_out_at = serializers.DateTimeField(required=False, allow_null=True)
    check_in_time = serializers.TimeField(required=False, allow_null=True)
    check_out_time = serializers.TimeField(required=False, allow_null=True)
    break_minutes = serializers.IntegerField(required=False, min_value=0, max_value=720, default=0)
    is_overnight = serializers.BooleanField(required=False, default=False)
    notes = serializers.CharField(required=False, allow_blank=True, default="")
    items = BulkAttendanceItemSerializer(many=True, required=False, default=list)


class AttendanceCorrectionSerializer(serializers.Serializer):
    status = serializers.ChoiceField(choices=AttendanceStatusChoices.choices, required=False)
    branch_id = serializers.UUIDField(required=False)
    check_in_at = serializers.DateTimeField(required=False, allow_null=True)
    check_out_at = serializers.DateTimeField(required=False, allow_null=True)
    check_in_time = serializers.TimeField(required=False, allow_null=True)
    check_out_time = serializers.TimeField(required=False, allow_null=True)
    break_minutes = serializers.IntegerField(required=False, min_value=0, max_value=720)
    is_overnight = serializers.BooleanField(required=False)
    notes = serializers.CharField(required=False, allow_blank=True)
    reason = serializers.CharField(allow_blank=False, trim_whitespace=True)
    add_session = AttendanceSessionInputSerializer(required=False)
