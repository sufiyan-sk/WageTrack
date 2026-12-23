from __future__ import annotations

import hashlib
import secrets
from datetime import timedelta
from typing import Any
from uuid import UUID

from django.conf import settings
from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import transaction
from django.utils import timezone
from rest_framework import status as drf_status
from rest_framework.exceptions import (
    APIException,
    AuthenticationFailed,
    NotFound,
    PermissionDenied,
    ValidationError,
)

from apps.accounts.constants import (
    ADMIN_ACCESS_ROLES,
    ALL_ADMIN_PERMISSION_SET,
    DEFAULT_ROLE_PERMISSIONS,
    INVITABLE_ADMIN_ROLES,
)
from apps.accounts.models import (
    AccountStatusChoices,
    CompanyInvitation,
    CompanyMembership,
    InvitationStatusChoices,
    MembershipStatusChoices,
    RoleChoices,
    User,
)
from apps.accounts.services.auth_service import (
    _issue_full_session,
    revoke_company_sessions_for_user,
)
from apps.accounts.services.email_service import dispatch_invitation_email
from apps.accounts.services.otp_service import normalize_email
from apps.audit.services import record_audit_event
from apps.companies.models import Company

UserModel = get_user_model()
INVITATION_EXPIRY_HOURS = 72


class DuplicateInvitationError(APIException):
    status_code = drf_status.HTTP_409_CONFLICT
    default_detail = "A pending invitation already exists for this email in your company."
    default_code = "DUPLICATE_INVITATION"


def _hash_invitation_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def _mask_email(email: str) -> str:
    if "@" not in email:
        return email
    local, domain = email.split("@", 1)
    if len(local) <= 2:
        masked_local = local[0] + "*"
    else:
        masked_local = local[:2] + "*" * max(2, len(local) - 2)
    return f"{masked_local}@{domain}"


def _build_invite_link(raw_token: str) -> str:
    base = getattr(settings, "ADMIN_APP_INVITE_BASE_URL", "wagetrack-admin://accept-invite")
    sep = "&" if "?" in base else "?"
    return f"{base}{sep}token={raw_token}"


def _resolve_and_validate_permissions(
    *,
    role: str,
    requested_permissions: list[str] | None,
    actor_membership: CompanyMembership,
) -> list[str]:
    if role not in INVITABLE_ADMIN_ROLES:
        raise ValidationError({"role": ["Role must be ADMIN, MANAGER, or ACCOUNTANT."]})

    if requested_permissions is None:
        perms = list(DEFAULT_ROLE_PERMISSIONS.get(role, []))
    else:
        perms = sorted({str(p).strip() for p in requested_permissions if str(p).strip()})

    invalid = [p for p in perms if p not in ALL_ADMIN_PERMISSION_SET]
    if invalid:
        raise ValidationError({"permissions": [f"Unknown permission(s): {', '.join(invalid)}"]})

    if actor_membership.role != RoleChoices.COMPANY_OWNER:
        actor_perms = set(actor_membership.effective_permissions)
        disallowed = [p for p in perms if p not in actor_perms]
        if disallowed:
            raise PermissionDenied(
                f"Cannot grant permission(s) you do not hold: {', '.join(disallowed)}"
            )
        if "admins.manage" in perms:
            raise PermissionDenied("Only the Company Owner can grant admin management access.")

    return perms


def _expire_stale_invitations(company: Company) -> None:
    CompanyInvitation.objects.filter(
        company=company,
        status=InvitationStatusChoices.PENDING,
        expires_at__lte=timezone.now(),
    ).update(status=InvitationStatusChoices.EXPIRED)


def list_company_admins_and_invitations(company: Company) -> dict[str, Any]:
    _expire_stale_invitations(company)
    memberships = list(
        CompanyMembership.objects.select_related("user", "invited_by")
        .filter(company=company, role__in=list(ADMIN_ACCESS_ROLES))
        .order_by("created_at")
    )
    invitations = list(
        CompanyInvitation.objects.select_related("invited_by", "accepted_by")
        .filter(company=company)
        .order_by("-created_at")
    )
    return {
        "admins": memberships,
        "invitations": invitations,
    }


