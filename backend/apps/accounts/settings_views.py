"""Account switching, verification, security session, and user preferences views."""

from uuid import UUID

from drf_spectacular.utils import extend_schema
from rest_framework import status
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.permissions import IsFullAuthenticatedUser
from apps.accounts.serializers import (
    MessageResponseSerializer,
    PhoneChangeRequestSerializer,
    SwitchCompanySerializer,
    UserPreferencesSerializer,
    UserPreferencesWriteSerializer,
    UserProfileSerializer,
    VerifyPhoneChangeSerializer,
)
from apps.accounts.services.auth_service import (
    get_or_create_user_preferences,
    list_user_memberships,
    list_user_sessions_and_history,
    request_phone_change_otp,
    revoke_other_user_sessions,
    revoke_user_session,
    switch_company_session,
    update_user_preferences,
    verify_phone_change_otp,
)
from apps.accounts.views import _absolutize_media_url, _absolutize_profile_payload


def _get_session_id_from_request(request: Request) -> UUID | None:
    auth = getattr(request, "auth", None)
    if auth is not None and hasattr(auth, "get"):
        raw = auth.get("sid")
        if raw:
            try:
                return UUID(str(raw))
            except ValueError:
                return None
    return None


class CompanyMembershipsView(APIView):
    permission_classes = [IsFullAuthenticatedUser]

    @extend_schema(
        summary="List active company memberships for current user",
        tags=["Authentication"],
    )
    def get(self, request: Request) -> Response:
        memberships = list_user_memberships(user=request.user)  # type: ignore[arg-type]
        for item in memberships:
            if item.get("logo_url"):
                item["logo_url"] = _absolutize_media_url(item["logo_url"], request)
        return Response({"memberships": memberships}, status=status.HTTP_200_OK)


class SwitchCompanyView(APIView):
    permission_classes = [IsFullAuthenticatedUser]

    @extend_schema(
        summary="Switch active company workspace and reissue scoped tokens",
        request=SwitchCompanySerializer,
        tags=["Authentication"],
    )
    def post(self, request: Request) -> Response:
        serializer = SwitchCompanySerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        payload = switch_company_session(
            user=request.user,  # type: ignore[arg-type]
            company_id=serializer.validated_data["company_id"],
            current_session_id=_get_session_id_from_request(request),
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


class RequestPhoneChangeOTPView(APIView):
    permission_classes = [IsFullAuthenticatedUser]

    @extend_schema(
        summary="Request OTP to verify phone number change",
        request=PhoneChangeRequestSerializer,
        tags=["Authentication"],
    )
    def post(self, request: Request) -> Response:
        serializer = PhoneChangeRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        payload = request_phone_change_otp(
            user=request.user,  # type: ignore[arg-type]
            new_phone=serializer.validated_data["new_phone"],
            request=request,
        )
        return Response(payload, status=status.HTTP_200_OK)


class VerifyPhoneChangeView(APIView):
    permission_classes = [IsFullAuthenticatedUser]

    @extend_schema(
        summary="Verify OTP and update user phone number",
        request=VerifyPhoneChangeSerializer,
        responses={200: UserProfileSerializer},
        tags=["Authentication"],
    )
    def post(self, request: Request) -> Response:
        serializer = VerifyPhoneChangeSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        payload = verify_phone_change_otp(
            user=request.user,  # type: ignore[arg-type]
            new_phone=serializer.validated_data["new_phone"],
            otp_code=serializer.validated_data["otp"],
            request=request,
        )
        return Response(_absolutize_profile_payload(payload, request), status=status.HTTP_200_OK)


class UserSessionsView(APIView):
    permission_classes = [IsFullAuthenticatedUser]

    @extend_schema(summary="List active sessions and recent login history", tags=["Security"])
    def get(self, request: Request) -> Response:
        payload = list_user_sessions_and_history(
            user=request.user,  # type: ignore[arg-type]
            current_session_id=_get_session_id_from_request(request),
        )
        return Response(payload, status=status.HTTP_200_OK)


class RevokeSessionView(APIView):
    permission_classes = [IsFullAuthenticatedUser]

    @extend_schema(
        summary="Revoke a specific device session",
        responses={200: MessageResponseSerializer},
        tags=["Security"],
    )
    def post(self, request: Request, session_id: UUID) -> Response:
        revoke_user_session(
            user=request.user,  # type: ignore[arg-type]
            session_id=session_id,
            request=request,
        )
        return Response({"detail": "Session revoked."}, status=status.HTTP_200_OK)


class RevokeOtherSessionsView(APIView):
    permission_classes = [IsFullAuthenticatedUser]

    @extend_schema(
        summary="Logout from all other devices except the current session",
        responses={200: MessageResponseSerializer},
        tags=["Security"],
    )
    def post(self, request: Request) -> Response:
        revoked_count = revoke_other_user_sessions(
            user=request.user,  # type: ignore[arg-type]
            current_session_id=_get_session_id_from_request(request),
            request=request,
        )
        return Response(
            {
                "detail": (
                    f"Signed out of {revoked_count} other device(s)."
                    if revoked_count
                    else "No other active device sessions found."
                ),
                "revoked_count": revoked_count,
            },
            status=status.HTTP_200_OK,
        )


class UserPreferencesView(APIView):
    permission_classes = [IsFullAuthenticatedUser]

    @extend_schema(
        summary="Get user notification and display preferences",
        responses={200: UserPreferencesSerializer},
        tags=["Preferences"],
    )
    def get(self, request: Request) -> Response:
        prefs = get_or_create_user_preferences(user=request.user)  # type: ignore[arg-type]
        data = UserPreferencesSerializer(prefs).data
        data["preferred_language"] = request.user.preferred_language  # type: ignore[union-attr]
        return Response(data, status=status.HTTP_200_OK)

    @extend_schema(
        summary="Update user notification and display preferences",
        request=UserPreferencesWriteSerializer,
        responses={200: UserPreferencesSerializer},
        tags=["Preferences"],
    )
    def patch(self, request: Request) -> Response:
        serializer = UserPreferencesWriteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        prefs = update_user_preferences(
            user=request.user,  # type: ignore[arg-type]
            data=dict(serializer.validated_data),
            request=request,
        )
        data = UserPreferencesSerializer(prefs).data
        data["preferred_language"] = request.user.preferred_language  # type: ignore[union-attr]
        return Response(data, status=status.HTTP_200_OK)
