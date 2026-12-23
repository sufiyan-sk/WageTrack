from typing import Any
from uuid import UUID

from rest_framework.exceptions import AuthenticationFailed, PermissionDenied
from rest_framework.permissions import BasePermission
from rest_framework.request import Request
from rest_framework.views import APIView

from apps.accounts.constants import ADMIN_ACCESS_ROLES, ALL_ADMIN_PERMISSIONS
from apps.accounts.models import (
    AccountStatusChoices,
    CompanyMembership,
    MembershipStatusChoices,
    RoleChoices,
    UserSession,
)
from apps.audit.services import record_audit_event

ADMIN_ROLES = set(ADMIN_ACCESS_ROLES)


def _is_onboarding_token(request: Request) -> bool:
    auth = getattr(request, "auth", None)
    if auth is not None and hasattr(auth, "get"):
        return auth.get("token_scope") == "onboarding"
    return False


def _extract_requested_company_id(request: Request) -> UUID | None:
    raw = request.META.get("HTTP_X_COMPANY_ID")
    if raw:
        try:
            return UUID(str(raw).strip())
        except ValueError as exc:
            raise PermissionDenied("Invalid X-Company-ID header format.") from exc

    auth = getattr(request, "auth", None)
    if auth is not None and hasattr(auth, "get"):
        claim_company = auth.get("company_id")
        if claim_company:
            try:
                return UUID(str(claim_company))
            except ValueError:
                return None
    return None


def _validate_jwt_session_not_revoked(request: Request, user: Any) -> None:
    auth = getattr(request, "auth", None)
    if auth is None or not hasattr(auth, "get"):
        return
    sid = auth.get("sid")
    if not sid:
        return
    try:
        sid_uuid = UUID(str(sid))
    except ValueError as exc:
        raise AuthenticationFailed("Invalid session token.") from exc

    session = UserSession.objects.filter(id=sid_uuid, user=user).only("revoked_at").first()
    if session is not None and session.revoked_at is not None:
        raise AuthenticationFailed("Session has been revoked. Please sign in again.")


def has_company_permission(membership: CompanyMembership, permission_key: str) -> bool:
    if not membership.is_active or membership.status != MembershipStatusChoices.ACTIVE:
        return False
    if membership.role == RoleChoices.COMPANY_OWNER:
        return permission_key in ALL_ADMIN_PERMISSIONS
    if membership.role not in ADMIN_ACCESS_ROLES:
        return False
    return permission_key in membership.effective_permissions


def resolve_company_membership(request: Request) -> CompanyMembership | None:
    """Resolve and cache the verified active CompanyMembership for the authenticated user."""
    if hasattr(request, "_cached_company_membership"):
        return request._cached_company_membership  # type: ignore[no-any-return]

    user = getattr(request, "user", None)
    if (
        not user
        or not user.is_authenticated
        or not user.is_active
        or getattr(user, "account_status", None) != AccountStatusChoices.ACTIVE
        or _is_onboarding_token(request)
    ):
        request._cached_company_membership = None  # type: ignore[attr-defined]
        return None

    _validate_jwt_session_not_revoked(request, user)

    requested_company_id = _extract_requested_company_id(request)
    qs = CompanyMembership.objects.select_related("company").filter(
        user=user,
        is_active=True,
        status=MembershipStatusChoices.ACTIVE,
        company__is_active=True,
    )

    if requested_company_id is not None:
        membership = qs.filter(company_id=requested_company_id).first()
        if membership is None:
            record_audit_event(
                action="AUTH_ACCESS_DENIED",
                entity_type="CompanyMembership",
                entity_id=requested_company_id,
                actor=user,
                actor_role=getattr(user, "role", "UNKNOWN"),
                reason="Attempted access to an unauthorized or inactive company.",
                request=request,
            )
            raise PermissionDenied("You do not have active access to this company.")
    else:
        memberships = list(qs[:2])
        if len(memberships) > 1:
            raise PermissionDenied(
                "Multiple active companies found. Specify X-Company-ID header."
            )
        membership = memberships[0] if memberships else None

    if membership is not None:
        auth = getattr(request, "auth", None)
        if auth is not None and hasattr(auth, "get"):
            claim_mv = auth.get("mv")
            claim_company = auth.get("company_id")
            if (
                claim_mv is not None
                and claim_company
                and str(claim_company) == str(membership.company_id)
                and int(claim_mv) != membership.membership_version
            ):
                raise PermissionDenied(
                    "Your company role or access has changed. Please sign in again."
                )

    request._cached_company_membership = membership  # type: ignore[attr-defined]
    if membership is not None:
        request.company = membership.company  # type: ignore[attr-defined]
        request.company_membership = membership  # type: ignore[attr-defined]
    return membership


