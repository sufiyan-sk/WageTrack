from __future__ import annotations

import uuid
from datetime import date
from decimal import Decimal
from typing import Any
from uuid import UUID

from django.db import transaction
from django.db.models import Q, QuerySet
from django.utils import timezone
from rest_framework import status as drf_status
from rest_framework.exceptions import APIException, NotFound, ValidationError

from apps.accounts.models import User
from apps.audit.services import record_audit_event
from apps.companies.models import Company
from apps.employees.models import EmployeeProfile
from apps.employees.services import get_company_employee
from apps.payments.models import (
    AdvanceRecovery,
    AdvanceRequest,
    AdvanceStatusChoices,
    AllocationTypeChoices,
    PaymentAllocation,
    PaymentStatusChoices,
    PaymentTransaction,
    PaymentTypeChoices,
)
from apps.wages.calculation import ZERO, round_money
from apps.wages.models import (
    LedgerDirectionChoices,
    WageLedgerEntry,
    WageLedgerStatusChoices,
    WageTypeChoices,
)
from apps.wages.services import compute_ledger_totals, create_bonus_or_deduction_entry


class ConflictPaymentError(APIException):
    status_code = drf_status.HTTP_409_CONFLICT
    default_detail = "Conflicting or duplicate payment state."
    default_code = "PAYMENT_CONFLICT"


def _local_today(company: Company) -> date:
    from apps.attendance.services import local_today_for_company

    return local_today_for_company(company)


def _generate_receipt_number(payment_date: date) -> str:
    return f"PAY-{payment_date.strftime('%Y%m%d')}-{uuid.uuid4().hex[:6].upper()}"


def _base_payment_queryset(company: Company) -> QuerySet[PaymentTransaction]:
    return PaymentTransaction.objects.select_related(
        "employee",
        "employee__primary_branch",
        "advance",
        "reversed_transaction",
        "reversal_transaction",
        "created_by",
        "reversed_by",
    ).prefetch_related("allocations__wage_ledger_entry").filter(company=company)


def _refresh_ledger_entry_status(entry: WageLedgerEntry) -> None:
    if entry.status == WageLedgerStatusChoices.VOIDED:
        return
    if entry.paid_amount >= entry.final_amount:
        entry.status = WageLedgerStatusChoices.PAID
    elif entry.paid_amount > ZERO:
        entry.status = WageLedgerStatusChoices.PARTIALLY_PAID
    elif entry.wage_type in {WageTypeChoices.BONUS, WageTypeChoices.DEDUCTION}:
        entry.status = WageLedgerStatusChoices.APPROVED
    elif entry.wage_type == WageTypeChoices.ATTENDANCE_ADJUSTMENT:
        entry.status = WageLedgerStatusChoices.ADJUSTED
    else:
        entry.status = WageLedgerStatusChoices.GENERATED


def get_employee_outstanding_overview(
    *,
    company: Company,
    employee_id: UUID,
) -> dict[str, Any]:
    employee = get_company_employee(company=company, employee_id=employee_id)
    all_entries = WageLedgerEntry.objects.select_related("branch").filter(
        company=company,
        employee=employee,
    )
    totals = compute_ledger_totals(all_entries)

    unpaid_entries = list(
        all_entries.filter(direction=LedgerDirectionChoices.CREDIT)
        .exclude(status=WageLedgerStatusChoices.VOIDED)
        .order_by("earning_date", "created_at", "id")
    )
    unpaid_filtered = [e for e in unpaid_entries if (e.final_amount - e.paid_amount) > ZERO]

    advances = list(
        AdvanceRequest.objects.filter(company=company, employee=employee)
        .prefetch_related("recoveries")
        .order_by("-request_date", "-created_at")
    )
    advance_disbursed = ZERO
    advance_recovered = ZERO
    for adv in advances:
        if adv.status in {
            AdvanceStatusChoices.DISBURSED,
            AdvanceStatusChoices.PARTIALLY_RECOVERED,
            AdvanceStatusChoices.RECOVERED,
        }:
            advance_disbursed += adv.disbursed_amount
            advance_recovered += adv.recovered_amount
    outstanding_advance = max(ZERO, round_money(advance_disbursed - advance_recovered))

    return {
        "currency_code": company.currency_code,
        "employee": employee,
        "summary": {
            "earned_total": totals["net_earned"],
            "gross_credits": totals["gross_credits"],
            "total_deductions": totals["total_debits"],
            "paid_total": totals["paid_total"],
            "outstanding_balance": totals["outstanding_balance"],
            "advance_disbursed": str(round_money(advance_disbursed)),
            "advance_recovered": str(round_money(advance_recovered)),
            "outstanding_advance": str(outstanding_advance),
        },
        "unpaid_entries": unpaid_filtered,
        "advances": advances,
    }


