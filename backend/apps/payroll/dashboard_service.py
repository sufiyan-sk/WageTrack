from __future__ import annotations

from datetime import timedelta
from decimal import Decimal
from typing import Any
from uuid import UUID

from django.core.cache import cache
from django.db.models import Q
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from apps.accounts.models import User
from apps.attendance.models import AttendanceRecord, AttendanceStatusChoices
from apps.attendance.serializers import format_time_display
from apps.attendance.services import get_company_zone
from apps.common.cache_utils import get_admin_dashboard_cache_version
from apps.companies.models import Branch, Company
from apps.employees.models import EmployeeProfile, EmploymentStatusChoices
from apps.payroll.services import ZERO, get_salary_overview, resolve_period_bounds, round_money

_DASHBOARD_CACHE_TTL_SECONDS = 30

_ATTENTION_PRIORITY: dict[str, int] = {
    AttendanceStatusChoices.NOT_MARKED: 0,
    AttendanceStatusChoices.ABSENT: 1,
    AttendanceStatusChoices.HALF_DAY: 2,
    AttendanceStatusChoices.PRESENT: 3,
    AttendanceStatusChoices.LEAVE: 4,
    AttendanceStatusChoices.HOLIDAY: 5,
    AttendanceStatusChoices.WEEKLY_OFF: 6,
}


def _money_str_compact(amount_str: str, currency_code: str) -> str:
    val = round_money(Decimal(amount_str or "0"))
    symbol = "₹" if currency_code == "INR" else f"{currency_code} "
    return f"{symbol}{val:,.2f}"


