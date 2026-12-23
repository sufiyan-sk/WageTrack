import hashlib
import os
import re
import secrets
from datetime import timedelta
from typing import Any
from uuid import UUID

from django.conf import settings
from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from django.core.mail import send_mail
from django.db import transaction
from django.db.models import Q
from django.utils import timezone
from rest_framework import status
from rest_framework.exceptions import (
    APIException,
    AuthenticationFailed,
    PermissionDenied,
    ValidationError,
)
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.token_blacklist.models import BlacklistedToken, OutstandingToken
from rest_framework_simplejwt.tokens import RefreshToken

from apps.accounts.models import (
    AccountStatusChoices,
    CompanyMembership,
    MembershipStatusChoices,
    OnboardingDraft,
    OnboardingStepChoices,
    OTPPurposeChoices,
    PasswordResetToken,
    RoleChoices,
    UserPreferences,
    UserSession,
)
from apps.accounts.models import User as AccountUser
from apps.accounts.services.otp_service import (
    issue_email_otp,
    normalize_email,
    verify_email_otp,
)
from apps.audit.models import AuditLog
from apps.audit.services import extract_request_metadata, record_audit_event

UserModel = get_user_model()


class EmailAlreadyRegisteredError(APIException):
    status_code = status.HTTP_409_CONFLICT
    default_detail = "An account with this email is already registered. Please log in."
    default_code = "EMAIL_ALREADY_REGISTERED"


def _hash_reset_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def _find_user_by_identifier(identifier: str) -> AccountUser | None:
    cleaned = identifier.strip()
    if not cleaned:
        return None
    if "@" in cleaned:
        return UserModel.objects.filter(email__iexact=cleaned.lower()).first()  # type: ignore[return-value]
    return UserModel.objects.filter(
        Q(phone=cleaned) | Q(email__iexact=cleaned.lower())
    ).first()  # type: ignore[return-value]


def _get_active_memberships(user: AccountUser) -> list[CompanyMembership]:
    return list(
        CompanyMembership.objects.select_related("company")
        .filter(
            user=user,
            is_active=True,
            status=MembershipStatusChoices.ACTIVE,
            company__is_active=True,
        )
        .order_by("created_at")
    )


def _resolve_login_membership(
    user: AccountUser,
    company_id: UUID | None = None,
) -> CompanyMembership | None:
    memberships = _get_active_memberships(user)
    if company_id is not None:
        return next((m for m in memberships if m.company_id == company_id), None)
    return memberships[0] if memberships else None


def _serialize_membership(membership: CompanyMembership) -> dict[str, Any]:
    logo_url = None
    if membership.company.logo:
        try:
            logo_url = membership.company.logo.url
        except Exception:
            logo_url = None
    return {
        "id": str(membership.company.id),
        "membership_id": str(membership.id),
        "name": membership.company.name,
        "slug": membership.company.slug,
        "logo_url": logo_url,
        "currency_code": membership.company.currency_code,
        "timezone": membership.company.timezone,
        "role": membership.role,
        "permissions": membership.effective_permissions,
        "membership_status": membership.status,
    }


def _blacklist_jti_if_exists(jti: str) -> None:
    if not jti:
        return
    for tok in OutstandingToken.objects.filter(jti=jti):
        BlacklistedToken.objects.get_or_create(token=tok)


def _revoke_all_outstanding_tokens(user: AccountUser) -> None:
    outstanding = OutstandingToken.objects.filter(user=user)
    for token in outstanding:
        BlacklistedToken.objects.get_or_create(token=token)
    UserSession.objects.filter(user=user, revoked_at__isnull=True).update(
        revoked_at=timezone.now()
    )


def revoke_company_sessions_for_user(user: AccountUser, company_id: UUID) -> None:
    """Revoke sessions targeting a company, and blacklist JWTs if no other active company."""
    now = timezone.now()
    active_sessions = list(
        UserSession.objects.filter(
            user=user,
            active_company_id=company_id,
            revoked_at__isnull=True,
        )
    )
    for sess in active_sessions:
        sess.revoked_at = now
        sess.save(update_fields=["revoked_at"])
        _blacklist_jti_if_exists(sess.refresh_jti)

    has_other_company = (
        CompanyMembership.objects.filter(
            user=user,
            is_active=True,
            status=MembershipStatusChoices.ACTIVE,
            company__is_active=True,
        )
        .exclude(company_id=company_id)
        .exists()
    )
    if not has_other_company:
        _revoke_all_outstanding_tokens(user)


def issue_restricted_onboarding_token(user: AccountUser) -> str:
    """Issue a short-lived JWT restricted solely to onboarding endpoints."""
    refresh = RefreshToken.for_user(user)
    access = refresh.access_token
    minutes = getattr(settings, "ONBOARDING_TOKEN_MINUTES", 30)
    access.set_exp(lifetime=timedelta(minutes=minutes))
    access["token_scope"] = "onboarding"
    access["role"] = user.role
    return str(access)


