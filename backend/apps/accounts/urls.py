from django.urls import path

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
]
