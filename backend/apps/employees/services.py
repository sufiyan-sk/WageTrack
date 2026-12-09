import re
from datetime import date
from typing import Any
from uuid import UUID

from django.db import transaction
from django.db.models import Prefetch, Q, QuerySet
from django.utils import timezone
from rest_framework.exceptions import NotFound, ValidationError

from apps.accounts.models import User
from apps.audit.services import record_audit_event
from apps.companies.models import Branch, Company
from apps.employees.models import (
    EmployeeBranchAssignment,
    EmployeeEmploymentHistory,
    EmployeeProfile,
    HistoryEventTypeChoices,
)


def _generate_employee_code(company: Company) -> str:
    codes = list(
        EmployeeProfile.objects.filter(company=company).values_list("employee_code", flat=True)
    )
    max_num = 0
    for code in codes:
        match = re.match(r"^EMP-(\d+)$", str(code).upper())
        if match:
            max_num = max(max_num, int(match.group(1)))
    existing = {c.upper() for c in codes}
    candidate_num = max(max_num + 1, len(codes) + 1)
    while True:
        candidate = f"EMP-{candidate_num:03d}"
        if candidate not in existing:
            return candidate
        candidate_num += 1


def _resolve_company_branches(
    *,
    company: Company,
    primary_branch_id: UUID,
    extra_branch_ids: list[UUID],
) -> tuple[Branch, list[Branch]]:
    primary_branch = Branch.objects.filter(company=company, id=primary_branch_id).first()
    if primary_branch is None:
        raise ValidationError(
            {"primary_branch_id": ["Selected primary branch does not belong to this company."]}
        )
    if not primary_branch.is_active:
        raise ValidationError({"primary_branch_id": ["Selected primary branch is inactive."]})

    requested_ids: list[UUID] = [primary_branch.id]
    for bid in extra_branch_ids:
        if bid not in requested_ids:
            requested_ids.append(bid)

    branch_map = {
        b.id: b for b in Branch.objects.filter(company=company, id__in=requested_ids)
    }
    if len(branch_map) != len(requested_ids):
        raise ValidationError(
            {"branch_ids": ["One or more selected branches do not exist in this company."]}
        )

    inactive_extra = [b.name for b in branch_map.values() if not b.is_active]
    if inactive_extra:
        raise ValidationError(
            {"branch_ids": [f"Inactive branch cannot be assigned: {', '.join(inactive_extra)}."]}
        )

    return primary_branch, [branch_map[bid] for bid in requested_ids]


def _sync_branch_assignments(
    *,
    company: Company,
    employee: EmployeeProfile,
    primary_branch: Branch,
    target_branches: list[Branch],
    effective_date: date,
) -> None:
    target_ids = {b.id for b in target_branches}
    active_rows = list(
        EmployeeBranchAssignment.objects.filter(
            company=company,
            employee=employee,
            is_active=True,
        )
    )
    active_by_branch = {row.branch_id: row for row in active_rows}

    for row in active_rows:
        if row.branch_id not in target_ids:
            row.is_active = False
            row.is_primary = False
            row.assigned_to = max(effective_date, row.assigned_from)
            row.save(update_fields=["is_active", "is_primary", "assigned_to", "updated_at"])

    for branch in target_branches:
        is_prim = branch.id == primary_branch.id
        existing_row = active_by_branch.get(branch.id)
        if existing_row is not None:
            if existing_row.is_primary != is_prim:
                existing_row.is_primary = is_prim
                existing_row.save(update_fields=["is_primary", "updated_at"])
        else:
            EmployeeBranchAssignment.objects.create(
                company=company,
                employee=employee,
                branch=branch,
                is_primary=is_prim,
                assigned_from=effective_date,
                is_active=True,
            )


def _base_employee_queryset(company: Company) -> QuerySet[EmployeeProfile]:
    return (
        EmployeeProfile.objects.filter(company=company)
        .select_related("primary_branch")
        .prefetch_related(
            Prefetch(
                "branch_assignments",
                queryset=EmployeeBranchAssignment.objects.select_related("branch").order_by(
                    "-is_primary", "-is_active", "branch__name"
                ),
            ),
            Prefetch(
                "employment_history",
                queryset=EmployeeEmploymentHistory.objects.select_related("changed_by"),
            ),
        )
    )


