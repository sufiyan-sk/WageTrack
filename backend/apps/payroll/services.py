from __future__ import annotations

from calendar import monthrange
from datetime import date
from decimal import Decimal
from typing import Any
from uuid import UUID

from django.db import IntegrityError, transaction
from django.db.models import Q, QuerySet, Sum
from django.utils import timezone
from rest_framework import status as drf_status
from rest_framework.exceptions import APIException, NotFound, ValidationError

from apps.accounts.models import User
from apps.attendance.models import AttendanceRecord, AttendanceStatusChoices
from apps.audit.services import record_audit_event
from apps.companies.models import Company, CompanySettings
from apps.employees.models import EmployeeProfile
from apps.employees.services import get_company_employee
from apps.payroll.models import (
    AdvanceRecovery,
    AdvanceRecoveryStatusChoices,
    EmployeeFinancialTransaction,
    PayrollRecord,
    PayrollStatusChoices,
    SalaryPayment,
    SalaryPaymentStatusChoices,
    TransactionStatusChoices,
    TransactionTypeChoices,
)
from apps.wages.calculation import ZERO, calculate_period_earnings, round_money
from apps.wages.models import CompensationProfile, CompensationTypeChoices
from apps.wages.services import resolve_compensation_profile


class ConflictFinancialError(APIException):
    status_code = drf_status.HTTP_409_CONFLICT
    default_detail = "This financial operation conflicts with the current record state."
    default_code = "FINANCIAL_CONFLICT"


def _local_today(company: Company) -> date:
    from apps.attendance.services import local_today_for_company

    return local_today_for_company(company)


def _get_company_settings(company: Company) -> CompanySettings:
    settings_obj = getattr(company, "settings", None)
    if settings_obj is None:
        settings_obj, _ = CompanySettings.objects.get_or_create(company=company)
    return settings_obj


def default_month_bounds(target_date: date) -> tuple[date, date]:
    start = date(target_date.year, target_date.month, 1)
    last_day = monthrange(target_date.year, target_date.month)[1]
    return start, date(target_date.year, target_date.month, last_day)


def resolve_period_bounds(
    *,
    company: Company,
    month_str: str = "",
    period_start: date | None = None,
    period_end: date | None = None,
) -> tuple[date, date, str]:
    if month_str.strip():
        yr, mn = map(int, month_str.strip().split("-"))
        p_start = date(yr, mn, 1)
        p_end = date(yr, mn, monthrange(yr, mn)[1])
        return p_start, p_end, f"{yr:04d}-{mn:02d}"
    if period_start is not None and period_end is not None:
        if period_end < period_start:
            raise ValidationError({"period_end": ["Period end date cannot precede period start."]})
        if (
            period_start.day == 1
            and period_start.year == period_end.year
            and period_start.month == period_end.month
            and period_end.day == monthrange(period_end.year, period_end.month)[1]
        ):
            label = f"{period_start.year:04d}-{period_start.month:02d}"
        else:
            label = f"{period_start.isoformat()} to {period_end.isoformat()}"
        return period_start, period_end, label
    today = _local_today(company)
    p_start, p_end = default_month_bounds(today)
    return p_start, p_end, f"{p_start.year:04d}-{p_start.month:02d}"


def _generate_receipt_number(company: Company, payment_date: date) -> str:
    prefix = f"SAL-{payment_date.strftime('%Y%m%d')}"
    existing = SalaryPayment.objects.filter(
        company=company, receipt_number__startswith=prefix
    ).count()
    seq = existing + 1
    while True:
        candidate = f"{prefix}-{seq:04d}"
        if not SalaryPayment.objects.filter(company=company, receipt_number=candidate).exists():
            return candidate
        seq += 1


def _resolve_profile_from_list(
    profiles: list[CompensationProfile], target_date: date
) -> CompensationProfile | None:
    """Profiles must be pre-sorted by (-effective_start_date, -created_at)."""
    for prof in profiles:
        if prof.effective_start_date <= target_date and (
            prof.effective_end_date is None or prof.effective_end_date >= target_date
        ):
            return prof
    return None


