from uuid import UUID

from drf_spectacular.utils import extend_schema
from rest_framework import status
from rest_framework.exceptions import ValidationError
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import AllowAny
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.permissions import (
    IsFullAuthenticatedUser,
    IsOnboardingToken,
    resolve_company_membership,
)
from apps.accounts.serializers import (
    ChangePasswordSerializer,
    EmailChangeRequestSerializer,
    ForgotPasswordSerializer,
    LoginResponseSerializer,
    LoginSerializer,
    LogoutSerializer,
    MessageResponseSerializer,
    OnboardingAdminDetailsSerializer,
    OnboardingBranchesSerializer,
    OnboardingCompanyDetailsSerializer,
    OnboardingCompleteSerializer,
    OnboardingStatusSerializer,
    RefreshResponseSerializer,
    RefreshTokenSerializer,
    RegisterEmailSerializer,
    RegisterResponseSerializer,
    RequestLoginOTPSerializer,
    ResendOTPSerializer,
    ResetPasswordSerializer,
    SetOnboardingPasswordSerializer,
    UpdateMeSerializer,
    UserProfileSerializer,
    VerifyEmailChangeSerializer,
    VerifyOTPResponseSerializer,
    VerifyOTPSerializer,
)
from apps.accounts.services import (
    authenticate_and_issue_tokens,
    change_user_password,
    complete_onboarding,
    get_onboarding_status,
    get_user_profile_payload,
    logout_and_revoke_token,
    refresh_user_tokens,
    register_with_email_otp,
    request_email_change_otp,
    request_login_otp,
    request_password_reset,
    resend_email_otp,
    reset_user_password,
    save_admin_details,
    save_branches_setup,
    save_company_details,
    set_onboarding_password,
    update_user_profile,
    verify_email_change_otp,
    verify_otp_and_continue,
)
from apps.accounts.throttling import (
    LoginRateThrottle,
    OTPRequestIPThrottle,
    OTPVerifyIPThrottle,
    PasswordResetRateThrottle,
)


class RegisterEmailView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []
    throttle_classes = [OTPRequestIPThrottle]

    @extend_schema(
        summary="Initiate signup with email OTP verification",
        request=RegisterEmailSerializer,
        responses={200: RegisterResponseSerializer},
        tags=["Authentication"],
    )
    def post(self, request: Request) -> Response:
        serializer = RegisterEmailSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        payload = register_with_email_otp(
            email=serializer.validated_data["email"],
            request=request,
        )
        return Response(payload, status=status.HTTP_200_OK)


class RequestLoginOTPView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []
    throttle_classes = [OTPRequestIPThrottle]

    @extend_schema(
        summary="Request a 6-digit login OTP by email",
        request=RequestLoginOTPSerializer,
        responses={200: MessageResponseSerializer},
        tags=["Authentication"],
    )
    def post(self, request: Request) -> Response:
        serializer = RequestLoginOTPSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        payload = request_login_otp(
            email=serializer.validated_data["email"],
            request=request,
        )
        return Response(payload, status=status.HTTP_200_OK)


class VerifyOTPView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []
    throttle_classes = [OTPVerifyIPThrottle]

    def get_authenticate_header(self, request: Request) -> str:
        return 'Bearer realm="api"'

    @extend_schema(
        summary="Verify a 6-digit email OTP",
        request=VerifyOTPSerializer,
        responses={200: VerifyOTPResponseSerializer},
        tags=["Authentication"],
    )
    def post(self, request: Request) -> Response:
        serializer = VerifyOTPSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        payload = verify_otp_and_continue(
            email=serializer.validated_data["email"],
            otp_code=serializer.validated_data["otp"],
            purpose=serializer.validated_data["purpose"],
            company_id=serializer.validated_data.get("company_id"),
            request=request,
        )
        return Response(payload, status=status.HTTP_200_OK)