def list_employees(
    *,
    company: Company,
    search: str = "",
    branch_id: UUID | None = None,
    status_filter: str = "",
    department: str = "",
    ordering: str = "full_name",
) -> QuerySet[EmployeeProfile]:
    qs = _base_employee_queryset(company)

    if branch_id is not None:
        qs = qs.filter(
            Q(primary_branch_id=branch_id)
            | Q(
                branch_assignments__branch_id=branch_id,
                branch_assignments__is_active=True,
            )
        ).distinct()

    if status_filter.strip():
        qs = qs.filter(employment_status=status_filter.strip().upper())

    if department.strip():
        qs = qs.filter(department__iexact=department.strip())

    if search.strip():
        term = search.strip()
        qs = qs.filter(
            Q(full_name__icontains=term)
            | Q(employee_code__icontains=term)
            | Q(phone__icontains=term)
            | Q(email__icontains=term)
            | Q(designation__icontains=term)
            | Q(department__icontains=term)
        )

    allowed_orderings = {
        "full_name",
        "-full_name",
        "employee_code",
        "-employee_code",
        "joining_date",
        "-joining_date",
        "created_at",
        "-created_at",
    }
    order_field = ordering if ordering in allowed_orderings else "full_name"
    return qs.order_by(order_field, "-created_at")


def get_company_employee(*, company: Company, employee_id: UUID) -> EmployeeProfile:
    employee = _base_employee_queryset(company).filter(id=employee_id).first()
    if employee is None:
        raise NotFound("Employee not found.")
    return employee


@transaction.atomic
def create_employee(
    *,
    company: Company,
    actor: User,
    actor_role: str,
    data: dict[str, Any],
    request: Any | None = None,
) -> EmployeeProfile:
    raw_code = str(data.get("employee_code", "")).strip().upper()
    employee_code = raw_code or _generate_employee_code(company)
    if EmployeeProfile.objects.filter(company=company, employee_code=employee_code).exists():
        raise ValidationError(
            {"employee_code": ["An employee with this code already exists in this company."]}
        )

    phone = data["phone"]
    if EmployeeProfile.objects.filter(company=company, phone=phone).exists():
        raise ValidationError(
            {"phone": ["An employee with this phone number already exists in this company."]}
        )

    primary_branch, target_branches = _resolve_company_branches(
        company=company,
        primary_branch_id=data["primary_branch_id"],
        extra_branch_ids=list(data.get("branch_ids") or []),
    )

    joining_date = data.get("joining_date") or timezone.localdate()
    employee = EmployeeProfile.objects.create(
        company=company,
        employee_code=employee_code,
        full_name=data["full_name"].strip(),
        phone=phone,
        email=str(data.get("email", "")).strip().lower(),
        address=str(data.get("address", "")).strip(),
        profile_photo=data.get("profile_photo"),
        joining_date=joining_date,
        designation=str(data.get("designation", "")).strip(),
        department=str(data.get("department", "")).strip(),
        primary_branch=primary_branch,
        employment_status=data.get("employment_status", "ACTIVE"),
        payment_schedule=data.get("payment_schedule", "MONTHLY"),
        emergency_contact_name=str(data.get("emergency_contact_name", "")).strip(),
        emergency_contact_phone=str(data.get("emergency_contact_phone", "")).strip(),
        emergency_contact_relation=str(data.get("emergency_contact_relation", "")).strip(),
        created_by=actor,
    )

    _sync_branch_assignments(
        company=company,
        employee=employee,
        primary_branch=primary_branch,
        target_branches=target_branches,
        effective_date=joining_date,
    )

    EmployeeEmploymentHistory.objects.create(
        company=company,
        employee=employee,
        event_type=HistoryEventTypeChoices.JOINED,
        effective_date=joining_date,
        new_value={
            "employee_code": employee.employee_code,
            "designation": employee.designation,
            "department": employee.department,
            "primary_branch": primary_branch.name,
            "branches": [b.name for b in target_branches],
            "employment_status": employee.employment_status,
        },
        notes="Initial employee onboarding record created.",
        changed_by=actor,
    )

    record_audit_event(
        action="EMPLOYEE_CREATED",
        entity_type="EmployeeProfile",
        entity_id=employee.id,
        company=company,
        actor=actor,
        actor_role=actor_role,
        after_state={
            "employee_code": employee.employee_code,
            "full_name": employee.full_name,
            "primary_branch": primary_branch.name,
        },
        request=request,
    )
    return get_company_employee(company=company, employee_id=employee.id)


