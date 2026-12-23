from typing import Any

from django.conf import settings
from django.contrib.auth.models import AbstractBaseUser, BaseUserManager, PermissionsMixin
from django.db import models
from django.db.models import Q
from django.db.models.functions import Lower

from apps.accounts.constants import ALL_ADMIN_PERMISSIONS, DEFAULT_ROLE_PERMISSIONS
from apps.common.models import TimeStampedModel, UUIDModel


class LanguageChoices(models.TextChoices):
    ENGLISH = "en", "English"
    HINDI = "hi", "Hindi"


class RoleChoices(models.TextChoices):
    COMPANY_OWNER = "COMPANY_OWNER", "Company Owner"
    ADMIN = "ADMIN", "Admin"
    MANAGER = "MANAGER", "Manager"
    ACCOUNTANT = "ACCOUNTANT", "Accountant"
    EMPLOYEE = "EMPLOYEE", "Employee"


class AccountStatusChoices(models.TextChoices):
    PENDING_ONBOARDING = "PENDING_ONBOARDING", "Pending Onboarding"
    ACTIVE = "ACTIVE", "Active"
    SUSPENDED = "SUSPENDED", "Suspended"
    INACTIVE = "INACTIVE", "Inactive"


class MembershipStatusChoices(models.TextChoices):
    ACTIVE = "ACTIVE", "Active"
    SUSPENDED = "SUSPENDED", "Suspended"
    INVITED = "INVITED", "Invited"


class InvitationStatusChoices(models.TextChoices):
    PENDING = "PENDING", "Pending"
    ACCEPTED = "ACCEPTED", "Accepted"
    EXPIRED = "EXPIRED", "Expired"
    REVOKED = "REVOKED", "Revoked"


class OTPPurposeChoices(models.TextChoices):
    SIGNUP = "SIGNUP", "Signup"
    LOGIN = "LOGIN", "Login"
    EMAIL_CHANGE = "EMAIL_CHANGE", "Email Change"
    PHONE_CHANGE = "PHONE_CHANGE", "Phone Change"


class ThemeModeChoices(models.TextChoices):
    LIGHT = "LIGHT", "Light"
    DARK = "DARK", "Dark"
    SYSTEM = "SYSTEM", "System Default"


class DateFormatChoices(models.TextChoices):
    DD_MMM_YYYY = "DD MMM YYYY", "20 Dec 2026"
    YYYY_MM_DD = "YYYY-MM-DD", "2026-12-20"
    MM_DD_YYYY = "MM/DD/YYYY", "12/20/2026"


class SupportReportTypeChoices(models.TextChoices):
    BUG = "BUG", "Bug Report"
    FEATURE = "FEATURE", "Feature Suggestion"
    FEEDBACK = "FEEDBACK", "General Feedback"


class BugSeverityChoices(models.TextChoices):
    LOW = "LOW", "Low"
    MEDIUM = "MEDIUM", "Medium"
    HIGH = "HIGH", "High"
    CRITICAL = "CRITICAL", "Critical"


class SupportReportStatusChoices(models.TextChoices):
    OPEN = "OPEN", "Open"
    IN_REVIEW = "IN_REVIEW", "In Review"
    RESOLVED = "RESOLVED", "Resolved"


class OnboardingStepChoices(models.TextChoices):
    ADMIN_DETAILS = "ADMIN_DETAILS", "Admin Details"
    COMPANY_DETAILS = "COMPANY_DETAILS", "Company Details"
    BRANCHES = "BRANCHES", "Branches"
    REVIEW = "REVIEW", "Review"
    COMPLETED = "COMPLETED", "Completed"


def _split_full_name(full_name: str) -> tuple[str, str]:
    parts = full_name.strip().split(maxsplit=1)
    if not parts:
        return "", ""
    if len(parts) == 1:
        return parts[0], ""
    return parts[0], parts[1]


