from rest_framework import serializers

from apps.accounts.models import (
    AccountStatusChoices,
    BugSeverityChoices,
    CompanyInvitation,
    CompanyMembership,
    DateFormatChoices,
    LanguageChoices,
    OnboardingStepChoices,
    OTPPurposeChoices,
    RoleChoices,
    SupportFeedbackReport,
    SupportReportTypeChoices,
    ThemeModeChoices,
    UserPreferences,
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
    membership_id = serializers.UUIDField(required=False)
    name = serializers.CharField()
    slug = serializers.CharField()
    logo_url = serializers.CharField(allow_null=True, required=False)
    currency_code = serializers.CharField()
    timezone = serializers.CharField()
    role = serializers.ChoiceField(choices=RoleChoices.choices)
    permissions = serializers.ListField(
        child=serializers.CharField(), required=False, default=list
    )
    membership_status = serializers.CharField(required=False)


class ActiveMembershipSerializer(serializers.Serializer):
    id = serializers.UUIDField()
    role = serializers.ChoiceField(choices=RoleChoices.choices)
    permissions = serializers.ListField(child=serializers.CharField())
    membership_version = serializers.IntegerField()
    status = serializers.CharField()


class UserProfileSerializer(serializers.Serializer):
    id = serializers.UUIDField()
    email = serializers.EmailField(allow_null=True)
    is_email_verified = serializers.BooleanField()
    phone = serializers.CharField(allow_null=True)
    first_name = serializers.CharField()
    last_name = serializers.CharField()
    full_name = serializers.CharField()
    profile_image_url = serializers.CharField(allow_null=True, required=False)
    role = serializers.ChoiceField(choices=RoleChoices.choices)
    account_status = serializers.ChoiceField(choices=AccountStatusChoices.choices)
    preferred_language = serializers.ChoiceField(choices=LanguageChoices.choices)
    is_active = serializers.BooleanField()
    last_login = serializers.DateTimeField(allow_null=True, required=False)
    created_at = serializers.DateTimeField()
    updated_at = serializers.DateTimeField()
    company = CompanySummarySerializer(allow_null=True)
    active_membership = ActiveMembershipSerializer(allow_null=True, required=False)
    memberships = CompanySummarySerializer(many=True, required=False)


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
    profile_image = serializers.ImageField(required=False, allow_null=True)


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


class SwitchCompanySerializer(serializers.Serializer):
    company_id = serializers.UUIDField()


class PhoneChangeRequestSerializer(serializers.Serializer):
    new_phone = serializers.CharField(max_length=20, allow_blank=False)


class VerifyPhoneChangeSerializer(serializers.Serializer):
    new_phone = serializers.CharField(max_length=20, allow_blank=False)
    otp = serializers.CharField(min_length=6, max_length=6)


class UserPreferencesSerializer(serializers.ModelSerializer[UserPreferences]):
    preferred_language = serializers.ChoiceField(
        choices=LanguageChoices.choices, required=False
    )

    class Meta:
        model = UserPreferences
        fields = (
            "notify_attendance",
            "notify_employees",
            "notify_salary_payments",
            "notify_advances_bonuses",
            "notify_account_alerts",
            "notify_admin_invitations",
            "theme_mode",
            "date_format",
            "preferred_language",
        )


class UserPreferencesWriteSerializer(serializers.Serializer):
    notify_attendance = serializers.BooleanField(required=False)
    notify_employees = serializers.BooleanField(required=False)
    notify_salary_payments = serializers.BooleanField(required=False)
    notify_advances_bonuses = serializers.BooleanField(required=False)
    notify_account_alerts = serializers.BooleanField(required=False)
    notify_admin_invitations = serializers.BooleanField(required=False)
    theme_mode = serializers.ChoiceField(choices=ThemeModeChoices.choices, required=False)
    date_format = serializers.ChoiceField(choices=DateFormatChoices.choices, required=False)
    preferred_language = serializers.ChoiceField(choices=LanguageChoices.choices, required=False)


class CompanyAdminMemberSerializer(serializers.ModelSerializer[CompanyMembership]):
    user_id = serializers.UUIDField(source="user.id", read_only=True)
    full_name = serializers.CharField(source="user.full_name", read_only=True)
    email = serializers.EmailField(source="user.email", read_only=True)
    phone = serializers.CharField(source="user.phone", allow_null=True, read_only=True)
    profile_image_url = serializers.SerializerMethodField()
    last_login = serializers.DateTimeField(
        source="user.last_login", allow_null=True, read_only=True
    )
    permissions = serializers.SerializerMethodField()
    invited_by_name = serializers.SerializerMethodField()

    class Meta:
        model = CompanyMembership
        fields = (
            "id",
            "user_id",
            "full_name",
            "email",
            "phone",
            "profile_image_url",
            "role",
            "permissions",
            "status",
            "is_active",
            "invitation_status",
            "invited_by_name",
            "last_login",
            "last_active_at",
            "created_at",
        )

    def get_profile_image_url(self, obj: CompanyMembership) -> str | None:
        if not obj.user.profile_image:
            return None
        req = self.context.get("request")
        url = obj.user.profile_image.url
        return req.build_absolute_uri(url) if req else url

    def get_permissions(self, obj: CompanyMembership) -> list[str]:
        return obj.effective_permissions

    def get_invited_by_name(self, obj: CompanyMembership) -> str | None:
        return obj.invited_by.full_name if obj.invited_by else None


class CompanyInvitationSerializer(serializers.ModelSerializer[CompanyInvitation]):
    invited_by_name = serializers.CharField(source="invited_by.full_name", read_only=True)
    accepted_by_name = serializers.SerializerMethodField()

    class Meta:
        model = CompanyInvitation
        fields = (
            "id",
            "email",
            "phone",
            "full_name",
            "role",
            "permissions",
            "status",
            "expires_at",
            "resend_count",
            "last_sent_at",
            "invited_by_name",
            "accepted_by_name",
            "accepted_at",
            "revoked_at",
            "created_at",
        )

    def get_accepted_by_name(self, obj: CompanyInvitation) -> str | None:
        return obj.accepted_by.full_name if obj.accepted_by else None


class CreateAdminInvitationSerializer(serializers.Serializer):
    full_name = serializers.CharField(max_length=150, allow_blank=False)
    email = serializers.EmailField(max_length=255)
    phone = serializers.CharField(max_length=20, required=False, allow_blank=True, default="")
    role = serializers.ChoiceField(
        choices=[
            (RoleChoices.ADMIN, "Admin"),
            (RoleChoices.MANAGER, "Manager"),
            (RoleChoices.ACCOUNTANT, "Accountant"),
        ]
    )
    permissions = serializers.ListField(
        child=serializers.CharField(),
        required=False,
        allow_empty=True,
    )


class UpdateAdminMembershipSerializer(serializers.Serializer):
    role = serializers.ChoiceField(
        choices=[
            (RoleChoices.ADMIN, "Admin"),
            (RoleChoices.MANAGER, "Manager"),
            (RoleChoices.ACCOUNTANT, "Accountant"),
        ],
        required=False,
    )
    permissions = serializers.ListField(
        child=serializers.CharField(),
        required=False,
        allow_empty=True,
    )


class AdminActionReasonSerializer(serializers.Serializer):
    reason = serializers.CharField(required=False, allow_blank=True, default="", max_length=250)


class TransferOwnershipSerializer(serializers.Serializer):
    target_membership_id = serializers.UUIDField()
    password = serializers.CharField(write_only=True, trim_whitespace=False)


class AcceptInvitationSerializer(serializers.Serializer):
    token = serializers.CharField(allow_blank=False)
    password = serializers.CharField(
        write_only=True, trim_whitespace=False, required=False, allow_blank=True, default=""
    )
    full_name = serializers.CharField(max_length=150, required=False, allow_blank=True, default="")
    phone = serializers.CharField(max_length=20, required=False, allow_blank=True, default="")


class SupportReportSerializer(serializers.ModelSerializer[SupportFeedbackReport]):
    attachment_url = serializers.SerializerMethodField()

    class Meta:
        model = SupportFeedbackReport
        fields = (
            "id",
            "report_code",
            "report_type",
            "title",
            "description",
            "category",
            "severity",
            "attachment_url",
            "app_version",
            "device_info",
            "os_info",
            "current_screen",
            "status",
            "created_at",
        )

    def get_attachment_url(self, obj: SupportFeedbackReport) -> str | None:
        if not obj.attachment:
            return None
        req = self.context.get("request")
        url = obj.attachment.url
        return req.build_absolute_uri(url) if req else url


class CreateSupportReportSerializer(serializers.Serializer):
    report_type = serializers.ChoiceField(
        choices=SupportReportTypeChoices.choices, default=SupportReportTypeChoices.BUG
    )
    title = serializers.CharField(max_length=160, allow_blank=False)
    description = serializers.CharField(allow_blank=False)
    category = serializers.CharField(
        max_length=64, required=False, allow_blank=True, default="GENERAL"
    )
    severity = serializers.ChoiceField(
        choices=BugSeverityChoices.choices, required=False, allow_blank=True, default=""
    )
    attachment = serializers.FileField(required=False, allow_null=True)
    app_version = serializers.CharField(max_length=32, required=False, allow_blank=True, default="")
    device_info = serializers.CharField(
        max_length=120, required=False, allow_blank=True, default=""
    )
    os_info = serializers.CharField(max_length=64, required=False, allow_blank=True, default="")
    current_screen = serializers.CharField(
        max_length=120, required=False, allow_blank=True, default=""
    )