@transaction.atomic
def update_employee(
    *,
    company: Company,
    employee_id: UUID,
    actor: User,
    actor_role: str,
    data: dict[str, Any],
    request: Any | None = None,
) -> EmployeeProfile:
    employee = get_company_employee(company=company, employee_id=employee_id)
    today = timezone.localdate()
    notes = str(data.get("notes", "")).strip()

    before_state = {
        "employee_code": employee.employee_code,
        "full_name": employee.full_name,
        "designation": employee.designation,
        "department": employee.department,
        "primary_branch": employee.primary_branch.name,
        "employment_status": employee.employment_status,
    }

    if "employee_code" in data:
        new_code = str(data["employee_code"]).strip().upper()
        if not new_code:
            raise ValidationError({"employee_code": ["Employee code cannot be blank."]})
        if (
            EmployeeProfile.objects.filter(company=company, employee_code=new_code)
            .exclude(id=employee.id)
            .exists()
        ):
            raise ValidationError(
                {"employee_code": ["An employee with this code already exists in this company."]}
            )
        employee.employee_code = new_code

    if "phone" in data:
        new_phone = data["phone"]
        if (
            EmployeeProfile.objects.filter(company=company, phone=new_phone)
            .exclude(id=employee.id)
            .exists()
        ):
            raise ValidationError(
                {"phone": ["An employee with this phone number already exists in this company."]}
            )
        employee.phone = new_phone

    text_fields = [
        "full_name",
        "email",
        "address",
        "designation",
        "department",
        "emergency_contact_name",
        "emergency_contact_phone",
        "emergency_contact_relation",
    ]
    for field in text_fields:
        if field in data:
            val = str(data[field]).strip()
            if field == "full_name" and not val:
                raise ValidationError({"full_name": ["Full name cannot be blank."]})
            if field == "email":
                val = val.lower()
            setattr(employee, field, val)

    for direct_field in ("joining_date", "payment_schedule", "employment_status"):
        if direct_field in data:
            setattr(employee, direct_field, data[direct_field])

    if "profile_photo" in data and data["profile_photo"] is not None:
        employee.profile_photo = data["profile_photo"]

    branches_changed = False
    if "primary_branch_id" in data or "branch_ids" in data:
        target_primary_id = data.get("primary_branch_id", employee.primary_branch_id)
        if "branch_ids" in data:
            extra_ids = list(data["branch_ids"] or [])
        else:
            extra_ids = [
                a.branch_id
                for a in employee.branch_assignments.all()
                if a.is_active and a.branch_id != target_primary_id
            ]
        old_branch_ids = {
            a.branch_id for a in employee.branch_assignments.all() if a.is_active
        }
        old_primary_id = employee.primary_branch_id

        primary_branch, target_branches = _resolve_company_branches(
            company=company,
            primary_branch_id=target_primary_id,
            extra_branch_ids=extra_ids,
        )
        employee.primary_branch = primary_branch
        employee.save()
        _sync_branch_assignments(
            company=company,
            employee=employee,
            primary_branch=primary_branch,
            target_branches=target_branches,
            effective_date=today,
        )
        new_branch_ids = {b.id for b in target_branches}
        branches_changed = (old_primary_id != primary_branch.id) or (
            old_branch_ids != new_branch_ids
        )
        if branches_changed:
            EmployeeEmploymentHistory.objects.create(
                company=company,
                employee=employee,
                event_type=HistoryEventTypeChoices.BRANCH_CHANGED,
                effective_date=today,
                previous_value={"primary_branch": before_state["primary_branch"]},
                new_value={
                    "primary_branch": primary_branch.name,
                    "branches": [b.name for b in target_branches],
                },
                notes=notes or "Branch assignment updated.",
                changed_by=actor,
            )
    else:
        employee.save()

    role_changed = (
        before_state["designation"] != employee.designation
        or before_state["department"] != employee.department
    )
    if role_changed:
        EmployeeEmploymentHistory.objects.create(
            company=company,
            employee=employee,
            event_type=HistoryEventTypeChoices.ROLE_CHANGED,
            effective_date=today,
            previous_value={
                "designation": before_state["designation"],
                "department": before_state["department"],
            },
            new_value={
                "designation": employee.designation,
                "department": employee.department,
            },
            notes=notes or "Designation or department updated.",
            changed_by=actor,
        )

    if before_state["employment_status"] != employee.employment_status:
        EmployeeEmploymentHistory.objects.create(
            company=company,
            employee=employee,
            event_type=HistoryEventTypeChoices.STATUS_CHANGED,
            effective_date=today,
            previous_value={"employment_status": before_state["employment_status"]},
            new_value={"employment_status": employee.employment_status},
            notes=notes or "Employment status updated.",
            changed_by=actor,
        )

    if (
        not branches_changed
        and not role_changed
        and before_state["employment_status"] == employee.employment_status
    ):
        EmployeeEmploymentHistory.objects.create(
            company=company,
            employee=employee,
            event_type=HistoryEventTypeChoices.PROFILE_UPDATED,
            effective_date=today,
            previous_value={"full_name": before_state["full_name"]},
            new_value={"full_name": employee.full_name},
            notes=notes or "Employee profile details updated.",
            changed_by=actor,
        )

    record_audit_event(
        action="EMPLOYEE_UPDATED",
        entity_type="EmployeeProfile",
        entity_id=employee.id,
        company=company,
        actor=actor,
        actor_role=actor_role,
        before_state=before_state,
        after_state={
            "employee_code": employee.employee_code,
            "full_name": employee.full_name,
            "designation": employee.designation,
            "department": employee.department,
            "primary_branch": employee.primary_branch.name,
            "employment_status": employee.employment_status,
        },
        request=request,
    )
    return get_company_employee(company=company, employee_id=employee.id)