class UserManager(BaseUserManager["User"]):
    """Custom manager supporting email or phone-based user creation."""

    def create_user(
        self,
        email: str | None = None,
        phone: str | None = None,
        password: str | None = None,
        **extra_fields: Any,
    ) -> "User":
        normalized_email = self.normalize_email(email).lower() if email else None
        normalized_phone = phone.strip() if phone else None

        if not normalized_email and not normalized_phone:
            raise ValueError("A user must have either an email address or a phone number.")

        first_name = str(extra_fields.get("first_name", "")).strip()
        last_name = str(extra_fields.get("last_name", "")).strip()
        full_name = str(extra_fields.get("full_name", "")).strip()

        if not full_name and (first_name or last_name):
            extra_fields["full_name"] = f"{first_name} {last_name}".strip()
        elif full_name and not first_name and not last_name:
            inferred_first, inferred_last = _split_full_name(full_name)
            extra_fields["first_name"] = inferred_first
            extra_fields["last_name"] = inferred_last

        user = self.model(
            email=normalized_email,
            phone=normalized_phone,
            **extra_fields,
        )
        if password:
            user.set_password(password)
        else:
            user.set_unusable_password()
        user.save(using=self._db)
        return user

    def create_superuser(
        self,
        email: str,
        password: str | None = None,
        **extra_fields: Any,
    ) -> "User":
        extra_fields.setdefault("is_staff", True)
        extra_fields.setdefault("is_superuser", True)
        extra_fields.setdefault("is_active", True)
        extra_fields.setdefault("is_email_verified", True)
        extra_fields.setdefault("account_status", AccountStatusChoices.ACTIVE)
        extra_fields.setdefault("role", RoleChoices.ADMIN)

        if extra_fields.get("is_staff") is not True:
            raise ValueError("Superuser must have is_staff=True.")
        if extra_fields.get("is_superuser") is not True:
            raise ValueError("Superuser must have is_superuser=True.")

        return self.create_user(email=email, password=password, **extra_fields)


class User(UUIDModel, TimeStampedModel, AbstractBaseUser, PermissionsMixin):
    """Custom platform User model using UUID primary key."""

    email = models.EmailField(max_length=255, unique=True, null=True, blank=True)
    is_email_verified = models.BooleanField(default=False)
    email_verified_at = models.DateTimeField(null=True, blank=True)
    phone = models.CharField(max_length=20, null=True, blank=True)  # noqa: DJ001
    first_name = models.CharField(max_length=75, blank=True, default="")
    last_name = models.CharField(max_length=75, blank=True, default="")
    full_name = models.CharField(max_length=150, blank=True, default="")
    profile_image = models.ImageField(upload_to="profiles/", null=True, blank=True)
    role = models.CharField(
        max_length=20,
        choices=RoleChoices.choices,
        default=RoleChoices.EMPLOYEE,
    )
    preferred_language = models.CharField(
        max_length=10,
        choices=LanguageChoices.choices,
        default=LanguageChoices.ENGLISH,
    )
    account_status = models.CharField(
        max_length=24,
        choices=AccountStatusChoices.choices,
        default=AccountStatusChoices.ACTIVE,
    )
    is_active = models.BooleanField(default=True)
    is_staff = models.BooleanField(default=False)

    objects = UserManager()

    USERNAME_FIELD = "email"
    REQUIRED_FIELDS = ["full_name"]

    class Meta:
        db_table = "accounts_user"
        constraints = [
            models.CheckConstraint(
                condition=Q(email__isnull=False) | Q(phone__isnull=False),
                name="accounts_user_email_or_phone_required",
            ),
            models.UniqueConstraint(
                Lower("email"),
                condition=Q(email__isnull=False),
                name="accounts_user_unique_lower_email",
            ),
            models.UniqueConstraint(
                fields=["phone"],
                condition=Q(phone__isnull=False),
                name="accounts_user_unique_phone",
            ),
        ]

    def clean(self) -> None:
        super().clean()
        if self.email == "":
            self.email = None
        if self.email is not None:
            self.email = self.email.strip().lower()
        if self.phone == "":
            self.phone = None
        if self.phone is not None:
            self.phone = self.phone.strip()

    def save(self, *args: Any, **kwargs: Any) -> None:
        if not self.full_name and (self.first_name or self.last_name):
            self.full_name = f"{self.first_name} {self.last_name}".strip()
        elif self.full_name and not self.first_name and not self.last_name:
            self.first_name, self.last_name = _split_full_name(self.full_name)
        super().save(*args, **kwargs)

    def __str__(self) -> str:
        identifier = self.email or self.phone or str(self.id)
        return f"{self.full_name or identifier}"