class ResendOTPView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []
    throttle_classes = [OTPRequestIPThrottle]

    @extend_schema(
        summary="Resend a 6-digit email OTP",
        request=ResendOTPSerializer,
        responses={200: MessageResponseSerializer},
        tags=["Authentication"],
    )
    def post(self, request: Request) -> Response:
        serializer = ResendOTPSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        payload = resend_email_otp(
            email=serializer.validated_data["email"],
            purpose=serializer.validated_data["purpose"],
            request=request,
        )
        return Response(payload, status=status.HTTP_200_OK)


class SetOnboardingPasswordView(APIView):
    permission_classes = [IsOnboardingToken]

    @extend_schema(
        summary="Set strong password after email OTP verification",
        request=SetOnboardingPasswordSerializer,
        responses={200: MessageResponseSerializer},
        tags=["Authentication"],
    )
    def post(self, request: Request) -> Response:
        serializer = SetOnboardingPasswordSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        payload = set_onboarding_password(
            user=request.user,  # type: ignore[arg-type]
            password=serializer.validated_data["password"],
            request=request,
        )
        return Response(payload, status=status.HTTP_200_OK)


class LoginView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []
    throttle_classes = [LoginRateThrottle]

    def get_authenticate_header(self, request: Request) -> str:
        return 'Bearer realm="api"'

    @extend_schema(
        summary="Authenticate user with email/phone and password",
        request=LoginSerializer,
        responses={200: LoginResponseSerializer},
        tags=["Authentication"],
    )
    def post(self, request: Request) -> Response:
        serializer = LoginSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        payload = authenticate_and_issue_tokens(
            identifier=serializer.validated_data["identifier"],
            password=serializer.validated_data["password"],
            company_id=serializer.validated_data.get("company_id"),
            request=request,
        )
        return Response(payload, status=status.HTTP_200_OK)


class RefreshTokenView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []

    def get_authenticate_header(self, request: Request) -> str:
        return 'Bearer realm="api"'

    @extend_schema(
        summary="Rotate refresh token and issue a new access token",
        request=RefreshTokenSerializer,
        responses={200: RefreshResponseSerializer},
        tags=["Authentication"],
    )
    def post(self, request: Request) -> Response:
        serializer = RefreshTokenSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        payload = refresh_user_tokens(
            refresh_token=serializer.validated_data["refresh"],
            request=request,
        )
        return Response(payload, status=status.HTTP_200_OK)


class LogoutView(APIView):
    permission_classes = [IsFullAuthenticatedUser]

    @extend_schema(
        summary="Logout and revoke refresh token",
        request=LogoutSerializer,
        responses={200: MessageResponseSerializer},
        tags=["Authentication"],
    )
    def post(self, request: Request) -> Response:
        serializer = LogoutSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        logout_and_revoke_token(
            user=request.user,  # type: ignore[arg-type]
            refresh_token=serializer.validated_data["refresh"],
            request=request,
        )
        return Response({"detail": "Successfully logged out."}, status=status.HTTP_200_OK)


def _absolutize_media_url(value: str | None, request: Request) -> str | None:
    if value and isinstance(value, str) and value.startswith("/"):
        return request.build_absolute_uri(value)
    return value


def _absolutize_profile_payload(payload: dict, request: Request) -> dict:
    if payload.get("profile_image_url"):
        payload["profile_image_url"] = _absolutize_media_url(payload["profile_image_url"], request)
    company = payload.get("company")
    if isinstance(company, dict) and company.get("logo_url"):
        company["logo_url"] = _absolutize_media_url(company["logo_url"], request)
    for item in payload.get("memberships") or []:
        if isinstance(item, dict) and item.get("logo_url"):
            item["logo_url"] = _absolutize_media_url(item["logo_url"], request)
    return payload