def _compute_employee_period_earned_wages(
    *,
    company: Company,
    employee: EmployeeProfile,
    period_start: date,
    period_end: date,
    preloaded_records: list[AttendanceRecord] | None = None,
    preloaded_profiles: list[CompensationProfile] | None = None,
) -> tuple[Decimal, dict[str, Any]]:
    effective_from = max(period_start, employee.joining_date)
    if effective_from > period_end:
        return ZERO, {
            "present_days": 0,
            "half_days": 0,
            "absent_days": 0,
            "leave_days": 0,
            "holiday_days": 0,
            "weekly_off_days": 0,
            "total_worked_minutes": 0,
            "total_overtime_minutes": 0,
            "note": "Period precedes employee joining date.",
        }

    if preloaded_records is not None:
        records = [
            r
            for r in preloaded_records
            if effective_from <= r.attendance_date <= period_end
        ]
    else:
        records = list(
            AttendanceRecord.objects.filter(
                company=company,
                employee=employee,
                attendance_date__gte=effective_from,
                attendance_date__lte=period_end,
            )
            .exclude(status=AttendanceStatusChoices.NOT_MARKED)
            .order_by("attendance_date")
        )

    if preloaded_profiles is not None:
        period_profile = _resolve_profile_from_list(
            preloaded_profiles, period_end
        ) or _resolve_profile_from_list(preloaded_profiles, effective_from)
    else:
        period_profile = resolve_compensation_profile(
            company=company,
            employee_id=employee.id,
            target_date=period_end,
        ) or resolve_compensation_profile(
            company=company,
            employee_id=employee.id,
            target_date=effective_from,
        )

    if period_profile is None and not records:
        return ZERO, {
            "present_days": 0,
            "half_days": 0,
            "absent_days": 0,
            "leave_days": 0,
            "holiday_days": 0,
            "weekly_off_days": 0,
            "total_worked_minutes": 0,
            "total_overtime_minutes": 0,
        }

    if period_profile is not None and period_profile.compensation_type in {
        CompensationTypeChoices.MONTHLY,
        CompensationTypeChoices.WEEKLY,
    }:
        breakdown = calculate_period_earnings(
            profile=period_profile,
            period_start=effective_from,
            period_end=period_end,
            records=records,
        )
        return breakdown.total_earnings, breakdown.attendance_summary

    # Daily / Hourly: group attendance records by effective compensation profile per date
    grouped: dict[UUID, tuple[CompensationProfile, list[AttendanceRecord]]] = {}
    for rec in records:
        if preloaded_profiles is not None:
            prof = _resolve_profile_from_list(preloaded_profiles, rec.attendance_date)
        else:
            prof = resolve_compensation_profile(
                company=company,
                employee_id=employee.id,
                target_date=rec.attendance_date,
            )
        if prof is None:
            continue
        if prof.id not in grouped:
            grouped[prof.id] = (prof, [])
        grouped[prof.id][1].append(rec)

    total_earned = ZERO
    merged_summary: dict[str, Any] = {
        "present_days": 0,
        "half_days": 0,
        "absent_days": 0,
        "leave_days": 0,
        "holiday_days": 0,
        "weekly_off_days": 0,
        "total_worked_minutes": 0,
        "total_overtime_minutes": 0,
        "overtime_total": "0.00",
    }
    ot_sum = ZERO
    for prof, prof_records in grouped.values():
        bd = calculate_period_earnings(
            profile=prof,
            period_start=effective_from,
            period_end=period_end,
            records=prof_records,
        )
        total_earned = round_money(total_earned + bd.total_earnings)
        ot_sum = round_money(ot_sum + bd.overtime_total)
        for key in (
            "present_days",
            "half_days",
            "absent_days",
            "leave_days",
            "holiday_days",
            "weekly_off_days",
            "total_worked_minutes",
            "total_overtime_minutes",
        ):
            merged_summary[key] += int(bd.attendance_summary.get(key, 0))
        merged_summary["compensation_type"] = bd.compensation_type
        merged_summary["configured_rate"] = bd.attendance_summary.get("configured_rate")
    merged_summary["overtime_total"] = str(ot_sum)
    if period_profile is not None and "compensation_type" not in merged_summary:
        merged_summary["compensation_type"] = period_profile.compensation_type
        merged_summary["configured_rate"] = str(round_money(period_profile.rate))
    return total_earned, merged_summary


def get_employee_advance_totals(
    *, company: Company, employee: EmployeeProfile
) -> dict[str, Decimal]:
    agg = EmployeeFinancialTransaction.objects.filter(
        company=company,
        employee=employee,
        transaction_type=TransactionTypeChoices.ADVANCE,
        status=TransactionStatusChoices.ACTIVE,
    ).aggregate(
        total_advances=Sum("amount"),
        total_recovered=Sum("recovered_amount"),
    )
    total_adv = round_money(agg["total_advances"] or ZERO)
    total_rec = round_money(agg["total_recovered"] or ZERO)
    outstanding = max(ZERO, round_money(total_adv - total_rec))
    return {
        "total_advances": total_adv,
        "total_recovered": total_rec,
        "outstanding_advance": outstanding,
    }


def _eligible_bonuses_queryset(
    *,
    company: Company,
    employee: EmployeeProfile,
    period_start: date,
    period_end: date,
    draft_payroll: PayrollRecord | None = None,
) -> QuerySet[EmployeeFinancialTransaction]:
    base_qs = EmployeeFinancialTransaction.objects.filter(
        company=company,
        employee=employee,
        transaction_type=TransactionTypeChoices.BONUS,
        status=TransactionStatusChoices.ACTIVE,
    ).filter(
        Q(
            salary_period_start=period_start,
            salary_period_end=period_end,
        )
        | Q(
            salary_period_start__isnull=True,
            salary_period_end__isnull=True,
            transaction_date__gte=period_start,
            transaction_date__lte=period_end,
        )
    )
    if draft_payroll is not None:
        return base_qs.filter(Q(payroll_record__isnull=True) | Q(payroll_record=draft_payroll))
    return base_qs.filter(payroll_record__isnull=True)


def _compute_recovery_bounds(
    *,
    company: Company,
    gross_earnings: Decimal,
    paid_separately_bonus_total: Decimal,
    other_deductions: Decimal,
    available_advance: Decimal,
    settings_obj: CompanySettings | None = None,
) -> Decimal:
    resolved_settings = settings_obj or _get_company_settings(company)
    max_pct = resolved_settings.max_advance_recovery_percent
    deductible_base = max(ZERO, round_money(gross_earnings - other_deductions))
    legal_cap = round_money((deductible_base * max_pct) / Decimal("100.00"))
    non_negative_cap = max(
        ZERO, round_money(gross_earnings - paid_separately_bonus_total - other_deductions)
    )
    return min(available_advance, legal_cap, non_negative_cap)


