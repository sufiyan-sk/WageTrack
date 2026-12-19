from __future__ import annotations

from calendar import monthrange
from collections import defaultdict
from datetime import date, timedelta
from decimal import Decimal
from typing import Any
from uuid import UUID

from django.db import IntegrityError, transaction
from django.db.models import Exists, OuterRef, Q, QuerySet
from rest_framework import status as drf_status
from rest_framework.exceptions import APIException, NotFound, ValidationError

from apps.accounts.models import User
from apps.attendance.models import AttendanceRecord, AttendanceStatusChoices
from apps.audit.services import record_audit_event
from apps.companies.models import AttendancePolicy, Branch, Company
from apps.employees.models import EmployeeProfile
from apps.employees.services import get_company_employee
from apps.wages.calculation import (
    ZERO,
    EarningComponent,
    calculate_attendance_earning,
    calculate_monthly_period_earning,
    round_money,
)
from apps.wages.models import (
    CompensationProfile,
    CompensationTypeChoices,
    LedgerDirectionChoices,
    WageLedgerEntry,
    WageLedgerStatusChoices,
    WageTypeChoices,
)

BASE_ATTENDANCE_WAGE_TYPES = (
    WageTypeChoices.DAILY_WAGE,
    WageTypeChoices.HOURLY_WAGE,
    WageTypeChoices.OVERTIME,
)


class DuplicateWageGenerationError(APIException):
    status_code = drf_status.HTTP_409_CONFLICT
    default_detail = "Wages have already been generated for this target record or period."
    default_code = "DUPLICATE_WAGE_GENERATION"


class ConflictCompensationError(APIException):
    status_code = drf_status.HTTP_409_CONFLICT
    default_detail = (
        "This compensation profile cannot be modified in place. "
        "Create a new effective-dated profile instead."
    )
    default_code = "COMPENSATION_PROFILE_IMMUTABLE"


def _local_today(company: Company) -> date:
    from apps.attendance.services import local_today_for_company

    return local_today_for_company(company)


def _with_wage_entry_flag(qs: QuerySet[CompensationProfile]) -> QuerySet[CompensationProfile]:
    return qs.annotate(
        _has_wage_entries=Exists(
            WageLedgerEntry.objects.filter(compensation_profile_id=OuterRef("pk"))
        )
    )


def resolve_compensation_profile(
    *,
    company: Company,
    employee_id: UUID,
    target_date: date,
) -> CompensationProfile | None:
    return (
        _with_wage_entry_flag(
            CompensationProfile.objects.filter(
                company=company,
                employee_id=employee_id,
                is_active=True,
                effective_start_date__lte=target_date,
            ).filter(Q(effective_end_date__isnull=True) | Q(effective_end_date__gte=target_date))
        )
        .order_by("-effective_start_date", "-created_at")
        .first()
    )


def list_compensation_profiles(
    *,
    company: Company,
    employee_id: UUID | None = None,
    compensation_type: str = "",
    active_only: bool = False,
) -> QuerySet[CompensationProfile]:
    qs = _with_wage_entry_flag(
        CompensationProfile.objects.select_related(
            "employee",
            "employee__primary_branch",
            "created_by",
        ).filter(company=company, is_active=True)
    )

    if employee_id is not None:
        qs = qs.filter(employee_id=employee_id)
    if compensation_type.strip():
        qs = qs.filter(compensation_type=compensation_type.strip().upper())
    if active_only:
        today = _local_today(company)
        qs = qs.filter(effective_start_date__lte=today).filter(
            Q(effective_end_date__isnull=True) | Q(effective_end_date__gte=today)
        )
    return qs.order_by("employee__full_name", "-effective_start_date", "-created_at")


def get_employee_compensation_overview(
    *,
    company: Company,
    employee_id: UUID,
) -> dict[str, Any]:
    employee = get_company_employee(company=company, employee_id=employee_id)
    today = _local_today(company)
    profiles = list(
        _with_wage_entry_flag(
            CompensationProfile.objects.select_related(
                "employee",
                "employee__primary_branch",
                "created_by",
            ).filter(company=company, employee=employee, is_active=True)
        )
    )
    current = resolve_compensation_profile(
        company=company,
        employee_id=employee.id,
        target_date=today,
    )
    return {
        "employee": employee,
        "current_profile": current,
        "profiles": profiles,
    }


def get_compensation_profile(*, company: Company, profile_id: UUID) -> CompensationProfile:
    profile = (
        _with_wage_entry_flag(
            CompensationProfile.objects.select_related(
                "employee",
                "employee__primary_branch",
                "created_by",
            ).filter(company=company, id=profile_id, is_active=True)
        )
        .first()
    )
    if profile is None:
        raise NotFound("Compensation profile not found in this company.")
    return profile


def _resolve_attendance_policy(
    *, company: Company, policy_id: UUID | None
) -> AttendancePolicy | None:
    if policy_id is not None:
        policy_obj = AttendancePolicy.objects.filter(company=company, id=policy_id).first()
        if policy_obj is None:
            raise ValidationError(
                {
                    "applicable_attendance_policy_id": [
                        "Selected attendance policy does not belong to this company."
                    ]
                }
            )
        return policy_obj
    return AttendancePolicy.objects.filter(company=company).first()


