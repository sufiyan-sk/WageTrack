import secrets
from typing import Any
from uuid import UUID

from django.db import transaction
from django.db.models import Count, Q, QuerySet
from django.utils.text import slugify
from rest_framework.exceptions import NotFound, ValidationError

from apps.accounts.constants import ADMIN_ACCESS_ROLES, ALL_ADMIN_PERMISSIONS
from apps.accounts.models import (
    AccountStatusChoices,
    CompanyMembership,
    MembershipStatusChoices,
    RoleChoices,
    User,
)
from apps.audit.services import record_audit_event
from apps.companies.models import (
    AttendancePolicy,
    Branch,
    BranchStatusChoices,
    Company,
    CompanySettings,
    CompanyStatusChoices,
)

ADMIN_ROLES = set(ADMIN_ACCESS_ROLES)


def _generate_unique_slug(name: str) -> str:
    base = slugify(name)[:80] or "company"
    candidate = base
    if not Company.objects.filter(slug=candidate).exists():
        return candidate
    for _ in range(10):
        candidate = f"{base[:72]}-{secrets.token_hex(3)}"
        if not Company.objects.filter(slug=candidate).exists():
            return candidate
    return f"company-{secrets.token_hex(6)}"


def _generate_branch_code(company: Company) -> str:
    existing = set(Branch.objects.filter(company=company).values_list("code", flat=True))
    index = len(existing) + 1
    while True:
        candidate = f"BR-{index:02d}"
        if candidate not in existing:
            return candidate
        index += 1


def annotate_company_queryset(qs: QuerySet[Company]) -> QuerySet[Company]:
    return qs.select_related("settings", "attendance_policy").annotate(
        branches_count=Count("branches", distinct=True),
        active_employees_count=Count(
            "employees",
            filter=Q(employees__employment_status="ACTIVE"),
            distinct=True,
        ),
    )


def list_user_companies(user: User) -> QuerySet[Company]:
    company_ids = CompanyMembership.objects.filter(
        user=user,
        is_active=True,
        status=MembershipStatusChoices.ACTIVE,
        company__is_active=True,
    ).values_list("company_id", flat=True)
    return annotate_company_queryset(
        Company.objects.filter(id__in=company_ids).order_by("created_at")
    )


def get_enriched_company(company_id: UUID) -> Company:
    company = annotate_company_queryset(Company.objects.filter(id=company_id)).first()
    if company is None:
        raise NotFound("Company not found.")
    return company


@transaction.atomic
def create_company_for_user(
    *,
    user: User,
    data: dict[str, Any],
    request: Any | None = None,
) -> Company:
    company = Company.objects.create(
        name=data["name"].strip(),
        slug=_generate_unique_slug(data["name"]),
        logo=data.get("logo"),
        industry=data.get("industry", "").strip(),
        phone=data.get("phone", "").strip(),
        email=data.get("email", "").strip().lower(),
        address=data.get("address", "").strip(),
        country=data.get("country", "India").strip() or "India",
        state=data.get("state", "").strip(),
        city=data.get("city", "").strip(),
        postal_code=data.get("postal_code", "").strip(),
        currency_code=data.get("currency_code", "INR"),
        timezone=data.get("timezone", "Asia/Kolkata"),
        default_language=data.get("default_language", "en"),
        status=CompanyStatusChoices.ACTIVE,
        is_active=True,
        created_by=user,
    )
    if user.account_status != AccountStatusChoices.ACTIVE:
        user.account_status = AccountStatusChoices.ACTIVE
        user.save(update_fields=["account_status", "updated_at"])

    CompanyMembership.objects.create(
        company=company,
        user=user,
        role=RoleChoices.COMPANY_OWNER,
        permissions=list(ALL_ADMIN_PERMISSIONS),
        status=MembershipStatusChoices.ACTIVE,
        is_active=True,
    )
    CompanySettings.objects.create(company=company)
    AttendancePolicy.objects.create(company=company)
    branch_name = data.get("primary_branch_name", "").strip() or company.name
    Branch.objects.create(
        company=company,
        name=branch_name,
        code="BR-01",
        address=company.address,
        city=company.city,
        state=company.state,
        postal_code=company.postal_code,
        is_primary=True,
        status=BranchStatusChoices.ACTIVE,
        is_active=True,
    )

    record_audit_event(
        action="COMPANY_CREATED",
        entity_type="Company",
        entity_id=company.id,
        company=company,
        actor=user,
        actor_role=RoleChoices.COMPANY_OWNER,
        after_state={"name": company.name, "currency_code": company.currency_code},
        request=request,
    )
    return get_enriched_company(company.id)