def build_user_profile_payload(
    user: AccountUser,
    membership: CompanyMembership | None = None,
) -> dict[str, Any]:
    """Serialize authoritative user and active company context."""
    all_memberships = _get_active_memberships(user)
    active_membership = membership or (all_memberships[0] if all_memberships else None)
    company_payload = _serialize_membership(active_membership) if active_membership else None
    effective_role = active_membership.role if active_membership else user.role
    profile_image_url = None
    if user.profile_image:
        try:
            profile_image_url = user.profile_image.url
        except Exception:
            profile_image_url = None

    return {
        "id": str(user.id),
        "email": user.email,
        "is_email_verified": user.is_email_verified,
        "phone": user.phone,
        "first_name": user.first_name,
        "last_name": user.last_name,
        "full_name": user.full_name,
        "profile_image_url": profile_image_url,
        "role": effective_role,
        "account_status": user.account_status,
        "preferred_language": user.preferred_language,
        "is_active": user.is_active,
        "last_login": user.last_login,
        "created_at": user.created_at,
        "updated_at": user.updated_at,
        "company": company_payload,
        "active_membership": (
            {
                "id": str(active_membership.id),
                "role": active_membership.role,
                "permissions": active_membership.effective_permissions,
                "membership_version": active_membership.membership_version,
                "status": active_membership.status,
            }
            if active_membership
            else None
        ),
        "memberships": [_serialize_membership(m) for m in all_memberships],
    }


def _detect_device_meta(request: Any | None) -> dict[str, str]:
    meta = extract_request_metadata(request)
    ua = meta.get("user_agent", "")
    ua_lower = ua.lower()
    if "android" in ua_lower:
        platform = "android"
    elif "iphone" in ua_lower or "ipad" in ua_lower or "ios" in ua_lower:
        platform = "ios"
    elif "mozilla" in ua_lower or "chrome" in ua_lower or "safari" in ua_lower:
        platform = "web"
    else:
        platform = "mobile"

    device_name = ""
    if request is not None:
        device_name = str(request.META.get("HTTP_X_DEVICE_NAME", "")).strip()[:120]
    if not device_name:
        device_name = f"{platform.title()} Client"
    return {
        "ip_address": meta.get("ip_address") or "",
        "user_agent": ua[:255],
        "platform": platform,
        "device_name": device_name,
    }


def _issue_full_session(
    *,
    user: AccountUser,
    membership: CompanyMembership | None,
    all_memberships: list[CompanyMembership],
    method: str,
    request: Any | None = None,
    force_single_company: bool = False,
) -> dict[str, Any]:
    now = timezone.now()
    dev = _detect_device_meta(request)
    session = UserSession.objects.create(
        user=user,
        active_company=membership.company if membership else None,
        device_name=dev["device_name"],
        platform=dev["platform"],
        ip_address=dev["ip_address"] or None,
        user_agent=dev["user_agent"],
    )

    refresh = RefreshToken.for_user(user)
    effective_role = membership.role if membership else user.role
    refresh["role"] = effective_role
    refresh["token_scope"] = "full"
    refresh["sid"] = str(session.id)
    if membership is not None:
        refresh["company_id"] = str(membership.company_id)
        refresh["mv"] = membership.membership_version
        membership.last_active_at = now
        membership.save(update_fields=["last_active_at"])

    session.refresh_jti = str(refresh.get("jti", ""))
    session.save(update_fields=["refresh_jti"])

    user.last_login = now
    user.save(update_fields=["last_login"])

    record_audit_event(
        action="AUTH_LOGIN_SUCCESS",
        entity_type="User",
        entity_id=user.id,
        company=membership.company if membership else None,
        actor=user,
        actor_role=effective_role,
        after_state={"method": method, "session_id": str(session.id)},
        request=request,
    )

    return {
        "access": str(refresh.access_token),
        "refresh": str(refresh),
        "session_id": str(session.id),
        "onboarding_required": False,
        "requires_company_selection": False if force_single_company else len(all_memberships) > 1,
        "memberships": [_serialize_membership(m) for m in all_memberships],
        "user": build_user_profile_payload(user, membership=membership),
    }


