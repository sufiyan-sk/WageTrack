from calendar import monthrange
from datetime import UTC, date, datetime, time, timedelta
from typing import Any
from uuid import UUID
from zoneinfo import ZoneInfo

from django.db import transaction
from django.db.models import Prefetch, Q, QuerySet
from django.utils import timezone
from rest_framework import status as drf_status
from rest_framework.exceptions import APIException, NotFound, ValidationError

from apps.accounts.models import User
from apps.attendance.models import (
    AttendanceCorrectionLog,
    AttendanceEvent,
    AttendanceEventTypeChoices,
    AttendanceRecord,
    AttendanceSourceChoices,
    AttendanceStatusChoices,
)
from apps.attendance.serializers import format_in_company_tz, format_time_display
from apps.audit.services import record_audit_event
from apps.companies.models import AttendancePolicy, Branch, Company, CompanySettings
from apps.employees.models import EmployeeProfile, EmploymentStatusChoices

NON_WORKING_STATUSES = {
    AttendanceStatusChoices.ABSENT,
    AttendanceStatusChoices.LEAVE,
    AttendanceStatusChoices.HOLIDAY,
    AttendanceStatusChoices.WEEKLY_OFF,
    AttendanceStatusChoices.NOT_MARKED,
}


class DuplicateAttendanceError(APIException):
    status_code = drf_status.HTTP_409_CONFLICT
    default_detail = (
        "Attendance is already marked for this employee on this date. "
        "Edit the existing record with a correction reason instead."
    )
    default_code = "DUPLICATE_ATTENDANCE"


def get_company_zone(company: Company) -> ZoneInfo:
    try:
        return ZoneInfo(company.timezone)
    except Exception:
        return ZoneInfo("Asia/Kolkata")


def local_today_for_company(company: Company) -> date:
    return timezone.now().astimezone(get_company_zone(company)).date()


def _to_utc_from_dt(value: datetime, tz: ZoneInfo) -> datetime:
    if value.tzinfo is None:
        localized = value.replace(tzinfo=tz)
    else:
        localized = value
    return localized.astimezone(UTC)


def _to_utc_from_time(day: date, t: time, tz: ZoneInfo) -> datetime:
    return datetime.combine(day, t).replace(tzinfo=tz).astimezone(UTC)


