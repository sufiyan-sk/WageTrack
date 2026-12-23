"""Company admin team, invitation, role/permission, and ownership transfer views."""

from uuid import UUID

from drf_spectacular.utils import extend_schema
from rest_framework import status
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.permissions import AllowAny
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.constants import DEFAULT_ROLE_PERMISSIONS, PERMISSION_METADATA
from apps.accounts.permissions import (
    HasCompanyPermission,
    IsCompanyAdmin,
    IsCompanyOwner,
    has_company_permission,
    resolve_company_membership,
)
from apps.accounts.serializers import (
    AcceptInvitationSerializer,
    AdminActionReasonSerializer,
    CompanyAdminMemberSerializer,
    CompanyInvitationSerializer,
    CreateAdminInvitationSerializer,
    TransferOwnershipSerializer,
    UpdateAdminMembershipSerializer,
)
from apps.accounts.services.team_service import (
    accept_invitation,
    create_admin_invitation,
    list_company_admins_and_invitations,
    preview_invitation,
    reactivate_admin_membership,
    remove_admin_membership,
    resend_admin_invitation,
    revoke_admin_invitation,
    suspend_admin_membership,
    transfer_company_ownership,
    update_admin_membership,
)
from apps.accounts.throttling import AdminInviteRateThrottle, InviteAcceptRateThrottle
from apps.accounts.views import _absolutize_media_url, _absolutize_profile_payload
from apps.audit.services import record_audit_event


class CompanyAdminsView(APIView):
    permission_classes = [IsCompanyAdmin]

    @extend_schema(
        summary="List company administrators, invitations, and permission catalog",
        tags=["Team"],
    )
    def get(self, request: Request) -> Response:
        membership = resolve_company_membership(request)
        if membership is None:
            raise PermissionDenied("Active company membership is required.")
        if not (
            has_company_permission(membership, "admins.manage")
            or has_company_permission(membership, "admins.invite")
        ):
            record_audit_event(
                action="AUTH_ACCESS_DENIED",
                entity_type="PermissionCheck",
                company=membership.company,
                actor=request.user,
                actor_role=membership.role,
                reason="Missing admins.manage or admins.invite permission.",
                request=request,
            )
            raise PermissionDenied("You do not have permission to view admin users.")

        data = list_company_admins_and_invitations(membership.company)
        admins_data = CompanyAdminMemberSerializer(
            data["admins"], many=True, context={"request": request}
        ).data
        invitations_data = CompanyInvitationSerializer(
            data["invitations"], many=True, context={"request": request}
        ).data
        return Response(
            {
                "admins": admins_data,
                "invitations": invitations_data,
                "permissions_catalog": list(PERMISSION_METADATA),
                "role_defaults": DEFAULT_ROLE_PERMISSIONS,
            },
            status=status.HTTP_200_OK,
        )


class InviteAdminView(APIView):
    permission_classes = [HasCompanyPermission]
    required_permissions = ("admins.invite",)
    throttle_classes = [AdminInviteRateThrottle]

    @extend_schema(
        summary="Invite an administrator to the active company",
        request=CreateAdminInvitationSerializer,
        responses={201: CompanyInvitationSerializer},
        tags=["Team"],
    )
    def post(self, request: Request) -> Response:
        membership = resolve_company_membership(request)
        if membership is None:
            raise PermissionDenied("Active company membership is required.")
        serializer = CreateAdminInvitationSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        invitation = create_admin_invitation(
            company=membership.company,
            actor=request.user,  # type: ignore[arg-type]
            actor_membership=membership,
            data=serializer.validated_data,
            request=request,
        )
        return Response(
            CompanyInvitationSerializer(invitation, context={"request": request}).data,
            status=status.HTTP_201_CREATED,
        )


class ResendInvitationView(APIView):
    permission_classes = [HasCompanyPermission]
    required_permissions = ("admins.invite",)
    throttle_classes = [AdminInviteRateThrottle]

    @extend_schema(
        summary="Resend a pending or expired company admin invitation",
        responses={200: CompanyInvitationSerializer},
        tags=["Team"],
    )
    def post(self, request: Request, invitation_id: UUID) -> Response:
        membership = resolve_company_membership(request)
        if membership is None:
            raise PermissionDenied("Active company membership is required.")
        invitation = resend_admin_invitation(
            company=membership.company,
            actor=request.user,  # type: ignore[arg-type]
            actor_membership=membership,
            invitation_id=invitation_id,
            request=request,
        )
        return Response(
            CompanyInvitationSerializer(invitation, context={"request": request}).data,
            status=status.HTTP_200_OK,
        )