def _build_wage_allocations(
    *,
    company: Company,
    employee: EmployeeProfile,
    amount: Decimal,
    manual_allocations: list[dict[str, Any]] | None,
    entry_ids: list[UUID] | None,
) -> list[tuple[WageLedgerEntry, Decimal]]:
    emp_entries_qs = (
        WageLedgerEntry.objects.select_for_update()
        .filter(company=company, employee=employee)
        .exclude(status=WageLedgerStatusChoices.VOIDED)
    )
    totals = compute_ledger_totals(emp_entries_qs)
    available_balance = Decimal(totals["outstanding_balance"])

    if amount > available_balance:
        raise ValidationError(
            {
                "amount": [
                    f"Payment amount ({amount}) exceeds employee's outstanding "
                    f"wage balance ({available_balance})."
                ]
            }
        )

    plan: list[tuple[WageLedgerEntry, Decimal]] = []

    if manual_allocations:
        total_specified = sum((Decimal(item["amount"]) for item in manual_allocations), ZERO)
        if round_money(total_specified) != round_money(amount):
            raise ValidationError(
                {
                    "allocations": [
                        f"Allocated amounts total ({total_specified}) must equal "
                        f"payment amount ({amount})."
                    ]
                }
            )
        requested_ids = [item["wage_ledger_entry_id"] for item in manual_allocations]
        if len(set(requested_ids)) != len(requested_ids):
            raise ValidationError(
                {"allocations": ["Duplicate wage_ledger_entry_id in allocations."]}
            )
        locked_map = {
            entry.id: entry
            for entry in WageLedgerEntry.objects.select_for_update().filter(
                company=company,
                id__in=requested_ids,
            )
        }
        for item in manual_allocations:
            entry = locked_map.get(item["wage_ledger_entry_id"])
            if entry is None:
                raise ValidationError(
                    {"allocations": ["Referenced wage entry does not exist in this company."]}
                )
            if entry.employee_id != employee.id:
                raise ValidationError(
                    {
                        "allocations": [
                            "Cannot allocate payment to another employee's wage entry."
                        ]
                    }
                )
            if (
                entry.direction != LedgerDirectionChoices.CREDIT
                or entry.status == WageLedgerStatusChoices.VOIDED
            ):
                raise ValidationError(
                    {"allocations": ["Only active credit wage entries can be settled."]}
                )
            alloc_amt = round_money(Decimal(item["amount"]))
            entry_unpaid = max(ZERO, round_money(entry.final_amount - entry.paid_amount))
            if alloc_amt > entry_unpaid:
                raise ValidationError(
                    {
                        "allocations": [
                            f"Allocation ({alloc_amt}) exceeds remaining unpaid balance "
                            f"({entry_unpaid}) on wage entry {entry.earning_date}."
                        ]
                    }
                )
            plan.append((entry, alloc_amt))
        return plan

    if entry_ids:
        unique_ids = list(dict.fromkeys(entry_ids))
        locked_entries = list(
            WageLedgerEntry.objects.select_for_update()
            .filter(company=company, id__in=unique_ids)
            .order_by("earning_date", "created_at", "id")
        )
        if len(locked_entries) != len(unique_ids):
            raise ValidationError(
                {
                    "wage_ledger_entry_ids": [
                        "One or more selected wage entries do not belong to this company."
                    ]
                }
            )
        for entry in locked_entries:
            if entry.employee_id != employee.id:
                raise ValidationError(
                    {
                        "wage_ledger_entry_ids": [
                            "Cannot allocate payment to another employee's wage entry."
                        ]
                    }
                )
            if (
                entry.direction != LedgerDirectionChoices.CREDIT
                or entry.status == WageLedgerStatusChoices.VOIDED
            ):
                raise ValidationError(
                    {
                        "wage_ledger_entry_ids": [
                            "Only active credit wage entries can receive payments."
                        ]
                    }
                )
        candidate_entries = locked_entries
    else:
        # FIFO: oldest unpaid CREDIT wage entries first
        candidate_entries = list(
            emp_entries_qs.filter(direction=LedgerDirectionChoices.CREDIT).order_by(
                "earning_date", "created_at", "id"
            )
        )

    remaining = amount
    for entry in candidate_entries:
        if remaining <= ZERO:
            break
        entry_unpaid = max(ZERO, round_money(entry.final_amount - entry.paid_amount))
        if entry_unpaid <= ZERO:
            continue
        take = min(remaining, entry_unpaid)
        plan.append((entry, take))
        remaining = round_money(remaining - take)

    if remaining > ZERO:
        raise ValidationError(
            {
                "amount": [
                    "Insufficient unpaid balance on selected wage entries "
                    f"(remaining unallocated: {remaining})."
                ]
            }
        )
    return plan


