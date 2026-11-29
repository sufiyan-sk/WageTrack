from rest_framework import serializers

from apps.accounts.models import (
    AccountStatusChoices,
    LanguageChoices,
    OnboardingStepChoices,
    OTPPurposeChoices,
    RoleChoices,
)


class LoginSerializer(serializers.Serializer):
    """Validate login credentials via email/phone + password."""

    identifier = serializers.CharField(required=False, allow_blank=False, max_length=255)
    email = serializers.EmailField(required=False, allow_blank=False)
    phone = serializers.CharField(required=False, allow_blank=False, max_length=20)
    password = serializers.CharField(write_only=True, trim_whitespace=False)
    company_id = serializers.UUIDField(required=False)

    def validate(self, attrs: dict) -> dict:
        identifier = attrs.get("identifier") or attrs.get("email") or attrs.get("phone")
        if not identifier or not str(identifier).strip():
            raise serializers.ValidationError(
                {"identifier": ["Provide an email address or phone number."]}
            )
        attrs["identifier"] = str(identifier).strip()
        return attrs


class RegisterEmailSerializer(serializers.Serializer):
    email = serializers.EmailField(max_length=255)


class RequestLoginOTPSerializer(serializers.Serializer):
    email = serializers.EmailField(max_length=255)


class VerifyOTPSerializer(serializers.Serializer):
    email = serializers.EmailField(max_length=255)
    otp = serializers.CharField(min_length=6, max_length=6)
    purpose = serializers.ChoiceField(choices=OTPPurposeChoices.choices)
    company_id = serializers.UUIDField(required=False)


class ResendOTPSerializer(serializers.Serializer):
    email = serializers.EmailField(max_length=255)
    purpose = serializers.ChoiceField(choices=OTPPurposeChoices.choices)


class SetOnboardingPasswordSerializer(serializers.Serializer):
    password = serializers.CharField(write_only=True, trim_whitespace=False, min_length=8)


class CompanySummarySerializer(serializers.Serializer):
    id = serializers.UUIDField()
    name = serializers.CharField()
    slug = serializers.CharField()
    currency_code = serializers.CharField()
    timezone = serializers.CharField()
    role = serializers.ChoiceField(choices=RoleChoices.choices)


class UserProfileSerializer(serializers.Serializer):
    id = serializers.UUIDField()
    email = serializers.EmailField(allow_null=True)
    is_email_verified = serializers.BooleanField()
    phone = serializers.CharField(allow_null=True)
    first_name = serializers.CharField()
    last_name = serializers.CharField()
    full_name = serializers.CharField()
    role = serializers.ChoiceField(choices=RoleChoices.choices)
    account_status = serializers.ChoiceField(choices=AccountStatusChoices.choices)
    preferred_language = serializers.ChoiceField(choices=LanguageChoices.choices)
    is_active = serializers.BooleanField()
    created_at = serializers.DateTimeField()
    updated_at = serializers.DateTimeField()
    company = CompanySummarySerializer(allow_null=True)


class LoginResponseSerializer(serializers.Serializer):
    access = serializers.CharField(allow_null=True)
    refresh = serializers.CharField(allow_null=True)
    onboarding_required = serializers.BooleanField()
    onboarding_token = serializers.CharField(required=False)
    requires_company_selection = serializers.BooleanField()
    memberships = CompanySummarySerializer(many=True)
    user = UserProfileSerializer()


class RegisterResponseSerializer(serializers.Serializer):
    detail = serializers.CharField()
    email = serializers.EmailField()
    expires_at = serializers.DateTimeField()
    resend_cooldown_seconds = serializers.IntegerField()


class VerifyOTPResponseSerializer(serializers.Serializer):
    verified = serializers.BooleanField()
    purpose = serializers.ChoiceField(choices=OTPPurposeChoices.choices)
    onboarding_required = serializers.BooleanField(required=False)
    onboarding_token = serializers.CharField(required=False)
    has_password = serializers.BooleanField(required=False)
    access = serializers.CharField(required=False)
    refresh = serializers.CharField(required=False)
    requires_company_selection = serializers.BooleanField(required=False)
    memberships = CompanySummarySerializer(many=True, required=False)
    user = UserProfileSerializer()


class RefreshTokenSerializer(serializers.Serializer):
    refresh = serializers.CharField(allow_blank=False)


class RefreshResponseSerializer(serializers.Serializer):
    access = serializers.CharField()
    refresh = serializers.CharField()


class LogoutSerializer(serializers.Serializer):
    refresh = serializers.CharField(allow_blank=False)