@transaction.atomic
def create_admin_invitation(
    *,
    company: Company,
    actor: User,
    actor_membership: CompanyMembership,
    data: dict[str, Any],
    request: Any | None = None,
) -> CompanyInvitation:
    _expire_stale_invitations(company)
    email = normalize_email(data["email"])
    role = str(data["role"]).strip().upper()
    full_name = str(data["full_name"]).strip()
    phone = str(data.get("phone", "") or "").strip()

    permissions = _resolve_and_validate_permissions(
        role=role,
        requested_permissions=data.get("permissions"),
        actor_membership=actor_membership,
    )

    existing_member = (
        CompanyMembership.objects.select_related("user")
        .filter(company=company, user__email__iexact=email)
        .first()
    )
    if existing_member is not None and existing_member.is_active:
        raise ValidationError(
            {"email": ["This user is already an active member of your company."]}
        )

    pending_exists = CompanyInvitation.objects.filter(
        company=company,
        email__iexact=email,
        status=InvitationStatusChoices.PENDING,
    ).exists()
    if pending_exists:
        raise DuplicateInvitationError()

    raw_token = secrets.token_urlsafe(32)
    now = timezone.now()
    inv = CompanyInvitation.objects.create(
        company=company,
        invited_by=actor,
        email=email,
        phone=phone,
        full_name=full_name,
        role=role,
        permissions=permissions,
        token_hash=_hash_invitation_token(raw_token),
        status=InvitationStatusChoices.PENDING,
        expires_at=now + timedelta(hours=INVITATION_EXPIRY_HOURS),
        last_sent_at=now,
    )

    dispatch_invitation_email(
        recipient_email=email,
        invitee_name=full_name,
        inviter_name=actor.full_name,
        company_name=company.name,
        role_label=dict(RoleChoices.choices).get(role, role),
        invite_token=raw_token,
        invite_link=_build_invite_link(raw_token),
        expiry_hours=INVITATION_EXPIRY_HOURS,
    )

    record_audit_event(
        action="TEAM_INVITATION_SENT",
        entity_type="CompanyInvitation",
        entity_id=inv.id,
        company=company,
        actor=actor,
        actor_role=actor_membership.role,
        after_state={"email": email, "role": role, "permissions": permissions},
        request=request,
    )
    return inv


@transaction.atomic
def resend_admin_invitation(
    *,
    company: Company,
    actor: User,
    actor_membership: CompanyMembership,
    invitation_id: UUID,
    request: Any | None = None,
) -> CompanyInvitation:
    inv = (
        CompanyInvitation.objects.select_for_update()
        .filter(company=company, id=invitation_id)
        .first()
    )
    if inv is None:
        raise NotFound("Invitation not found.")
    if inv.status == InvitationStatusChoices.ACCEPTED:
        raise ValidationError({"invitation": ["Accepted invitations cannot be resent."]})
    if inv.status == InvitationStatusChoices.REVOKED:
        raise ValidationError({"invitation": ["Revoked invitations cannot be resent."]})

    raw_token = secrets.token_urlsafe(32)
    now = timezone.now()
    inv.token_hash = _hash_invitation_token(raw_token)
    inv.status = InvitationStatusChoices.PENDING
    inv.expires_at = now + timedelta(hours=INVITATION_EXPIRY_HOURS)
    inv.resend_count += 1
    inv.last_sent_at = now
    inv.save()

    dispatch_invitation_email(
        recipient_email=inv.email,
        invitee_name=inv.full_name,
        inviter_name=actor.full_name,
        company_name=company.name,
        role_label=dict(RoleChoices.choices).get(inv.role, inv.role),
        invite_token=raw_token,
        invite_link=_build_invite_link(raw_token),
        expiry_hours=INVITATION_EXPIRY_HOURS,
    )

    record_audit_event(
        action="TEAM_INVITATION_RESENT",
        entity_type="CompanyInvitation",
        entity_id=inv.id,
        company=company,
        actor=actor,
        actor_role=actor_membership.role,
        after_state={"email": inv.email, "resend_count": inv.resend_count},
        request=request,
    )
    return inv


@transaction.atomic
def revoke_admin_invitation(
    *,
    company: Company,
    actor: User,
    actor_membership: CompanyMembership,
    invitation_id: UUID,
    request: Any | None = None,
) -> CompanyInvitation:
    inv = (
        CompanyInvitation.objects.select_for_update()
        .filter(company=company, id=invitation_id)
        .first()
    )
    if inv is None:
        raise NotFound("Invitation not found.")
    if inv.status == InvitationStatusChoices.ACCEPTED:
        raise ValidationError({"invitation": ["Accepted invitations cannot be revoked."]})

    now = timezone.now()
    inv.status = InvitationStatusChoices.REVOKED
    inv.revoked_by = actor
    inv.revoked_at = now
    inv.save()

    record_audit_event(
        action="TEAM_INVITATION_REVOKED",
        entity_type="CompanyInvitation",
        entity_id=inv.id,
        company=company,
        actor=actor,
        actor_role=actor_membership.role,
        after_state={"email": inv.email, "status": inv.status},
        request=request,
    )
    return inv