def authenticate_and_issue_tokens(
    *,
    identifier: str,
    password: str,
    company_id: UUID | None = None,
    request: Any | None = None,
) -> dict[str, Any]:
    """Authenticate by email or phone + password, enforce active status, issue JWTs, and audit."""
    user = _find_user_by_identifier(identifier)

    if user is None or not user.check_password(password):
        record_audit_event(
            action="AUTH_LOGIN_FAILED",
            entity_type="User",
            entity_id=user.id if user else None,
            actor=user if user else None,
            actor_role=user.role if user else "ANONYMOUS",
            reason="Invalid credentials.",
            after_state={"identifier": identifier.strip()},
            request=request,
        )
        raise AuthenticationFailed("Invalid email or password.")

    if not user.is_active or user.account_status in (
        AccountStatusChoices.SUSPENDED,
        AccountStatusChoices.INACTIVE,
    ):
        record_audit_event(
            action="AUTH_LOGIN_FAILED",
            entity_type="User",
            entity_id=user.id,
            actor=user,
            actor_role=user.role,
            reason="Inactive user account attempted login.",
            request=request,
        )
        raise AuthenticationFailed("User account is inactive.")

    if user.account_status == AccountStatusChoices.PENDING_ONBOARDING:
        if not user.is_email_verified:
            raise AuthenticationFailed("Email verification is required before login.")
        onboarding_token = issue_restricted_onboarding_token(user)
        return {
            "access": None,
            "refresh": None,
            "onboarding_required": True,
            "onboarding_token": onboarding_token,
            "requires_company_selection": False,
            "memberships": [],
            "user": build_user_profile_payload(user),
        }

    all_memberships = _get_active_memberships(user)
    if company_id is not None:
        membership = next((m for m in all_memberships if m.company_id == company_id), None)
        if membership is None:
            record_audit_event(
                action="AUTH_LOGIN_FAILED",
                entity_type="CompanyMembership",
                entity_id=company_id,
                actor=user,
                actor_role=user.role,
                reason="No active membership for requested company.",
                request=request,
            )
            raise AuthenticationFailed("User is not an active member of the requested company.")
    else:
        membership = all_memberships[0] if all_memberships else None

    if membership is None and CompanyMembership.objects.filter(user=user).exists():
        record_audit_event(
            action="AUTH_LOGIN_FAILED",
            entity_type="CompanyMembership",
            actor=user,
            actor_role=user.role,
            reason="Company or membership is suspended/inactive.",
            request=request,
        )
        raise AuthenticationFailed("Company membership is suspended or inactive.")

    return _issue_full_session(
        user=user,
        membership=membership,
        all_memberships=all_memberships,
        method="password",
        request=request,
    )


def register_with_email_otp(*, email: str, request: Any | None = None) -> dict[str, Any]:
    """Initiate signup by verifying email uniqueness and sending a 6-digit OTP."""
    normalized = normalize_email(email)
    existing = UserModel.objects.filter(email__iexact=normalized).first()

    if existing is not None:
        has_completed_account = (
            existing.account_status != AccountStatusChoices.PENDING_ONBOARDING
            or CompanyMembership.objects.filter(user=existing).exists()
        )
        if has_completed_account:
            raise EmailAlreadyRegisteredError()

    otp_record = issue_email_otp(
        email=normalized,
        purpose=OTPPurposeChoices.SIGNUP,
        user=existing,
        greeting_name=existing.first_name if existing and existing.first_name else "there",
        request=request,
    )
    return {
        "detail": "Verification code sent to your email address.",
        "email": normalized,
        "expires_at": otp_record.expires_at,
        "resend_cooldown_seconds": getattr(settings, "OTP_RESEND_COOLDOWN_SECONDS", 45),
    }


def request_login_otp(*, email: str, request: Any | None = None) -> dict[str, Any]:
    """Optional OTP login request; uses generic response to avoid email enumeration."""
    normalized = normalize_email(email)
    user = UserModel.objects.filter(email__iexact=normalized, is_active=True).first()
    if user is not None and user.account_status == AccountStatusChoices.ACTIVE:
        issue_email_otp(
            email=normalized,
            purpose=OTPPurposeChoices.LOGIN,
            user=user,
            greeting_name=user.first_name or "there",
            request=request,
        )
    return {
        "detail": "If an active account exists for this email, a verification code has been sent.",
        "resend_cooldown_seconds": getattr(settings, "OTP_RESEND_COOLDOWN_SECONDS", 45),
    }


def resend_email_otp(
    *,
    email: str,
    purpose: str,
    user: AccountUser | None = None,
    request: Any | None = None,
) -> dict[str, Any]:
    """Resend OTP respecting cooldown and invalidating previous active codes."""
    normalized = normalize_email(email)
    target_user = user

    if purpose == OTPPurposeChoices.SIGNUP:
        existing = UserModel.objects.filter(email__iexact=normalized).first()
        if (
            existing is not None
            and existing.account_status != AccountStatusChoices.PENDING_ONBOARDING
        ):
            raise EmailAlreadyRegisteredError()
        target_user = existing
    elif purpose == OTPPurposeChoices.LOGIN:
        existing = UserModel.objects.filter(email__iexact=normalized, is_active=True).first()
        if existing is None or existing.account_status != AccountStatusChoices.ACTIVE:
            return {
                "detail": "If an active account exists, a new verification code has been sent.",
                "resend_cooldown_seconds": getattr(settings, "OTP_RESEND_COOLDOWN_SECONDS", 45),
            }
        target_user = existing

    otp_record = issue_email_otp(
        email=normalized,
        purpose=purpose,
        user=target_user,
        greeting_name=target_user.first_name if target_user and target_user.first_name else "there",
        is_resend=True,
        request=request,
    )
    return {
        "detail": "A new verification code has been sent.",
        "expires_at": otp_record.expires_at,
        "resend_cooldown_seconds": getattr(settings, "OTP_RESEND_COOLDOWN_SECONDS", 45),
    }


