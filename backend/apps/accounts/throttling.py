from rest_framework.throttling import SimpleRateThrottle


class LoginRateThrottle(SimpleRateThrottle):
    """Rate limit login attempts per client IP to mitigate brute-force attacks."""

    scope = "auth_login"

    def get_cache_key(self, request, view) -> str | None:
        ident = self.get_ident(request)
        return self.cache_format % {"scope": self.scope, "ident": ident}


class PasswordResetRateThrottle(SimpleRateThrottle):
    """Rate limit forgot/reset password requests per client IP."""

    scope = "auth_password_reset"

    def get_cache_key(self, request, view) -> str | None:
        ident = self.get_ident(request)
        return self.cache_format % {"scope": self.scope, "ident": ident}


class OTPRequestIPThrottle(SimpleRateThrottle):
    """Rate limit OTP issuance/resend requests per client IP."""

    scope = "otp_request_ip"

    def get_cache_key(self, request, view) -> str | None:
        ident = self.get_ident(request)
        return self.cache_format % {"scope": self.scope, "ident": ident}


class OTPVerifyIPThrottle(SimpleRateThrottle):
    """Rate limit OTP verification attempts per client IP."""

    scope = "otp_verify_ip"

    def get_cache_key(self, request, view) -> str | None:
        ident = self.get_ident(request)
        return self.cache_format % {"scope": self.scope, "ident": ident}


class AdminInviteRateThrottle(SimpleRateThrottle):
    """Rate limit admin invitations issued per user/IP."""

    scope = "admin_invite"

    def get_cache_key(self, request, view) -> str | None:
        if getattr(request, "user", None) and request.user.is_authenticated:
            return self.cache_format % {"scope": self.scope, "ident": str(request.user.id)}
        return self.cache_format % {"scope": self.scope, "ident": self.get_ident(request)}


class InviteAcceptRateThrottle(SimpleRateThrottle):
    """Rate limit invitation preview/accept attempts per client IP."""

    scope = "invite_accept"

    def get_cache_key(self, request, view) -> str | None:
        ident = self.get_ident(request)
        return self.cache_format % {"scope": self.scope, "ident": ident}
