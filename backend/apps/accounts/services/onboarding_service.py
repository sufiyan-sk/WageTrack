import os
import re
import secrets
from decimal import Decimal
from typing import Any
from uuid import UUID

from django.core.files.storage import default_storage
from django.db import transaction
from django.utils.text import slugify
from rest_framework import status
from rest_framework.exceptions import APIException, PermissionDenied, ValidationError
from rest_framework_simplejwt.tokens import RefreshToken

from apps.accounts.models import (
    AccountStatusChoices,
    CompanyMembership,
    MembershipStatusChoices,
    OnboardingDraft,
    OnboardingStepChoices,
    RoleChoices,
    User,
)
from apps.accounts.services.auth_service import build_user_profile_payload
from apps.audit.services import record_audit_event
from apps.companies.models import (
    AttendancePolicy,
    Branch,
    BranchStatusChoices,
    Company,
    CompanySettings,
    CompanyStatusChoices,
)

PHONE_REGEX = re.compile(r"^\+?[1-9]\d{7,14}$")


class OnboardingConflictError(APIException):
    status_code = status.HTTP_409_CONFLICT
    default_detail = "Company onboarding has already been completed."
    default_code = "ONBOARDING_ALREADY_COMPLETED"


def _normalize_phone(phone: str) -> str:
    cleaned = re.sub(r"[\s\-()]", "", phone.strip())
    if not PHONE_REGEX.match(cleaned):
        raise ValidationError({"phone": ["Enter a valid mobile number (e.g. +919820144120)."]})
    return cleaned


def _generate_unique_company_slug(name: str) -> str:
    base = slugify(name)[:80] or "company"
    candidate = base
    if not Company.objects.filter(slug=candidate).exists():
        return candidate
    for _ in range(10):
        suffix = secrets.token_hex(3)
        candidate = f"{base[:72]}-{suffix}"
        if not Company.objects.filter(slug=candidate).exists():
            return candidate
    return f"company-{secrets.token_hex(6)}"


def _get_or_create_draft(user: User) -> OnboardingDraft:
    if not user.is_email_verified or not user.email:
        raise PermissionDenied("Verified email is required for onboarding.")
    if user.role == RoleChoices.EMPLOYEE:
        raise PermissionDenied("Employees cannot create companies via onboarding.")

    draft, _ = OnboardingDraft.objects.get_or_create(
        user=user,
        defaults={
            "verified_email": user.email,
            "current_step": OnboardingStepChoices.ADMIN_DETAILS,
        },
    )
    return draft


def get_onboarding_status(*, user: User) -> dict[str, Any]:
    draft = _get_or_create_draft(user)
    return {
        "verified_email": draft.verified_email,
        "has_password": user.has_usable_password(),
        "current_step": draft.current_step,
        "admin_details": draft.admin_details,
        "company_details": draft.company_details,
        "branches_data": draft.branches_data,
        "completed": draft.completed_company_id is not None,
        "completed_company_id": (
            str(draft.completed_company_id) if draft.completed_company_id else None
        ),
    }


@transaction.atomic
def save_admin_details(
    *,
    user: User,
    first_name: str,
    last_name: str,
    phone: str,
    profile_image: Any | None = None,
    request: Any | None = None,
) -> dict[str, Any]:
    draft = _get_or_create_draft(user)
    if draft.completed_company_id is not None:
        raise OnboardingConflictError()

    normalized_phone = _normalize_phone(phone)
    phone_taken = User.objects.filter(phone=normalized_phone).exclude(id=user.id).exists()
    if phone_taken:
        raise ValidationError({"phone": ["This mobile number is already linked to another user."]})

    user.first_name = first_name.strip()
    user.last_name = last_name.strip()
    user.full_name = f"{user.first_name} {user.last_name}".strip()
    user.phone = normalized_phone
    if profile_image is not None:
        user.profile_image = profile_image
    user.save()

    draft.admin_details = {
        "first_name": user.first_name,
        "last_name": user.last_name,
        "phone": user.phone,
        "verified_email": draft.verified_email,
    }
    if draft.current_step == OnboardingStepChoices.ADMIN_DETAILS:
        draft.current_step = OnboardingStepChoices.COMPANY_DETAILS
    draft.save()

    record_audit_event(
        action="ONBOARDING_ADMIN_DETAILS_SAVED",
        entity_type="OnboardingDraft",
        entity_id=draft.id,
        actor=user,
        actor_role=user.role,
        request=request,
    )
    return get_onboarding_status(user=user)