def get_admin_dashboard_summary(
    *,
    company: Company,
    actor: User,
    actor_role: str,
    branch_id: UUID | None = None,
    month_str: str = "",
) -> dict[str, Any]:
    company_tz = get_company_zone(company)
    now_local = timezone.now().astimezone(company_tz)
    today = now_local.date()

    selected_branch: Branch | None = None
    if branch_id is not None:
        selected_branch = Branch.objects.filter(company=company, id=branch_id).first()
        if selected_branch is None:
            raise ValidationError(
                {"branch_id": ["Selected branch does not belong to this company."]}
            )

    period_start, period_end, period_label = resolve_period_bounds(
        company=company,
        month_str=month_str,
    )

    ver = get_admin_dashboard_cache_version(company.id)
    cache_key = (
        f"admin_dash:v{ver}:{company.id}:{branch_id or 'all'}:"
        f"{period_label}:{today.isoformat()}"
    )
    if ver > 0:
        try:
            cached = cache.get(cache_key)
            if isinstance(cached, dict):
                return cached
        except Exception:
            pass

    branches = list(
        Branch.objects.filter(company=company, is_active=True)
        .order_by("-is_primary", "name")
        .values("id", "name", "code", "is_primary")
    )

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

    active_employees = list(emp_qs)
    active_emp_ids = [emp.id for emp in active_employees]

    today_records = list(
        AttendanceRecord.objects.select_related("branch")
        .filter(
            company=company,
            attendance_date=today,
            employee_id__in=active_emp_ids,
        )
    )
    rec_by_emp = {rec.employee_id: rec for rec in today_records}

    counts = {
        "present": 0,
        "half_day": 0,
        "absent": 0,
        "leave": 0,
        "holiday": 0,
        "weekly_off": 0,
        "not_marked": 0,
    }
    attendance_preview_items: list[tuple[int, float, str, dict[str, Any]]] = []

    for emp in active_employees:
        rec = rec_by_emp.get(emp.id)
        eff_status = rec.status if rec is not None else AttendanceStatusChoices.NOT_MARKED
        status_key = eff_status.lower()
        if status_key in counts:
            counts[status_key] += 1

        branch = rec.branch if rec is not None else emp.primary_branch
        priority = _ATTENTION_PRIORITY.get(eff_status, 9)
        sort_ts = -(rec.check_in_at.timestamp() if rec and rec.check_in_at else 0.0)

        attendance_preview_items.append(
            (
                priority,
                sort_ts,
                emp.full_name.lower(),
                {
                    "id": str(rec.id) if rec else None,
                    "employee_id": str(emp.id),
                    "employee_code": emp.employee_code,
                    "employee_name": emp.full_name,
                    "profile_photo_path": emp.profile_photo.url if emp.profile_photo else None,
                    "branch_id": str(branch.id),
                    "branch_name": branch.name,
                    "status": eff_status,
                    "check_in_display": (
                        format_time_display(rec.check_in_at, company) if rec else None
                    ),
                    "check_out_display": (
                        format_time_display(rec.check_out_at, company) if rec else None
                    ),
                    "worked_minutes": rec.worked_minutes if rec else 0,
                    "is_overnight": rec.is_overnight if rec else False,
                },
            )
        )

    attendance_preview_items.sort(key=lambda item: (item[0], item[1], item[2]))
    today_attendance = [item[3] for item in attendance_preview_items[:5]]

    total_active = len(active_employees)
    recorded_count = (
        counts["present"]
        + counts["half_day"]
        + counts["absent"]
        + counts["leave"]
        + counts["holiday"]
        + counts["weekly_off"]
    )
    completion_percent = round((recorded_count / total_active) * 100) if total_active > 0 else 0

    salary_overview = get_salary_overview(
        company=company,
        period_start=period_start,
        period_end=period_end,
        period_label=period_label,
        branch_id=branch_id,
    )
    summary_totals = salary_overview["summary"]
    salary_rows = salary_overview["employees"]
    has_salary_records = any(
        Decimal(row["earned_wages"]) > ZERO
        or Decimal(row["bonuses"]) > ZERO
        or Decimal(row["salary_paid"]) > ZERO
        or Decimal(row["outstanding_advance"]) > ZERO
        for row in salary_rows
    )

    period_display = period_start.strftime("%B %Y")
    scope_label = (
        f"Active employees in {selected_branch.name}"
        if selected_branch is not None
        else "All active employees"
    )

    pending_attention: list[dict[str, Any]] = []
    if counts["not_marked"] > 0:
        n = counts["not_marked"]
        pending_attention.append(
            {
                "id": "unmarked_today",
                "type": "ATTENDANCE_UNMARKED",
                "title": f"{n} employee{'s' if n != 1 else ''} unmarked today",
                "subtitle": f"Mark daily attendance for {today.isoformat()}",
                "count": n,
                "severity": "warning",
                "route": "/attendance",
                "params": {"date": today.isoformat()},
            }
        )

    yesterday = today - timedelta(days=1)
    if period_start <= yesterday:
        incomplete_qs = AttendanceRecord.objects.filter(
            company=company,
            employee_id__in=active_emp_ids,
            attendance_date__gte=period_start,
            attendance_date__lte=yesterday,
            status__in=[AttendanceStatusChoices.PRESENT, AttendanceStatusChoices.HALF_DAY],
            check_in_at__isnull=False,
            check_out_at__isnull=True,
        )
        if branch_id is not None:
            incomplete_qs = incomplete_qs.filter(branch_id=branch_id)
        incomplete_count = incomplete_qs.count()
        if incomplete_count > 0:
            pending_attention.append(
                {
                    "id": "attendance_correction",
                    "type": "ATTENDANCE_CORRECTION",
                    "title": (
                        f"{incomplete_count} attendance record"
                        f"{'s' if incomplete_count != 1 else ''} need checkout"
                    ),
                    "subtitle": "Open check-in without checkout time in current period",
                    "count": incomplete_count,
                    "severity": "warning",
                    "route": "/attendance",
                    "params": {},
                }
            )

    review_rows = [
        row
        for row in salary_rows
        if row["payroll_status"] in {"PREVIEW", "DRAFT"}
        and (Decimal(row["earned_wages"]) > ZERO or Decimal(row["bonuses"]) > ZERO)
    ]
    if review_rows:
        rc = len(review_rows)
        pending_attention.append(
            {
                "id": "payroll_review",
                "type": "PAYROLL_REVIEW",
                "title": f"{rc} employee payroll{'s' if rc != 1 else ''} ready for review",
                "subtitle": f"Review and finalize {period_display} wages",
                "count": rc,
                "severity": "info",
                "route": "/wages",
                "params": {"month": period_label},
            }
        )

    payable_rows = [row for row in salary_rows if Decimal(row["remaining_payable"]) > ZERO]
    if payable_rows:
        pc = len(payable_rows)
        total_payable = sum((Decimal(row["remaining_payable"]) for row in payable_rows), ZERO)
        pending_attention.append(
            {
                "id": "pending_salary",
                "type": "PENDING_SALARY",
                "title": f"{pc} salary payment{'s' if pc != 1 else ''} pending",
                "subtitle": (
                    f"{_money_str_compact(str(total_payable), company.currency_code)} "
                    f"payable for {period_display}"
                ),
                "count": pc,
                "severity": "primary",
                "route": "/payments",
                "params": {"section": "payments", "month": period_label},
            }
        )

    payload: dict[str, Any] = {
        "admin": {
            "id": str(actor.id),
            "first_name": actor.first_name or "",
            "last_name": actor.last_name or "",
            "full_name": actor.full_name,
            "role": actor_role,
        },
        "company": {
            "id": str(company.id),
            "name": company.name,
            "timezone": company.timezone,
            "currency_code": company.currency_code,
        },
        "current_date": today.isoformat(),
        "current_date_display": (
            f"{now_local.strftime('%A')}, {now_local.day} {now_local.strftime('%B %Y')}"
        ),
        "branches": [
            {
                "id": str(b["id"]),
                "name": b["name"],
                "code": b["code"],
                "is_primary": b["is_primary"],
            }
            for b in branches
        ],
        "selected_branch_id": str(selected_branch.id) if selected_branch else None,
        "supports_branches": len(branches) > 0,
        "workforce": {
            "total_active_employees": total_active,
            "present": counts["present"],
            "half_day": counts["half_day"],
            "absent": counts["absent"],
            "leave": counts["leave"],
            "holiday": counts["holiday"],
            "weekly_off": counts["weekly_off"],
            "not_marked": counts["not_marked"],
            "recorded_count": recorded_count,
            "completion_percent": completion_percent,
        },
        "today_attendance": today_attendance,
        "wage_overview": {
            "period_start": str(period_start),
            "period_end": str(period_end),
            "period_label": period_label,
            "period_display": period_display,
            "currency_code": company.currency_code,
            "earned_wages": summary_totals["total_earned_wages"],
            "bonuses": summary_totals["total_bonuses"],
            "salary_payable": summary_totals["remaining_payable"],
            "advance_outstanding": summary_totals["outstanding_advances"],
            "advance_recovered": summary_totals["amount_recovered"],
            "salary_paid": summary_totals["salary_paid"],
            "reporting_scope": scope_label,
            "has_records": has_salary_records,
        },
        "pending_attention": pending_attention,
    }

    if ver > 0:
        try:
            cache.set(cache_key, payload, timeout=_DASHBOARD_CACHE_TTL_SECONDS)
        except Exception:
            pass

    return payload