def _validate_merged_compensation_rules(
    *,
    overtime_policy: str,
    overtime_hourly_rate: Decimal | None,
    half_day_policy: str,
    half_day_fixed_amount: Decimal | None,
) -> None:
    if overtime_policy == "FIXED_HOURLY" and overtime_hourly_rate is None:
        raise ValidationError(
            {
                "overtime_hourly_rate": [
                    "Overtime hourly rate is required when overtime policy is FIXED_HOURLY."
                ]
            }
        )
    if half_day_policy == "FIXED_AMOUNT" and half_day_fixed_amount is None:
        raise ValidationError(
            {
                "half_day_fixed_amount": [
                    "Fixed half-day amount is required when half-day policy is FIXED_AMOUNT."
                ]
            }
        )


@transaction.atomic
def create_compensation_profile(
    *,
    company: Company,
    actor: User,
    actor_role: str,
    data: dict[str, Any],
    request: Any | None = None,
) -> CompensationProfile:
    employee = (
        EmployeeProfile.objects.select_for_update()
        .select_related("primary_branch")
        .filter(company=company, id=data["employee_id"])
        .first()
    )
    if employee is None:
        raise NotFound("Employee not found in this company.")

    start_date: date = data["effective_start_date"]
    end_date: date | None = data.get("effective_end_date")

    policy_obj = _resolve_attendance_policy(
        company=company,
        policy_id=data.get("applicable_attendance_policy_id"),
    )

    existing_profiles = list(
        CompensationProfile.objects.select_for_update()
        .filter(company=company, employee=employee, is_active=True)
        .order_by("-effective_start_date", "-created_at")
    )

    # Historical profiles are never overwritten. Only an open-ended profile starting strictly
    # before the new effective_start_date can be automatically closed at (new_start - 1 day).
    for existing in existing_profiles:
        if existing.effective_end_date is None and existing.effective_start_date < start_date:
            if end_date is not None and end_date >= existing.effective_start_date:
                # Closing the prior open-ended profile is valid only if new profile covers forward
                pass
            existing.effective_end_date = start_date - timedelta(days=1)
            existing.save(update_fields=["effective_end_date", "updated_at"])
            continue

        existing_end = existing.effective_end_date or date.max
        new_end = end_date or date.max
        if existing.effective_start_date <= new_end and start_date <= existing_end:
            raise ValidationError(
                {
                    "effective_start_date": [
                        f"Overlaps existing compensation profile effective from "
                        f"{existing.effective_start_date}"
                        + (
                            f" to {existing.effective_end_date}"
                            if existing.effective_end_date
                            else " onwards"
                        )
                        + ". Choose a later effective start date to preserve history."
                    ]
                }
            )

    payment_frequency = data.get("payment_frequency") or employee.payment_schedule
    profile = CompensationProfile.objects.create(
        company=company,
        employee=employee,
        compensation_type=data["compensation_type"],
        rate=data["rate"],
        effective_start_date=start_date,
        effective_end_date=end_date,
        payment_frequency=payment_frequency,
        standard_work_hours=data.get("standard_work_hours", Decimal("8.00")),
        overtime_policy=data.get("overtime_policy", "MULTIPLIER"),
        overtime_multiplier=data.get("overtime_multiplier", Decimal("1.50")),
        overtime_hourly_rate=data.get("overtime_hourly_rate"),
        half_day_policy=data.get("half_day_policy", "RATIO"),
        half_day_ratio=data.get("half_day_ratio", Decimal("0.500")),
        half_day_fixed_amount=data.get("half_day_fixed_amount"),
        pay_on_holiday=bool(data.get("pay_on_holiday", True)),
        pay_on_weekly_off=bool(data.get("pay_on_weekly_off", True)),
        pay_on_leave=bool(data.get("pay_on_leave", False)),
        deduct_breaks=bool(data.get("deduct_breaks", True)),
        working_day_policy=data.get("working_day_policy", "FIXED_30_DAYS"),
        monthly_working_days=int(data.get("monthly_working_days", 30)),
        deduct_unpaid_absence=bool(data.get("deduct_unpaid_absence", True)),
        applicable_attendance_policy=policy_obj,
        notes=str(data.get("notes", "")).strip(),
        created_by=actor,
    )

    if end_date is None and employee.payment_schedule != payment_frequency:
        employee.payment_schedule = payment_frequency
        employee.save(update_fields=["payment_schedule", "updated_at"])

    record_audit_event(
        action="COMPENSATION_PROFILE_CREATED",
        entity_type="CompensationProfile",
        entity_id=profile.id,
        company=company,
        actor=actor,
        actor_role=actor_role,
        after_state={
            "employee_id": str(employee.id),
            "compensation_type": profile.compensation_type,
            "rate": str(profile.rate),
            "effective_start_date": str(profile.effective_start_date),
            "effective_end_date": str(profile.effective_end_date)
            if profile.effective_end_date
            else None,
        },
        request=request,
    )
    return get_compensation_profile(company=company, profile_id=profile.id)