class MeView(APIView):
    permission_classes = [IsFullAuthenticatedUser]
    parser_classes = [JSONParser, MultiPartParser, FormParser]

    @extend_schema(
        summary="Get current authenticated user profile",
        responses={200: UserProfileSerializer},
        tags=["Authentication"],
    )
    def get(self, request: Request) -> Response:
        membership = resolve_company_membership(request)
        payload = get_user_profile_payload(
            user=request.user,  # type: ignore[arg-type]
            membership=membership,
        )
        return Response(_absolutize_profile_payload(payload, request), status=status.HTTP_200_OK)

    @extend_schema(
        summary="Update permitted personal profile fields",
        request=UpdateMeSerializer,
        responses={200: UserProfileSerializer},
        tags=["Authentication"],
    )
    def patch(self, request: Request) -> Response:
        serializer = UpdateMeSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        membership = resolve_company_membership(request)
        payload = update_user_profile(
            user=request.user,  # type: ignore[arg-type]
            first_name=serializer.validated_data.get("first_name"),
            last_name=serializer.validated_data.get("last_name"),
            preferred_language=serializer.validated_data.get("preferred_language"),
            profile_image=serializer.validated_data.get("profile_image"),
            membership=membership,
            request=request,
        )
        return Response(_absolutize_profile_payload(payload, request), status=status.HTTP_200_OK)


class ChangePasswordView(APIView):
    permission_classes = [IsFullAuthenticatedUser]

    @extend_schema(
        summary="Change current user's password",
        request=ChangePasswordSerializer,
        responses={200: MessageResponseSerializer},
        tags=["Authentication"],
    )
    def post(self, request: Request) -> Response:
        serializer = ChangePasswordSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        change_user_password(
            user=request.user,  # type: ignore[arg-type]
            current_password=serializer.validated_data["current_password"],
            new_password=serializer.validated_data["new_password"],
            request=request,
        )
        return Response({"detail": "Password updated successfully."}, status=status.HTTP_200_OK)


class ForgotPasswordView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []
    throttle_classes = [PasswordResetRateThrottle]

    @extend_schema(
        summary="Request a one-time password reset token",
        request=ForgotPasswordSerializer,
        responses={200: MessageResponseSerializer},
        tags=["Authentication"],
    )
    def post(self, request: Request) -> Response:
        serializer = ForgotPasswordSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        request_password_reset(
            identifier=serializer.validated_data["identifier"],
            request=request,
        )
        return Response(
            {"detail": "If an account matches that identifier, reset instructions have been sent."},
            status=status.HTTP_200_OK,
        )


class ResetPasswordView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []
    throttle_classes = [PasswordResetRateThrottle]

    @extend_schema(
        summary="Complete password reset using a one-time reset token",
        request=ResetPasswordSerializer,
        responses={200: MessageResponseSerializer},
        tags=["Authentication"],
    )
    def post(self, request: Request) -> Response:
        serializer = ResetPasswordSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        reset_user_password(
            token=serializer.validated_data["token"],
            new_password=serializer.validated_data["new_password"],
            request=request,
        )
        return Response(
            {"detail": "Password has been reset successfully."},
            status=status.HTTP_200_OK,
        )


class RequestEmailChangeOTPView(APIView):
    permission_classes = [IsFullAuthenticatedUser]
    throttle_classes = [OTPRequestIPThrottle]

    @extend_schema(
        summary="Request OTP to verify a new email address",
        request=EmailChangeRequestSerializer,
        responses={200: MessageResponseSerializer},
        tags=["Account Management"],
    )
    def post(self, request: Request) -> Response:
        serializer = EmailChangeRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        payload = request_email_change_otp(
            user=request.user,  # type: ignore[arg-type]
            new_email=serializer.validated_data["new_email"],
            request=request,
        )
        return Response(payload, status=status.HTTP_200_OK)


class VerifyEmailChangeView(APIView):
    permission_classes = [IsFullAuthenticatedUser]
    throttle_classes = [OTPVerifyIPThrottle]

    @extend_schema(
        summary="Verify OTP and complete account email change",
        request=VerifyEmailChangeSerializer,
        responses={200: UserProfileSerializer},
        tags=["Account Management"],
    )
    def post(self, request: Request) -> Response:
        serializer = VerifyEmailChangeSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        payload = verify_email_change_otp(
            user=request.user,  # type: ignore[arg-type]
            new_email=serializer.validated_data["new_email"],
            otp_code=serializer.validated_data["otp"],
            request=request,
        )
        return Response(payload, status=status.HTTP_200_OK)


