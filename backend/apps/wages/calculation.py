from __future__ import annotations

from calendar import monthrange
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import date
from decimal import ROUND_HALF_UP, Decimal
from typing import Any

from apps.attendance.models import AttendanceRecord, AttendanceStatusChoices
from apps.wages.models import (
    CompensationProfile,
    CompensationTypeChoices,
    HalfDayPolicyChoices,
    OvertimePolicyChoices,
    WorkingDayPolicyChoices,
)

TWO_DP = Decimal("0.01")
ZERO = Decimal("0.00")
SIXTY = Decimal("60")


def round_money(value: Decimal) -> Decimal:
    return value.quantize(TWO_DP, rounding=ROUND_HALF_UP)


def round_qty(value: Decimal) -> Decimal:
    return value.quantize(TWO_DP, rounding=ROUND_HALF_UP)


@dataclass(frozen=True)
class EarningComponent:
    wage_type: str
    quantity: Decimal
    rate: Decimal
    gross_amount: Decimal
    adjustments: Decimal
    final_amount: Decimal
    description: str
    meta: dict[str, Any]


@dataclass(frozen=True)
class EarningBreakdown:
    base: EarningComponent | None
    overtime: EarningComponent | None

    @property
    def total_amount(self) -> Decimal:
        total = ZERO
        if self.base is not None:
            total += self.base.final_amount
        if self.overtime is not None:
            total += self.overtime.final_amount
        return round_money(total)


@dataclass(frozen=True)
class PeriodSalaryBreakdown:
    compensation_type: str
    earned_wages: Decimal
    overtime_total: Decimal
    total_earnings: Decimal
    attendance_summary: dict[str, Any]


def is_payable_status(profile: CompensationProfile, status_value: str) -> bool:
    if status_value in {AttendanceStatusChoices.PRESENT, AttendanceStatusChoices.HALF_DAY}:
        return True
    if status_value == AttendanceStatusChoices.LEAVE:
        return profile.pay_on_leave
    if status_value == AttendanceStatusChoices.HOLIDAY:
        return profile.pay_on_holiday
    if status_value == AttendanceStatusChoices.WEEKLY_OFF:
        return profile.pay_on_weekly_off
    return False


def resolve_overtime_hourly_rate(
    profile: CompensationProfile,
    base_hourly_equiv: Decimal,
) -> Decimal:
    if profile.overtime_policy == OvertimePolicyChoices.DISABLED:
        return ZERO
    if (
        profile.overtime_policy == OvertimePolicyChoices.FIXED_HOURLY
        and profile.overtime_hourly_rate is not None
    ):
        return round_money(profile.overtime_hourly_rate)
    return round_money(base_hourly_equiv * profile.overtime_multiplier)


def _compute_overtime_component(
    *,
    profile: CompensationProfile,
    record: AttendanceRecord,
    base_hourly_equiv: Decimal,
) -> EarningComponent | None:
    if profile.overtime_policy == OvertimePolicyChoices.DISABLED:
        return None
    if record.overtime_minutes <= 0:
        return None
    if record.status not in {AttendanceStatusChoices.PRESENT, AttendanceStatusChoices.HALF_DAY}:
        return None

    ot_hours_raw = Decimal(record.overtime_minutes) / SIXTY
    ot_hours = round_qty(ot_hours_raw)
    ot_rate = resolve_overtime_hourly_rate(profile, base_hourly_equiv)
    ot_amount = round_money(ot_hours_raw * ot_rate)
    if ot_amount <= ZERO:
        return None

    return EarningComponent(
        wage_type="OVERTIME",
        quantity=ot_hours,
        rate=ot_rate,
        gross_amount=ot_amount,
        adjustments=ZERO,
        final_amount=ot_amount,
        description=f"Overtime ({record.overtime_minutes} mins) on {record.attendance_date}",
        meta={
            "overtime_minutes": record.overtime_minutes,
            "overtime_policy": profile.overtime_policy,
            "overtime_multiplier": str(profile.overtime_multiplier),
        },
    )


def calculate_daily_earning(
    profile: CompensationProfile,
    record: AttendanceRecord,
) -> EarningBreakdown:
    if not is_payable_status(profile, record.status):
        return EarningBreakdown(base=None, overtime=None)

    daily_rate = round_money(profile.rate)
    std_hours = (
        profile.standard_work_hours if profile.standard_work_hours > ZERO else Decimal("8.00")
    )
    hourly_equiv = daily_rate / std_hours

    if record.status == AttendanceStatusChoices.HALF_DAY:
        qty = round_qty(profile.half_day_ratio)
        if (
            profile.half_day_policy == HalfDayPolicyChoices.FIXED_AMOUNT
            and profile.half_day_fixed_amount is not None
        ):
            amount = round_money(profile.half_day_fixed_amount)
            applied_rate = amount
            qty = Decimal("1.00")
        else:
            applied_rate = daily_rate
            amount = round_money(daily_rate * profile.half_day_ratio)
        desc = f"Half-day wage on {record.attendance_date}"
    else:
        qty = Decimal("1.00")
        applied_rate = daily_rate
        amount = daily_rate
        desc = f"Daily wage ({record.status}) on {record.attendance_date}"

    base = (
        EarningComponent(
            wage_type="DAILY_WAGE",
            quantity=qty,
            rate=applied_rate,
            gross_amount=amount,
            adjustments=ZERO,
            final_amount=amount,
            description=desc,
            meta={
                "status": record.status,
                "half_day_policy": profile.half_day_policy,
                "half_day_ratio": str(profile.half_day_ratio),
                "worked_minutes": record.worked_minutes,
                "break_minutes": record.break_minutes,
            },
        )
        if amount > ZERO
        else None
    )

    overtime = _compute_overtime_component(
        profile=profile,
        record=record,
        base_hourly_equiv=hourly_equiv,
    )
    return EarningBreakdown(base=base, overtime=overtime)