@transaction.atomic
def update_compensation_profile(
    *,
    company: Company,
    profile_id: UUID,
    actor: User,
    actor_role: str,
    data: dict[str, Any],
    request: Any | None = None,
) -> CompensationProfile:
    """Safely update an active profile in place only if no wage entries depend on it."""
    profile = (
        CompensationProfile.objects.select_for_update(of=("self",))
        .select_related("employee", "employee__primary_branch", "created_by")
        .filter(company=company, id=profile_id, is_active=True)
        .first()
    )
    if profile is None:
        raise NotFound("Compensation profile not found in this company.")

    employee = (
        EmployeeProfile.objects.select_for_update()
        .filter(company=company, id=profile.employee_id)
        .first()
    )
    assert employee is not None

    if profile.effective_end_date is not None:
        raise ConflictCompensationError(
            "Closed historical compensation profiles cannot be edited. "
            "Create a new effective-dated profile instead."
        )

    if WageLedgerEntry.objects.filter(compensation_profile=profile).exists():
        raise ConflictCompensationError(
            "Cannot edit this compensation profile in place because wage entries have already "
            "been generated from it. Create a new effective-dated profile instead."
        )

    new_start_date: date = data.get("effective_start_date", profile.effective_start_date)
    if new_start_date != profile.effective_start_date:
        overlapping = (
            CompensationProfile.objects.select_for_update()
            .filter(company=company, employee=employee, is_active=True)
            .exclude(id=profile.id)
            .filter(
                Q(effective_end_date__isnull=True) | Q(effective_end_date__gte=new_start_date)
            )
            .order_by("-effective_start_date")
            .first()
        )
        if overlapping is not None:
            raise ValidationError(
                {
                    "effective_start_date": [
                        f"Overlaps existing compensation profile effective from "
                        f"{overlapping.effective_start_date}"
                        + (
                            f" to {overlapping.effective_end_date}"
                            if overlapping.effective_end_date
                            else " onwards"
                        )
                        + "."
                    ]
                }
            )

    merged_ot_policy = data.get("overtime_policy", profile.overtime_policy)
    merged_ot_rate = data.get("overtime_hourly_rate", profile.overtime_hourly_rate)
    merged_hd_policy = data.get("half_day_policy", profile.half_day_policy)
    merged_hd_amount = data.get("half_day_fixed_amount", profile.half_day_fixed_amount)
    _validate_merged_compensation_rules(
        overtime_policy=merged_ot_policy,
        overtime_hourly_rate=merged_ot_rate,
        half_day_policy=merged_hd_policy,
        half_day_fixed_amount=merged_hd_amount,
    )

    before_state = {
        "compensation_type": profile.compensation_type,
        "rate": str(profile.rate),
        "effective_start_date": str(profile.effective_start_date),
        "payment_frequency": profile.payment_frequency,
        "overtime_policy": profile.overtime_policy,
        "half_day_policy": profile.half_day_policy,
    }

    updatable_fields = [
        "compensation_type",
        "rate",
        "effective_start_date",
        "payment_frequency",
        "standard_work_hours",
        "overtime_policy",
        "overtime_multiplier",
        "overtime_hourly_rate",
        "half_day_policy",
        "half_day_ratio",
        "half_day_fixed_amount",
        "pay_on_holiday",
        "pay_on_weekly_off",
        "pay_on_leave",
        "deduct_breaks",
        "working_day_policy",
        "monthly_working_days",
        "deduct_unpaid_absence",
    ]
    changed_fields: list[str] = []
    for field_name in updatable_fields:
        if field_name in data:
            setattr(profile, field_name, data[field_name])
            changed_fields.append(field_name)

    if "notes" in data:
        profile.notes = str(data["notes"]).strip()
        changed_fields.append("notes")

    if "applicable_attendance_policy_id" in data:
        policy_id = data["applicable_attendance_policy_id"]
        profile.applicable_attendance_policy = (
            _resolve_attendance_policy(company=company, policy_id=policy_id)
            if policy_id is not None
            else None
        )
        changed_fields.append("applicable_attendance_policy")

    if changed_fields:
        profile.save(update_fields=[*changed_fields, "updated_at"])

    if employee.payment_schedule != profile.payment_frequency:
        employee.payment_schedule = profile.payment_frequency
        employee.save(update_fields=["payment_schedule", "updated_at"])

    record_audit_event(
        action="COMPENSATION_PROFILE_UPDATED",
        entity_type="CompensationProfile",
        entity_id=profile.id,
        company=company,
        actor=actor,
        actor_role=actor_role,
        before_state=before_state,
        after_state={
            "compensation_type": profile.compensation_type,
            "rate": str(profile.rate),
            "effective_start_date": str(profile.effective_start_date),
            "payment_frequency": profile.payment_frequency,
            "overtime_policy": profile.overtime_policy,
            "half_day_policy": profile.half_day_policy,
        },
        request=request,
    )
    return get_compensation_profile(company=company, profile_id=profile.id)


def _create_component_entry(
    *,
    company: Company,
    employee: EmployeeProfile,
    branch: Branch | None,
    attendance_record: AttendanceRecord | None,
    profile: CompensationProfile,
    earning_date: date,
    component: EarningComponent,
    actor: User,
    period_start: date | None = None,
    period_end: date | None = None,
) -> WageLedgerEntry:
    return WageLedgerEntry.objects.create(
        company=company,
        employee=employee,
        branch=branch,
        attendance_record=attendance_record,
        compensation_profile=profile,
        earning_date=earning_date,
        period_start=period_start,
        period_end=period_end,
        wage_type=component.wage_type,
        direction=LedgerDirectionChoices.CREDIT,
        quantity=component.quantity,
        rate=component.rate,
        gross_amount=component.gross_amount,
        adjustments=component.adjustments,
        final_amount=component.final_amount,
        paid_amount=ZERO,
        status=WageLedgerStatusChoices.GENERATED,
        description=component.description,
        calculation_meta=component.meta,
        created_by=actor,
    )