class RevokeInvitationView(APIView):
    permission_classes = [HasCompanyPermission]
    required_permissions = ("admins.invite",)

    @extend_schema(
        summary="Revoke a pending company admin invitation",
        responses={200: CompanyInvitationSerializer},
        tags=["Team"],
    )
    def post(self, request: Request, invitation_id: UUID) -> Response:
        membership = resolve_company_membership(request)
        if membership is None:
            raise PermissionDenied("Active company membership is required.")
        invitation = revoke_admin_invitation(
            company=membership.company,
            actor=request.user,  # type: ignore[arg-type]
            actor_membership=membership,
            invitation_id=invitation_id,
            request=request,
        )
        return Response(
            CompanyInvitationSerializer(invitation, context={"request": request}).data,
            status=status.HTTP_200_OK,
        )


class AdminMembershipDetailView(APIView):
    permission_classes = [HasCompanyPermission]
    required_permissions = ("admins.manage",)

    @extend_schema(
        summary="Update an administrator's role or granular permissions",
        request=UpdateAdminMembershipSerializer,
        responses={200: CompanyAdminMemberSerializer},
        tags=["Team"],
    )
    def patch(self, request: Request, membership_id: UUID) -> Response:
        membership = resolve_company_membership(request)
        if membership is None:
            raise PermissionDenied("Active company membership is required.")
        serializer = UpdateAdminMembershipSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        updated = update_admin_membership(
            company=membership.company,
            actor=request.user,  # type: ignore[arg-type]
            actor_membership=membership,
            membership_id=membership_id,
            data=serializer.validated_data,
            request=request,
        )
        return Response(
            CompanyAdminMemberSerializer(updated, context={"request": request}).data,
            status=status.HTTP_200_OK,
        )


class SuspendAdminView(APIView):
    permission_classes = [HasCompanyPermission]
    required_permissions = ("admins.manage",)

    @extend_schema(
        summary="Suspend an administrator's company access",
        request=AdminActionReasonSerializer,
        responses={200: CompanyAdminMemberSerializer},
        tags=["Team"],
    )
    def post(self, request: Request, membership_id: UUID) -> Response:
        membership = resolve_company_membership(request)
        if membership is None:
            raise PermissionDenied("Active company membership is required.")
        serializer = AdminActionReasonSerializer(data=request.data or {})
        serializer.is_valid(raise_exception=True)
        updated = suspend_admin_membership(
            company=membership.company,
            actor=request.user,  # type: ignore[arg-type]
            actor_membership=membership,
            membership_id=membership_id,
            reason=serializer.validated_data.get("reason", ""),
            request=request,
        )
        return Response(
            CompanyAdminMemberSerializer(updated, context={"request": request}).data,
            status=status.HTTP_200_OK,
        )


class ReactivateAdminView(APIView):
    permission_classes = [HasCompanyPermission]
    required_permissions = ("admins.manage",)

    @extend_schema(
        summary="Reactivate a suspended administrator's company access",
        responses={200: CompanyAdminMemberSerializer},
        tags=["Team"],
    )
    def post(self, request: Request, membership_id: UUID) -> Response:
        membership = resolve_company_membership(request)
        if membership is None:
            raise PermissionDenied("Active company membership is required.")
        updated = reactivate_admin_membership(
            company=membership.company,
            actor=request.user,  # type: ignore[arg-type]
            actor_membership=membership,
            membership_id=membership_id,
            request=request,
        )
        return Response(
            CompanyAdminMemberSerializer(updated, context={"request": request}).data,
            status=status.HTTP_200_OK,
        )