class UpdateMeSerializer(serializers.Serializer):
    first_name = serializers.CharField(required=False, max_length=75, allow_blank=False)
    last_name = serializers.CharField(required=False, max_length=75, allow_blank=True)
    preferred_language = serializers.ChoiceField(required=False, choices=LanguageChoices.choices)


class ChangePasswordSerializer(serializers.Serializer):
    current_password = serializers.CharField(write_only=True, trim_whitespace=False)
    new_password = serializers.CharField(write_only=True, trim_whitespace=False, min_length=8)


class ForgotPasswordSerializer(serializers.Serializer):
    identifier = serializers.CharField(required=False, allow_blank=False, max_length=255)
    email = serializers.EmailField(required=False, allow_blank=False)
    phone = serializers.CharField(required=False, allow_blank=False, max_length=20)

    def validate(self, attrs: dict) -> dict:
        identifier = attrs.get("identifier") or attrs.get("email") or attrs.get("phone")
        if not identifier or not str(identifier).strip():
            raise serializers.ValidationError(
                {"identifier": ["Provide an email address or phone number."]}
            )
        attrs["identifier"] = str(identifier).strip()
        return attrs


class ResetPasswordSerializer(serializers.Serializer):
    token = serializers.CharField(allow_blank=False)
    new_password = serializers.CharField(write_only=True, trim_whitespace=False, min_length=8)


class EmailChangeRequestSerializer(serializers.Serializer):
    new_email = serializers.EmailField(max_length=255)


class VerifyEmailChangeSerializer(serializers.Serializer):
    new_email = serializers.EmailField(max_length=255)
    otp = serializers.CharField(min_length=6, max_length=6)


class OnboardingAdminDetailsSerializer(serializers.Serializer):
    first_name = serializers.CharField(max_length=75, allow_blank=False)
    last_name = serializers.CharField(max_length=75, allow_blank=True, default="")
    phone = serializers.CharField(max_length=20, allow_blank=False)
    profile_image = serializers.ImageField(required=False, allow_null=True)


class OnboardingCompanyDetailsSerializer(serializers.Serializer):
    company_name = serializers.CharField(max_length=150, allow_blank=False)
    logo = serializers.ImageField(required=False, allow_null=True)
    industry = serializers.CharField(max_length=120, required=False, allow_blank=True, default="")
    phone = serializers.CharField(max_length=25, allow_blank=False)
    email = serializers.EmailField(max_length=255, required=False, allow_blank=True, default="")
    address = serializers.CharField(allow_blank=False)
    country = serializers.CharField(max_length=100, required=False, default="India")
    state = serializers.CharField(max_length=100, allow_blank=False)
    city = serializers.CharField(max_length=100, allow_blank=False)
    postal_code = serializers.CharField(max_length=20, allow_blank=False)
    timezone = serializers.CharField(max_length=64, required=False, default="Asia/Kolkata")
    currency_code = serializers.CharField(max_length=3, required=False, default="INR")


class BranchItemSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=150, allow_blank=False)
    address = serializers.CharField(required=False, allow_blank=True, default="")
    city = serializers.CharField(max_length=100, required=False, allow_blank=True, default="")
    state = serializers.CharField(max_length=100, required=False, allow_blank=True, default="")
    postal_code = serializers.CharField(max_length=20, required=False, allow_blank=True, default="")
    latitude = serializers.DecimalField(
        max_digits=9,
        decimal_places=6,
        required=False,
        allow_null=True,
    )
    longitude = serializers.DecimalField(
        max_digits=9,
        decimal_places=6,
        required=False,
        allow_null=True,
    )


class OnboardingBranchesSerializer(serializers.Serializer):
    has_multiple_branches = serializers.BooleanField()
    branches = BranchItemSerializer(many=True, required=False, default=list)


class OnboardingCompleteSerializer(serializers.Serializer):
    idempotency_key = serializers.UUIDField(required=False)
    logo = serializers.ImageField(required=False, allow_null=True)
    admin_details = OnboardingAdminDetailsSerializer(required=False)
    company_details = OnboardingCompanyDetailsSerializer(required=False)
    branches_data = OnboardingBranchesSerializer(required=False)


class OnboardingStatusSerializer(serializers.Serializer):
    verified_email = serializers.EmailField()
    has_password = serializers.BooleanField()
    current_step = serializers.ChoiceField(choices=OnboardingStepChoices.choices)
    admin_details = serializers.DictField()
    company_details = serializers.DictField()
    branches_data = serializers.DictField()
    completed = serializers.BooleanField()
    completed_company_id = serializers.UUIDField(allow_null=True)


class MessageResponseSerializer(serializers.Serializer):
    detail = serializers.CharField()