@transaction.atomic
def create_financial_transaction(
    *,
    company: Company,
    actor: User,
    actor_role: str,
    data: dict[str, Any],
    request: Any | None = None,
) -> tuple[EmployeeFinancialTransaction, bool]:
    employee = (
        EmployeeProfile.objects.select_for_update()
        .select_related("primary_branch")
        .filter(company=company, id=data["employee_id"])
        .first()
    )
    if employee is None:
        raise NotFound("Employee not found in this company.")

    header_key = ""
    if request is not None:
        header_key = str(request.META.get("HTTP_IDEMPOTENCY_KEY", "")).strip()
    idemp_key = str(data.get("idempotency_key", "")).strip() or header_key

    tx_type: str = data["transaction_type"]
    amount = round_money(Decimal(data["amount"]))
    tx_date: date = data.get("transaction_date") or _local_today(company)

    if idemp_key:
        existing = (
            EmployeeFinancialTransaction.objects.select_related("employee", "created_by")
            .filter(company=company, idempotency_key=idemp_key)
            .first()
        )
        if existing is not None:
            if (
                existing.employee_id != employee.id
                or existing.transaction_type != tx_type
                or existing.amount != amount
            ):
                raise ConflictFinancialError(
                    "Idempotency-Key was already used with different transaction parameters."
                )
            return existing, True

    payment_method = str(data.get("payment_method", "")).strip()
    payment_reference = str(data.get("payment_reference", "")).strip()
    settings_obj = _get_company_settings(company)
    if settings_obj.require_payment_reference and payment_method and not payment_reference:
        raise ValidationError(
            {"payment_reference": ["Payment reference is required by company settings."]}
        )

    period_start = data.get("salary_period_start")
    period_end = data.get("salary_period_end")
    if tx_type == TransactionTypeChoices.BONUS and (period_start is None or period_end is None):
        period_start, period_end = default_month_bounds(tx_date)

    already_paid = bool(data.get("already_paid", False))
    if tx_type == TransactionTypeChoices.ADVANCE:
        already_paid = False
        period_start = None
        period_end = None

    tx = EmployeeFinancialTransaction.objects.create(
        company=company,
        employee=employee,
        transaction_type=tx_type,
        amount=amount,
        currency=company.currency_code,
        reason=str(data["reason"]).strip(),
        transaction_date=tx_date,
        salary_period_start=period_start,
        salary_period_end=period_end,
        payment_method=payment_method,
        payment_reference=payment_reference,
        notes=str(data.get("notes", "")).strip(),
        already_paid=already_paid,
        recovered_amount=ZERO,
        status=TransactionStatusChoices.ACTIVE,
        idempotency_key=idemp_key,
        created_by=actor,
    )

    # Refresh any unfinalized DRAFT payroll for this period if BONUS was added before finalization
    if tx_type == TransactionTypeChoices.BONUS and period_start and period_end:
        draft_payroll = PayrollRecord.objects.filter(
            company=company,
            employee=employee,
            period_start=period_start,
            period_end=period_end,
            status=PayrollStatusChoices.DRAFT,
        ).first()
        if draft_payroll is not None:
            _recalculate_draft_payroll_record(
                company=company,
                payroll=draft_payroll,
                employee=employee,
            )

    record_audit_event(
        action=f"FINANCIAL_{tx_type}_RECORDED",
        entity_type="EmployeeFinancialTransaction",
        entity_id=tx.id,
        company=company,
        actor=actor,
        actor_role=actor_role,
        after_state={
            "employee_id": str(employee.id),
            "transaction_type": tx_type,
            "amount": str(amount),
            "already_paid": already_paid,
            "reason": tx.reason,
        },
        request=request,
    )
    return (
        EmployeeFinancialTransaction.objects.select_related(
            "employee", "employee__primary_branch", "created_by", "reversed_by"
        ).get(id=tx.id),
        False,
    )


@transaction.atomic
def reverse_financial_transaction(
    *,
    company: Company,
    transaction_id: UUID,
    actor: User,
    actor_role: str,
    reason: str,
    request: Any | None = None,
) -> tuple[EmployeeFinancialTransaction, EmployeeFinancialTransaction]:
    orig = (
        EmployeeFinancialTransaction.objects.select_for_update(of=("self",))
        .select_related("employee", "payroll_record")
        .filter(company=company, id=transaction_id)
        .first()
    )
    if orig is None:
        raise NotFound("Financial transaction not found in this company.")

    EmployeeProfile.objects.select_for_update().filter(
        company=company, id=orig.employee_id
    ).first()

    clean_reason = reason.strip()
    if not clean_reason:
        raise ValidationError({"reason": ["A correction/reversal reason is required."]})

    if orig.status == TransactionStatusChoices.REVERSAL:
        raise ValidationError({"non_field_errors": ["A reversal transaction cannot be reversed."]})
    if orig.status == TransactionStatusChoices.REVERSED:
        raise ConflictFinancialError("This transaction has already been reversed.")

    if orig.transaction_type == TransactionTypeChoices.ADVANCE and orig.recovered_amount > ZERO:
        raise ConflictFinancialError(
            "Cannot reverse an advance after recovery has already been posted to payroll."
        )

    now_ts = timezone.now()
    orig.status = TransactionStatusChoices.REVERSED
    orig.reversed_by = actor
    orig.reversed_at = now_ts
    orig.reversal_reason = clean_reason
    orig.save(
        update_fields=["status", "reversed_by", "reversed_at", "reversal_reason", "updated_at"]
    )

    reversal_tx = EmployeeFinancialTransaction.objects.create(
        company=company,
        employee=orig.employee,
        transaction_type=orig.transaction_type,
        amount=orig.amount,
        currency=orig.currency,
        reason=f"Reversal: {clean_reason}",
        transaction_date=_local_today(company),
        salary_period_start=orig.salary_period_start,
        salary_period_end=orig.salary_period_end,
        payment_method=orig.payment_method,
        payment_reference=orig.payment_reference,
        notes=f"Reverses transaction {orig.id}",
        already_paid=orig.already_paid,
        recovered_amount=ZERO,
        status=TransactionStatusChoices.REVERSAL,
        reversed_transaction=orig,
        reversal_reason=clean_reason,
        reversed_by=actor,
        reversed_at=now_ts,
        created_by=actor,
    )

    # Refresh only non-finalized DRAFT payroll if affected
    if (
        orig.transaction_type == TransactionTypeChoices.BONUS
        and orig.salary_period_start
        and orig.salary_period_end
    ):
        draft_payroll = PayrollRecord.objects.filter(
            company=company,
            employee=orig.employee,
            period_start=orig.salary_period_start,
            period_end=orig.salary_period_end,
            status=PayrollStatusChoices.DRAFT,
        ).first()
        if draft_payroll is not None:
            _recalculate_draft_payroll_record(
                company=company,
                payroll=draft_payroll,
                employee=orig.employee,
            )

    record_audit_event(
        action=f"FINANCIAL_{orig.transaction_type}_REVERSED",
        entity_type="EmployeeFinancialTransaction",
        entity_id=orig.id,
        company=company,
        actor=actor,
        actor_role=actor_role,
        reason=clean_reason,
        after_state={
            "reversal_id": str(reversal_tx.id),
            "amount": str(orig.amount),
            "payroll_was_finalized": bool(
                orig.payroll_record and orig.payroll_record.status != PayrollStatusChoices.DRAFT
            ),
        },
        request=request,
    )
    return (
        EmployeeFinancialTransaction.objects.select_related(
            "employee", "employee__primary_branch", "created_by", "reversed_by"
        ).get(id=orig.id),
        EmployeeFinancialTransaction.objects.select_related(
            "employee", "employee__primary_branch", "created_by", "reversed_by"
        ).get(id=reversal_tx.id),
    )