def preview_invitation(*, raw_token: str) -> dict[str, Any]:
    token_hash = _hash_invitation_token(raw_token.strip())
    inv = CompanyInvitation.objects.select_related("company").filter(token_hash=token_hash).first()
    if inv is None:
        raise NotFound("Invitation link or token is invalid.")
    now = timezone.now()
    if inv.status == InvitationStatusChoices.PENDING and inv.expires_at <= now:
        inv.status = InvitationStatusChoices.EXPIRED
        inv.save(update_fields=["status", "updated_at"])

    if inv.status != InvitationStatusChoices.PENDING:
        raise ValidationError(
            {"token": [f"This invitation is {inv.status.lower()} and cannot be accepted."]}
        )

    existing_user = UserModel.objects.filter(email__iexact=inv.email).first()
    user_exists = bool(existing_user and existing_user.has_usable_password())
    logo_url = inv.company.logo.url if inv.company.logo else None
    return {
        "company_id": str(inv.company.id),
        "company_name": inv.company.name,
        "company_logo_url": logo_url,
        "masked_email": _mask_email(inv.email),
        "invitee_name": inv.full_name,
        "role": inv.role,
        "expires_at": inv.expires_at,
        "user_exists": user_exists,
    }


@transaction.atomic
def accept_invitation(
    *,
    raw_token: str,
    authenticated_user: User | None = None,
    password: str = "",
    full_name: str = "",
    phone: str = "",
    request: Any | None = None,
) -> dict[str, Any]:
    token_hash = _hash_invitation_token(raw_token.strip())
    inv = (
        CompanyInvitation.objects.select_for_update()
        .select_related("company", "invited_by")
        .filter(token_hash=token_hash)
        .first()
    )
    if inv is None:
        raise NotFound("Invitation token is invalid.")

    now = timezone.now()
    if inv.status == InvitationStatusChoices.PENDING and inv.expires_at <= now:
        inv.status = InvitationStatusChoices.EXPIRED
        inv.save(update_fields=["status", "updated_at"])

    if inv.status != InvitationStatusChoices.PENDING:
        raise ValidationError(
            {"token": [f"This invitation is {inv.status.lower()} and cannot be accepted."]}
        )
    if not inv.company.is_active:
        raise ValidationError({"company": ["This company workspace is currently inactive."]})

    existing_user = UserModel.objects.select_for_update().filter(email__iexact=inv.email).first()
    clean_name = full_name.strip() or inv.full_name
    clean_phone = phone.strip() or inv.phone or None

    if existing_user is not None and existing_user.has_usable_password():
        # Verify ownership of existing account via active matching session or password
        is_matching_session = (
            authenticated_user is not None
            and authenticated_user.is_authenticated
            and (authenticated_user.email or "").lower() == inv.email.lower()
        )
        if not is_matching_session:
            if not password or not existing_user.check_password(password):
                raise AuthenticationFailed(
                    "Account exists for this email. Enter your current password to accept."
                )
        if not existing_user.is_active or existing_user.account_status in (
            AccountStatusChoices.SUSPENDED,
            AccountStatusChoices.INACTIVE,
        ):
            raise AuthenticationFailed("User account is inactive or suspended.")
        user = existing_user
        user.is_email_verified = True
        if user.email_verified_at is None:
            user.email_verified_at = now
        user.account_status = AccountStatusChoices.ACTIVE
        user.save(
            update_fields=[
                "is_email_verified",
                "email_verified_at",
                "account_status",
                "updated_at",
            ]
        )
    else:
        if not password:
            raise ValidationError({"password": ["Set a strong password to create your account."]})
        if existing_user is not None:
            user = existing_user
        else:
            user = UserModel(email=inv.email, phone=clean_phone)  # type: ignore[call-arg]
        try:
            validate_password(password, user=user)
        except DjangoValidationError as exc:
            raise ValidationError({"password": list(exc.messages)}) from exc

        user.full_name = clean_name
        parts = clean_name.split(maxsplit=1)
        user.first_name = parts[0] if parts else clean_name
        user.last_name = parts[1] if len(parts) > 1 else ""
        if clean_phone and not user.phone:
            user.phone = clean_phone
        user.role = inv.role
        user.is_email_verified = True
        user.email_verified_at = now
        user.account_status = AccountStatusChoices.ACTIVE
        user.is_active = True
        user.set_password(password)
        user.save()

    membership, created = CompanyMembership.objects.get_or_create(
        company=inv.company,
        user=user,
        defaults={
            "role": inv.role,
            "permissions": list(inv.permissions),
            "status": MembershipStatusChoices.ACTIVE,
            "is_active": True,
            "invited_by": inv.invited_by,
            "invitation_status": InvitationStatusChoices.ACCEPTED,
        },
    )
    if not created:
        membership.role = inv.role
        membership.permissions = list(inv.permissions)
        membership.status = MembershipStatusChoices.ACTIVE
        membership.is_active = True
        membership.invited_by = inv.invited_by
        membership.invitation_status = InvitationStatusChoices.ACCEPTED
        membership.membership_version += 1
        membership.save()

    inv.status = InvitationStatusChoices.ACCEPTED
    inv.accepted_by = user
    inv.accepted_at = now
    inv.save(update_fields=["status", "accepted_by", "accepted_at", "updated_at"])

    all_memberships = list(
        CompanyMembership.objects.select_related("company")
        .filter(
            user=user,
            is_active=True,
            status=MembershipStatusChoices.ACTIVE,
            company__is_active=True,
        )
        .order_by("created_at")
    )

    record_audit_event(
        action="TEAM_INVITATION_ACCEPTED",
        entity_type="CompanyMembership",
        entity_id=membership.id,
        company=inv.company,
        actor=user,
        actor_role=membership.role,
        after_state={"invitation_id": str(inv.id), "role": membership.role},
        request=request,
    )

    return _issue_full_session(
        user=user,
        membership=membership,
        all_memberships=all_memberships,
        method="invitation",
        request=request,
        force_single_company=True,
    )