class CompanyMembership(UUIDModel, TimeStampedModel):
    """Links a user to a company with an authoritative server-enforced role."""

    company = models.ForeignKey(
        "companies.Company",
        on_delete=models.RESTRICT,
        related_name="memberships",
    )
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.RESTRICT,
        related_name="memberships",
    )
    role = models.CharField(
        max_length=20,
        choices=RoleChoices.choices,
        default=RoleChoices.EMPLOYEE,
    )
    permissions = models.JSONField(default=list, blank=True)
    status = models.CharField(
        max_length=20,
        choices=MembershipStatusChoices.choices,
        default=MembershipStatusChoices.ACTIVE,
    )
    is_active = models.BooleanField(default=True)
    invited_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="sent_memberships",
    )
    invitation_status = models.CharField(max_length=20, blank=True, default="")
    membership_version = models.PositiveIntegerField(default=1)
    last_active_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "accounts_companymembership"
        constraints = [
            models.UniqueConstraint(
                fields=["company", "user"],
                name="accounts_membership_unique_company_user",
            ),
        ]
        indexes = [
            models.Index(fields=["user", "is_active"], name="idx_membership_user_active"),
            models.Index(
                fields=["company", "role", "is_active"],
                name="idx_membership_company_role",
            ),
        ]

    @property
    def effective_permissions(self) -> list[str]:
        if self.role == RoleChoices.COMPANY_OWNER:
            return list(ALL_ADMIN_PERMISSIONS)
        if self.role == RoleChoices.EMPLOYEE:
            return []
        if isinstance(self.permissions, list):
            return [str(p) for p in self.permissions]
        return list(DEFAULT_ROLE_PERMISSIONS.get(self.role, []))

    def save(self, *args: Any, **kwargs: Any) -> None:
        if self.role == RoleChoices.COMPANY_OWNER:
            self.permissions = list(ALL_ADMIN_PERMISSIONS)
        elif self.role == RoleChoices.EMPLOYEE:
            self.permissions = []
        elif self._state.adding and not self.permissions:
            self.permissions = list(DEFAULT_ROLE_PERMISSIONS.get(self.role, []))
        if self.status != MembershipStatusChoices.ACTIVE:
            self.is_active = False
        elif not self.is_active:
            self.status = MembershipStatusChoices.SUSPENDED
        super().save(*args, **kwargs)

    def __str__(self) -> str:
        return f"{self.user} @ {self.company} [{self.role}]"


class EmailOTP(UUIDModel):
    """Single-use, expiring, hashed email OTP record."""

    email = models.EmailField(max_length=255, db_index=True)
    otp_hash = models.CharField(max_length=64)
    purpose = models.CharField(max_length=20, choices=OTPPurposeChoices.choices)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="email_otps",
    )
    expires_at = models.DateTimeField()
    verified_at = models.DateTimeField(null=True, blank=True)
    consumed_at = models.DateTimeField(null=True, blank=True)
    attempt_count = models.PositiveSmallIntegerField(default=0)
    max_attempts = models.PositiveSmallIntegerField(default=5)
    resend_count = models.PositiveSmallIntegerField(default=0)
    last_sent_at = models.DateTimeField()
    requested_ip = models.GenericIPAddressField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        db_table = "accounts_emailotp"
        indexes = [
            models.Index(fields=["email", "purpose", "-created_at"], name="idx_otp_email_purpose"),
            models.Index(fields=["expires_at"], name="idx_otp_expires_at"),
        ]

    def __str__(self) -> str:
        return f"EmailOTP({self.email}, {self.purpose}, consumed={self.consumed_at is not None})"