@transaction.atomic
def save_company_details(
    *,
    user: User,
    data: dict[str, Any],
    logo: Any | None = None,
    request: Any | None = None,
) -> dict[str, Any]:
    draft = _get_or_create_draft(user)
    if draft.completed_company_id is not None:
        raise OnboardingConflictError()

    company_phone = _normalize_phone(data["phone"])
    payload = {
        "company_name": data["company_name"].strip(),
        "industry": data.get("industry", "").strip(),
        "phone": company_phone,
        "email": data.get("email", "").strip().lower(),
        "address": data["address"].strip(),
        "country": data.get("country", "India").strip() or "India",
        "state": data["state"].strip(),
        "city": data["city"].strip(),
        "postal_code": data["postal_code"].strip(),
        "timezone": data.get("timezone", "Asia/Kolkata").strip() or "Asia/Kolkata",
        "currency_code": (data.get("currency_code", "INR").strip() or "INR").upper(),
    }
    if logo is not None:
        safe_name = os.path.basename(logo.name) or "company_logo.jpg"
        saved_path = default_storage.save(f"company_logos/{user.id}/{safe_name}", logo)
        payload["logo_storage_path"] = saved_path
    elif isinstance(draft.company_details, dict) and draft.company_details.get("logo_storage_path"):
        payload["logo_storage_path"] = draft.company_details["logo_storage_path"]

    draft.company_details = payload
    if draft.current_step in (
        OnboardingStepChoices.ADMIN_DETAILS,
        OnboardingStepChoices.COMPANY_DETAILS,
    ):
        draft.current_step = OnboardingStepChoices.BRANCHES
    draft.save()

    record_audit_event(
        action="ONBOARDING_COMPANY_DETAILS_SAVED",
        entity_type="OnboardingDraft",
        entity_id=draft.id,
        actor=user,
        actor_role=user.role,
        request=request,
    )
    return get_onboarding_status(user=user)


@transaction.atomic
def save_branches_setup(
    *,
    user: User,
    has_multiple_branches: bool,
    branches: list[dict[str, Any]],
    request: Any | None = None,
) -> dict[str, Any]:
    draft = _get_or_create_draft(user)
    if draft.completed_company_id is not None:
        raise OnboardingConflictError()

    normalized_branches: list[dict[str, Any]] = []
    if has_multiple_branches:
        if not branches:
            raise ValidationError(
                {"branches": ["Add at least one branch when multiple branches is selected."]}
            )
        for idx, br in enumerate(branches):
            lat = br.get("latitude")
            lng = br.get("longitude")
            normalized_branches.append(
                {
                    "name": br["name"].strip(),
                    "address": br.get("address", "").strip(),
                    "city": br.get("city", "").strip(),
                    "state": br.get("state", "").strip(),
                    "postal_code": br.get("postal_code", "").strip(),
                    "latitude": str(lat) if lat is not None else None,
                    "longitude": str(lng) if lng is not None else None,
                    "is_primary": idx == 0,
                }
            )
    else:
        company_info = draft.company_details
        default_name = company_info.get("company_name") or "Main Branch"
        normalized_branches = [
            {
                "name": default_name,
                "address": company_info.get("address", ""),
                "city": company_info.get("city", ""),
                "state": company_info.get("state", ""),
                "postal_code": company_info.get("postal_code", ""),
                "latitude": None,
                "longitude": None,
                "is_primary": True,
            }
        ]

    draft.branches_data = {
        "has_multiple_branches": has_multiple_branches,
        "branches": normalized_branches,
    }
    draft.current_step = OnboardingStepChoices.REVIEW
    draft.save()

    record_audit_event(
        action="ONBOARDING_BRANCHES_SAVED",
        entity_type="OnboardingDraft",
        entity_id=draft.id,
        actor=user,
        actor_role=user.role,
        request=request,
    )
    return get_onboarding_status(user=user)


def _issue_full_owner_tokens(
    user: User,
    company: Company,
    membership: CompanyMembership,
) -> dict[str, Any]:
    refresh = RefreshToken.for_user(user)
    refresh["role"] = membership.role
    refresh["company_id"] = str(company.id)
    refresh["token_scope"] = "full"

    company_summary = {
        "id": str(company.id),
        "name": company.name,
        "slug": company.slug,
        "currency_code": company.currency_code,
        "timezone": company.timezone,
        "role": membership.role,
    }

    return {
        "access": str(refresh.access_token),
        "refresh": str(refresh),
        "onboarding_required": False,
        "requires_company_selection": False,
        "memberships": [company_summary],
        "user": build_user_profile_payload(user, membership=membership),
        "company": {
            "id": str(company.id),
            "name": company.name,
            "slug": company.slug,
            "country": company.country,
            "currency_code": company.currency_code,
            "timezone": company.timezone,
        },
        "branches_count": company.branches.count(),
    }


