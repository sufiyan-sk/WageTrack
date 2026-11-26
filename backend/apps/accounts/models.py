from typing import Any

from django.contrib.auth.models import AbstractBaseUser, BaseUserManager, PermissionsMixin
from django.db import models
from django.db.models import Q
from django.db.models.functions import Lower

from apps.common.models import TimeStampedModel, UUIDModel


class LanguageChoices(models.TextChoices):
    ENGLISH = "en", "English"
    HINDI = "hi", "Hindi"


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

        if extra_fields.get("is_staff") is not True:
            raise ValueError("Superuser must have is_staff=True.")
        if extra_fields.get("is_superuser") is not True:
            raise ValueError("Superuser must have is_superuser=True.")

        return self.create_user(email=email, password=password, **extra_fields)


class User(UUIDModel, TimeStampedModel, AbstractBaseUser, PermissionsMixin):
    """Custom platform User model using UUID primary key."""

    email = models.EmailField(max_length=255, unique=True, null=True, blank=True)
    phone = models.CharField(max_length=20, null=True, blank=True)
    full_name = models.CharField(max_length=150)
    preferred_language = models.CharField(
        max_length=10,
        choices=LanguageChoices.choices,
        default=LanguageChoices.ENGLISH,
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

    def __str__(self) -> str:
        identifier = self.email or self.phone or str(self.id)
        return f"{self.full_name} ({identifier})"