def _build_advance_recovery_plan(
    *,
    company: Company,
    employee: EmployeeProfile,
    target_recovery: Decimal,
) -> list[dict[str, Any]]:
    open_advances = list(
        EmployeeFinancialTransaction.objects.select_for_update()
        .filter(
            company=company,
            employee=employee,
            transaction_type=TransactionTypeChoices.ADVANCE,
            status=TransactionStatusChoices.ACTIVE,
        )
        .order_by("transaction_date", "created_at")
    )
    plan: list[dict[str, Any]] = []
    remaining = round_money(target_recovery)
    for adv in open_advances:
        if remaining <= ZERO:
            break
        avail = adv.outstanding_amount
        if avail <= ZERO:
            continue
        take = min(remaining, avail)
        plan.append(
            {
                "advance": adv,
                "advance_id": str(adv.id),
                "transaction_date": str(adv.transaction_date),
                "reason": adv.reason,
                "outstanding_before": str(avail),
                "recover_amount": str(take),
                "outstanding_after": str(round_money(avail - take)),
            }
        )
        remaining = round_money(remaining - take)
    return plan


def _recalculate_draft_payroll_record(
    *,
    company: Company,
    payroll: PayrollRecord,
    employee: EmployeeProfile,
    requested_advance_recovery: Decimal | None = None,
    other_deductions: Decimal | None = None,
    notes: str | None = None,
) -> dict[str, Any]:
    earned_wages, attendance_summary = _compute_employee_period_earned_wages(
        company=company,
        employee=employee,
        period_start=payroll.period_start,
        period_end=payroll.period_end,
    )
    bonuses = list(
        _eligible_bonuses_queryset(
            company=company,
            employee=employee,
            period_start=payroll.period_start,
            period_end=payroll.period_end,
            draft_payroll=payroll,
        )
    )
    bonus_total = round_money(sum((b.amount for b in bonuses), ZERO))
    paid_sep_bonus = round_money(sum((b.amount for b in bonuses if b.already_paid), ZERO))
    ded_amount = (
        round_money(other_deductions)
        if other_deductions is not None
        else round_money(payroll.other_deductions)
    )
    gross_earnings = round_money(earned_wages + bonus_total)

    adv_totals = get_employee_advance_totals(company=company, employee=employee)
    available_adv = adv_totals["outstanding_advance"]
    max_recoverable = _compute_recovery_bounds(
        company=company,
        gross_earnings=gross_earnings,
        paid_separately_bonus_total=paid_sep_bonus,
        other_deductions=ded_amount,
        available_advance=available_adv,
    )

    if requested_advance_recovery is not None:
        req_rec = round_money(requested_advance_recovery)
        if req_rec < ZERO:
            raise ValidationError(
                {"advance_recovery_amount": ["Advance recovery cannot be negative."]}
            )
        if req_rec > available_adv:
            raise ValidationError(
                {
                    "advance_recovery_amount": [
                        f"Recovery ({req_rec}) exceeds outstanding advance ({available_adv})."
                    ]
                }
            )
        if req_rec > max_recoverable:
            raise ValidationError(
                {
                    "advance_recovery_amount": [
                        f"Recovery ({req_rec}) exceeds permitted deduction cap ({max_recoverable})."
                    ]
                }
            )
        adv_recovery = req_rec
    else:
        adv_recovery = max_recoverable

    net_salary = max(ZERO, round_money(gross_earnings - adv_recovery - ded_amount))
    remaining_payable = max(
        ZERO, round_money(net_salary - paid_sep_bonus - payroll.total_payments)
    )

    payroll.attendance_summary = attendance_summary
    payroll.earned_wages = earned_wages
    payroll.bonus_total = bonus_total
    payroll.paid_separately_bonus_total = paid_sep_bonus
    payroll.advance_recovery_total = adv_recovery
    payroll.other_deductions = ded_amount
    payroll.gross_earnings = gross_earnings
    payroll.net_salary = net_salary
    payroll.remaining_payable = remaining_payable
    if notes is not None:
        payroll.notes = notes
    payroll.save()

    plan = _build_advance_recovery_plan(
        company=company, employee=employee, target_recovery=adv_recovery
    )
    return {
        "available_outstanding_advance": str(available_adv),
        "max_permitted_recovery": str(max_recoverable),
        "proposed_recovery_amount": str(adv_recovery),
        "carried_forward_advance": str(max(ZERO, round_money(available_adv - adv_recovery))),
        "bonus_count": len(bonuses),
        "recovery_plan": [
            {k: v for k, v in item.items() if k != "advance"} for item in plan
        ],
    }


@transaction.atomic
def preview_payroll(
    *,
    company: Company,
    actor: User,
    employee_id: UUID,
    period_start: date,
    period_end: date,
    period_label: str = "",
    requested_advance_recovery: Decimal | None = None,
    other_deductions: Decimal | None = None,
    notes: str | None = None,
) -> tuple[PayrollRecord, dict[str, Any]]:
    employee = (
        EmployeeProfile.objects.select_for_update()
        .select_related("primary_branch")
        .filter(company=company, id=employee_id)
        .first()
    )
    if employee is None:
        raise NotFound("Employee not found in this company.")

    if period_end < period_start:
        raise ValidationError({"period_end": ["Period end date cannot precede period start."]})

    label = period_label or resolve_period_bounds(
        company=company, period_start=period_start, period_end=period_end
    )[2]

    payroll = (
        PayrollRecord.objects.select_for_update()
        .filter(
            company=company,
            employee=employee,
            period_start=period_start,
            period_end=period_end,
        )
        .first()
    )
    if payroll is not None and payroll.status != PayrollStatusChoices.DRAFT:
        adv_totals = get_employee_advance_totals(company=company, employee=employee)
        return payroll, {
            "already_finalized": True,
            "available_outstanding_advance": str(adv_totals["outstanding_advance"]),
            "max_permitted_recovery": str(payroll.advance_recovery_total),
            "proposed_recovery_amount": str(payroll.advance_recovery_total),
            "carried_forward_advance": str(adv_totals["outstanding_advance"]),
            "recovery_plan": [],
        }

    if payroll is None:
        payroll = PayrollRecord.objects.create(
            company=company,
            employee=employee,
            period_start=period_start,
            period_end=period_end,
            period_label=label,
            created_by=actor,
        )

    review_meta = _recalculate_draft_payroll_record(
        company=company,
        payroll=payroll,
        employee=employee,
        requested_advance_recovery=requested_advance_recovery,
        other_deductions=other_deductions,
        notes=notes,
    )
    review_meta["already_finalized"] = False
    return (
        PayrollRecord.objects.select_related(
            "employee", "employee__primary_branch", "finalized_by"
        ).get(id=payroll.id),
        review_meta,
    )