@transaction.atomic
def create_payment(
    *,
    company: Company,
    actor: User,
    actor_role: str,
    data: dict[str, Any],
    request: Any | None = None,
) -> tuple[PaymentTransaction, bool]:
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

    amount = round_money(Decimal(data["amount"]))
    payment_type = data["payment_type"]
    payment_method = data["payment_method"]
    payment_date = data.get("payment_date") or _local_today(company)

    if idemp_key:
        existing = _base_payment_queryset(company).filter(idempotency_key=idemp_key).first()
        if existing is not None:
            if (
                existing.employee_id != employee.id
                or existing.amount != amount
                or existing.payment_type != payment_type
            ):
                raise ConflictPaymentError(
                    "Idempotency-Key was already used with different payment parameters."
                )
            return existing, True

    advance_obj: AdvanceRequest | None = None
    allocation_plan: list[tuple[WageLedgerEntry, Decimal]] = []

    if payment_type == PaymentTypeChoices.ADVANCE_PAYMENT:
        advance_id: UUID | None = data.get("advance_id")
        if advance_id is not None:
            advance_obj = (
                AdvanceRequest.objects.select_for_update()
                .filter(company=company, id=advance_id)
                .first()
            )
            if advance_obj is None:
                raise NotFound("Advance request not found in this company.")
            if advance_obj.employee_id != employee.id:
                raise ValidationError(
                    {"advance_id": ["Advance request belongs to a different employee."]}
                )
            if advance_obj.status not in {
                AdvanceStatusChoices.APPROVED,
                AdvanceStatusChoices.DISBURSED,
                AdvanceStatusChoices.PARTIALLY_RECOVERED,
            }:
                raise ValidationError(
                    {
                        "advance_id": [
                            "Advance request must be APPROVED before disbursement "
                            f"(current: {advance_obj.status})."
                        ]
                    }
                )
            cap = advance_obj.approved_amount or advance_obj.requested_amount
            if advance_obj.disbursed_amount + amount > cap:
                raise ValidationError(
                    {
                        "amount": [
                            f"Disbursement ({amount}) exceeds remaining approved advance amount "
                            f"({cap - advance_obj.disbursed_amount})."
                        ]
                    }
                )
            advance_obj.disbursed_amount = round_money(advance_obj.disbursed_amount + amount)
            if advance_obj.recovered_amount == ZERO:
                advance_obj.status = AdvanceStatusChoices.DISBURSED
            advance_obj.save(update_fields=["disbursed_amount", "status", "updated_at"])
        else:
            # Auto-record an approved & disbursed AdvanceRequest on direct advance payout
            advance_obj = AdvanceRequest.objects.create(
                company=company,
                employee=employee,
                requested_amount=amount,
                approved_amount=amount,
                disbursed_amount=amount,
                recovered_amount=ZERO,
                request_date=payment_date,
                reason=str(data.get("notes", "")).strip() or "Direct advance disbursement",
                notes=str(data.get("notes", "")).strip(),
                status=AdvanceStatusChoices.DISBURSED,
                requested_by=actor,
                approved_by=actor,
                approved_at=timezone.now(),
                approval_notes="Auto-approved on disbursement",
            )
    else:
        allocation_plan = _build_wage_allocations(
            company=company,
            employee=employee,
            amount=amount,
            manual_allocations=data.get("allocations"),
            entry_ids=data.get("wage_ledger_entry_ids"),
        )

    tx = PaymentTransaction.objects.create(
        company=company,
        employee=employee,
        advance=advance_obj,
        receipt_number=_generate_receipt_number(payment_date),
        payment_type=payment_type,
        payment_method=payment_method,
        amount=amount,
        payment_date=payment_date,
        paid_at=timezone.now(),
        reference_number=str(data.get("reference_number", "")).strip(),
        notes=str(data.get("notes", "")).strip(),
        status=PaymentStatusChoices.POSTED,
        idempotency_key=idemp_key,
        created_by=actor,
    )

    for entry, alloc_amt in allocation_plan:
        PaymentAllocation.objects.create(
            company=company,
            payment_transaction=tx,
            wage_ledger_entry=entry,
            allocated_amount=alloc_amt,
            allocation_type=AllocationTypeChoices.WAGE_SETTLEMENT,
        )
        entry.paid_amount = round_money(entry.paid_amount + alloc_amt)
        _refresh_ledger_entry_status(entry)
        entry.save(update_fields=["paid_amount", "status", "updated_at"])

    record_audit_event(
        action="PAYMENT_POSTED",
        entity_type="PaymentTransaction",
        entity_id=tx.id,
        company=company,
        actor=actor,
        actor_role=actor_role,
        after_state={
            "receipt_number": tx.receipt_number,
            "employee_id": str(employee.id),
            "payment_type": tx.payment_type,
            "payment_method": tx.payment_method,
            "amount": str(tx.amount),
            "allocations_count": len(allocation_plan),
        },
        request=request,
    )

    return _base_payment_queryset(company).get(id=tx.id), False