def _attendance_entries_net(attendance_record: AttendanceRecord) -> Decimal:
    entries = WageLedgerEntry.objects.filter(
        attendance_record=attendance_record,
    ).exclude(status=WageLedgerStatusChoices.VOIDED)
    total = ZERO
    for entry in entries:
        if entry.direction == LedgerDirectionChoices.CREDIT:
            total += entry.final_amount
        else:
            total -= entry.final_amount
    return round_money(total)


def _period_entries_net(monthly_entry: WageLedgerEntry) -> Decimal:
    total = (
        monthly_entry.final_amount
        if monthly_entry.direction == LedgerDirectionChoices.CREDIT
        else -monthly_entry.final_amount
    )
    adjustments = WageLedgerEntry.objects.filter(
        reference_entry=monthly_entry,
    ).exclude(status=WageLedgerStatusChoices.VOIDED)
    for adj in adjustments:
        if adj.direction == LedgerDirectionChoices.CREDIT:
            total += adj.final_amount
        else:
            total -= adj.final_amount
    return round_money(total)


@transaction.atomic
def generate_wages(
    *,
    company: Company,
    actor: User,
    actor_role: str,
    data: dict[str, Any],
    request: Any | None = None,
) -> dict[str, Any]:
    strict = bool(data.get("strict", False))
    attendance_record_id: UUID | None = data.get("attendance_record_id")
    employee_id: UUID | None = data.get("employee_id")
    branch_id: UUID | None = data.get("branch_id")
    month_str: str | None = data.get("month")
    include_monthly = bool(data.get("include_monthly", False))

    date_from: date | None = data.get("date_from")
    date_to: date | None = data.get("date_to")
    single_date: date | None = data.get("attendance_date")

    if month_str:
        yr, mn = map(int, month_str.split("-"))
        date_from = date(yr, mn, 1)
        date_to = date(yr, mn, monthrange(yr, mn)[1])
        include_monthly = True
    elif single_date is not None and date_from is None:
        date_from = single_date
        date_to = single_date

    if attendance_record_id is None and date_from is None:
        today = _local_today(company)
        date_from = today
        date_to = today

    records_qs = (
        AttendanceRecord.objects.select_related("employee", "employee__primary_branch", "branch")
        .filter(company=company)
        .exclude(status=AttendanceStatusChoices.NOT_MARKED)
    )
    if attendance_record_id is not None:
        records_qs = records_qs.filter(id=attendance_record_id)
    if employee_id is not None:
        employee_obj = get_company_employee(company=company, employee_id=employee_id)
        records_qs = records_qs.filter(employee=employee_obj)
    if branch_id is not None:
        records_qs = records_qs.filter(branch_id=branch_id)
    if date_from is not None and date_to is not None and attendance_record_id is None:
        records_qs = records_qs.filter(attendance_date__gte=date_from, attendance_date__lte=date_to)

    attendance_records = list(records_qs.order_by("attendance_date", "employee__full_name"))
    if attendance_record_id is not None and not attendance_records:
        raise NotFound("Eligible attendance record not found in this company.")

    # Lock employees involved so concurrent wage generation cannot race.
    emp_ids: set[UUID] = {rec.employee_id for rec in attendance_records}
    if employee_id is not None:
        emp_ids.add(employee_id)
    if include_monthly and employee_id is None:
        monthly_emp_qs = CompensationProfile.objects.filter(
            company=company,
            is_active=True,
            compensation_type=CompensationTypeChoices.MONTHLY,
        )
        if branch_id is not None:
            monthly_emp_qs = monthly_emp_qs.filter(employee__primary_branch_id=branch_id)
        emp_ids.update(monthly_emp_qs.values_list("employee_id", flat=True))

    locked_employees = {
        emp.id: emp
        for emp in EmployeeProfile.objects.select_for_update()
        .select_related("primary_branch")
        .filter(company=company, id__in=emp_ids)
    }

    created_entries: list[WageLedgerEntry] = []
    skipped_duplicate_count = 0
    skipped_zero_count = 0
    missing_compensation_employee_ids: set[str] = set()
    monthly_records_by_emp: dict[UUID, list[AttendanceRecord]] = defaultdict(list)

    for rec in attendance_records:
        emp = locked_employees[rec.employee_id]
        profile = resolve_compensation_profile(
            company=company,
            employee_id=emp.id,
            target_date=rec.attendance_date,
        )
        if profile is None:
            missing_compensation_employee_ids.add(str(emp.id))
            continue

        if (
            profile.compensation_type == CompensationTypeChoices.MONTHLY
            and attendance_record_id is None
        ):
            monthly_records_by_emp[emp.id].append(rec)
            continue

        existing_base = WageLedgerEntry.objects.filter(
            attendance_record=rec,
            wage_type__in=BASE_ATTENDANCE_WAGE_TYPES,
        ).exists()
        if existing_base:
            if strict or attendance_record_id is not None:
                raise DuplicateWageGenerationError(
                    f"Wages have already been generated for {emp.full_name} "
                    f"on {rec.attendance_date}."
                )
            skipped_duplicate_count += 1
            continue

        breakdown = calculate_attendance_earning(profile, rec)
        if breakdown.base is None and breakdown.overtime is None:
            skipped_zero_count += 1
            continue

        if breakdown.base is not None:
            created_entries.append(
                _create_component_entry(
                    company=company,
                    employee=emp,
                    branch=rec.branch,
                    attendance_record=rec,
                    profile=profile,
                    earning_date=rec.attendance_date,
                    component=breakdown.base,
                    actor=actor,
                )
            )
        if breakdown.overtime is not None:
            created_entries.append(
                _create_component_entry(
                    company=company,
                    employee=emp,
                    branch=rec.branch,
                    attendance_record=rec,
                    profile=profile,
                    earning_date=rec.attendance_date,
                    component=breakdown.overtime,
                    actor=actor,
                )
            )

    # Monthly salary period generation
    if include_monthly and date_from is not None and date_to is not None:
        candidate_monthly_emp_ids = set(monthly_records_by_emp.keys())
        for emp_uuid, emp in locked_employees.items():
            prof = resolve_compensation_profile(
                company=company,
                employee_id=emp.id,
                target_date=date_to,
            )
            if prof and prof.compensation_type == CompensationTypeChoices.MONTHLY:
                candidate_monthly_emp_ids.add(emp_uuid)

        for emp_uuid in sorted(candidate_monthly_emp_ids, key=str):
            emp = locked_employees[emp_uuid]
            profile = resolve_compensation_profile(
                company=company,
                employee_id=emp.id,
                target_date=date_to,
            ) or resolve_compensation_profile(
                company=company,
                employee_id=emp.id,
                target_date=date_from,
            )
            if profile is None or profile.compensation_type != CompensationTypeChoices.MONTHLY:
                continue

            existing_period = WageLedgerEntry.objects.filter(
                company=company,
                employee=emp,
                wage_type=WageTypeChoices.MONTHLY_SALARY,
                period_start=date_from,
                period_end=date_to,
            ).exists()
            if existing_period:
                if strict:
                    raise DuplicateWageGenerationError(
                        f"Monthly salary already generated for {emp.full_name} "
                        f"({date_from} to {date_to})."
                    )
                skipped_duplicate_count += 1
                continue

            emp_records = list(
                AttendanceRecord.objects.select_related("branch")
                .filter(
                    company=company,
                    employee=emp,
                    attendance_date__gte=date_from,
                    attendance_date__lte=date_to,
                )
                .exclude(status=AttendanceStatusChoices.NOT_MARKED)
                .order_by("attendance_date")
            )
            monthly_breakdown = calculate_monthly_period_earning(
                profile,
                date_from,
                date_to,
                emp_records,
            )
            desc_parts = [f"Monthly salary ({date_from} to {date_to})"]
            if monthly_breakdown.absence_deduction > ZERO:
                desc_parts.append(
                    f"unpaid absence deduction {monthly_breakdown.absence_deduction}"
                )

            try:
                monthly_entry = WageLedgerEntry.objects.create(
                    company=company,
                    employee=emp,
                    branch=emp.primary_branch,
                    compensation_profile=profile,
                    earning_date=date_to,
                    period_start=date_from,
                    period_end=date_to,
                    wage_type=WageTypeChoices.MONTHLY_SALARY,
                    direction=LedgerDirectionChoices.CREDIT,
                    quantity=Decimal("1.00"),
                    rate=round_money(profile.rate),
                    gross_amount=monthly_breakdown.gross_amount,
                    adjustments=-monthly_breakdown.absence_deduction,
                    final_amount=monthly_breakdown.final_amount,
                    paid_amount=ZERO,
                    status=WageLedgerStatusChoices.GENERATED,
                    description=" · ".join(desc_parts),
                    calculation_meta={
                        "working_days": monthly_breakdown.working_days,
                        "per_day_rate": str(monthly_breakdown.per_day_rate),
                        "absent_days": monthly_breakdown.absent_days,
                        "unpaid_leave_days": monthly_breakdown.unpaid_leave_days,
                        "unpaid_holiday_days": monthly_breakdown.unpaid_holiday_days,
                        "unpaid_weekly_off_days": monthly_breakdown.unpaid_weekly_off_days,
                        "half_days": monthly_breakdown.half_days,
                        "absence_deduction": str(monthly_breakdown.absence_deduction),
                    },
                    created_by=actor,
                )
            except IntegrityError as exc:
                raise DuplicateWageGenerationError(
                    f"Monthly salary already generated for {emp.full_name} "
                    f"({date_from} to {date_to})."
                ) from exc

            created_entries.append(monthly_entry)

            for ot_rec, ot_component in monthly_breakdown.overtime_entries:
                if WageLedgerEntry.objects.filter(
                    attendance_record=ot_rec,
                    wage_type=WageTypeChoices.OVERTIME,
                ).exists():
                    continue
                created_entries.append(
                    _create_component_entry(
                        company=company,
                        employee=emp,
                        branch=ot_rec.branch,
                        attendance_record=ot_rec,
                        profile=profile,
                        earning_date=ot_rec.attendance_date,
                        component=ot_component,
                        actor=actor,
                    )
                )

    hydrated_entries = list(
        WageLedgerEntry.objects.select_related(
            "employee",
            "branch",
            "attendance_record",
            "compensation_profile",
            "created_by",
        ).filter(id__in=[e.id for e in created_entries])
    )

    if created_entries:
        record_audit_event(
            action="WAGES_GENERATED",
            entity_type="WageLedgerEntry",
            company=company,
            actor=actor,
            actor_role=actor_role,
            after_state={
                "generated_count": len(hydrated_entries),
                "skipped_duplicate_count": skipped_duplicate_count,
                "date_from": str(date_from) if date_from else None,
                "date_to": str(date_to) if date_to else None,
            },
            request=request,
        )

    return {
        "generated_count": len(hydrated_entries),
        "skipped_duplicate_count": skipped_duplicate_count,
        "skipped_zero_count": skipped_zero_count,
        "missing_compensation_employee_ids": sorted(missing_compensation_employee_ids),
        "entries": hydrated_entries,
    }