class OnboardingDraft(UUIDModel, TimeStampedModel):
    """Stores multi-step company onboarding progress prior to atomic creation."""

    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="onboarding_draft",
    )
    verified_email = models.EmailField(max_length=255)
    current_step = models.CharField(
        max_length=24,
        choices=OnboardingStepChoices.choices,
        default=OnboardingStepChoices.ADMIN_DETAILS,
    )
    admin_details = models.JSONField(default=dict)
    company_details = models.JSONField(default=dict)
    branches_data = models.JSONField(default=dict)
    idempotency_key = models.UUIDField(null=True, blank=True, unique=True)
    completed_company = models.ForeignKey(
        "companies.Company",
        on_delete=models.RESTRICT,
        null=True,
        blank=True,
        related_name="onboarding_drafts",
    )

    class Meta:
        db_table = "accounts_onboardingdraft"

    def __str__(self) -> str:
        return f"OnboardingDraft({self.verified_email}, step={self.current_step})"


class PasswordResetToken(UUIDModel, TimeStampedModel):
    """Single-use, expiring password reset token storing only SHA-256 token hash."""

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="password_reset_tokens",
    )
    token_hash = models.CharField(max_length=64, unique=True)
    expires_at = models.DateTimeField()
    used_at = models.DateTimeField(null=True, blank=True)
    requested_ip = models.GenericIPAddressField(null=True, blank=True)

    class Meta:
        db_table = "accounts_passwordresettoken"
        indexes = [
            models.Index(fields=["user", "expires_at"], name="idx_reset_token_user_exp"),
        ]

    def __str__(self) -> str:
        return f"PasswordResetToken({self.user_id}, used={self.used_at is not None})"


class CompanyInvitation(UUIDModel, TimeStampedModel):
    """Expiring invitation granting admin access to a specific company."""

    company = models.ForeignKey(
        "companies.Company",
        on_delete=models.RESTRICT,
        related_name="invitations",
    )
    invited_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.RESTRICT,
        related_name="issued_invitations",
    )
    email = models.EmailField(max_length=255, db_index=True)
    phone = models.CharField(max_length=20, blank=True, default="")
    full_name = models.CharField(max_length=150)
    role = models.CharField(
        max_length=20,
        choices=RoleChoices.choices,
        default=RoleChoices.ADMIN,
    )
    permissions = models.JSONField(default=list, blank=True)
    token_hash = models.CharField(max_length=64, unique=True)
    status = models.CharField(
        max_length=20,
        choices=InvitationStatusChoices.choices,
        default=InvitationStatusChoices.PENDING,
    )
    expires_at = models.DateTimeField()
    accepted_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="accepted_invitations",
    )
    accepted_at = models.DateTimeField(null=True, blank=True)
    revoked_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="revoked_invitations",
    )
    revoked_at = models.DateTimeField(null=True, blank=True)
    resend_count = models.PositiveSmallIntegerField(default=0)
    last_sent_at = models.DateTimeField()

    class Meta:
        db_table = "accounts_companyinvitation"
        ordering = ("-created_at",)
        constraints = [
            models.UniqueConstraint(
                "company",
                Lower("email"),
                condition=Q(status=InvitationStatusChoices.PENDING),
                name="accounts_invitation_unique_pending_email",
            ),
        ]
        indexes = [
            models.Index(fields=["company", "status"], name="idx_invite_company_status"),
            models.Index(fields=["expires_at"], name="idx_invite_expires_at"),
        ]

    def __str__(self) -> str:
        return f"Invite({self.email} -> {self.company.name} [{self.role}:{self.status}])"