def _resolve_session_pair(
    *,
    company: Company,
    attendance_date: date,
    check_in_at: datetime | None = None,
    check_out_at: datetime | None = None,
    check_in_time: time | None = None,
    check_out_time: time | None = None,
    is_overnight: bool = False,
) -> tuple[datetime | None, datetime | None, bool, int]:
    tz = get_company_zone(company)
    resolved_in: datetime | None = None
    resolved_out: datetime | None = None

    if check_in_at is not None:
        resolved_in = _to_utc_from_dt(check_in_at, tz)
    elif check_in_time is not None:
        resolved_in = _to_utc_from_time(attendance_date, check_in_time, tz)

    if check_out_at is not None:
        resolved_out = _to_utc_from_dt(check_out_at, tz)
    elif check_out_time is not None:
        checkout_day = attendance_date
        if is_overnight and (check_in_time is None or check_out_time <= check_in_time):
            checkout_day = attendance_date + timedelta(days=1)
        elif check_in_time is not None and check_out_time <= check_in_time and not is_overnight:
            raise ValidationError(
                {
                    "check_out_at": [
                        "Checkout time cannot be before or equal to check-in time. "
                        "Enable overnight shift if checkout is next day."
                    ]
                }
            )
        resolved_out = _to_utc_from_time(checkout_day, check_out_time, tz)

    if resolved_out is not None and resolved_in is None:
        raise ValidationError({"check_in_at": ["Check-in time is required when checkout is set."]})

    if resolved_in is not None and resolved_out is not None:
        if resolved_out <= resolved_in:
            raise ValidationError(
                {"check_out_at": ["Checkout timestamp must be strictly after check-in timestamp."]}
            )
        total_minutes = int((resolved_out - resolved_in).total_seconds() // 60)
        if total_minutes > 1440:
            raise ValidationError(
                {"check_out_at": ["Shift duration cannot exceed 24 hours (1440 minutes)."]}
            )
        local_in_date = resolved_in.astimezone(tz).date()
        local_out_date = resolved_out.astimezone(tz).date()
        computed_overnight = is_overnight or (local_out_date > local_in_date)
        return resolved_in, resolved_out, computed_overnight, total_minutes

    return resolved_in, resolved_out, is_overnight, 0


def _compute_worked_and_overtime(
    *,
    company: Company,
    status_value: str,
    gross_minutes: int,
    break_minutes: int,
) -> tuple[int, int]:
    if status_value in NON_WORKING_STATUSES:
        return 0, 0
    if gross_minutes == 0:
        return 0, 0
    if break_minutes > gross_minutes:
        raise ValidationError(
            {
                "break_minutes": [
                    "Break duration cannot exceed total check-in to check-out duration."
                ]
            }
        )

    worked = max(0, min(1440, gross_minutes - break_minutes))
    policy = AttendancePolicy.objects.filter(company=company).first()
    settings_obj = CompanySettings.objects.filter(company=company).first()
    overtime_enabled = policy.overtime_enabled if policy else True
    standard_minutes = int(
        (settings_obj.default_work_hours if settings_obj else 8) * 60
    )
    overtime = max(0, min(720, worked - standard_minutes)) if overtime_enabled else 0
    return worked, overtime


def _resolve_employee_and_branch(
    *,
    company: Company,
    employee_id: UUID,
    branch_id: UUID | None = None,
) -> tuple[EmployeeProfile, Branch]:
    employee = (
        EmployeeProfile.objects.select_related("primary_branch")
        .filter(company=company, id=employee_id)
        .first()
    )
    if employee is None:
        raise ValidationError({"employee_id": ["Employee not found in this company."]})

    if branch_id is not None:
        branch = Branch.objects.filter(company=company, id=branch_id).first()
        if branch is None:
            raise ValidationError(
                {"branch_id": ["Selected branch does not belong to this company."]}
            )
        return employee, branch

    return employee, employee.primary_branch


def _base_attendance_queryset(company: Company) -> QuerySet[AttendanceRecord]:
    return (
        AttendanceRecord.objects.filter(company=company)
        .select_related("employee", "branch", "company")
        .prefetch_related(
            Prefetch(
                "events",
                queryset=AttendanceEvent.objects.select_related("branch", "recorded_by").order_by(
                    "event_time", "created_at"
                ),
            ),
            Prefetch(
                "correction_logs",
                queryset=AttendanceCorrectionLog.objects.select_related("corrected_by").order_by(
                    "-created_at"
                ),
            ),
        )
    )


def get_company_attendance_record(*, company: Company, attendance_id: UUID) -> AttendanceRecord:
    record = _base_attendance_queryset(company).filter(id=attendance_id).first()
    if record is None:
        raise NotFound("Attendance record not found.")
    return record


def _snapshot_record(record: AttendanceRecord) -> dict[str, Any]:
    return {
        "status": record.status,
        "branch_id": str(record.branch_id),
        "branch_name": record.branch.name,
        "check_in_at": record.check_in_at.isoformat() if record.check_in_at else None,
        "check_out_at": record.check_out_at.isoformat() if record.check_out_at else None,
        "break_minutes": record.break_minutes,
        "worked_minutes": record.worked_minutes,
        "overtime_minutes": record.overtime_minutes,
        "is_overnight": record.is_overnight,
        "notes": record.notes,
        "version": record.version,
    }


def _recalculate_from_events(*, company: Company, record: AttendanceRecord) -> None:
    """Recompute check_in_at, check_out_at, worked_minutes, and overtime from sessions."""
    sessions = list(
        record.events.filter(
            event_type__in=[
                AttendanceEventTypeChoices.CHECK_IN,
                AttendanceEventTypeChoices.CHECK_OUT,
            ]
        ).order_by("event_time", "created_at")
    )
    check_ins = [
        e.event_time for e in sessions if e.event_type == AttendanceEventTypeChoices.CHECK_IN
    ]
    check_outs = [
        e.event_time for e in sessions if e.event_type == AttendanceEventTypeChoices.CHECK_OUT
    ]

    record.check_in_at = min(check_ins) if check_ins else None
    record.check_out_at = max(check_outs) if check_outs else None

    gross_minutes = 0
    open_in: datetime | None = None
    tz = get_company_zone(company)
    overnight = record.is_overnight

    for ev in sessions:
        if ev.event_type == AttendanceEventTypeChoices.CHECK_IN:
            open_in = ev.event_time
        elif ev.event_type == AttendanceEventTypeChoices.CHECK_OUT and open_in is not None:
            gross_minutes += max(0, int((ev.event_time - open_in).total_seconds() // 60))
            if ev.event_time.astimezone(tz).date() > open_in.astimezone(tz).date():
                overnight = True
            open_in = None

    if record.check_in_at and record.check_out_at:
        if record.check_out_at.astimezone(tz).date() > record.check_in_at.astimezone(tz).date():
            overnight = True

    worked, overtime = _compute_worked_and_overtime(
        company=company,
        status_value=record.status,
        gross_minutes=gross_minutes,
        break_minutes=record.break_minutes,
    )
    record.is_overnight = overnight
    record.worked_minutes = worked
    record.overtime_minutes = overtime


@transaction.atomic
@transaction.atomic
def mark_manual_attendance(
    *,
    company: Company,
    actor: User,
    actor_role: str,
    data: dict[str, Any],
    request: Any | None = None,
) -> AttendanceRecord:
    employee, branch = _resolve_employee_and_branch(
        company=company,
        employee_id=data["employee_id"],
        branch_id=data.get("branch_id"),
    )
    att_date: date = data["attendance_date"]

    if AttendanceRecord.objects.filter(
        company=company, employee=employee, attendance_date=att_date
    ).exists():
        raise DuplicateAttendanceError()

    policy = AttendancePolicy.objects.filter(company=company).first()
    allow_multiple = policy.allow_multiple_checkins if policy else True

    raw_sessions = list(data.get("sessions") or [])
    if len(raw_sessions) > 1 and not allow_multiple:
        raise ValidationError(
            {"sessions": ["Company policy permits only one check-in/check-out session per day."]}
        )

    if not raw_sessions and (
        data.get("check_in_at") is not None
        or data.get("check_out_at") is not None
        or data.get("check_in_time") is not None
        or data.get("check_out_time") is not None
    ):
        raw_sessions = [
            {
                "check_in_at": data.get("check_in_at"),
                "check_out_at": data.get("check_out_at"),
                "check_in_time": data.get("check_in_time"),
                "check_out_time": data.get("check_out_time"),
                "is_overnight": data.get("is_overnight", False),
                "notes": "",
            }
        ]

    resolved_sessions: list[tuple[datetime | None, datetime | None, bool, int, str]] = []
    total_gross = 0
    any_overnight = bool(data.get("is_overnight", False))

    for sess in raw_sessions:
        c_in, c_out, ov, span = _resolve_session_pair(
            company=company,
            attendance_date=att_date,
            check_in_at=sess.get("check_in_at"),
            check_out_at=sess.get("check_out_at"),
            check_in_time=sess.get("check_in_time"),
            check_out_time=sess.get("check_out_time"),
            is_overnight=bool(sess.get("is_overnight", data.get("is_overnight", False))),
        )
        total_gross += span
        any_overnight = any_overnight or ov
        resolved_sessions.append((c_in, c_out, ov, span, str(sess.get("notes", "")).strip()))

    status_value: str = data["status"]
    break_minutes = int(data.get("break_minutes", 0) or 0)
    worked_minutes, overtime_minutes = _compute_worked_and_overtime(
        company=company,
        status_value=status_value,
        gross_minutes=total_gross,
        break_minutes=break_minutes,
    )

    ins = [s[0] for s in resolved_sessions if s[0] is not None]
    outs = [s[1] for s in resolved_sessions if s[1] is not None]

    record = AttendanceRecord.objects.create(
        company=company,
        employee=employee,
        branch=branch,
        attendance_date=att_date,
        status=status_value,
        check_in_at=min(ins) if ins else None,
        check_out_at=max(outs) if outs else None,
        break_minutes=break_minutes,
        worked_minutes=worked_minutes,
        overtime_minutes=overtime_minutes,
        is_overnight=any_overnight,
        source=AttendanceSourceChoices.ADMIN_MANUAL,
        notes=str(data.get("notes", "")).strip(),
        created_by=actor,
        updated_by=actor,
    )

    for idx, (c_in, c_out, _, _, sess_notes) in enumerate(resolved_sessions, start=1):
        if c_in is not None:
            AttendanceEvent.objects.create(
                company=company,
                attendance_record=record,
                employee=employee,
                branch=branch,
                event_type=AttendanceEventTypeChoices.CHECK_IN,
                event_time=c_in,
                source=AttendanceSourceChoices.ADMIN_MANUAL,
                notes=sess_notes or f"Session {idx} check-in",
                metadata={"session": idx},
                recorded_by=actor,
            )
        if c_out is not None:
            AttendanceEvent.objects.create(
                company=company,
                attendance_record=record,
                employee=employee,
                branch=branch,
                event_type=AttendanceEventTypeChoices.CHECK_OUT,
                event_time=c_out,
                source=AttendanceSourceChoices.ADMIN_MANUAL,
                notes=sess_notes or f"Session {idx} check-out",
                metadata={"session": idx},
                recorded_by=actor,
            )

    AttendanceEvent.objects.create(
        company=company,
        attendance_record=record,
        employee=employee,
        branch=branch,
        event_type=AttendanceEventTypeChoices.MARKED,
        event_time=timezone.now(),
        source=AttendanceSourceChoices.ADMIN_MANUAL,
        notes=record.notes or f"Marked {status_value}",
        metadata={"status": status_value, "break_minutes": break_minutes},
        recorded_by=actor,
    )

    if status_value != AttendanceStatusChoices.NOT_MARKED:
        from apps.wages.services import recalculate_wages_for_attendance_correction

        recalculate_wages_for_attendance_correction(
            company=company,
            attendance_record=record,
            actor=actor,
            actor_role=actor_role,
            reason=record.notes or f"Marked {status_value}",
            request=request,
        )

    record_audit_event(
        action="ATTENDANCE_MARKED_MANUAL",
        entity_type="AttendanceRecord",
        entity_id=record.id,
        company=company,
        actor=actor,
        actor_role=actor_role,
        after_state=_snapshot_record(record),
        request=request,
    )
    return get_company_attendance_record(company=company, attendance_id=record.id)


@transaction.atomic
def bulk_mark_attendance(
    *,
    company: Company,
    actor: User,
    actor_role: str,
    data: dict[str, Any],
    request: Any | None = None,
) -> dict[str, Any]:
    att_date: date = data["attendance_date"]
    mark_all_unmarked: bool = bool(data.get("mark_all_unmarked", False))
    items: list[dict[str, Any]] = list(data.get("items") or [])

    if mark_all_unmarked:
        branch_id = data.get("branch_id")
        if (
            branch_id is not None
            and not Branch.objects.filter(company=company, id=branch_id).exists()
        ):
            raise ValidationError(
                {"branch_id": ["Selected branch does not belong to this company."]}
            )

        emp_qs = EmployeeProfile.objects.select_related("primary_branch").filter(
            company=company,
            employment_status=EmploymentStatusChoices.ACTIVE,
        )
        if branch_id is not None:
            emp_qs = emp_qs.filter(
                Q(primary_branch_id=branch_id)
                | Q(branch_assignments__branch_id=branch_id, branch_assignments__is_active=True)
            ).distinct()

        existing_emp_ids = set(
            AttendanceRecord.objects.filter(
                company=company, attendance_date=att_date
            ).values_list("employee_id", flat=True)
        )
        items = [
            {
                "employee_id": emp.id,
                "status": data.get("status", AttendanceStatusChoices.PRESENT),
                "branch_id": branch_id or emp.primary_branch_id,
                "check_in_at": data.get("check_in_at"),
                "check_out_at": data.get("check_out_at"),
                "check_in_time": data.get("check_in_time"),
                "check_out_time": data.get("check_out_time"),
                "break_minutes": data.get("break_minutes", 0),
                "is_overnight": data.get("is_overnight", False),
                "notes": data.get("notes", ""),
            }
            for emp in emp_qs
            if emp.id not in existing_emp_ids
        ]
        skipped_ids = [str(eid) for eid in existing_emp_ids]
    else:
        if not items:
            raise ValidationError(
                {"items": ["Provide attendance items or enable mark_all_unmarked."]}
            )
        skipped_ids = []

    created_records: list[AttendanceRecord] = []
    for item in items:
        employee, branch = _resolve_employee_and_branch(
            company=company,
            employee_id=item["employee_id"],
            branch_id=item.get("branch_id"),
        )
        if AttendanceRecord.objects.filter(
            company=company, employee=employee, attendance_date=att_date
        ).exists():
            skipped_ids.append(str(employee.id))
            continue

        c_in, c_out, overnight, span = _resolve_session_pair(
            company=company,
            attendance_date=att_date,
            check_in_at=item.get("check_in_at"),
            check_out_at=item.get("check_out_at"),
            check_in_time=item.get("check_in_time"),
            check_out_time=item.get("check_out_time"),
            is_overnight=bool(item.get("is_overnight", False)),
        )
        break_minutes = int(item.get("break_minutes", 0) or 0)
        worked_minutes, overtime_minutes = _compute_worked_and_overtime(
            company=company,
            status_value=item["status"],
            gross_minutes=span,
            break_minutes=break_minutes,
        )
        record = AttendanceRecord.objects.create(
            company=company,
            employee=employee,
            branch=branch,
            attendance_date=att_date,
            status=item["status"],
            check_in_at=c_in,
            check_out_at=c_out,
            break_minutes=break_minutes,
            worked_minutes=worked_minutes,
            overtime_minutes=overtime_minutes,
            is_overnight=overnight,
            source=AttendanceSourceChoices.ADMIN_BULK,
            notes=str(item.get("notes", "")).strip(),
            created_by=actor,
            updated_by=actor,
        )
        if c_in is not None:
            AttendanceEvent.objects.create(
                company=company,
                attendance_record=record,
                employee=employee,
                branch=branch,
                event_type=AttendanceEventTypeChoices.CHECK_IN,
                event_time=c_in,
                source=AttendanceSourceChoices.ADMIN_BULK,
                notes="Bulk mark check-in",
                metadata={"session": 1},
                recorded_by=actor,
            )
        if c_out is not None:
            AttendanceEvent.objects.create(
                company=company,
                attendance_record=record,
                employee=employee,
                branch=branch,
                event_type=AttendanceEventTypeChoices.CHECK_OUT,
                event_time=c_out,
                source=AttendanceSourceChoices.ADMIN_BULK,
                notes="Bulk mark check-out",
                metadata={"session": 1},
                recorded_by=actor,
            )
        AttendanceEvent.objects.create(
            company=company,
            attendance_record=record,
            employee=employee,
            branch=branch,
            event_type=AttendanceEventTypeChoices.MARKED,
            event_time=timezone.now(),
            source=AttendanceSourceChoices.ADMIN_BULK,
            notes=record.notes or f"Bulk marked {item['status']}",
            metadata={"status": item["status"]},
            recorded_by=actor,
        )
        created_records.append(record)

    from apps.wages.services import recalculate_wages_for_attendance_correction

    for rec in created_records:
        if rec.status != AttendanceStatusChoices.NOT_MARKED:
            recalculate_wages_for_attendance_correction(
                company=company,
                attendance_record=rec,
                actor=actor,
                actor_role=actor_role,
                reason=rec.notes or f"Bulk marked {rec.status}",
                request=request,
            )

    record_audit_event(
        action="ATTENDANCE_BULK_MARKED",
        entity_type="AttendanceRecord",
        company=company,
        actor=actor,
        actor_role=actor_role,
        after_state={
            "attendance_date": str(att_date),
            "affected_count": len(created_records),
            "skipped_count": len(skipped_ids),
        },
        request=request,
    )

    return {
        "attendance_date": str(att_date),
        "affected_count": len(created_records),
        "skipped_count": len(skipped_ids),
        "affected_employee_ids": [str(r.employee_id) for r in created_records],
        "skipped_employee_ids": skipped_ids,
    }


@transaction.atomic
def correct_attendance_record(
    *,
    company: Company,
    attendance_id: UUID,
    actor: User,
    actor_role: str,
    data: dict[str, Any],
    request: Any | None = None,
) -> AttendanceRecord:
    record = get_company_attendance_record(company=company, attendance_id=attendance_id)
    if record.is_locked:
        raise ValidationError({"non_field_errors": ["Locked payroll attendance cannot be edited."]})

    reason = str(data.get("reason", "")).strip()
    if not reason:
        raise ValidationError(
            {"reason": ["A correction reason is required when modifying attendance."]}
        )

    previous_state = _snapshot_record(record)
    att_date = record.attendance_date

    if "branch_id" in data:
        branch = Branch.objects.filter(company=company, id=data["branch_id"]).first()
        if branch is None:
            raise ValidationError(
                {"branch_id": ["Selected branch does not belong to this company."]}
            )
        record.branch = branch

    if "status" in data:
        record.status = data["status"]
    if "break_minutes" in data:
        record.break_minutes = int(data["break_minutes"] or 0)
    if "notes" in data:
        record.notes = str(data["notes"]).strip()

    add_session = data.get("add_session")
    if add_session:
        policy = AttendancePolicy.objects.filter(company=company).first()
        allow_multiple = policy.allow_multiple_checkins if policy else True
        has_existing_session = record.events.filter(
            event_type=AttendanceEventTypeChoices.CHECK_IN
        ).exists()
        if has_existing_session and not allow_multiple:
            raise ValidationError(
                {"add_session": ["Company policy does not permit multiple check-in sessions."]}
            )
        c_in, c_out, _, _ = _resolve_session_pair(
            company=company,
            attendance_date=att_date,
            check_in_at=add_session.get("check_in_at"),
            check_out_at=add_session.get("check_out_at"),
            check_in_time=add_session.get("check_in_time"),
            check_out_time=add_session.get("check_out_time"),
            is_overnight=bool(add_session.get("is_overnight", False)),
        )
        sess_notes = str(add_session.get("notes", "")).strip() or reason
        next_idx = (
            record.events.filter(event_type=AttendanceEventTypeChoices.CHECK_IN).count() + 1
        )
        if c_in is not None:
            AttendanceEvent.objects.create(
                company=company,
                attendance_record=record,
                employee=record.employee,
                branch=record.branch,
                event_type=AttendanceEventTypeChoices.CHECK_IN,
                event_time=c_in,
                source=AttendanceSourceChoices.ADMIN_MANUAL,
                notes=sess_notes,
                metadata={"session": next_idx, "correction": True},
                recorded_by=actor,
            )
        if c_out is not None:
            AttendanceEvent.objects.create(
                company=company,
                attendance_record=record,
                employee=record.employee,
                branch=record.branch,
                event_type=AttendanceEventTypeChoices.CHECK_OUT,
                event_time=c_out,
                source=AttendanceSourceChoices.ADMIN_MANUAL,
                notes=sess_notes,
                metadata={"session": next_idx, "correction": True},
                recorded_by=actor,
            )
        record.refresh_from_db()
        _recalculate_from_events(company=company, record=record)
    elif any(
        k in data for k in ("check_in_at", "check_out_at", "check_in_time", "check_out_time")
    ):
        tz = get_company_zone(company)
        existing_in_time = record.check_in_at.astimezone(tz).time() if record.check_in_at else None
        in_time_input = data.get("check_in_time")
        out_time_input = data.get("check_out_time")
        c_in, c_out, overnight, span = _resolve_session_pair(
            company=company,
            attendance_date=att_date,
            check_in_at=data.get(
                "check_in_at", record.check_in_at if in_time_input is None else None
            ),
            check_out_at=data.get(
                "check_out_at", record.check_out_at if out_time_input is None else None
            ),
            check_in_time=in_time_input,
            check_out_time=out_time_input,
            is_overnight=bool(data.get("is_overnight", record.is_overnight)),
        )
        if c_in is None and existing_in_time is not None and in_time_input is None:
            c_in = record.check_in_at
        record.check_in_at = c_in
        record.check_out_at = c_out
        record.is_overnight = overnight
        worked, overtime = _compute_worked_and_overtime(
            company=company,
            status_value=record.status,
            gross_minutes=span,
            break_minutes=record.break_minutes,
        )
        record.worked_minutes = worked
        record.overtime_minutes = overtime

        if c_in is not None and (
            "check_in_at" in data or "check_in_time" in data
        ):
            AttendanceEvent.objects.create(
                company=company,
                attendance_record=record,
                employee=record.employee,
                branch=record.branch,
                event_type=AttendanceEventTypeChoices.CHECK_IN,
                event_time=c_in,
                source=AttendanceSourceChoices.ADMIN_MANUAL,
                notes=f"Corrected check-in: {reason}",
                metadata={"correction": True},
                recorded_by=actor,
            )
        if c_out is not None and (
            "check_out_at" in data or "check_out_time" in data
        ):
            AttendanceEvent.objects.create(
                company=company,
                attendance_record=record,
                employee=record.employee,
                branch=record.branch,
                event_type=AttendanceEventTypeChoices.CHECK_OUT,
                event_time=c_out,
                source=AttendanceSourceChoices.ADMIN_MANUAL,
                notes=f"Corrected check-out: {reason}",
                metadata={"correction": True},
                recorded_by=actor,
            )
    else:
        span = (
            int((record.check_out_at - record.check_in_at).total_seconds() // 60)
            if record.check_in_at and record.check_out_at
            else 0
        )
        worked, overtime = _compute_worked_and_overtime(
            company=company,
            status_value=record.status,
            gross_minutes=span,
            break_minutes=record.break_minutes,
        )
        record.worked_minutes = worked
        record.overtime_minutes = overtime

    record.version += 1
    record.updated_by = actor
    record.save()

    from apps.wages.services import recalculate_wages_for_attendance_correction

    wage_adjustments = recalculate_wages_for_attendance_correction(
        company=company,
        attendance_record=record,
        actor=actor,
        actor_role=actor_role,
        reason=reason,
        request=request,
    )

    new_state = _snapshot_record(record)

    AttendanceCorrectionLog.objects.create(
        company=company,
        attendance_record=record,
        corrected_by=actor,
        previous_state=previous_state,
        new_state=new_state,
        reason=reason,
        wage_adjustment_triggered=bool(wage_adjustments),
    )
    AttendanceEvent.objects.create(
        company=company,
        attendance_record=record,
        employee=record.employee,
        branch=record.branch,
        event_type=AttendanceEventTypeChoices.CORRECTED,
        event_time=timezone.now(),
        source=AttendanceSourceChoices.ADMIN_MANUAL,
        notes=reason,
        metadata={"previous_status": previous_state["status"], "new_status": record.status},
        recorded_by=actor,
    )
    record_audit_event(
        action="ATTENDANCE_CORRECTED",
        entity_type="AttendanceRecord",
        entity_id=record.id,
        company=company,
        actor=actor,
        actor_role=actor_role,
        before_state=previous_state,
        after_state=new_state,
        reason=reason,
        request=request,
    )
    return get_company_attendance_record(company=company, attendance_id=record.id)


def _empty_summary() -> dict[str, int]:
    return {
        "present": 0,
        "absent": 0,
        "half_day": 0,
        "leave": 0,
        "holiday": 0,
        "weekly_off": 0,
        "not_marked": 0,
        "total": 0,
    }


def _bump_summary(summary: dict[str, int], status_val: str) -> None:
    summary["total"] += 1
    key = status_val.lower()
    if key in summary:
        summary[key] += 1


def build_daily_attendance_roster(
    *,
    company: Company,
    target_date: date,
    branch_id: UUID | None = None,
    status_filter: str = "",
    search: str = "",
) -> tuple[dict[str, int], list[dict[str, Any]]]:
    emp_qs = (
        EmployeeProfile.objects.select_related("primary_branch")
        .filter(company=company, employment_status=EmploymentStatusChoices.ACTIVE)
        .order_by("full_name")
    )
    if branch_id is not None:
        emp_qs = emp_qs.filter(
            Q(primary_branch_id=branch_id)
            | Q(branch_assignments__branch_id=branch_id, branch_assignments__is_active=True)
        ).distinct()

    employees = list(emp_qs)
    records = list(
        _base_attendance_queryset(company).filter(attendance_date=target_date)
    )
    record_by_emp = {r.employee_id: r for r in records}

    summary = _empty_summary()
    rows: list[dict[str, Any]] = []
    term = search.strip().lower()
    norm_status = status_filter.strip().upper()

    for emp in employees:
        rec = record_by_emp.get(emp.id)
        eff_status = rec.status if rec is not None else AttendanceStatusChoices.NOT_MARKED
        _bump_summary(summary, eff_status)

        if norm_status and norm_status != "ALL" and eff_status != norm_status:
            continue

        branch = rec.branch if rec is not None else emp.primary_branch
        if term:
            haystack = " ".join(
                [emp.full_name, emp.employee_code, emp.phone, branch.name, emp.designation]
            ).lower()
            if term not in haystack:
                continue

        rows.append(
            {
                "id": str(rec.id) if rec else None,
                "employee_id": str(emp.id),
                "employee_code": emp.employee_code,
                "employee_name": emp.full_name,
                "designation": emp.designation,
                "profile_photo_url": emp.profile_photo.url if emp.profile_photo else None,
                "branch_id": str(branch.id),
                "branch_name": branch.name,
                "attendance_date": str(target_date),
                "status": eff_status,
                "company_timezone": company.timezone,
                "check_in_at": rec.check_in_at.isoformat() if rec and rec.check_in_at else None,
                "check_out_at": rec.check_out_at.isoformat() if rec and rec.check_out_at else None,
                "check_in_local": format_in_company_tz(rec.check_in_at, company) if rec else None,
                "check_out_local": (
                    format_in_company_tz(rec.check_out_at, company) if rec else None
                ),
                "check_in_display": format_time_display(rec.check_in_at, company) if rec else None,
                "check_out_display": (
                    format_time_display(rec.check_out_at, company) if rec else None
                ),
                "break_minutes": rec.break_minutes if rec else 0,
                "worked_minutes": rec.worked_minutes if rec else 0,
                "overtime_minutes": rec.overtime_minutes if rec else 0,
                "is_overnight": rec.is_overnight if rec else False,
                "source": rec.source if rec else None,
                "notes": rec.notes if rec else "",
                "is_approved": rec.is_approved if rec else False,
                "version": rec.version if rec else 0,
                "events_count": rec.events.count() if rec else 0,
                "corrections_count": rec.correction_logs.count() if rec else 0,
            }
        )

    return summary, rows


def list_employee_attendance_history(
    *,
    company: Company,
    employee_id: UUID,
    month: str = "",
    date_from: date | None = None,
    date_to: date | None = None,
    status_filter: str = "",
) -> tuple[EmployeeProfile, dict[str, int], QuerySet[AttendanceRecord]]:
    employee = (
        EmployeeProfile.objects.select_related("primary_branch")
        .filter(company=company, id=employee_id)
        .first()
    )
    if employee is None:
        raise NotFound("Employee not found.")

    qs = _base_attendance_queryset(company).filter(employee=employee)

    if month.strip():
        try:
            year_str, month_str = month.strip().split("-")
            y, m = int(year_str), int(month_str)
            first_day = date(y, m, 1)
            last_day = date(y, m, monthrange(y, m)[1])
            qs = qs.filter(attendance_date__gte=first_day, attendance_date__lte=last_day)
        except Exception as exc:
            raise ValidationError({"month": ["Use YYYY-MM month format (e.g. 2026-12)."]}) from exc
    else:
        if date_from is not None:
            qs = qs.filter(attendance_date__gte=date_from)
        if date_to is not None:
            qs = qs.filter(attendance_date__lte=date_to)

    if status_filter.strip() and status_filter.strip().upper() != "ALL":
        qs = qs.filter(status=status_filter.strip().upper())

    summary = _empty_summary()
    for st in qs.values_list("status", flat=True):
        _bump_summary(summary, st)

    return employee, summary, qs.order_by("-attendance_date")