def calculate_hourly_earning(
    profile: CompensationProfile,
    record: AttendanceRecord,
) -> EarningBreakdown:
    if not is_payable_status(profile, record.status):
        return EarningBreakdown(base=None, overtime=None)

    hourly_rate = round_money(profile.rate)
    if profile.deduct_breaks:
        eligible_minutes = record.worked_minutes
    else:
        eligible_minutes = min(1440, record.worked_minutes + record.break_minutes)

    if (
        eligible_minutes == 0
        and record.status
        in {
            AttendanceStatusChoices.LEAVE,
            AttendanceStatusChoices.HOLIDAY,
            AttendanceStatusChoices.WEEKLY_OFF,
        }
    ):
        eligible_minutes = int(profile.standard_work_hours * 60)

    has_overtime = (
        profile.overtime_policy != OvertimePolicyChoices.DISABLED
        and record.overtime_minutes > 0
        and record.status in {AttendanceStatusChoices.PRESENT, AttendanceStatusChoices.HALF_DAY}
    )
    regular_minutes = (
        max(0, eligible_minutes - record.overtime_minutes) if has_overtime else eligible_minutes
    )

    regular_hours_raw = Decimal(regular_minutes) / SIXTY
    regular_hours = round_qty(regular_hours_raw)
    base_amount = round_money(regular_hours_raw * hourly_rate)

    base = (
        EarningComponent(
            wage_type="HOURLY_WAGE",
            quantity=regular_hours,
            rate=hourly_rate,
            gross_amount=base_amount,
            adjustments=ZERO,
            final_amount=base_amount,
            description=f"Hourly wage ({regular_minutes} mins) on {record.attendance_date}",
            meta={
                "status": record.status,
                "regular_minutes": regular_minutes,
                "worked_minutes": record.worked_minutes,
                "break_minutes": record.break_minutes,
                "deduct_breaks": profile.deduct_breaks,
            },
        )
        if base_amount > ZERO
        else None
    )

    overtime = _compute_overtime_component(
        profile=profile,
        record=record,
        base_hourly_equiv=hourly_rate,
    )
    return EarningBreakdown(base=base, overtime=overtime)


def resolve_monthly_working_days(profile: CompensationProfile, period_date: date) -> int:
    if profile.working_day_policy == WorkingDayPolicyChoices.CALENDAR_DAYS:
        return monthrange(period_date.year, period_date.month)[1]
    if profile.working_day_policy == WorkingDayPolicyChoices.FIXED_WORKING_DAYS:
        return max(1, int(profile.monthly_working_days or 26))
    return 30


def _calculate_salaried_period(
    *,
    profile: CompensationProfile,
    working_days: int,
    records: Sequence[AttendanceRecord],
) -> tuple[Decimal, Decimal, dict[str, Any]]:
    base_salary = round_money(profile.rate)
    per_day_raw = base_salary / Decimal(working_days)
    per_day_rate = round_money(per_day_raw)
    std_hours = (
        profile.standard_work_hours if profile.standard_work_hours > ZERO else Decimal("8.00")
    )
    hourly_equiv = per_day_raw / std_hours

    absent_days = 0
    unpaid_leave_days = 0
    unpaid_holiday_days = 0
    unpaid_weekly_off_days = 0
    half_days = 0
    overtime_total = ZERO

    for rec in records:
        if rec.status == AttendanceStatusChoices.ABSENT:
            absent_days += 1
        elif rec.status == AttendanceStatusChoices.LEAVE and not profile.pay_on_leave:
            unpaid_leave_days += 1
        elif rec.status == AttendanceStatusChoices.HOLIDAY and not profile.pay_on_holiday:
            unpaid_holiday_days += 1
        elif rec.status == AttendanceStatusChoices.WEEKLY_OFF and not profile.pay_on_weekly_off:
            unpaid_weekly_off_days += 1
        elif rec.status == AttendanceStatusChoices.HALF_DAY:
            half_days += 1

        ot = _compute_overtime_component(
            profile=profile,
            record=rec,
            base_hourly_equiv=hourly_equiv,
        )
        if ot is not None:
            overtime_total = round_money(overtime_total + ot.final_amount)

    unpaid_full_days = (
        absent_days + unpaid_leave_days + unpaid_holiday_days + unpaid_weekly_off_days
    )
    half_day_deduction_units = Decimal(half_days) * (Decimal("1.000") - profile.half_day_ratio)
    total_deduction_units = Decimal(unpaid_full_days) + half_day_deduction_units

    absence_deduction = (
        min(base_salary, round_money(per_day_raw * total_deduction_units))
        if profile.deduct_unpaid_absence and total_deduction_units > Decimal("0")
        else ZERO
    )
    earned_base = max(ZERO, round_money(base_salary - absence_deduction))
    meta = {
        "working_days": working_days,
        "base_salary": str(base_salary),
        "per_day_rate": str(per_day_rate),
        "absent_days": absent_days,
        "unpaid_leave_days": unpaid_leave_days,
        "unpaid_holiday_days": unpaid_holiday_days,
        "unpaid_weekly_off_days": unpaid_weekly_off_days,
        "half_days": half_days,
        "absence_deduction": str(absence_deduction),
        "overtime_total": str(overtime_total),
    }
    return earned_base, overtime_total, meta