class UserSession(UUIDModel):
    """Tracked login session/device for multi-device management and immediate revocation."""

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="sessions",
    )
    active_company = models.ForeignKey(
        "companies.Company",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="active_sessions",
    )
    refresh_jti = models.CharField(max_length=64, blank=True, default="", db_index=True)
    device_name = models.CharField(max_length=120, blank=True, default="")
    platform = models.CharField(max_length=32, blank=True, default="")
    os_version = models.CharField(max_length=64, blank=True, default="")
    ip_address = models.GenericIPAddressField(null=True, blank=True)
    user_agent = models.CharField(max_length=255, blank=True, default="")
    last_active_at = models.DateTimeField(auto_now=True)
    revoked_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        db_table = "accounts_usersession"
        ordering = ("-last_active_at", "-created_at")
        indexes = [
            models.Index(fields=["user", "revoked_at"], name="idx_session_user_revoked"),
            models.Index(
                fields=["user", "active_company", "revoked_at"],
                name="idx_session_user_comp",
            ),
        ]

    def __str__(self) -> str:
        return f"Session({self.user_id}, {self.platform or 'unknown'})"


class UserPreferences(UUIDModel, TimeStampedModel):
    """Per-user notification, appearance, and date-format preferences."""

    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="preferences",
    )
    notify_attendance = models.BooleanField(default=True)
    notify_employees = models.BooleanField(default=True)
    notify_salary_payments = models.BooleanField(default=True)
    notify_advances_bonuses = models.BooleanField(default=True)
    notify_account_alerts = models.BooleanField(default=True)
    notify_admin_invitations = models.BooleanField(default=True)
    theme_mode = models.CharField(
        max_length=10,
        choices=ThemeModeChoices.choices,
        default=ThemeModeChoices.LIGHT,
    )
    date_format = models.CharField(
        max_length=20,
        choices=DateFormatChoices.choices,
        default=DateFormatChoices.DD_MMM_YYYY,
    )

    class Meta:
        db_table = "accounts_userpreferences"

    def __str__(self) -> str:
        return f"Preferences({self.user_id})"


class SupportFeedbackReport(UUIDModel, TimeStampedModel):
    """User-submitted bug reports, feature suggestions, and feedback scoped to company & user."""

    report_code = models.CharField(max_length=32, unique=True)
    report_type = models.CharField(
        max_length=16,
        choices=SupportReportTypeChoices.choices,
        default=SupportReportTypeChoices.BUG,
    )
    company = models.ForeignKey(
        "companies.Company",
        on_delete=models.RESTRICT,
        related_name="support_reports",
    )
    submitted_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.RESTRICT,
        related_name="support_reports",
    )
    title = models.CharField(max_length=160)
    description = models.TextField()
    category = models.CharField(max_length=64, blank=True, default="GENERAL")
    severity = models.CharField(
        max_length=16,
        choices=BugSeverityChoices.choices,
        blank=True,
        default="",
    )
    attachment = models.FileField(upload_to="support_reports/", null=True, blank=True)
    app_version = models.CharField(max_length=32, blank=True, default="")
    device_info = models.CharField(max_length=120, blank=True, default="")
    os_info = models.CharField(max_length=64, blank=True, default="")
    current_screen = models.CharField(max_length=120, blank=True, default="")
    status = models.CharField(
        max_length=16,
        choices=SupportReportStatusChoices.choices,
        default=SupportReportStatusChoices.OPEN,
    )

    class Meta:
        db_table = "accounts_supportfeedbackreport"
        ordering = ("-created_at",)
        indexes = [
            models.Index(
                fields=["company", "submitted_by", "-created_at"],
                name="idx_support_company_user",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.report_code} ({self.report_type})"