@transaction.atomic
def recalculate_wages_for_attendance_correction(
    *,
    company: Company,
    attendance_record: AttendanceRecord,
    actor: User,
    actor_role: str,
    reason: str = "",
    request: Any | None = None,
) -> list[WageLedgerEntry]:
    """Post immutable ATTENDANCE_ADJUSTMENT entry when attendance changes after wage generation."""
    EmployeeProfile.objects.select_for_update().filter(
        company=company,
        id=attendance_record.employee_id,
    ).first()

    existing_base_entries = list(
        WageLedgerEntry.objects.filter(
            company=company,
            attendance_record=attendance_record,
            wage_type__in=BASE_ATTENDANCE_WAGE_TYPES,
        )
        .exclude(status=WageLedgerStatusChoices.VOIDED)
        .order_by("created_at")
    )

    created_adjustments: list[WageLedgerEntry] = []

    if existing_base_entries:
        primary_entry = existing_base_entries[0]
        profile = primary_entry.compensation_profile or resolve_compensation_profile(
            company=company,
            employee_id=attendance_record.employee_id,
            target_date=attendance_record.attendance_date,
        )
        if profile is not None:
            new_breakdown = calculate_attendance_earning(profile, attendance_record)
            expected_total = new_breakdown.total_amount
            current_total = _attendance_entries_net(attendance_record)
            delta = round_money(expected_total - current_total)

            if delta != ZERO:
                direction = (
                    LedgerDirectionChoices.CREDIT
                    if delta > ZERO
                    else LedgerDirectionChoices.DEBIT
                )
                abs_delta = abs(delta)
                adj = WageLedgerEntry.objects.create(
                    company=company,
                    employee=attendance_record.employee,
                    branch=attendance_record.branch,
                    attendance_record=attendance_record,
                    compensation_profile=profile,
                    reference_entry=primary_entry,
                    earning_date=attendance_record.attendance_date,
                    wage_type=WageTypeChoices.ATTENDANCE_ADJUSTMENT,
                    direction=direction,
                    quantity=Decimal("1.00"),
                    rate=round_money(profile.rate),
                    gross_amount=abs_delta,
                    adjustments=delta,
                    final_amount=abs_delta,
                    paid_amount=ZERO,
                    status=WageLedgerStatusChoices.ADJUSTED,
                    description=(
                        f"Attendance correction adjustment ({attendance_record.status})"
                        + (f": {reason}" if reason else "")
                    ),
                    calculation_meta={
                        "previous_net": str(current_total),
                        "expected_net": str(expected_total),
                        "delta": str(delta),
                        "attendance_status": attendance_record.status,
                    },
                    created_by=actor,
                )
                created_adjustments.append(adj)

    # Also check if any MONTHLY_SALARY entry already covers this attendance_date
    monthly_entries = list(
        WageLedgerEntry.objects.filter(
            company=company,
            employee=attendance_record.employee,
            wage_type=WageTypeChoices.MONTHLY_SALARY,
            period_start__lte=attendance_record.attendance_date,
            period_end__gte=attendance_record.attendance_date,
        ).exclude(status=WageLedgerStatusChoices.VOIDED)
    )
    for monthly_entry in monthly_entries:
        profile = monthly_entry.compensation_profile or resolve_compensation_profile(
            company=company,
            employee_id=attendance_record.employee_id,
            target_date=attendance_record.attendance_date,
        )
        if (
            profile is None
            or monthly_entry.period_start is None
            or monthly_entry.period_end is None
        ):
            continue
        period_records = list(
            AttendanceRecord.objects.filter(
                company=company,
                employee=attendance_record.employee,
                attendance_date__gte=monthly_entry.period_start,
                attendance_date__lte=monthly_entry.period_end,
            ).exclude(status=AttendanceStatusChoices.NOT_MARKED)
        )
        monthly_breakdown = calculate_monthly_period_earning(
            profile,
            monthly_entry.period_start,
            monthly_entry.period_end,
            period_records,
        )
        current_period_net = _period_entries_net(monthly_entry)
        delta = round_money(monthly_breakdown.final_amount - current_period_net)
        if delta != ZERO:
            direction = (
                LedgerDirectionChoices.CREDIT if delta > ZERO else LedgerDirectionChoices.DEBIT
            )
            abs_delta = abs(delta)
            adj = WageLedgerEntry.objects.create(
                company=company,
                employee=attendance_record.employee,
                branch=attendance_record.branch,
                attendance_record=attendance_record,
                compensation_profile=profile,
                reference_entry=monthly_entry,
                earning_date=attendance_record.attendance_date,
                period_start=monthly_entry.period_start,
                period_end=monthly_entry.period_end,
                wage_type=WageTypeChoices.ATTENDANCE_ADJUSTMENT,
                direction=direction,
                quantity=Decimal("1.00"),
                rate=monthly_breakdown.per_day_rate,
                gross_amount=abs_delta,
                adjustments=delta,
                final_amount=abs_delta,
                paid_amount=ZERO,
                status=WageLedgerStatusChoices.ADJUSTED,
                description=(
                    "Monthly period adjustment "
                    f"({monthly_entry.period_start}..{monthly_entry.period_end})"
                    + (f": {reason}" if reason else "")
                ),
                calculation_meta={
                    "previous_period_net": str(current_period_net),
                    "expected_period_net": str(monthly_breakdown.final_amount),
                    "delta": str(delta),
                },
                created_by=actor,
            )
            created_adjustments.append(adj)

    if created_adjustments:
        record_audit_event(
            action="WAGE_ATTENDANCE_ADJUSTMENT_POSTED",
            entity_type="WageLedgerEntry",
            entity_id=created_adjustments[0].id,
            company=company,
            actor=actor,
            actor_role=actor_role,
            reason=reason,
            after_state={
                "attendance_record_id": str(attendance_record.id),
                "adjustment_ids": [str(a.id) for a in created_adjustments],
            },
            request=request,
        )

    return created_adjustments