@transaction.atomic
def reverse_payment(
    *,
    company: Company,
    payment_id: UUID,
    actor: User,
    actor_role: str,
    reason: str,
    request: Any | None = None,
) -> tuple[PaymentTransaction, PaymentTransaction]:
    orig = (
        PaymentTransaction.objects.select_for_update(of=("self",))
        .select_related("employee", "advance")
        .filter(company=company, id=payment_id)
        .first()
    )
    if orig is None:
        raise NotFound("Payment transaction not found in this company.")

    EmployeeProfile.objects.select_for_update().filter(company=company, id=orig.employee_id).first()

    clean_reason = reason.strip()
    if not clean_reason:
        raise ValidationError({"reason": ["A reversal reason is required."]})

    if orig.payment_type == PaymentTypeChoices.PAYMENT_REVERSAL:
        raise ValidationError({"non_field_errors": ["A reversal transaction cannot be reversed."]})

    if orig.status == PaymentStatusChoices.REVERSED:
        raise ConflictPaymentError("This payment transaction has already been reversed.")

    if orig.payment_type == PaymentTypeChoices.ADVANCE_PAYMENT and orig.advance is not None:
        adv = AdvanceRequest.objects.select_for_update().filter(id=orig.advance_id).first()
        if adv is not None:
            new_disbursed = round_money(adv.disbursed_amount - orig.amount)
            if new_disbursed < adv.recovered_amount:
                raise ConflictPaymentError(
                    "Cannot reverse an advance disbursement after recovery deductions "
                    "have already been posted."
                )
            adv.disbursed_amount = max(ZERO, new_disbursed)
            if adv.disbursed_amount == ZERO:
                adv.status = AdvanceStatusChoices.REVERSED
            elif adv.recovered_amount > ZERO:
                adv.status = AdvanceStatusChoices.PARTIALLY_RECOVERED
            else:
                adv.status = AdvanceStatusChoices.DISBURSED
            adv.save(update_fields=["disbursed_amount", "status", "updated_at"])

    active_allocations = list(
        PaymentAllocation.objects.select_for_update()
        .select_related("wage_ledger_entry")
        .filter(payment_transaction=orig, is_reversed=False)
    )
    entry_ids = [a.wage_ledger_entry_id for a in active_allocations]
    locked_entries = {
        e.id: e
        for e in WageLedgerEntry.objects.select_for_update().filter(
            company=company, id__in=entry_ids
        )
    }

    now_ts = timezone.now()
    for alloc in active_allocations:
        alloc.is_reversed = True
        alloc.reversed_at = now_ts
        alloc.save(update_fields=["is_reversed", "reversed_at"])

        entry = locked_entries[alloc.wage_ledger_entry_id]
        entry.paid_amount = max(ZERO, round_money(entry.paid_amount - alloc.allocated_amount))
        _refresh_ledger_entry_status(entry)
        entry.save(update_fields=["paid_amount", "status", "updated_at"])

    orig.status = PaymentStatusChoices.REVERSED
    orig.reversed_by = actor
    orig.reversed_at = now_ts
    orig.reversal_reason = clean_reason
    orig.save(
        update_fields=["status", "reversed_by", "reversed_at", "reversal_reason", "updated_at"]
    )

    reversal_date = _local_today(company)
    reversal_tx = PaymentTransaction.objects.create(
        company=company,
        employee=orig.employee,
        advance=orig.advance,
        reversed_transaction=orig,
        receipt_number=_generate_receipt_number(reversal_date),
        payment_type=PaymentTypeChoices.PAYMENT_REVERSAL,
        payment_method=orig.payment_method,
        amount=orig.amount,
        payment_date=reversal_date,
        paid_at=now_ts,
        reference_number=orig.receipt_number,
        notes=f"Reversal of {orig.receipt_number}: {clean_reason}",
        reversal_reason=clean_reason,
        status=PaymentStatusChoices.POSTED,
        created_by=actor,
    )

    record_audit_event(
        action="PAYMENT_REVERSED",
        entity_type="PaymentTransaction",
        entity_id=orig.id,
        company=company,
        actor=actor,
        actor_role=actor_role,
        reason=clean_reason,
        after_state={
            "original_receipt": orig.receipt_number,
            "reversal_receipt": reversal_tx.receipt_number,
            "amount": str(orig.amount),
            "restored_allocations": len(active_allocations),
        },
        request=request,
    )

    return (
        _base_payment_queryset(company).get(id=orig.id),
        _base_payment_queryset(company).get(id=reversal_tx.id),
    )


