from typing import Any

from django.conf import settings
from django.contrib.auth.models import AbstractBaseUser, BaseUserManager, PermissionsMixin
from django.db import models
from django.db.models import Q
from django.db.models.functions import Lower

from apps.common.models import TimeStampedModel, UUIDModel


class LanguageChoices(models.TextChoices):
    ENGLISH = "en", "English"
    HINDI = "hi", "Hindi"


class RoleChoices(models.TextChoices):
    COMPANY_OWNER = "COMPANY_OWNER", "Company Owner"
    ADMIN = "ADMIN", "Admin"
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


class OTPPurposeChoices(models.TextChoices):
    SIGNUP = "SIGNUP", "Signup"
    LOGIN = "LOGIN", "Login"
    EMAIL_CHANGE = "EMAIL_CHANGE", "Email Change"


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
    status = models.CharField(
        max_length=20,
        choices=MembershipStatusChoices.choices,
        default=MembershipStatusChoices.ACTIVE,
    )
    is_active = models.BooleanField(default=True)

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

    def save(self, *args: Any, **kwargs: Any) -> None:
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