def _summarize_attendance_counts(records: Sequence[AttendanceRecord]) -> dict[str, Any]:
    counts = {
        "present_days": 0,
        "half_days": 0,
        "absent_days": 0,
        "leave_days": 0,
        "holiday_days": 0,
        "weekly_off_days": 0,
        "total_worked_minutes": 0,
        "total_overtime_minutes": 0,
    }
    for rec in records:
        if rec.status == AttendanceStatusChoices.PRESENT:
            counts["present_days"] += 1
        elif rec.status == AttendanceStatusChoices.HALF_DAY:
            counts["half_days"] += 1
        elif rec.status == AttendanceStatusChoices.ABSENT:
            counts["absent_days"] += 1
        elif rec.status == AttendanceStatusChoices.LEAVE:
            counts["leave_days"] += 1
        elif rec.status == AttendanceStatusChoices.HOLIDAY:
            counts["holiday_days"] += 1
        elif rec.status == AttendanceStatusChoices.WEEKLY_OFF:
            counts["weekly_off_days"] += 1
        counts["total_worked_minutes"] += int(rec.worked_minutes or 0)
        counts["total_overtime_minutes"] += int(rec.overtime_minutes or 0)
    return counts


def calculate_period_earnings(
    *,
    profile: CompensationProfile,
    period_start: date,
    period_end: date,
    records: Sequence[AttendanceRecord],
) -> PeriodSalaryBreakdown:
    """Compute attendance-based earnings across DAILY, WEEKLY, HOURLY, and MONTHLY structures."""
    summary = _summarize_attendance_counts(records)
    summary["compensation_type"] = profile.compensation_type
    summary["configured_rate"] = str(round_money(profile.rate))

    if profile.compensation_type == CompensationTypeChoices.MONTHLY:
        working_days = resolve_monthly_working_days(profile, period_start)
        earned_base, ot_total, meta = _calculate_salaried_period(
            profile=profile,
            working_days=working_days,
            records=records,
        )
        summary.update(meta)
        return PeriodSalaryBreakdown(
            compensation_type=profile.compensation_type,
            earned_wages=earned_base,
            overtime_total=ot_total,
            total_earnings=round_money(earned_base + ot_total),
            attendance_summary=summary,
        )

    if profile.compensation_type == CompensationTypeChoices.WEEKLY:
        period_span_days = max(1, (period_end - period_start).days + 1)
        if profile.working_day_policy == WorkingDayPolicyChoices.FIXED_WORKING_DAYS:
            weekly_days = min(7, max(1, int(profile.monthly_working_days or 6)))
        else:
            weekly_days = min(7, period_span_days)
        earned_base, ot_total, meta = _calculate_salaried_period(
            profile=profile,
            working_days=weekly_days,
            records=records,
        )
        summary.update(meta)
        return PeriodSalaryBreakdown(
            compensation_type=profile.compensation_type,
            earned_wages=earned_base,
            overtime_total=ot_total,
            total_earnings=round_money(earned_base + ot_total),
            attendance_summary=summary,
        )

    base_total = ZERO
    overtime_total = ZERO
    for rec in records:
        if profile.compensation_type == CompensationTypeChoices.HOURLY:
            breakdown = calculate_hourly_earning(profile, rec)
        else:
            breakdown = calculate_daily_earning(profile, rec)
        if breakdown.base is not None:
            base_total = round_money(base_total + breakdown.base.final_amount)
        if breakdown.overtime is not None:
            overtime_total = round_money(overtime_total + breakdown.overtime.final_amount)

    summary["overtime_total"] = str(overtime_total)
    return PeriodSalaryBreakdown(
        compensation_type=profile.compensation_type,
        earned_wages=base_total,
        overtime_total=overtime_total,
        total_earnings=round_money(base_total + overtime_total),
        attendance_summary=summary,
    )