def verify_otp_and_continue(
    *,
    email: str,
    otp_code: str,
    purpose: str,
    company_id: UUID | None = None,
    request: Any | None = None,
) -> dict[str, Any]:
    """Verify OTP for SIGNUP or LOGIN and issue restricted onboarding token or full session."""
    normalized = normalize_email(email)
    verify_email_otp(email=normalized, otp_code=otp_code, purpose=purpose, request=request)
    now = timezone.now()

    if purpose == OTPPurposeChoices.SIGNUP:
        with transaction.atomic():
            user = UserModel.objects.select_for_update().filter(email__iexact=normalized).first()
            if user is not None:
                if (
                    user.account_status != AccountStatusChoices.PENDING_ONBOARDING
                    or CompanyMembership.objects.filter(user=user).exists()
                ):
                    raise EmailAlreadyRegisteredError()
                user.is_email_verified = True
                user.email_verified_at = now
                user.save(update_fields=["is_email_verified", "email_verified_at", "updated_at"])
            else:
                user = UserModel.objects.create_user(
                    email=normalized,
                    password=None,
                    role=RoleChoices.COMPANY_OWNER,
                    account_status=AccountStatusChoices.PENDING_ONBOARDING,
                    is_email_verified=True,
                    email_verified_at=now,
                    is_active=True,
                )

            OnboardingDraft.objects.get_or_create(
                user=user,
                defaults={
                    "verified_email": normalized,
                    "current_step": OnboardingStepChoices.ADMIN_DETAILS,
                },
            )
        onboarding_token = issue_restricted_onboarding_token(user)
        return {
            "verified": True,
            "purpose": purpose,
            "onboarding_required": True,
            "onboarding_token": onboarding_token,
            "has_password": user.has_usable_password(),
            "user": build_user_profile_payload(user),
        }

    if purpose == OTPPurposeChoices.LOGIN:
        user = UserModel.objects.filter(email__iexact=normalized).first()
        if (
            user is None
            or not user.is_active
            or user.account_status != AccountStatusChoices.ACTIVE
        ):
            raise AuthenticationFailed("User account is inactive or unavailable.")

        all_memberships = _get_active_memberships(user)
        if not all_memberships and CompanyMembership.objects.filter(user=user).exists():
            raise AuthenticationFailed("Company membership is suspended or inactive.")

        selected_membership = (
            next((m for m in all_memberships if m.company_id == company_id), None)
            if company_id is not None
            else (all_memberships[0] if all_memberships else None)
        )
        session = _issue_full_session(
            user=user,
            membership=selected_membership,
            all_memberships=all_memberships,
            method="email_otp",
            request=request,
        )
        return {
            "verified": True,
            "purpose": purpose,
            **session,
        }

    raise ValidationError({"purpose": ["Unsupported OTP purpose for this endpoint."]})


@transaction.atomic
def set_onboarding_password(
    *,
    user: AccountUser,
    password: str,
    request: Any | None = None,
) -> dict[str, Any]:
    """Set strong password for an email-verified user during onboarding."""
    if not user.is_email_verified:
        raise ValidationError({"email": ["Verify your email address first."]})
    if user.account_status != AccountStatusChoices.PENDING_ONBOARDING:
        raise ValidationError({"account": ["Account onboarding is already completed."]})

    try:
        validate_password(password, user=user)
    except DjangoValidationError as exc:
        raise ValidationError({"password": list(exc.messages)}) from exc

    user.set_password(password)
    user.save(update_fields=["password", "updated_at"])

    record_audit_event(
        action="AUTH_PASSWORD_SET",
        entity_type="User",
        entity_id=user.id,
        actor=user,
        actor_role=user.role,
        request=request,
    )
    return {"detail": "Password set successfully."}


def request_email_change_otp(
    *,
    user: AccountUser,
    new_email: str,
    request: Any | None = None,
) -> dict[str, Any]:
    """Send an EMAIL_CHANGE OTP to a new normalized email address."""
    normalized = normalize_email(new_email)
    if user.email and normalize_email(user.email) == normalized:
        raise ValidationError({"new_email": ["New email must differ from your current email."]})

    if UserModel.objects.filter(email__iexact=normalized).exclude(id=user.id).exists():
        raise ValidationError({"new_email": ["This email address is already in use."]})

    otp_record = issue_email_otp(
        email=normalized,
        purpose=OTPPurposeChoices.EMAIL_CHANGE,
        user=user,
        greeting_name=user.first_name or "there",
        request=request,
    )
    return {
        "detail": "Verification code sent to your new email address.",
        "new_email": normalized,
        "expires_at": otp_record.expires_at,
        "resend_cooldown_seconds": getattr(settings, "OTP_RESEND_COOLDOWN_SECONDS", 45),
    }


