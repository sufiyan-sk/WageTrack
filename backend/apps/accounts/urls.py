from django.urls import path

from apps.accounts.settings_views import (
    CompanyMembershipsView,
    RequestPhoneChangeOTPView,
    RevokeOtherSessionsView,
    RevokeSessionView,
    SwitchCompanyView,
    UserPreferencesView,
    UserSessionsView,
    VerifyPhoneChangeView,
)
from apps.accounts.views import (
    ChangePasswordView,
    ForgotPasswordView,
    LoginView,
    LogoutView,
    MeView,
    RefreshTokenView,
    RegisterEmailView,
    RequestEmailChangeOTPView,
    RequestLoginOTPView,
    ResendOTPView,
    ResetPasswordView,
    SetOnboardingPasswordView,
    VerifyEmailChangeView,
    VerifyOTPView,
)

app_name = "accounts"

urlpatterns = [
    path("register/", RegisterEmailView.as_view(), name="register"),
    path("login/", LoginView.as_view(), name="login"),
    path("login/request-otp/", RequestLoginOTPView.as_view(), name="login-request-otp"),
    path("verify-otp/", VerifyOTPView.as_view(), name="verify-otp"),
    path("resend-otp/", ResendOTPView.as_view(), name="resend-otp"),
    path("set-password/", SetOnboardingPasswordView.as_view(), name="set-password"),
    path("refresh/", RefreshTokenView.as_view(), name="refresh"),
    path("logout/", LogoutView.as_view(), name="logout"),
    path("me/", MeView.as_view(), name="me"),
    path("memberships/", CompanyMembershipsView.as_view(), name="memberships"),
    path("switch-company/", SwitchCompanyView.as_view(), name="switch-company"),
    path("change-password/", ChangePasswordView.as_view(), name="change-password"),
    path("forgot-password/", ForgotPasswordView.as_view(), name="forgot-password"),
    path("reset-password/", ResetPasswordView.as_view(), name="reset-password"),
    path("change-email/", RequestEmailChangeOTPView.as_view(), name="change-email"),
    path(
        "request-email-change-otp/",
        RequestEmailChangeOTPView.as_view(),
        name="request-email-change-otp",
    ),
    path("verify-email-change/", VerifyEmailChangeView.as_view(), name="verify-email-change"),
    path(
        "request-phone-change-otp/",
        RequestPhoneChangeOTPView.as_view(),
        name="request-phone-change-otp",
    ),
    path("verify-phone-change/", VerifyPhoneChangeView.as_view(), name="verify-phone-change"),
    path("sessions/", UserSessionsView.as_view(), name="sessions"),
    path(
        "sessions/revoke-others/",
        RevokeOtherSessionsView.as_view(),
        name="sessions-revoke-others",
    ),
    path(
        "sessions/<uuid:session_id>/revoke/",
        RevokeSessionView.as_view(),
        name="session-revoke",
    ),
    path("preferences/", UserPreferencesView.as_view(), name="preferences"),
]