@transaction.atomic
def create_bonus_or_deduction_entry(
    *,
    company: Company,
    actor: User,
    actor_role: str,
    entry_kind: str,
    data: dict[str, Any],
    request: Any | None = None,
) -> WageLedgerEntry:
    employee = (
        EmployeeProfile.objects.select_for_update()
        .select_related("primary_branch")
        .filter(company=company, id=data["employee_id"])
        .first()
    )
    if employee is None:
        raise NotFound("Employee not found in this company.")

    idemp_key = str(data.get("idempotency_key", "")).strip()
    if idemp_key:
        existing = WageLedgerEntry.objects.filter(
            company=company, idempotency_key=idemp_key
        ).first()
        if existing is not None:
            return existing

    branch = employee.primary_branch
    branch_id = data.get("branch_id")
    if branch_id is not None:
        branch_obj = Branch.objects.filter(company=company, id=branch_id).first()
        if branch_obj is None:
            raise ValidationError({"branch_id": ["Branch does not belong to this company."]})
        branch = branch_obj

    earning_date = data.get("earning_date") or _local_today(company)
    amount = round_money(data["amount"])
    is_bonus = entry_kind == WageTypeChoices.BONUS
    wage_type = WageTypeChoices.BONUS if is_bonus else WageTypeChoices.DEDUCTION
    direction = LedgerDirectionChoices.CREDIT if is_bonus else LedgerDirectionChoices.DEBIT

    profile = resolve_compensation_profile(
        company=company,
        employee_id=employee.id,
        target_date=earning_date,
    )

    entry = WageLedgerEntry.objects.create(
        company=company,
        employee=employee,
        branch=branch,
        compensation_profile=profile,
        earning_date=earning_date,
        wage_type=wage_type,
        direction=direction,
        quantity=Decimal("1.00"),
        rate=amount,
        gross_amount=amount,
        adjustments=ZERO,
        final_amount=amount,
        paid_amount=ZERO,
        status=WageLedgerStatusChoices.APPROVED,
        description=str(data["description"]).strip(),
        idempotency_key=idemp_key,
        created_by=actor,
    )

    record_audit_event(
        action=f"WAGE_{wage_type}_CREATED",
        entity_type="WageLedgerEntry",
        entity_id=entry.id,
        company=company,
        actor=actor,
        actor_role=actor_role,
        after_state={
            "employee_id": str(employee.id),
            "wage_type": wage_type,
            "amount": str(amount),
            "earning_date": str(earning_date),
        },
        request=request,
    )
    return WageLedgerEntry.objects.select_related(
        "employee",
        "branch",
        "attendance_record",
        "compensation_profile",
        "created_by",
    ).get(id=entry.id)