def verify_email_change_otp(
    *,
    user: AccountUser,
    new_email: str,
    otp_code: str,
    request: Any | None = None,
) -> dict[str, Any]:
    """Verify EMAIL_CHANGE OTP, update User.email, revoke old refresh tokens, and audit."""
    normalized = normalize_email(new_email)
    if UserModel.objects.filter(email__iexact=normalized).exclude(id=user.id).exists():
        raise ValidationError({"new_email": ["This email address is already in use."]})

    verify_email_otp(
        email=normalized,
        otp_code=otp_code,
        purpose=OTPPurposeChoices.EMAIL_CHANGE,
        request=request,
    )

    with transaction.atomic():
        old_email = user.email
        now = timezone.now()
        user.email = normalized
        user.is_email_verified = True
        user.email_verified_at = now
        user.save(update_fields=["email", "is_email_verified", "email_verified_at", "updated_at"])

        _revoke_all_outstanding_tokens(user)

        membership = _resolve_login_membership(user)
        record_audit_event(
            action="AUTH_EMAIL_CHANGED",
            entity_type="User",
            entity_id=user.id,
            company=membership.company if membership else None,
            actor=user,
            actor_role=membership.role if membership else user.role,
            before_state={"email": old_email},
            after_state={"email": normalized},
            request=request,
        )
    return build_user_profile_payload(user, membership=membership)


def refresh_user_tokens(
    *,
    refresh_token: str,
    request: Any | None = None,
) -> dict[str, str]:
    """Rotate refresh token, verify session/membership active & version unchanged, and audit."""
    try:
        old_token = RefreshToken(refresh_token)  # type: ignore[arg-type]
        user_id = old_token.get("user_id")
    except TokenError as exc:
        raise AuthenticationFailed("Token is invalid or expired.") from exc

    user = UserModel.objects.filter(id=user_id).first()
    if (
        user is None
        or not user.is_active
        or user.account_status != AccountStatusChoices.ACTIVE
    ):
        raise AuthenticationFailed("User account is inactive or missing.")

    sid_claim = old_token.get("sid")
    session_obj: UserSession | None = None
    if sid_claim:
        try:
            session_obj = UserSession.objects.filter(id=UUID(str(sid_claim)), user=user).first()
        except ValueError:
            session_obj = None
        if session_obj is not None and session_obj.revoked_at is not None:
            raise AuthenticationFailed("Session has been revoked.")

    company_claim = old_token.get("company_id")
    company_uuid = UUID(str(company_claim)) if company_claim else None
    membership = _resolve_login_membership(user, company_id=company_uuid)
    if company_uuid is not None and membership is None:
        raise AuthenticationFailed("Company membership is no longer active.")

    mv_claim = old_token.get("mv")
    if (
        membership is not None
        and mv_claim is not None
        and int(mv_claim) != membership.membership_version
    ):
        raise AuthenticationFailed("Company role or permissions changed. Please sign in again.")

    if settings.SIMPLE_JWT.get("ROTATE_REFRESH_TOKENS", False):
        if settings.SIMPLE_JWT.get("BLACKLIST_AFTER_ROTATION", False):
            try:
                old_token.blacklist()
            except AttributeError:
                pass

        new_refresh = RefreshToken.for_user(user)
        effective_role = membership.role if membership else user.role
        new_refresh["role"] = effective_role
        new_refresh["token_scope"] = "full"
        if sid_claim:
            new_refresh["sid"] = str(sid_claim)
        if membership is not None:
            new_refresh["company_id"] = str(membership.company_id)
            new_refresh["mv"] = membership.membership_version
        access_str = str(new_refresh.access_token)
        refresh_str = str(new_refresh)
        new_jti = str(new_refresh.get("jti", ""))
    else:
        access_str = str(old_token.access_token)
        refresh_str = str(old_token)
        new_jti = str(old_token.get("jti", ""))

    if session_obj is not None:
        session_obj.refresh_jti = new_jti
        session_obj.save(update_fields=["refresh_jti", "last_active_at"])

    record_audit_event(
        action="AUTH_TOKEN_REFRESHED",
        entity_type="User",
        entity_id=user.id,
        company=membership.company if membership else None,
        actor=user,
        actor_role=membership.role if membership else user.role,
        request=request,
    )

    return {
        "access": access_str,
        "refresh": refresh_str,
    }


def logout_and_revoke_token(
    *,
    user: AccountUser,
    refresh_token: str,
    request: Any | None = None,
) -> None:
    """Blacklist refresh token on logout, mark UserSession revoked, and audit."""
    try:
        token = RefreshToken(refresh_token)  # type: ignore[arg-type]
        token_user_id = str(token.get("user_id", ""))
        if token_user_id != str(user.id):
            raise ValidationError({"refresh": ["Token does not belong to the authenticated user."]})
        sid_claim = token.get("sid")
        jti_claim = str(token.get("jti", ""))
        token.blacklist()
    except TokenError as exc:
        raise ValidationError({"refresh": ["Token is invalid or already revoked."]}) from exc

    now = timezone.now()
    if sid_claim:
        try:
            UserSession.objects.filter(
                id=UUID(str(sid_claim)), user=user, revoked_at__isnull=True
            ).update(revoked_at=now)
        except ValueError:
            pass
    elif jti_claim:
        UserSession.objects.filter(
            user=user, refresh_jti=jti_claim, revoked_at__isnull=True
        ).update(revoked_at=now)

    membership = _resolve_login_membership(user)
    record_audit_event(
        action="AUTH_LOGOUT",
        entity_type="User",
        entity_id=user.id,
        company=membership.company if membership else None,
        actor=user,
        actor_role=membership.role if membership else user.role,
        request=request,
    )