@transaction.atomic
def update_company_profile(
    *,
    company: Company,
    actor: User,
    actor_role: str,
    data: dict[str, Any],
    request: Any | None = None,
) -> Company:
    before = {
        "name": company.name,
        "timezone": company.timezone,
        "currency_code": company.currency_code,
        "status": company.status,
    }
    direct_fields = [
        "name",
        "industry",
        "phone",
        "email",
        "address",
        "country",
        "state",
        "city",
        "postal_code",
        "currency_code",
        "timezone",
        "default_language",
    ]
    for field in direct_fields:
        if field in data:
            val = data[field]
            if isinstance(val, str):
                val = val.strip()
                if field == "email":
                    val = val.lower()
            setattr(company, field, val)

    if "logo" in data and data["logo"] is not None:
        company.logo = data["logo"]
    if "status" in data:
        company.status = data["status"]
        company.is_active = data["status"] == CompanyStatusChoices.ACTIVE
    company.save()

    settings_data = data.get("settings")
    if settings_data:
        comp_settings, _ = CompanySettings.objects.get_or_create(company=company)
        for key, value in settings_data.items():
            setattr(comp_settings, key, value)
        comp_settings.save()

    policy_data = data.get("attendance_policy")
    if policy_data:
        policy, _ = AttendancePolicy.objects.get_or_create(company=company)
        for key, value in policy_data.items():
            setattr(policy, key, value)
        if policy.work_start_time >= policy.work_end_time:
            raise ValidationError(
                {"attendance_policy": {"work_end_time": ["Must be after work start time."]}}
            )
        policy.save()

    record_audit_event(
        action="COMPANY_UPDATED",
        entity_type="Company",
        entity_id=company.id,
        company=company,
        actor=actor,
        actor_role=actor_role,
        before_state=before,
        after_state={
            "name": company.name,
            "timezone": company.timezone,
            "currency_code": company.currency_code,
            "status": company.status,
        },
        request=request,
    )
    return get_enriched_company(company.id)


def list_company_branches(
    *,
    company: Company,
    user: User,
    membership: CompanyMembership,
    status_filter: str = "",
    is_active_filter: str = "",
    search: str = "",
) -> QuerySet[Branch]:
    qs = Branch.objects.filter(company=company).annotate(
        employees_count=Count(
            "primary_employees",
            filter=Q(primary_employees__employment_status="ACTIVE"),
            distinct=True,
        )
    )

    if membership.role not in ADMIN_ROLES:
        qs = qs.filter(
            is_active=True,
            branch_assignments__employee__user=user,
            branch_assignments__is_active=True,
        ).distinct()

    if status_filter:
        qs = qs.filter(status=status_filter.strip().upper())
    if is_active_filter.lower() in ("true", "1"):
        qs = qs.filter(is_active=True)
    elif is_active_filter.lower() in ("false", "0"):
        qs = qs.filter(is_active=False)

    if search.strip():
        q = search.strip()
        qs = qs.filter(
            Q(name__icontains=q) | Q(code__icontains=q) | Q(city__icontains=q)
        )

    return qs.order_by("-is_primary", "name")


def get_company_branch(*, company: Company, branch_id: UUID) -> Branch:
    branch = (
        Branch.objects.filter(company=company, id=branch_id)
        .annotate(
            employees_count=Count(
                "primary_employees",
                filter=Q(primary_employees__employment_status="ACTIVE"),
                distinct=True,
            )
        )
        .first()
    )
    if branch is None:
        raise NotFound("Branch not found.")
    return branch