def get_company_payment(*, company: Company, payment_id: UUID) -> PaymentTransaction:
    tx = _base_payment_queryset(company).filter(id=payment_id).first()
    if tx is None:
        raise NotFound("Payment transaction not found in this company.")
    return tx


def list_payments(
    *,
    company: Company,
    employee_id: UUID | None = None,
    branch_id: UUID | None = None,
    payment_type: str = "",
    payment_method: str = "",
    status_filter: str = "",
    date_from: date | None = None,
    date_to: date | None = None,
    search: str = "",
) -> QuerySet[PaymentTransaction]:
    qs = _base_payment_queryset(company)
    if employee_id is not None:
        qs = qs.filter(employee_id=employee_id)
    if branch_id is not None:
        qs = qs.filter(employee__primary_branch_id=branch_id)
    if payment_type.strip():
        qs = qs.filter(payment_type=payment_type.strip().upper())
    if payment_method.strip():
        qs = qs.filter(payment_method=payment_method.strip().upper())
    if status_filter.strip():
        qs = qs.filter(status=status_filter.strip().upper())
    if date_from is not None:
        qs = qs.filter(payment_date__gte=date_from)
    if date_to is not None:
        qs = qs.filter(payment_date__lte=date_to)
    if search.strip():
        term = search.strip()
        qs = qs.filter(
            Q(employee__full_name__icontains=term)
            | Q(employee__employee_code__icontains=term)
            | Q(receipt_number__icontains=term)
            | Q(reference_number__icontains=term)
        )
    return qs.order_by("-payment_date", "-created_at")


def compute_payment_totals(qs: QuerySet[PaymentTransaction]) -> dict[str, str]:
    wage_disbursed = ZERO
    advance_disbursed = ZERO
    reversed_total = ZERO
    for tx in qs:
        if tx.payment_type == PaymentTypeChoices.PAYMENT_REVERSAL:
            continue
        if tx.status == PaymentStatusChoices.REVERSED:
            reversed_total += tx.amount
        elif tx.payment_type == PaymentTypeChoices.ADVANCE_PAYMENT:
            advance_disbursed += tx.amount
        else:
            wage_disbursed += tx.amount
    return {
        "wage_disbursed": str(round_money(wage_disbursed)),
        "advance_disbursed": str(round_money(advance_disbursed)),
        "total_disbursed": str(round_money(wage_disbursed + advance_disbursed)),
        "reversed_total": str(round_money(reversed_total)),
    }