def get_user_profile_payload(
    *,
    user: AccountUser,
    membership: CompanyMembership | None = None,
) -> dict[str, Any]:
    return build_user_profile_payload(user, membership=membership)


def update_user_profile(
    *,
    user: AccountUser,
    first_name: str | None = None,
    last_name: str | None = None,
    preferred_language: str | None = None,
    profile_image: Any | None = None,
    membership: CompanyMembership | None = None,
    request: Any | None = None,
) -> dict[str, Any]:
    """Update only permitted self-profile fields (never role, company, or is_active)."""
    before = {
        "first_name": user.first_name,
        "last_name": user.last_name,
        "preferred_language": user.preferred_language,
    }
    changed = False

    if first_name is not None:
        user.first_name = first_name.strip()
        changed = True
    if last_name is not None:
        user.last_name = last_name.strip()
        changed = True
    if preferred_language is not None:
        user.preferred_language = preferred_language
        changed = True
    if profile_image is not None:
        ext = os.path.splitext(getattr(profile_image, "name", "") or "")[1].lower()
        if ext not in {".jpg", ".jpeg", ".png", ".webp"}:
            raise ValidationError(
                {"profile_image": ["Upload a valid JPG, PNG, or WEBP profile photo."]}
            )
        if getattr(profile_image, "size", 0) > 5 * 1024 * 1024:
            raise ValidationError(
                {"profile_image": ["Profile photo size must be 5 MB or smaller."]}
            )
        user.profile_image = profile_image
        changed = True

    if changed:
        user.full_name = f"{user.first_name} {user.last_name}".strip() or user.full_name
        user.save()
        active_membership = membership or _resolve_login_membership(user)
        record_audit_event(
            action="AUTH_PROFILE_UPDATED",
            entity_type="User",
            entity_id=user.id,
            company=active_membership.company if active_membership else None,
            actor=user,
            actor_role=active_membership.role if active_membership else user.role,
            before_state=before,
            after_state={
                "first_name": user.first_name,
                "last_name": user.last_name,
                "preferred_language": user.preferred_language,
            },
            request=request,
        )

    return build_user_profile_payload(user, membership=membership)


@transaction.atomic
def change_user_password(
    *,
    user: AccountUser,
    current_password: str,
    new_password: str,
    request: Any | None = None,
) -> None:
    """Verify old password, enforce Django password validators, revoke old sessions, and audit."""
    if not user.check_password(current_password):
        record_audit_event(
            action="AUTH_PASSWORD_CHANGE_FAILED",
            entity_type="User",
            entity_id=user.id,
            actor=user,
            actor_role=user.role,
            reason="Incorrect current password.",
            request=request,
        )
        raise ValidationError({"current_password": ["Current password is incorrect."]})

    try:
        validate_password(new_password, user=user)
    except DjangoValidationError as exc:
        raise ValidationError({"new_password": list(exc.messages)}) from exc

    user.set_password(new_password)
    user.save(update_fields=["password", "updated_at"])
    _revoke_all_outstanding_tokens(user)

    membership = _resolve_login_membership(user)
    record_audit_event(
        action="AUTH_PASSWORD_CHANGED",
        entity_type="User",
        entity_id=user.id,
        company=membership.company if membership else None,
        actor=user,
        actor_role=membership.role if membership else user.role,
        request=request,
    )


@transaction.atomic
def request_password_reset(
    *,
    identifier: str,
    request: Any | None = None,
) -> None:
    """Generate single-use hashed reset token and notify without leaking user existence."""
    user = _find_user_by_identifier(identifier)
    if user is None or not user.is_active:
        record_audit_event(
            action="AUTH_PASSWORD_RESET_REQUESTED",
            entity_type="User",
            actor_role="ANONYMOUS",
            after_state={"matched": False},
            request=request,
        )
        return

    now = timezone.now()
    PasswordResetToken.objects.filter(user=user, used_at__isnull=True).update(used_at=now)

    raw_token = secrets.token_urlsafe(32)
    timeout_minutes = getattr(settings, "PASSWORD_RESET_TIMEOUT_MINUTES", 30)
    meta = extract_request_metadata(request)
    ip_addr = meta.get("ip_address") or None

    PasswordResetToken.objects.create(
        user=user,
        token_hash=_hash_reset_token(raw_token),
        expires_at=now + timedelta(minutes=timeout_minutes),
        requested_ip=ip_addr,
    )

    if user.email:
        send_mail(
            subject="WageTrack Password Reset",
            message=(
                f"Use this one-time password reset token within {timeout_minutes} minutes:\n\n"
                f"{raw_token}\n\n"
                "If you did not request this, you can safely ignore this message."
            ),
            from_email=settings.DEFAULT_FROM_EMAIL,
            recipient_list=[user.email],
            fail_silently=False,
        )

    membership = _resolve_login_membership(user)
    record_audit_event(
        action="AUTH_PASSWORD_RESET_REQUESTED",
        entity_type="User",
        entity_id=user.id,
        company=membership.company if membership else None,
        actor=user,
        actor_role=membership.role if membership else user.role,
        after_state={"matched": True, "channel": "email" if user.email else "phone"},
        request=request,
    )