class RemoveAdminView(APIView):
    permission_classes = [HasCompanyPermission]
    required_permissions = ("admins.manage",)

    def _handle(self, request: Request, membership_id: UUID) -> Response:
        membership = resolve_company_membership(request)
        if membership is None:
            raise PermissionDenied("Active company membership is required.")
        serializer = AdminActionReasonSerializer(data=request.data or {})
        serializer.is_valid(raise_exception=True)
        updated = remove_admin_membership(
            company=membership.company,
            actor=request.user,  # type: ignore[arg-type]
            actor_membership=membership,
            membership_id=membership_id,
            reason=serializer.validated_data.get("reason", ""),
            request=request,
        )
        return Response(
            CompanyAdminMemberSerializer(updated, context={"request": request}).data,
            status=status.HTTP_200_OK,
        )

    @extend_schema(
        summary="Remove an administrator from the active company",
        request=AdminActionReasonSerializer,
        responses={200: CompanyAdminMemberSerializer},
        tags=["Team"],
    )
    def post(self, request: Request, membership_id: UUID) -> Response:
        return self._handle(request, membership_id)

    def delete(self, request: Request, membership_id: UUID) -> Response:
        return self._handle(request, membership_id)


class TransferOwnershipView(APIView):
    permission_classes = [IsCompanyOwner]

    @extend_schema(
        summary="Transfer Company Owner role to another active administrator",
        request=TransferOwnershipSerializer,
        tags=["Team"],
    )
    def post(self, request: Request) -> Response:
        membership = resolve_company_membership(request)
        if membership is None:
            raise PermissionDenied("Active company membership is required.")
        serializer = TransferOwnershipSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        previous_owner, new_owner = transfer_company_ownership(
            company=membership.company,
            owner=request.user,  # type: ignore[arg-type]
            owner_membership=membership,
            target_membership_id=serializer.validated_data["target_membership_id"],
            password=serializer.validated_data["password"],
            request=request,
        )
        return Response(
            {
                "detail": "Company ownership transferred successfully.",
                "new_owner": CompanyAdminMemberSerializer(
                    new_owner, context={"request": request}
                ).data,
                "previous_owner": CompanyAdminMemberSerializer(
                    previous_owner, context={"request": request}
                ).data,
            },
            status=status.HTTP_200_OK,
        )


class InvitationPreviewView(APIView):
    permission_classes = [AllowAny]
    throttle_classes = [InviteAcceptRateThrottle]

    @extend_schema(
        summary="Preview company admin invitation metadata by token",
        tags=["Invitations"],
    )
    def get(self, request: Request) -> Response:
        raw_token = str(request.query_params.get("token", "") or "").strip()
        if not raw_token:
            raise ValidationError({"token": ["Invitation token is required."]})
        payload = preview_invitation(raw_token=raw_token)
        if payload.get("company_logo_url"):
            payload["company_logo_url"] = _absolutize_media_url(
                payload["company_logo_url"], request
            )
        return Response(payload, status=status.HTTP_200_OK)


class AcceptInvitationView(APIView):
    permission_classes = [AllowAny]
    throttle_classes = [InviteAcceptRateThrottle]

    @extend_schema(
        summary="Accept a company admin invitation and issue company-scoped tokens",
        request=AcceptInvitationSerializer,
        tags=["Invitations"],
    )
    def post(self, request: Request) -> Response:
        serializer = AcceptInvitationSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        auth_user = (
            request.user
            if request.user and getattr(request.user, "is_authenticated", False)
            else None
        )
        payload = accept_invitation(
            raw_token=serializer.validated_data["token"],
            authenticated_user=auth_user,  # type: ignore[arg-type]
            password=serializer.validated_data.get("password", ""),
            full_name=serializer.validated_data.get("full_name", ""),
            phone=serializer.validated_data.get("phone", ""),
            request=request,
        )
        if isinstance(payload.get("user"), dict):
            _absolutize_profile_payload(payload["user"], request)
        if isinstance(payload.get("company"), dict) and payload["company"].get("logo_url"):
            payload["company"]["logo_url"] = _absolutize_media_url(
                payload["company"]["logo_url"], request
            )
        for item in payload.get("memberships") or []:
            if isinstance(item, dict) and item.get("logo_url"):
                item["logo_url"] = _absolutize_media_url(item["logo_url"], request)
        return Response(payload, status=status.HTTP_200_OK)