@transaction.atomic
def create_branch(
    *,
    company: Company,
    actor: User,
    actor_role: str,
    data: dict[str, Any],
    request: Any | None = None,
) -> Branch:
    name = str(data.get("name", "")).strip()
    if not name:
        raise ValidationError({"name": ["Branch name is required."]})

    code = str(data.get("code", "")).strip().upper() or _generate_branch_code(company)
    if Branch.objects.filter(company=company, code=code).exists():
        raise ValidationError({"code": ["A branch with this code already exists in this company."]})

    is_primary = bool(data.get("is_primary", False))
    if is_primary:
        Branch.objects.filter(company=company, is_primary=True).update(is_primary=False)

    status_val = data.get("status", BranchStatusChoices.ACTIVE)
    if "is_active" in data and "status" not in data:
        status_val = (
            BranchStatusChoices.ACTIVE if data["is_active"] else BranchStatusChoices.INACTIVE
        )

    branch = Branch.objects.create(
        company=company,
        name=name,
        code=code,
        address=str(data.get("address", "")).strip(),
        city=str(data.get("city", "")).strip(),
        state=str(data.get("state", "")).strip(),
        postal_code=str(data.get("postal_code", "")).strip(),
        latitude=data.get("latitude"),
        longitude=data.get("longitude"),
        geofence_radius_meters=data.get("geofence_radius_meters", 200),
        is_primary=is_primary,
        status=status_val,
        is_active=status_val == BranchStatusChoices.ACTIVE,
    )

    record_audit_event(
        action="BRANCH_CREATED",
        entity_type="Branch",
        entity_id=branch.id,
        company=company,
        actor=actor,
        actor_role=actor_role,
        after_state={"name": branch.name, "code": branch.code, "status": branch.status},
        request=request,
    )
    return get_company_branch(company=company, branch_id=branch.id)


@transaction.atomic
def update_branch(
    *,
    company: Company,
    branch_id: UUID,
    actor: User,
    actor_role: str,
    data: dict[str, Any],
    request: Any | None = None,
) -> Branch:
    branch = get_company_branch(company=company, branch_id=branch_id)
    before = {
        "name": branch.name,
        "code": branch.code,
        "status": branch.status,
        "is_primary": branch.is_primary,
    }

    if "code" in data and data["code"]:
        new_code = data["code"].strip().upper()
        if Branch.objects.filter(company=company, code=new_code).exclude(id=branch.id).exists():
            raise ValidationError(
                {"code": ["A branch with this code already exists in this company."]}
            )
        branch.code = new_code

    for field in ("name", "address", "city", "state", "postal_code"):
        if field in data:
            val = str(data[field]).strip()
            if field == "name" and not val:
                raise ValidationError({"name": ["Branch name cannot be blank."]})
            setattr(branch, field, val)

    for field in ("latitude", "longitude", "geofence_radius_meters"):
        if field in data:
            setattr(branch, field, data[field])

    if data.get("is_primary") is True:
        Branch.objects.filter(company=company, is_primary=True).exclude(id=branch.id).update(
            is_primary=False
        )
        branch.is_primary = True
    elif data.get("is_primary") is False:
        branch.is_primary = False

    if "status" in data:
        branch.status = data["status"]
    elif "is_active" in data:
        branch.status = (
            BranchStatusChoices.ACTIVE if data["is_active"] else BranchStatusChoices.INACTIVE
        )

    branch.save()

    record_audit_event(
        action="BRANCH_UPDATED",
        entity_type="Branch",
        entity_id=branch.id,
        company=company,
        actor=actor,
        actor_role=actor_role,
        before_state=before,
        after_state={
            "name": branch.name,
            "code": branch.code,
            "status": branch.status,
            "is_primary": branch.is_primary,
        },
        request=request,
    )
    return get_company_branch(company=company, branch_id=branch.id)