@transaction.atomic
def finalize_payroll(
    *,
    company: Company,
    payroll_id: UUID,
    actor: User,
    actor_role: str,
    requested_advance_recovery: Decimal | None = None,
    other_deductions: Decimal | None = None,
    notes: str | None = None,
    request: Any | None = None,
) -> PayrollRecord:
    payroll = (
        PayrollRecord.objects.select_for_update(of=("self",))
        .select_related("employee")
        .filter(company=company, id=payroll_id)
        .first()
    )
    if payroll is None:
        raise NotFound("Payroll record not found in this company.")

    employee = (
        EmployeeProfile.objects.select_for_update()
        .filter(company=company, id=payroll.employee_id)
        .first()
    )
    assert employee is not None

    if payroll.status != PayrollStatusChoices.DRAFT:
        raise ConflictFinancialError("This payroll record has already been finalized.")

    _recalculate_draft_payroll_record(
        company=company,
        payroll=payroll,
        employee=employee,
        requested_advance_recovery=requested_advance_recovery,
        other_deductions=other_deductions,
        notes=notes,
    )

    recovery_date = _local_today(company)
    plan = _build_advance_recovery_plan(
        company=company,
        employee=employee,
        target_recovery=payroll.advance_recovery_total,
    )
    for step in plan:
        adv: EmployeeFinancialTransaction = step["advance"]
        take = Decimal(step["recover_amount"])
        if take <= ZERO:
            continue
        adv.recovered_amount = round_money(adv.recovered_amount + take)
        adv.save(update_fields=["recovered_amount", "updated_at"])
        AdvanceRecovery.objects.create(
            company=company,
            employee=employee,
            original_advance=adv,
            payroll_record=payroll,
            recovery_amount=take,
            recovery_date=recovery_date,
            status=AdvanceRecoveryStatusChoices.POSTED,
            created_by=actor,
        )

    bonuses = _eligible_bonuses_queryset(
        company=company,
        employee=employee,
        period_start=payroll.period_start,
        period_end=payroll.period_end,
        draft_payroll=payroll,
    )
    bonuses.update(payroll_record=payroll)

    now_ts = timezone.now()
    payroll.finalized_at = now_ts
    payroll.finalized_by = actor
    payroll.status = (
        PayrollStatusChoices.PAID
        if payroll.remaining_payable <= ZERO
        else PayrollStatusChoices.FINALIZED
    )
    payroll.save(update_fields=["finalized_at", "finalized_by", "status", "updated_at"])

    record_audit_event(
        action="PAYROLL_FINALIZED",
        entity_type="PayrollRecord",
        entity_id=payroll.id,
        company=company,
        actor=actor,
        actor_role=actor_role,
        after_state={
            "employee_id": str(employee.id),
            "period": f"{payroll.period_start}..{payroll.period_end}",
            "earned_wages": str(payroll.earned_wages),
            "bonus_total": str(payroll.bonus_total),
            "advance_recovery_total": str(payroll.advance_recovery_total),
            "net_salary": str(payroll.net_salary),
            "remaining_payable": str(payroll.remaining_payable),
        },
        request=request,
    )
    return PayrollRecord.objects.select_related(
        "employee", "employee__primary_branch", "finalized_by"
    ).get(id=payroll.id)


@transaction.atomic
def create_salary_payment(
    *,
    company: Company,
    actor: User,
    actor_role: str,
    data: dict[str, Any],
    request: Any | None = None,
) -> tuple[SalaryPayment, bool]:
    payroll = (
        PayrollRecord.objects.select_for_update(of=("self",))
        .select_related("employee")
        .filter(company=company, id=data["payroll_record_id"])
        .first()
    )
    if payroll is None:
        raise NotFound("Payroll record not found in this company.")

    employee = (
        EmployeeProfile.objects.select_for_update()
        .filter(company=company, id=payroll.employee_id)
        .first()
    )
    assert employee is not None

    req_emp_id = data.get("employee_id")
    if req_emp_id is not None and req_emp_id != payroll.employee_id:
        raise ValidationError(
            {"employee_id": ["Selected payroll record belongs to a different employee."]}
        )

    header_key = ""
    if request is not None:
        header_key = str(request.META.get("HTTP_IDEMPOTENCY_KEY", "")).strip()
    idemp_key = str(data.get("idempotency_key", "")).strip() or header_key

    amount = round_money(Decimal(data["amount"]))
    if idemp_key:
        existing = (
            SalaryPayment.objects.select_related("employee", "payroll_record", "recorded_by")
            .filter(company=company, idempotency_key=idemp_key)
            .first()
        )
        if existing is not None:
            if existing.payroll_record_id != payroll.id or existing.amount != amount:
                raise ConflictFinancialError(
                    "Idempotency-Key was already used with different payment parameters."
                )
            return existing, True

    if payroll.status == PayrollStatusChoices.DRAFT:
        raise ValidationError(
            {"payroll_record_id": ["Finalize the payroll record before recording salary payments."]}
        )

    if amount > payroll.remaining_payable:
        raise ValidationError(
            {
                "amount": [
                    f"Payment ({amount}) exceeds remaining payable balance "
                    f"({payroll.remaining_payable})."
                ]
            }
        )

    payment_method: str = data["payment_method"]
    payment_reference = str(data.get("payment_reference", "")).strip()
    settings_obj = _get_company_settings(company)
    if settings_obj.require_payment_reference and not payment_reference:
        raise ValidationError(
            {"payment_reference": ["Payment reference is required by company settings."]}
        )

    payment_date: date = data.get("payment_date") or _local_today(company)
    try:
        payment = SalaryPayment.objects.create(
            company=company,
            employee=employee,
            payroll_record=payroll,
            receipt_number=_generate_receipt_number(company, payment_date),
            amount=amount,
            payment_method=payment_method,
            payment_reference=payment_reference,
            payment_date=payment_date,
            paid_at=timezone.now(),
            notes=str(data.get("notes", "")).strip(),
            status=SalaryPaymentStatusChoices.COMPLETED,
            idempotency_key=idemp_key,
            recorded_by=actor,
        )
    except IntegrityError as exc:
        raise ConflictFinancialError("Duplicate payment request detected.") from exc

    payroll.total_payments = round_money(payroll.total_payments + amount)
    payroll.remaining_payable = max(
        ZERO,
        round_money(
            payroll.net_salary - payroll.paid_separately_bonus_total - payroll.total_payments
        ),
    )
    payroll.status = (
        PayrollStatusChoices.PAID
        if payroll.remaining_payable <= ZERO
        else PayrollStatusChoices.PARTIALLY_PAID
    )
    payroll.save(update_fields=["total_payments", "remaining_payable", "status", "updated_at"])

    record_audit_event(
        action="SALARY_PAYMENT_RECORDED",
        entity_type="SalaryPayment",
        entity_id=payment.id,
        company=company,
        actor=actor,
        actor_role=actor_role,
        after_state={
            "receipt_number": payment.receipt_number,
            "employee_id": str(employee.id),
            "payroll_record_id": str(payroll.id),
            "amount": str(amount),
            "remaining_payable": str(payroll.remaining_payable),
        },
        request=request,
    )
    return (
        SalaryPayment.objects.select_related(
            "employee", "employee__primary_branch", "payroll_record", "recorded_by"
        ).get(id=payment.id),
        False,
    )