@transaction.atomic
def update_employee_status(
    *,
    company: Company,
    employee_id: UUID,
    new_status: str,
    reason: str,
    effective_date: date,
    actor: User,
    actor_role: str,
    request: Any | None = None,
) -> EmployeeProfile:
    employee = get_company_employee(company=company, employee_id=employee_id)
    prev_status = employee.employment_status
    cleaned_reason = reason.strip()

    if prev_status != new_status:
        employee.employment_status = new_status
        employee.save(update_fields=["employment_status", "updated_at"])

        EmployeeEmploymentHistory.objects.create(
            company=company,
            employee=employee,
            event_type=HistoryEventTypeChoices.STATUS_CHANGED,
            effective_date=effective_date,
            previous_value={"employment_status": prev_status},
            new_value={"employment_status": new_status},
            notes=cleaned_reason or f"Status changed from {prev_status} to {new_status}.",
            changed_by=actor,
        )

        record_audit_event(
            action="EMPLOYEE_STATUS_UPDATED",
            entity_type="EmployeeProfile",
            entity_id=employee.id,
            company=company,
            actor=actor,
            actor_role=actor_role,
            before_state={"employment_status": prev_status},
            after_state={"employment_status": new_status},
            reason=cleaned_reason,
            request=request,
        )

    return get_company_employee(company=company, employee_id=employee.id)


def list_employee_history(
    *,
    company: Company,
    employee_id: UUID,
) -> QuerySet[EmployeeEmploymentHistory]:
    employee = get_company_employee(company=company, employee_id=employee_id)
    return EmployeeEmploymentHistory.objects.filter(
        company=company, employee=employee
    ).select_related("changed_by")