@transaction.atomic
def reset_user_password(
    *,
    token: str,
    new_password: str,
    request: Any | None = None,
) -> None:
    """Validate single-use hashed reset token, update password, revoke sessions, and audit."""
    token_hash = _hash_reset_token(token.strip())
    reset_obj = (
        PasswordResetToken.objects.select_for_update()
        .select_related("user")
        .filter(token_hash=token_hash)
        .first()
    )

    now = timezone.now()
    if (
        reset_obj is None
        or reset_obj.used_at is not None
        or reset_obj.expires_at <= now
        or not reset_obj.user.is_active
    ):
        raise ValidationError({"token": ["Password reset token is invalid or has expired."]})

    user = reset_obj.user
    try:
        validate_password(new_password, user=user)
    except DjangoValidationError as exc:
        raise ValidationError({"new_password": list(exc.messages)}) from exc

    user.set_password(new_password)
    user.save(update_fields=["password", "updated_at"])
    reset_obj.used_at = now
    reset_obj.save(update_fields=["used_at", "updated_at"])

    _revoke_all_outstanding_tokens(user)

    membership = _resolve_login_membership(user)
    record_audit_event(
        action="AUTH_PASSWORD_RESET_COMPLETED",
        entity_type="User",
        entity_id=user.id,
        company=membership.company if membership else None,
        actor=user,
        actor_role=membership.role if membership else user.role,
        request=request,
    )


def list_user_memberships(*, user: AccountUser) -> list[dict[str, Any]]:
    return [_serialize_membership(m) for m in _get_active_memberships(user)]


def switch_company_session(
    *,
    user: AccountUser,
    company_id: UUID,
    current_session_id: UUID | None = None,
    request: Any | None = None,
) -> dict[str, Any]:
    """Validate active membership in target company and issue scoped JWT + UserSession."""
    all_memberships = _get_active_memberships(user)
    membership = next((m for m in all_memberships if m.company_id == company_id), None)
    if membership is None:
        record_audit_event(
            action="AUTH_ACCESS_DENIED",
            entity_type="CompanyMembership",
            entity_id=company_id,
            actor=user,
            actor_role=user.role,
            reason="Attempted to switch to an unauthorized or inactive company.",
            request=request,
        )
        raise PermissionDenied("You do not have an active membership for this company.")

    with transaction.atomic():
        if current_session_id is not None:
            old_sess = UserSession.objects.filter(
                id=current_session_id, user=user, revoked_at__isnull=True
            ).first()
            if old_sess is not None:
                old_sess.revoked_at = timezone.now()
                old_sess.save(update_fields=["revoked_at"])
                _blacklist_jti_if_exists(old_sess.refresh_jti)

        payload = _issue_full_session(
            user=user,
            membership=membership,
            all_memberships=all_memberships,
            method="company_switch",
            request=request,
            force_single_company=True,
        )
        record_audit_event(
            action="AUTH_COMPANY_SWITCHED",
            entity_type="CompanyMembership",
            entity_id=membership.id,
            company=membership.company,
            actor=user,
            actor_role=membership.role,
            request=request,
        )
        return payload


def _normalize_verified_phone(raw_phone: str) -> str:
    cleaned = re.sub(r"[\s\-()]+", "", raw_phone.strip())
    if not re.fullmatch(r"\+?[0-9]{8,15}", cleaned):
        raise ValidationError({"new_phone": ["Enter a valid phone number (8 to 15 digits)."]})
    return cleaned


def request_phone_change_otp(
    *,
    user: AccountUser,
    new_phone: str,
    request: Any | None = None,
) -> dict[str, Any]:
    if not user.email or not user.is_email_verified:
        raise ValidationError(
            {"email": ["A verified email address is required before changing phone number."]}
        )
    normalized_phone = _normalize_verified_phone(new_phone)
    if user.phone == normalized_phone:
        raise ValidationError({"new_phone": ["New phone number must differ from current number."]})
    if UserModel.objects.filter(phone=normalized_phone).exclude(id=user.id).exists():
        raise ValidationError({"new_phone": ["This phone number is already in use."]})

    otp_record = issue_email_otp(
        email=normalize_email(user.email),
        purpose=OTPPurposeChoices.PHONE_CHANGE,
        user=user,
        greeting_name=user.first_name or "there",
        request=request,
    )
    return {
        "detail": "Verification code sent to your registered email address.",
        "new_phone": normalized_phone,
        "expires_at": otp_record.expires_at,
        "resend_cooldown_seconds": getattr(settings, "OTP_RESEND_COOLDOWN_SECONDS", 45),
    }