@transaction.atomic
def reverse_salary_payment(
    *,
    company: Company,
    payment_id: UUID,
    actor: User,
    actor_role: str,
    reason: str,
    request: Any | None = None,
) -> tuple[SalaryPayment, SalaryPayment]:
    orig = (
        SalaryPayment.objects.select_for_update(of=("self",))
        .select_related("employee", "payroll_record")
        .filter(company=company, id=payment_id)
        .first()
    )
    if orig is None:
        raise NotFound("Salary payment not found in this company.")

    payroll = (
        PayrollRecord.objects.select_for_update()
        .filter(company=company, id=orig.payroll_record_id)
        .first()
    )
    assert payroll is not None

    clean_reason = reason.strip()
    if not clean_reason:
        raise ValidationError({"reason": ["A reversal reason is required."]})
    if orig.status == SalaryPaymentStatusChoices.REVERSAL:
        raise ValidationError({"non_field_errors": ["A reversal entry cannot be reversed."]})
    if orig.status == SalaryPaymentStatusChoices.REVERSED:
        raise ConflictFinancialError("This salary payment has already been reversed.")

    now_ts = timezone.now()
    orig.status = SalaryPaymentStatusChoices.REVERSED
    orig.reversed_by = actor
    orig.reversed_at = now_ts
    orig.reversal_reason = clean_reason
    orig.save(
        update_fields=["status", "reversed_by", "reversed_at", "reversal_reason", "updated_at"]
    )

    rev_date = _local_today(company)
    rev_payment = SalaryPayment.objects.create(
        company=company,
        employee=orig.employee,
        payroll_record=payroll,
        receipt_number=_generate_receipt_number(company, rev_date),
        amount=orig.amount,
        payment_method=orig.payment_method,
        payment_reference=orig.payment_reference,
        payment_date=rev_date,
        paid_at=now_ts,
        notes=f"Reverses {orig.receipt_number}: {clean_reason}",
        status=SalaryPaymentStatusChoices.REVERSAL,
        reversed_payment=orig,
        reversal_reason=clean_reason,
        reversed_by=actor,
        reversed_at=now_ts,
        recorded_by=actor,
    )

    payroll.total_payments = max(ZERO, round_money(payroll.total_payments - orig.amount))
    payroll.remaining_payable = max(
        ZERO,
        round_money(
            payroll.net_salary - payroll.paid_separately_bonus_total - payroll.total_payments
        ),
    )
    payroll.status = (
        PayrollStatusChoices.PAID
        if payroll.remaining_payable <= ZERO
        else (
            PayrollStatusChoices.PARTIALLY_PAID
            if payroll.total_payments > ZERO
            else PayrollStatusChoices.FINALIZED
        )
    )
    payroll.save(update_fields=["total_payments", "remaining_payable", "status", "updated_at"])

    record_audit_event(
        action="SALARY_PAYMENT_REVERSED",
        entity_type="SalaryPayment",
        entity_id=orig.id,
        company=company,
        actor=actor,
        actor_role=actor_role,
        reason=clean_reason,
        after_state={
            "reversal_id": str(rev_payment.id),
            "restored_remaining_payable": str(payroll.remaining_payable),
        },
        request=request,
    )
    return (
        SalaryPayment.objects.select_related(
            "employee", "employee__primary_branch", "payroll_record", "recorded_by", "reversed_by"
        ).get(id=orig.id),
        SalaryPayment.objects.select_related(
            "employee", "employee__primary_branch", "payroll_record", "recorded_by", "reversed_by"
        ).get(id=rev_payment.id),
    )