def list_wage_entries(
    *,
    company: Company,
    employee_id: UUID | None = None,
    branch_id: UUID | None = None,
    wage_type: str = "",
    direction: str = "",
    status_filter: str = "",
    date_from: date | None = None,
    date_to: date | None = None,
    search: str = "",
) -> QuerySet[WageLedgerEntry]:
    qs = WageLedgerEntry.objects.select_related(
        "employee",
        "branch",
        "attendance_record",
        "compensation_profile",
        "created_by",
    ).filter(company=company)

    if employee_id is not None:
        qs = qs.filter(employee_id=employee_id)
    if branch_id is not None:
        qs = qs.filter(branch_id=branch_id)
    if wage_type.strip():
        qs = qs.filter(wage_type=wage_type.strip().upper())
    if direction.strip():
        qs = qs.filter(direction=direction.strip().upper())
    if status_filter.strip():
        qs = qs.filter(status=status_filter.strip().upper())
    if date_from is not None:
        qs = qs.filter(earning_date__gte=date_from)
    if date_to is not None:
        qs = qs.filter(earning_date__lte=date_to)
    if search.strip():
        term = search.strip()
        qs = qs.filter(
            Q(employee__full_name__icontains=term)
            | Q(employee__employee_code__icontains=term)
            | Q(description__icontains=term)
        )
    return qs.order_by("-earning_date", "-created_at")


