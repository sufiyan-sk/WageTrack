from __future__ import annotations

from datetime import date, timedelta
from decimal import Decimal
from typing import Any
from uuid import UUID

from django.db import transaction
from django.db.models import Exists, OuterRef, Q, QuerySet
from rest_framework import status as drf_status
from rest_framework.exceptions import APIException, NotFound, ValidationError

from apps.accounts.models import User
from apps.audit.services import record_audit_event
from apps.companies.models import AttendancePolicy, Company
from apps.employees.models import EmployeeProfile
from apps.employees.services import get_company_employee
from apps.payroll.models import PayrollRecord, PayrollStatusChoices
from apps.wages.models import CompensationProfile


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


def _with_locked_payroll_flag(
    qs: QuerySet[CompensationProfile],
) -> QuerySet[CompensationProfile]:
    locked_statuses = [
        PayrollStatusChoices.FINALIZED,
        PayrollStatusChoices.PARTIALLY_PAID,
        PayrollStatusChoices.PAID,
    ]
    return qs.annotate(
        _has_locked_payroll=Exists(
            PayrollRecord.objects.filter(
                company_id=OuterRef("company_id"),
                employee_id=OuterRef("employee_id"),
                period_end__gte=OuterRef("effective_start_date"),
                status__in=locked_statuses,
            )
        )
    )


def resolve_compensation_profile(
    *,
    company: Company,
    employee_id: UUID,
    target_date: date,
) -> CompensationProfile | None:
    return (
        _with_locked_payroll_flag(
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
    qs = _with_locked_payroll_flag(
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
        _with_locked_payroll_flag(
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
    profile = _with_locked_payroll_flag(
        CompensationProfile.objects.select_related(
            "employee",
            "employee__primary_branch",
            "created_by",
        ).filter(company=company, id=profile_id, is_active=True)
    ).first()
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

    for existing in existing_profiles:
        if existing.effective_end_date is None and existing.effective_start_date < start_date:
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
            "effective_end_date": (
                str(profile.effective_end_date) if profile.effective_end_date else None
            ),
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

    has_locked_payroll = PayrollRecord.objects.filter(
        company=company,
        employee=employee,
        period_end__gte=profile.effective_start_date,
        status__in=[
            PayrollStatusChoices.FINALIZED,
            PayrollStatusChoices.PARTIALLY_PAID,
            PayrollStatusChoices.PAID,
        ],
    ).exists()
    if has_locked_payroll:
        raise ConflictCompensationError(
            "Cannot edit this compensation profile in place because finalized payroll already "
            "depends on it. Create a new effective-dated profile instead."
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

    _validate_merged_compensation_rules(
        overtime_policy=data.get("overtime_policy", profile.overtime_policy),
        overtime_hourly_rate=data.get("overtime_hourly_rate", profile.overtime_hourly_rate),
        half_day_policy=data.get("half_day_policy", profile.half_day_policy),
        half_day_fixed_amount=data.get("half_day_fixed_amount", profile.half_day_fixed_amount),
    )

    before_state = {
        "compensation_type": profile.compensation_type,
        "rate": str(profile.rate),
        "effective_start_date": str(profile.effective_start_date),
        "payment_frequency": profile.payment_frequency,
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
        },
        request=request,
    )
    return get_compensation_profile(company=company, profile_id=profile.id)