class OnboardingStatusView(APIView):
    permission_classes = [IsOnboardingToken]

    @extend_schema(
        summary="Get saved company onboarding progress",
        responses={200: OnboardingStatusSerializer},
        tags=["Onboarding"],
    )
    def get(self, request: Request) -> Response:
        payload = get_onboarding_status(user=request.user)  # type: ignore[arg-type]
        return Response(payload, status=status.HTTP_200_OK)


class OnboardingAdminDetailsView(APIView):
    permission_classes = [IsOnboardingToken]
    parser_classes = [JSONParser, MultiPartParser, FormParser]

    @extend_schema(
        summary="Save Step 1 admin personal details",
        request=OnboardingAdminDetailsSerializer,
        responses={200: OnboardingStatusSerializer},
        tags=["Onboarding"],
    )
    def post(self, request: Request) -> Response:
        serializer = OnboardingAdminDetailsSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        payload = save_admin_details(
            user=request.user,  # type: ignore[arg-type]
            first_name=serializer.validated_data["first_name"],
            last_name=serializer.validated_data.get("last_name", ""),
            phone=serializer.validated_data["phone"],
            profile_image=serializer.validated_data.get("profile_image"),
            request=request,
        )
        return Response(payload, status=status.HTTP_200_OK)


class OnboardingCompanyDetailsView(APIView):
    permission_classes = [IsOnboardingToken]
    parser_classes = [JSONParser, MultiPartParser, FormParser]

    @extend_schema(
        summary="Save Step 2 company details",
        request=OnboardingCompanyDetailsSerializer,
        responses={200: OnboardingStatusSerializer},
        tags=["Onboarding"],
    )
    def post(self, request: Request) -> Response:
        serializer = OnboardingCompanyDetailsSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        payload = save_company_details(
            user=request.user,  # type: ignore[arg-type]
            data=serializer.validated_data,
            logo=serializer.validated_data.get("logo"),
            request=request,
        )
        return Response(payload, status=status.HTTP_200_OK)


class OnboardingBranchesView(APIView):
    permission_classes = [IsOnboardingToken]

    @extend_schema(
        summary="Save Step 3 initial branch configuration",
        request=OnboardingBranchesSerializer,
        responses={200: OnboardingStatusSerializer},
        tags=["Onboarding"],
    )
    def post(self, request: Request) -> Response:
        serializer = OnboardingBranchesSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        payload = save_branches_setup(
            user=request.user,  # type: ignore[arg-type]
            has_multiple_branches=serializer.validated_data["has_multiple_branches"],
            branches=serializer.validated_data.get("branches", []),
            request=request,
        )
        return Response(payload, status=status.HTTP_200_OK)


class OnboardingCompleteView(APIView):
    permission_classes = [IsOnboardingToken]
    parser_classes = [JSONParser, MultiPartParser, FormParser]

    @extend_schema(
        summary="Atomically create Company, Owner Membership, Branches & issue full JWT session",
        request=OnboardingCompleteSerializer,
        responses={201: LoginResponseSerializer},
        tags=["Onboarding"],
    )
    def post(self, request: Request) -> Response:
        serializer = OnboardingCompleteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        header_key = request.META.get("HTTP_IDEMPOTENCY_KEY")
        body_key = serializer.validated_data.get("idempotency_key")
        idempotency_key = body_key
        if header_key and idempotency_key is None:
            try:
                idempotency_key = UUID(str(header_key).strip())
            except ValueError as exc:
                raise ValidationError(
                    {"idempotency_key": ["Idempotency-Key header must be a valid UUID."]}
                ) from exc

        payload = complete_onboarding(
            user=request.user,  # type: ignore[arg-type]
            idempotency_key=idempotency_key,
            logo=serializer.validated_data.get("logo"),
            admin_details_override=serializer.validated_data.get("admin_details"),
            company_details_override=serializer.validated_data.get("company_details"),
            branches_override=serializer.validated_data.get("branches_data"),
            request=request,
        )
        return Response(payload, status=status.HTTP_201_CREATED)