@transaction.atomic
def handle_attendance_change_for_payroll(
    *,
    company: Company,
    attendance_record: AttendanceRecord,
    actor: User,
    actor_role: str,
    reason: str = "",
    request: Any | None = None,
) -> bool:
    """Refresh unfinalized DRAFT payrolls on attendance updates without touching finalized ones."""
    emp = (
        EmployeeProfile.objects.select_for_update()
        .filter(company=company, id=attendance_record.employee_id)
        .first()
    )
    if emp is None:
        return False

    covering = list(
        PayrollRecord.objects.select_for_update()
        .filter(
            company=company,
            employee=emp,
            period_start__lte=attendance_record.attendance_date,
            period_end__gte=attendance_record.attendance_date,
        )
        .order_by("period_start")
    )
    triggered = False
    for payroll in covering:
        if payroll.status == PayrollStatusChoices.DRAFT:
            _recalculate_draft_payroll_record(
                company=company,
                payroll=payroll,
                employee=emp,
            )
            triggered = True
        else:
            record_audit_event(
                action="PAYROLL_FINALIZED_ATTENDANCE_CHANGE_DETECTED",
                entity_type="PayrollRecord",
                entity_id=payroll.id,
                company=company,
                actor=actor,
                actor_role=actor_role,
                reason=reason or f"Attendance edited on {attendance_record.attendance_date}",
                after_state={
                    "attendance_record_id": str(attendance_record.id),
                    "attendance_date": str(attendance_record.attendance_date),
                    "note": "Finalized payroll snapshot preserved; controlled adjustment required.",
                },
                request=request,
            )
            triggered = True
    return triggered


def get_salary_overview(
    *,
    company: Company,
    period_start: date,
    period_end: date,
    period_label: str,
    branch_id: UUID | None = None,
    employee_id: UUID | None = None,
    search: str = "",
) -> dict[str, Any]:
    emp_qs = (
        EmployeeProfile.objects.select_related("primary_branch")
        .filter(company=company)
        .order_by("full_name")
    )
    if employee_id is not None:
        emp_qs = emp_qs.filter(id=employee_id)
    else:
        emp_qs = emp_qs.filter(employment_status="ACTIVE")
    if branch_id is not None:
        emp_qs = emp_qs.filter(
            Q(primary_branch_id=branch_id)
            | Q(branch_assignments__branch_id=branch_id, branch_assignments__is_active=True)
        ).distinct()
    if search.strip():
        q = search.strip()
        emp_qs = emp_qs.filter(
            Q(full_name__icontains=q)
            | Q(employee_code__icontains=q)
            | Q(primary_branch__name__icontains=q)
        )

    employees = list(emp_qs)
    existing_payrolls = {
        p.employee_id: p
        for p in PayrollRecord.objects.select_related("finalized_by").filter(
            company=company,
            employee__in=employees,
            period_start=period_start,
            period_end=period_end,
        )
    }

    # Aggregate active advances across selected employees in one query
    adv_rows = (
        EmployeeFinancialTransaction.objects.filter(
            company=company,
            employee__in=employees,
            transaction_type=TransactionTypeChoices.ADVANCE,
            status=TransactionStatusChoices.ACTIVE,
        )
        .values("employee_id")
        .annotate(
            total_adv=Sum("amount"),
            total_rec=Sum("recovered_amount"),
        )
    )
    adv_map: dict[UUID, tuple[Decimal, Decimal]] = {
        row["employee_id"]: (
            round_money(row["total_adv"] or ZERO),
            round_money(row["total_rec"] or ZERO),
        )
        for row in adv_rows
    }

    # Preload attendance, compensation, and bonuses for non-finalized employees (no N+1)
    draft_or_preview_emp_ids = [
        emp.id
        for emp in employees
        if existing_payrolls.get(emp.id) is None
        or existing_payrolls[emp.id].status == PayrollStatusChoices.DRAFT
    ]
    records_by_emp: dict[UUID, list[AttendanceRecord]] = {
        eid: [] for eid in draft_or_preview_emp_ids
    }
    profiles_by_emp: dict[UUID, list[CompensationProfile]] = {
        eid: [] for eid in draft_or_preview_emp_ids
    }
    bonuses_by_emp: dict[UUID, list[EmployeeFinancialTransaction]] = {
        eid: [] for eid in draft_or_preview_emp_ids
    }

    if draft_or_preview_emp_ids:
        for rec in (
            AttendanceRecord.objects.filter(
                company=company,
                employee_id__in=draft_or_preview_emp_ids,
                attendance_date__gte=period_start,
                attendance_date__lte=period_end,
            )
            .exclude(status=AttendanceStatusChoices.NOT_MARKED)
            .order_by("attendance_date")
        ):
            records_by_emp[rec.employee_id].append(rec)

        for prof in (
            CompensationProfile.objects.filter(
                company=company,
                employee_id__in=draft_or_preview_emp_ids,
                is_active=True,
                effective_start_date__lte=period_end,
            )
            .filter(Q(effective_end_date__isnull=True) | Q(effective_end_date__gte=period_start))
            .order_by("-effective_start_date", "-created_at")
        ):
            profiles_by_emp[prof.employee_id].append(prof)

        for b_tx in (
            EmployeeFinancialTransaction.objects.filter(
                company=company,
                employee_id__in=draft_or_preview_emp_ids,
                transaction_type=TransactionTypeChoices.BONUS,
                status=TransactionStatusChoices.ACTIVE,
            )
            .filter(
                Q(salary_period_start=period_start, salary_period_end=period_end)
                | Q(
                    salary_period_start__isnull=True,
                    salary_period_end__isnull=True,
                    transaction_date__gte=period_start,
                    transaction_date__lte=period_end,
                )
            )
        ):
            draft_pr = existing_payrolls.get(b_tx.employee_id)
            if b_tx.payroll_record_id is None or (
                draft_pr is not None and b_tx.payroll_record_id == draft_pr.id
            ):
                bonuses_by_emp[b_tx.employee_id].append(b_tx)

    settings_obj = _get_company_settings(company)

    totals = {
        "total_earned_wages": ZERO,
        "total_bonuses": ZERO,
        "outstanding_advances": ZERO,
        "amount_recovered": ZERO,
        "salary_paid": ZERO,
        "remaining_payable": ZERO,
    }
    employee_rows: list[dict[str, Any]] = []

    for emp in employees:
        payroll = existing_payrolls.get(emp.id)
        adv_given, adv_recovered = adv_map.get(emp.id, (ZERO, ZERO))
        adv_outstanding = max(ZERO, round_money(adv_given - adv_recovered))

        if payroll is not None and payroll.status != PayrollStatusChoices.DRAFT:
            earned = payroll.earned_wages
            bonuses = payroll.bonus_total
            paid_sep = payroll.paid_separately_bonus_total
            rec_in_period = payroll.advance_recovery_total
            paid = payroll.total_payments
            payable = payroll.remaining_payable
            p_status = payroll.status
            p_id = str(payroll.id)
            att_summary = payroll.attendance_summary
        else:
            earned, att_summary = _compute_employee_period_earned_wages(
                company=company,
                employee=emp,
                period_start=period_start,
                period_end=period_end,
                preloaded_records=records_by_emp.get(emp.id, []),
                preloaded_profiles=profiles_by_emp.get(emp.id, []),
            )
            bonus_list = bonuses_by_emp.get(emp.id, [])
            bonuses = round_money(sum((b.amount for b in bonus_list), ZERO))
            paid_sep = round_money(sum((b.amount for b in bonus_list if b.already_paid), ZERO))
            gross = round_money(earned + bonuses)
            proposed_rec = _compute_recovery_bounds(
                company=company,
                gross_earnings=gross,
                paid_separately_bonus_total=paid_sep,
                other_deductions=payroll.other_deductions if payroll else ZERO,
                available_advance=adv_outstanding,
                settings_obj=settings_obj,
            )
            rec_in_period = proposed_rec
            paid = payroll.total_payments if payroll else ZERO
            net = max(
                ZERO,
                round_money(
                    gross - rec_in_period - (payroll.other_deductions if payroll else ZERO)
                ),
            )
            payable = max(ZERO, round_money(net - paid_sep - paid))
            p_status = payroll.status if payroll else "PREVIEW"
            p_id = str(payroll.id) if payroll else None

        totals["total_earned_wages"] = round_money(totals["total_earned_wages"] + earned)
        totals["total_bonuses"] = round_money(totals["total_bonuses"] + bonuses)
        totals["outstanding_advances"] = round_money(
            totals["outstanding_advances"] + adv_outstanding
        )
        totals["amount_recovered"] = round_money(totals["amount_recovered"] + adv_recovered)
        totals["salary_paid"] = round_money(totals["salary_paid"] + paid)
        totals["remaining_payable"] = round_money(totals["remaining_payable"] + payable)

        employee_rows.append(
            {
                "employee_id": str(emp.id),
                "employee_code": emp.employee_code,
                "full_name": emp.full_name,
                "branch_name": emp.primary_branch.name,
                "payment_schedule": emp.payment_schedule,
                "employment_status": emp.employment_status,
                "payroll_record_id": p_id,
                "payroll_status": p_status,
                "period_start": str(period_start),
                "period_end": str(period_end),
                "period_label": period_label,
                "earned_wages": str(earned),
                "bonuses": str(bonuses),
                "paid_separately_bonuses": str(paid_sep),
                "outstanding_advance": str(adv_outstanding),
                "advance_recovered_total": str(adv_recovered),
                "period_advance_recovery": str(rec_in_period),
                "salary_paid": str(paid),
                "remaining_payable": str(payable),
                "attendance_summary": att_summary,
            }
        )

    return {
        "currency_code": company.currency_code,
        "period_start": str(period_start),
        "period_end": str(period_end),
        "period_label": period_label,
        "summary": {k: str(v) for k, v in totals.items()},
        "employees": employee_rows,
    }