def _get_target_admin_membership(
    *, company: Company, membership_id: UUID
) -> CompanyMembership:
    target = (
        CompanyMembership.objects.select_for_update()
        .select_related("user", "company")
        .filter(company=company, id=membership_id)
        .first()
    )
    if target is None or target.role not in ADMIN_ACCESS_ROLES:
        raise NotFound("Admin membership not found.")
    return target


@transaction.atomic
def update_admin_membership(
    *,
    company: Company,
    actor: User,
    actor_membership: CompanyMembership,
    membership_id: UUID,
    data: dict[str, Any],
    request: Any | None = None,
) -> CompanyMembership:
    target = _get_target_admin_membership(company=company, membership_id=membership_id)
    if target.role == RoleChoices.COMPANY_OWNER:
        raise PermissionDenied("Company Owner role and permissions cannot be altered here.")
    if target.user_id == actor.id:
        raise PermissionDenied("You cannot modify your own role or permissions.")

    before = {"role": target.role, "permissions": list(target.effective_permissions)}
    next_role = str(data.get("role", target.role)).strip().upper()
    next_perms = _resolve_and_validate_permissions(
        role=next_role,
        requested_permissions=data.get("permissions"),
        actor_membership=actor_membership,
    )

    target.role = next_role
    target.permissions = next_perms
    target.membership_version += 1
    target.save()

    revoke_company_sessions_for_user(target.user, company.id)

    record_audit_event(
        action="TEAM_ADMIN_UPDATED",
        entity_type="CompanyMembership",
        entity_id=target.id,
        company=company,
        actor=actor,
        actor_role=actor_membership.role,
        before_state=before,
        after_state={"role": target.role, "permissions": target.effective_permissions},
        request=request,
    )
    return target


@transaction.atomic
def suspend_admin_membership(
    *,
    company: Company,
    actor: User,
    actor_membership: CompanyMembership,
    membership_id: UUID,
    reason: str = "",
    request: Any | None = None,
) -> CompanyMembership:
    target = _get_target_admin_membership(company=company, membership_id=membership_id)
    if target.role == RoleChoices.COMPANY_OWNER:
        raise PermissionDenied("The Company Owner cannot be suspended.")
    if target.user_id == actor.id:
        raise PermissionDenied("You cannot suspend your own access.")

    target.status = MembershipStatusChoices.SUSPENDED
    target.is_active = False
    target.membership_version += 1
    target.save()

    revoke_company_sessions_for_user(target.user, company.id)

    record_audit_event(
        action="TEAM_ADMIN_SUSPENDED",
        entity_type="CompanyMembership",
        entity_id=target.id,
        company=company,
        actor=actor,
        actor_role=actor_membership.role,
        reason=reason.strip(),
        after_state={"user_email": target.user.email, "status": target.status},
        request=request,
    )
    return target