class IsOnboardingToken(BasePermission):
    """Restrict onboarding endpoints strictly to verified onboarding tokens."""

    message = "A valid email-verified onboarding token is required."

    def has_permission(self, request: Request, view: APIView) -> bool:
        user = request.user
        if not user or not user.is_authenticated or not user.is_active:
            return False
        if not getattr(user, "is_email_verified", False):
            return False
        if not _is_onboarding_token(request):
            return False
        return getattr(user, "role", None) != RoleChoices.EMPLOYEE


class IsFullAuthenticatedUser(BasePermission):
    """Allow fully active users only (blocks restricted onboarding-only tokens)."""

    message = "Complete onboarding before accessing account resources."

    def has_permission(self, request: Request, view: APIView) -> bool:
        user = request.user
        if not user or not user.is_authenticated or not user.is_active:
            return False
        if _is_onboarding_token(request):
            return False
        _validate_jwt_session_not_revoked(request, user)
        return getattr(user, "account_status", None) == AccountStatusChoices.ACTIVE


class IsCompanyMember(BasePermission):
    """Allow authenticated, active users who hold an active company membership."""

    message = "Active company membership is required."

    def has_permission(self, request: Request, view: APIView) -> bool:
        user = request.user
        if not user or not user.is_authenticated or not user.is_active:
            return False
        if _is_onboarding_token(request):
            return False
        membership = resolve_company_membership(request)
        return membership is not None

    def has_object_permission(self, request: Request, view: APIView, obj: Any) -> bool:
        membership = resolve_company_membership(request)
        if membership is None:
            return False
        obj_company_id = getattr(obj, "company_id", None)
        return obj_company_id is not None and obj_company_id == membership.company_id


class IsCompanyAdmin(IsCompanyMember):
    """Restrict access strictly to active company admin roles within their verified company."""

    message = "Administrator permissions are required for this action."

    def has_permission(self, request: Request, view: APIView) -> bool:
        if not super().has_permission(request, view):
            return False
        membership = resolve_company_membership(request)
        if membership is None:
            return False
        is_admin = membership.role in ADMIN_ACCESS_ROLES
        if not is_admin:
            record_audit_event(
                action="AUTH_ACCESS_DENIED",
                entity_type="AdminEndpoint",
                company=membership.company,
                actor=request.user,
                actor_role=membership.role,
                reason="Employee or non-admin attempted to access admin endpoint.",
                request=request,
            )
        return is_admin


class HasCompanyPermission(IsCompanyAdmin):
    """Enforce granular per-membership permissions declared on the view.

    Views may declare:
    - `required_permissions = ("employees.view", ...)`
    - `required_permissions_by_method = {"GET": ("employees.view",), "POST": ("employees.create",)}`
    """

    message = "You do not have permission to perform this action."

    def has_permission(self, request: Request, view: APIView) -> bool:
        if not super().has_permission(request, view):
            return False
        membership = resolve_company_membership(request)
        if membership is None:
            return False
        if membership.role == RoleChoices.COMPANY_OWNER:
            return True

        by_method = getattr(view, "required_permissions_by_method", None)
        if isinstance(by_method, dict) and request.method in by_method:
            required = tuple(by_method[request.method])
        else:
            required = tuple(getattr(view, "required_permissions", ()))

        granted = set(membership.effective_permissions)
        missing = [perm for perm in required if perm not in granted]
        if missing:
            record_audit_event(
                action="AUTH_ACCESS_DENIED",
                entity_type="PermissionCheck",
                company=membership.company,
                actor=request.user,
                actor_role=membership.role,
                reason=f"Missing required permission(s): {', '.join(missing)}",
                request=request,
            )
            return False
        return True


class IsCompanyOwner(IsCompanyAdmin):
    """Restrict access strictly to the Company Owner."""

    message = "Only the Company Owner can perform this action."

    def has_permission(self, request: Request, view: APIView) -> bool:
        if not super().has_permission(request, view):
            return False
        membership = resolve_company_membership(request)
        return membership is not None and membership.role == RoleChoices.COMPANY_OWNER


class IsEmployeeOwnRecord(IsCompanyMember):
    """Allow admin roles within company, or EMPLOYEE strictly on their own permitted records."""

    message = "You may only access your own records."

    def has_object_permission(self, request: Request, view: APIView, obj: Any) -> bool:
        if not super().has_object_permission(request, view, obj):
            return False
        membership = resolve_company_membership(request)
        if membership is None:
            return False
        if membership.role in ADMIN_ACCESS_ROLES:
            return True
        owner_user_id = getattr(obj, "user_id", None)
        if owner_user_id is None and hasattr(obj, "employee"):
            owner_user_id = getattr(obj.employee, "user_id", None)
        return owner_user_id == request.user.id