@transaction.atomic
def create_advance_request(
    *,
    company: Company,
    actor: User,
    actor_role: str,
    data: dict[str, Any],
    request: Any | None = None,
) -> AdvanceRequest:
    employee = (
        EmployeeProfile.objects.select_for_update()
        .select_related("primary_branch")
        .filter(company=company, id=data["employee_id"])
        .first()
    )
    if employee is None:
        raise NotFound("Employee not found in this company.")

    req_date = data.get("request_date") or _local_today(company)
    adv = AdvanceRequest.objects.create(
        company=company,
        employee=employee,
        requested_amount=round_money(Decimal(data["requested_amount"])),
        request_date=req_date,
        reason=str(data.get("reason", "")).strip(),
        notes=str(data.get("notes", "")).strip(),
        status=AdvanceStatusChoices.PENDING,
        requested_by=actor,
    )
    record_audit_event(
        action="ADVANCE_REQUEST_CREATED",
        entity_type="AdvanceRequest",
        entity_id=adv.id,
        company=company,
        actor=actor,
        actor_role=actor_role,
        after_state={
            "employee_id": str(employee.id),
            "requested_amount": str(adv.requested_amount),
        },
        request=request,
    )
    return (
        AdvanceRequest.objects.select_related(
            "employee",
            "employee__primary_branch",
            "requested_by",
            "approved_by",
        )
        .prefetch_related("recoveries")
        .get(id=adv.id)
    )


@transaction.atomic
def approve_or_reject_advance(
    *,
    company: Company,
    advance_id: UUID,
    actor: User,
    actor_role: str,
    data: dict[str, Any],
    request: Any | None = None,
) -> AdvanceRequest:
    adv = (
        AdvanceRequest.objects.select_for_update()
        .select_related("employee")
        .filter(company=company, id=advance_id)
        .first()
    )
    if adv is None:
        raise NotFound("Advance request not found in this company.")

    if adv.status != AdvanceStatusChoices.PENDING:
        raise ConflictPaymentError(
            f"Only PENDING advance requests can be approved or rejected (current: {adv.status})."
        )

    action = data.get("action", "APPROVE")
    notes = str(data.get("approval_notes", "")).strip()

    if action == "REJECT":
        adv.status = AdvanceStatusChoices.REJECTED
    else:
        approved_amt = round_money(Decimal(data.get("approved_amount") or adv.requested_amount))
        if approved_amt > adv.requested_amount:
            raise ValidationError(
                {
                    "approved_amount": [
                        f"Approved amount ({approved_amt}) cannot exceed requested "
                        f"amount ({adv.requested_amount})."
                    ]
                }
            )
        adv.approved_amount = approved_amt
        adv.status = AdvanceStatusChoices.APPROVED

    adv.approved_by = actor
    adv.approved_at = timezone.now()
    adv.approval_notes = notes
    adv.save(
        update_fields=[
            "approved_amount",
            "status",
            "approved_by",
            "approved_at",
            "approval_notes",
            "updated_at",
        ]
    )

    record_audit_event(
        action=f"ADVANCE_REQUEST_{action}D",
        entity_type="AdvanceRequest",
        entity_id=adv.id,
        company=company,
        actor=actor,
        actor_role=actor_role,
        after_state={
            "status": adv.status,
            "approved_amount": str(adv.approved_amount) if adv.approved_amount else None,
        },
        reason=notes,
        request=request,
    )
    return (
        AdvanceRequest.objects.select_related(
            "employee",
            "employee__primary_branch",
            "requested_by",
            "approved_by",
        )
        .prefetch_related("recoveries")
        .get(id=adv.id)
    )