@transaction.atomic
def verify_phone_change_otp(
    *,
    user: AccountUser,
    new_phone: str,
    otp_code: str,
    request: Any | None = None,
) -> dict[str, Any]:
    if not user.email:
        raise ValidationError({"email": ["Verified email address is required."]})
    normalized_phone = _normalize_verified_phone(new_phone)
    if UserModel.objects.filter(phone=normalized_phone).exclude(id=user.id).exists():
        raise ValidationError({"new_phone": ["This phone number is already in use."]})

    verify_email_otp(
        email=normalize_email(user.email),
        otp_code=otp_code,
        purpose=OTPPurposeChoices.PHONE_CHANGE,
        request=request,
    )

    old_phone = user.phone
    user.phone = normalized_phone
    user.save(update_fields=["phone", "updated_at"])

    membership = _resolve_login_membership(user)
    record_audit_event(
        action="AUTH_PHONE_CHANGED",
        entity_type="User",
        entity_id=user.id,
        company=membership.company if membership else None,
        actor=user,
        actor_role=membership.role if membership else user.role,
        before_state={"phone": old_phone},
        after_state={"phone": normalized_phone},
        request=request,
    )
    return build_user_profile_payload(user, membership=membership)


def list_user_sessions_and_history(
    *,
    user: AccountUser,
    current_session_id: UUID | None = None,
) -> dict[str, Any]:
    sessions = list(
        UserSession.objects.select_related("active_company")
        .filter(user=user, revoked_at__isnull=True)
        .order_by("-last_active_at", "-created_at")[:25]
    )
    login_history = list(
        AuditLog.objects.select_related("company")
        .filter(actor=user, action="AUTH_LOGIN_SUCCESS")
        .order_by("-created_at")[:20]
    )
    return {
        "active_sessions": [
            {
                "id": str(s.id),
                "device_name": s.device_name or "Mobile Device",
                "platform": s.platform or "mobile",
                "ip_address": s.ip_address,
                "active_company_name": s.active_company.name if s.active_company else None,
                "last_active_at": s.last_active_at,
                "created_at": s.created_at,
                "is_current": current_session_id is not None and s.id == current_session_id,
            }
            for s in sessions
        ],
        "login_history": [
            {
                "id": str(log.id),
                "company_name": log.company.name if log.company else None,
                "method": (log.after_state or {}).get("method", "password"),
                "ip_address": (log.request_metadata or {}).get("ip_address", ""),
                "user_agent": (log.request_metadata or {}).get("user_agent", ""),
                "created_at": log.created_at,
            }
            for log in login_history
        ],
    }


@transaction.atomic
def revoke_user_session(
    *,
    user: AccountUser,
    session_id: UUID,
    request: Any | None = None,
) -> None:
    sess = UserSession.objects.filter(id=session_id, user=user).first()
    if sess is None:
        raise ValidationError({"session_id": ["Session not found."]})
    if sess.revoked_at is None:
        sess.revoked_at = timezone.now()
        sess.save(update_fields=["revoked_at"])
        _blacklist_jti_if_exists(sess.refresh_jti)
        record_audit_event(
            action="AUTH_SESSION_REVOKED",
            entity_type="UserSession",
            entity_id=sess.id,
            actor=user,
            actor_role=user.role,
            request=request,
        )


@transaction.atomic
def revoke_other_user_sessions(
    *,
    user: AccountUser,
    current_session_id: UUID | None = None,
    request: Any | None = None,
) -> int:
    qs = UserSession.objects.filter(user=user, revoked_at__isnull=True)
    if current_session_id is not None:
        qs = qs.exclude(id=current_session_id)
    others = list(qs)
    now = timezone.now()
    for sess in others:
        sess.revoked_at = now
        sess.save(update_fields=["revoked_at"])
        _blacklist_jti_if_exists(sess.refresh_jti)

    if others:
        record_audit_event(
            action="AUTH_OTHER_SESSIONS_REVOKED",
            entity_type="User",
            entity_id=user.id,
            actor=user,
            actor_role=user.role,
            after_state={"revoked_count": len(others)},
            request=request,
        )
    return len(others)


def get_or_create_user_preferences(*, user: AccountUser) -> UserPreferences:
    prefs, _ = UserPreferences.objects.get_or_create(user=user)
    return prefs


@transaction.atomic
def update_user_preferences(
    *,
    user: AccountUser,
    data: dict[str, Any],
    request: Any | None = None,
) -> UserPreferences:
    prefs = get_or_create_user_preferences(user=user)
    preferred_language = data.pop("preferred_language", None)
    for field in (
        "notify_attendance",
        "notify_employees",
        "notify_salary_payments",
        "notify_advances_bonuses",
        "notify_account_alerts",
        "notify_admin_invitations",
        "theme_mode",
        "date_format",
    ):
        if field in data:
            setattr(prefs, field, data[field])
    prefs.save()

    if preferred_language is not None and preferred_language != user.preferred_language:
        user.preferred_language = preferred_language
        user.save(update_fields=["preferred_language", "updated_at"])

    record_audit_event(
        action="USER_PREFERENCES_UPDATED",
        entity_type="UserPreferences",
        entity_id=prefs.id,
        actor=user,
        actor_role=user.role,
        request=request,
    )
    return prefs