@transaction.atomic
def reactivate_admin_membership(
    *,
    company: Company,
    actor: User,
    actor_membership: CompanyMembership,
    membership_id: UUID,
    request: Any | None = None,
) -> CompanyMembership:
    target = _get_target_admin_membership(company=company, membership_id=membership_id)
    if target.role == RoleChoices.COMPANY_OWNER:
        raise PermissionDenied("Company Owner is already active.")

    target.status = MembershipStatusChoices.ACTIVE
    target.is_active = True
    if target.invitation_status == "REMOVED":
        target.invitation_status = InvitationStatusChoices.ACCEPTED
    target.membership_version += 1
    target.save()

    record_audit_event(
        action="TEAM_ADMIN_REACTIVATED",
        entity_type="CompanyMembership",
        entity_id=target.id,
        company=company,
        actor=actor,
        actor_role=actor_membership.role,
        after_state={"user_email": target.user.email, "status": target.status},
        request=request,
    )
    return target


@transaction.atomic
def remove_admin_membership(
    *,
    company: Company,
    actor: User,
    actor_membership: CompanyMembership,
    membership_id: UUID,
    reason: str = "",
    request: Any | None = None,
) -> CompanyMembership:
    target = _get_target_admin_membership(company=company, membership_id=membership_id)
    if target.role == RoleChoices.COMPANY_OWNER:
        raise PermissionDenied(
            "Company Owner cannot be removed through admin removal. Transfer ownership first."
        )
    if target.user_id == actor.id:
        raise PermissionDenied("You cannot remove your own membership.")

    target.status = MembershipStatusChoices.SUSPENDED
    target.is_active = False
    target.invitation_status = "REMOVED"
    target.membership_version += 1
    target.save()

    revoke_company_sessions_for_user(target.user, company.id)

    record_audit_event(
        action="TEAM_ADMIN_REMOVED",
        entity_type="CompanyMembership",
        entity_id=target.id,
        company=company,
        actor=actor,
        actor_role=actor_membership.role,
        reason=reason.strip(),
        after_state={"user_email": target.user.email, "invitation_status": "REMOVED"},
        request=request,
    )
    return target


@transaction.atomic
def transfer_company_ownership(
    *,
    company: Company,
    owner: User,
    owner_membership: CompanyMembership,
    target_membership_id: UUID,
    password: str,
    request: Any | None = None,
) -> tuple[CompanyMembership, CompanyMembership]:
    if owner_membership.role != RoleChoices.COMPANY_OWNER:
        raise PermissionDenied("Only the Company Owner can transfer ownership.")
    if not owner.check_password(password):
        raise AuthenticationFailed("Invalid password confirmation.")

    locked_owner = CompanyMembership.objects.select_for_update().get(id=owner_membership.id)
    target = _get_target_admin_membership(company=company, membership_id=target_membership_id)
    if target.id == locked_owner.id:
        raise ValidationError({"target_membership_id": ["Select another active administrator."]})
    if not target.is_active or target.status != MembershipStatusChoices.ACTIVE:
        raise ValidationError({"target_membership_id": ["Target administrator must be active."]})

    target.role = RoleChoices.COMPANY_OWNER
    target.membership_version += 1
    target.save()

    locked_owner.role = RoleChoices.ADMIN
    locked_owner.permissions = list(DEFAULT_ROLE_PERMISSIONS[RoleChoices.ADMIN])
    locked_owner.membership_version += 1
    locked_owner.save()

    revoke_company_sessions_for_user(target.user, company.id)

    record_audit_event(
        action="TEAM_OWNERSHIP_TRANSFERRED",
        entity_type="Company",
        entity_id=company.id,
        company=company,
        actor=owner,
        actor_role=RoleChoices.COMPANY_OWNER,
        before_state={"owner_user_id": str(owner.id)},
        after_state={"new_owner_user_id": str(target.user.id)},
        request=request,
    )
    return locked_owner, target