def compute_ledger_totals(entries: QuerySet[WageLedgerEntry]) -> dict[str, Any]:
    credit_total = ZERO
    debit_total = ZERO
    paid_total = ZERO
    bonus_total = ZERO
    deduction_total = ZERO
    overtime_total = ZERO

    for entry in entries.exclude(status=WageLedgerStatusChoices.VOIDED):
        if entry.direction == LedgerDirectionChoices.CREDIT:
            credit_total += entry.final_amount
            paid_total += entry.paid_amount
            if entry.wage_type == WageTypeChoices.BONUS:
                bonus_total += entry.final_amount
            elif entry.wage_type == WageTypeChoices.OVERTIME:
                overtime_total += entry.final_amount
        else:
            debit_total += entry.final_amount
            if entry.wage_type == WageTypeChoices.DEDUCTION:
                deduction_total += entry.final_amount

    net_earned = round_money(credit_total - debit_total)
    paid_rounded = round_money(paid_total)
    outstanding = round_money(net_earned - paid_rounded)

    return {
        "gross_credits": str(round_money(credit_total)),
        "total_debits": str(round_money(debit_total)),
        "bonus_total": str(round_money(bonus_total)),
        "deduction_total": str(round_money(deduction_total)),
        "overtime_total": str(round_money(overtime_total)),
        "net_earned": str(net_earned),
        "paid_total": str(paid_rounded),
        "outstanding_balance": str(outstanding),
    }


def list_outstanding_wages(
    *,
    company: Company,
    branch_id: UUID | None = None,
    search: str = "",
) -> dict[str, Any]:
    today = _local_today(company)
    emp_qs = EmployeeProfile.objects.select_related("primary_branch").filter(company=company)
    if branch_id is not None:
        emp_qs = emp_qs.filter(primary_branch_id=branch_id)
    if search.strip():
        term = search.strip()
        emp_qs = emp_qs.filter(
            Q(full_name__icontains=term) | Q(employee_code__icontains=term)
        )
    employees = list(emp_qs.order_by("full_name"))
    emp_ids = [emp.id for emp in employees]

    entries = (
        WageLedgerEntry.objects.filter(company=company, employee_id__in=emp_ids)
        .exclude(status=WageLedgerStatusChoices.VOIDED)
        .values("employee_id", "direction", "final_amount", "paid_amount", "earning_date")
    )

    stats: dict[UUID, dict[str, Any]] = {}
    for emp in employees:
        stats[emp.id] = {
            "credits": ZERO,
            "debits": ZERO,
            "paid": ZERO,
            "entry_count": 0,
            "last_earning_date": None,
        }

    for row in entries:
        bucket = stats[row["employee_id"]]
        bucket["entry_count"] += 1
        if (
            bucket["last_earning_date"] is None
            or row["earning_date"] > bucket["last_earning_date"]
        ):
            bucket["last_earning_date"] = row["earning_date"]
        if row["direction"] == LedgerDirectionChoices.CREDIT:
            bucket["credits"] += row["final_amount"]
            bucket["paid"] += row["paid_amount"]
        else:
            bucket["debits"] += row["final_amount"]

    active_profiles = {
        prof.employee_id: prof
        for prof in CompensationProfile.objects.filter(
            company=company,
            employee_id__in=emp_ids,
            is_active=True,
            effective_start_date__lte=today,
        )
        .filter(Q(effective_end_date__isnull=True) | Q(effective_end_date__gte=today))
        .order_by("employee_id", "effective_start_date")
    }

    items: list[dict[str, Any]] = []
    company_earned = ZERO
    company_paid = ZERO
    company_outstanding = ZERO

    for emp in employees:
        bucket = stats[emp.id]
        net_earned = round_money(bucket["credits"] - bucket["debits"])
        paid = round_money(bucket["paid"])
        outstanding = round_money(net_earned - paid)
        prof = active_profiles.get(emp.id)
        if bucket["entry_count"] == 0 and prof is None:
            continue

        company_earned += net_earned
        company_paid += paid
        company_outstanding += outstanding

        items.append(
            {
                "employee_id": str(emp.id),
                "employee_code": emp.employee_code,
                "full_name": emp.full_name,
                "branch_name": emp.primary_branch.name,
                "employment_status": emp.employment_status,
                "compensation_type": prof.compensation_type if prof else None,
                "current_rate": str(prof.rate) if prof else None,
                "net_earned": str(net_earned),
                "paid_total": str(paid),
                "outstanding_amount": str(outstanding),
                "entries_count": bucket["entry_count"],
                "last_earning_date": (
                    str(bucket["last_earning_date"]) if bucket["last_earning_date"] else None
                ),
            }
        )

    items.sort(key=lambda x: Decimal(x["outstanding_amount"]), reverse=True)
    return {
        "currency_code": company.currency_code,
        "summary": {
            "total_earned": str(round_money(company_earned)),
            "total_paid": str(round_money(company_paid)),
            "total_outstanding": str(round_money(company_outstanding)),
            "employees_count": len(items),
        },
        "results": items,
    }


def get_employee_wage_summary(
    *,
    company: Company,
    employee_id: UUID,
    date_from: date | None = None,
    date_to: date | None = None,
) -> tuple[EmployeeProfile, CompensationProfile | None, dict[str, Any], QuerySet[WageLedgerEntry]]:
    employee = get_company_employee(company=company, employee_id=employee_id)
    today = _local_today(company)
    current_profile = resolve_compensation_profile(
        company=company,
        employee_id=employee.id,
        target_date=today,
    )
    entries = list_wage_entries(
        company=company,
        employee_id=employee.id,
        date_from=date_from,
        date_to=date_to,
    )
    all_emp_entries = list_wage_entries(company=company, employee_id=employee.id)
    totals = compute_ledger_totals(all_emp_entries)
    period_totals = compute_ledger_totals(entries) if (date_from or date_to) else totals
    return employee, current_profile, {"all_time": totals, "period": period_totals}, entries