@transaction.atomic
def recover_advance_via_deduction(
    *,
    company: Company,
    advance_id: UUID,
    actor: User,
    actor_role: str,
    data: dict[str, Any],
    request: Any | None = None,
) -> AdvanceRequest:
    adv = (
        AdvanceRequest.objects.select_for_update(of=("self",))
        .select_related("employee")
        .filter(company=company, id=advance_id)
        .first()
    )
    if adv is None:
        raise NotFound("Advance request not found in this company.")

    employee = (
        EmployeeProfile.objects.select_for_update()
        .filter(company=company, id=adv.employee_id)
        .first()
    )
    assert employee is not None

    if adv.status not in {
        AdvanceStatusChoices.DISBURSED,
        AdvanceStatusChoices.PARTIALLY_RECOVERED,
    }:
        raise ValidationError(
            {
                "non_field_errors": [
                    f"Only disbursed advances can be recovered (current status: {adv.status})."
                ]
            }
        )

    rec_amt = round_money(Decimal(data["amount"]))
    if rec_amt > adv.outstanding_advance:
        raise ValidationError(
            {
                "amount": [
                    f"Recovery amount ({rec_amt}) exceeds outstanding advance "
                    f"({adv.outstanding_advance})."
                ]
            }
        )

    emp_entries = WageLedgerEntry.objects.filter(company=company, employee=employee)
    emp_totals = compute_ledger_totals(emp_entries)
    available_unpaid_wages = Decimal(emp_totals["outstanding_balance"])
    if rec_amt > available_unpaid_wages:
        raise ValidationError(
            {
                "amount": [
                    f"Recovery deduction ({rec_amt}) exceeds employee's unpaid "
                    f"earned wages ({available_unpaid_wages})."
                ]
            }
        )

    rec_date = data.get("recovery_date") or _local_today(company)
    notes = str(data.get("notes", "")).strip()
    deduction = create_bonus_or_deduction_entry(
        company=company,
        actor=actor,
        actor_role=actor_role,
        entry_kind=WageTypeChoices.DEDUCTION,
        data={
            "employee_id": employee.id,
            "earning_date": rec_date,
            "amount": rec_amt,
            "description": notes or f"Advance recovery deduction (Advance {str(adv.id)[:8]})",
        },
        request=request,
    )

    AdvanceRecovery.objects.create(
        company=company,
        advance=adv,
        deduction_entry=deduction,
        recovered_amount=rec_amt,
        recovery_date=rec_date,
        notes=notes,
        created_by=actor,
    )

    adv.recovered_amount = round_money(adv.recovered_amount + rec_amt)
    adv.status = (
        AdvanceStatusChoices.RECOVERED
        if adv.outstanding_advance <= ZERO
        else AdvanceStatusChoices.PARTIALLY_RECOVERED
    )
    adv.save(update_fields=["recovered_amount", "status", "updated_at"])

    record_audit_event(
        action="ADVANCE_RECOVERED",
        entity_type="AdvanceRequest",
        entity_id=adv.id,
        company=company,
        actor=actor,
        actor_role=actor_role,
        after_state={
            "recovered_amount": str(rec_amt),
            "total_recovered": str(adv.recovered_amount),
            "outstanding_advance": str(adv.outstanding_advance),
            "deduction_entry_id": str(deduction.id),
        },
        reason=notes,
        request=request,
    )

    return (
        AdvanceRequest.objects.select_related(
            "employee",
            "employee__primary_branch",
            "requested_by",
            "approved_by",
        )
        .prefetch_related("recoveries")
        .get(id=adv.id)
    )


def list_advances(
    *,
    company: Company,
    employee_id: UUID | None = None,
    status_filter: str = "",
    search: str = "",
) -> QuerySet[AdvanceRequest]:
    qs = (
        AdvanceRequest.objects.select_related(
            "employee",
            "employee__primary_branch",
            "requested_by",
            "approved_by",
        )
        .prefetch_related("recoveries")
        .filter(company=company)
    )
    if employee_id is not None:
        qs = qs.filter(employee_id=employee_id)
    if status_filter.strip():
        qs = qs.filter(status=status_filter.strip().upper())
    if search.strip():
        term = search.strip()
        qs = qs.filter(
            Q(employee__full_name__icontains=term)
            | Q(employee__employee_code__icontains=term)
            | Q(reason__icontains=term)
        )
    return qs.order_by("-request_date", "-created_at")


def compute_advance_summary(qs: QuerySet[AdvanceRequest]) -> dict[str, Any]:
    total_disbursed = ZERO
    total_recovered = ZERO
    pending_count = 0
    for adv in qs:
        if adv.status == AdvanceStatusChoices.PENDING:
            pending_count += 1
        elif adv.status in {
            AdvanceStatusChoices.DISBURSED,
            AdvanceStatusChoices.PARTIALLY_RECOVERED,
            AdvanceStatusChoices.RECOVERED,
        }:
            total_disbursed += adv.disbursed_amount
            total_recovered += adv.recovered_amount
    return {
        "total_disbursed": str(round_money(total_disbursed)),
        "total_recovered": str(round_money(total_recovered)),
        "total_outstanding_advance": str(max(ZERO, round_money(total_disbursed - total_recovered))),
        "pending_count": pending_count,
    }