@transaction.atomic
def complete_onboarding(
    *,
    user: User,
    idempotency_key: UUID | None = None,
    logo: Any | None = None,
    admin_details_override: dict[str, Any] | None = None,
    company_details_override: dict[str, Any] | None = None,
    branches_override: dict[str, Any] | None = None,
    request: Any | None = None,
) -> dict[str, Any]:
    """Atomically activate User and create Company, Owner Membership, Branches & Settings."""
    locked_user = User.objects.select_for_update().get(id=user.id)

    if not locked_user.is_email_verified:
        raise PermissionDenied("Email must be verified before completing onboarding.")
    if locked_user.role == RoleChoices.EMPLOYEE:
        raise PermissionDenied("Employees cannot create companies through onboarding.")
    if not locked_user.has_usable_password():
        raise ValidationError({"password": ["Set a strong password before completing onboarding."]})

    draft = (
        OnboardingDraft.objects.select_for_update()
        .filter(user=locked_user)
        .first()
    )
    if draft is None:
        draft = OnboardingDraft.objects.create(
            user=locked_user,
            verified_email=locked_user.email or "",
            current_step=OnboardingStepChoices.ADMIN_DETAILS,
        )

    # Idempotency & duplicate company creation prevention
    if draft.completed_company_id is not None:
        if idempotency_key is not None and draft.idempotency_key == idempotency_key:
            company = Company.objects.get(id=draft.completed_company_id)
            membership = CompanyMembership.objects.get(company=company, user=locked_user)
            return _issue_full_owner_tokens(locked_user, company, membership)
        raise OnboardingConflictError(
            "Company onboarding has already been completed for this account."
        )

    if admin_details_override:
        draft.admin_details = {
            **draft.admin_details,
            **admin_details_override,
        }
    if company_details_override:
        draft.company_details = {
            **draft.company_details,
            **company_details_override,
        }
    if branches_override:
        draft.branches_data = branches_override

    admin_info = draft.admin_details
    company_info = draft.company_details

    required_admin = ("first_name", "phone")
    for field in required_admin:
        if not str(admin_info.get(field, "")).strip():
            raise ValidationError({field: [f"{field.replace('_', ' ').title()} is required."]})

    required_company = ("company_name", "phone", "address", "state", "city", "postal_code")
    for field in required_company:
        if not str(company_info.get(field, "")).strip():
            raise ValidationError({field: [f"{field.replace('_', ' ').title()} is required."]})

    normalized_admin_phone = _normalize_phone(str(admin_info["phone"]))
    normalized_company_phone = _normalize_phone(str(company_info["phone"]))

    # Update User account as active company owner (never trusting client-sent role)
    locked_user.first_name = str(admin_info["first_name"]).strip()
    locked_user.last_name = str(admin_info.get("last_name", "")).strip()
    locked_user.full_name = f"{locked_user.first_name} {locked_user.last_name}".strip()
    locked_user.phone = normalized_admin_phone
    locked_user.role = RoleChoices.COMPANY_OWNER
    locked_user.account_status = AccountStatusChoices.ACTIVE
    locked_user.is_active = True
    locked_user.save()

    company_name = str(company_info["company_name"]).strip()
    saved_logo_path = company_info.get("logo_storage_path")
    company = Company.objects.create(
        name=company_name,
        slug=_generate_unique_company_slug(company_name),
        logo=logo if logo is not None else saved_logo_path,
        industry=str(company_info.get("industry", "")).strip(),
        phone=normalized_company_phone,
        email=str(company_info.get("email", "")).strip().lower(),
        address=str(company_info["address"]).strip(),
        country=str(company_info.get("country", "India")).strip() or "India",
        state=str(company_info["state"]).strip(),
        city=str(company_info["city"]).strip(),
        postal_code=str(company_info["postal_code"]).strip(),
        currency_code=(str(company_info.get("currency_code", "INR")).strip() or "INR").upper(),
        timezone=str(company_info.get("timezone", "Asia/Kolkata")).strip() or "Asia/Kolkata",
        status=CompanyStatusChoices.ACTIVE,
        is_active=True,
        created_by=locked_user,
    )

    membership = CompanyMembership.objects.create(
        company=company,
        user=locked_user,
        role=RoleChoices.COMPANY_OWNER,
        status=MembershipStatusChoices.ACTIVE,
        is_active=True,
    )

    branches_payload = draft.branches_data.get("branches") or []
    if not branches_payload:
        branches_payload = [
            {
                "name": company.name,
                "address": company.address,
                "city": company.city,
                "state": company.state,
                "postal_code": company.postal_code,
                "latitude": None,
                "longitude": None,
                "is_primary": True,
            }
        ]

    for idx, br in enumerate(branches_payload, start=1):
        lat = br.get("latitude")
        lng = br.get("longitude")
        Branch.objects.create(
            company=company,
            name=str(br["name"]).strip(),
            code=f"BR-{idx:03d}",
            address=str(br.get("address", "")).strip(),
            city=str(br.get("city", "")).strip(),
            state=str(br.get("state", "")).strip(),
            postal_code=str(br.get("postal_code", "")).strip(),
            latitude=Decimal(str(lat)) if lat not in (None, "") else None,
            longitude=Decimal(str(lng)) if lng not in (None, "") else None,
            is_primary=bool(br.get("is_primary", idx == 1)),
            status=BranchStatusChoices.ACTIVE,
            is_active=True,
        )

    CompanySettings.objects.create(company=company)
    AttendancePolicy.objects.create(company=company)

    draft.current_step = OnboardingStepChoices.COMPLETED
    draft.completed_company = company
    if idempotency_key is not None:
        draft.idempotency_key = idempotency_key
    draft.save()

    record_audit_event(
        action="COMPANY_CREATED",
        entity_type="Company",
        entity_id=company.id,
        company=company,
        actor=locked_user,
        actor_role=RoleChoices.COMPANY_OWNER,
        after_state={
            "company_name": company.name,
            "branches_count": len(branches_payload),
        },
        request=request,
    )

    return _issue_full_owner_tokens(locked_user, company, membership)