def get_employee_financial_summary(*, company: Company, employee_id: UUID) -> dict[str, Any]:
    employee = get_company_employee(company=company, employee_id=employee_id)
    adv_totals = get_employee_advance_totals(company=company, employee=employee)

    bonus_agg = EmployeeFinancialTransaction.objects.filter(
        company=company,
        employee=employee,
        transaction_type=TransactionTypeChoices.BONUS,
        status=TransactionStatusChoices.ACTIVE,
    ).aggregate(total_bonuses=Sum("amount"))
    total_bonuses = round_money(bonus_agg["total_bonuses"] or ZERO)

    payroll_agg = PayrollRecord.objects.filter(
        company=company,
        employee=employee,
        status__in=[
            PayrollStatusChoices.FINALIZED,
            PayrollStatusChoices.PARTIALLY_PAID,
            PayrollStatusChoices.PAID,
        ],
    ).aggregate(
        total_paid=Sum("total_payments"),
        total_payable=Sum("remaining_payable"),
        total_earned=Sum("earned_wages"),
    )

    today = _local_today(company)
    p_start, p_end = default_month_bounds(today)
    current_overview = get_salary_overview(
        company=company,
        period_start=p_start,
        period_end=p_end,
        period_label=f"{p_start.year:04d}-{p_start.month:02d}",
        employee_id=employee.id,
    )
    current_row = current_overview["employees"][0] if current_overview["employees"] else None

    recent_transactions = list(
        EmployeeFinancialTransaction.objects.select_related(
            "employee", "employee__primary_branch", "created_by", "reversed_by"
        )
        .filter(company=company, employee=employee)
        .order_by("-transaction_date", "-created_at")[:25]
    )
    recent_payments = list(
        SalaryPayment.objects.select_related(
            "employee", "employee__primary_branch", "payroll_record", "recorded_by"
        )
        .filter(company=company, employee=employee)
        .order_by("-payment_date", "-created_at")[:25]
    )
    payrolls = list(
        PayrollRecord.objects.select_related(
            "employee", "employee__primary_branch", "finalized_by"
        )
        .filter(company=company, employee=employee)
        .order_by("-period_end")[:12]
    )

    salary_paid = round_money(payroll_agg["total_paid"] or ZERO)
    salary_payable = round_money(payroll_agg["total_payable"] or ZERO)
    if current_row and current_row["payroll_status"] in {"PREVIEW", "DRAFT"}:
        salary_payable = round_money(
            salary_payable + Decimal(current_row["remaining_payable"])
        )

    active_comp = resolve_compensation_profile(
        company=company, employee_id=employee.id, target_date=today
    )

    return {
        "currency_code": company.currency_code,
        "employee": employee,
        "active_compensation": active_comp,
        "money_summary": {
            "total_advances": str(adv_totals["total_advances"]),
            "total_recovered": str(adv_totals["total_recovered"]),
            "remaining_advance": str(adv_totals["outstanding_advance"]),
            "total_bonuses": str(total_bonuses),
            "salary_paid": str(salary_paid),
            "salary_payable": str(salary_payable),
        },
        "current_period": current_row,
        "recent_transactions": recent_transactions,
        "recent_payments": recent_payments,
        "payroll_records": payrolls,
    }
