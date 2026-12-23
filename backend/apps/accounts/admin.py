from django.contrib import admin
from django.contrib.auth.admin import UserAdmin as BaseUserAdmin

from .models import (
    CompanyInvitation,
    CompanyMembership,
    EmailOTP,
    OnboardingDraft,
    PasswordResetToken,
    SupportFeedbackReport,
    User,
    UserPreferences,
    UserSession,
)


@admin.register(User)
class UserAdmin(BaseUserAdmin):
    ordering = ("-created_at",)
    list_display = (
        "id",
        "email",
        "is_email_verified",
        "phone",
        "first_name",
        "last_name",
        "role",
        "account_status",
        "is_active",
    )
    search_fields = ("email", "phone", "first_name", "last_name", "full_name")
    readonly_fields = ("id", "created_at", "updated_at", "last_login", "email_verified_at")

    fieldsets = (
        (
            None,
            {
                "fields": (
                    "id",
                    "email",
                    "is_email_verified",
                    "email_verified_at",
                    "phone",
                    "password",
                )
            },
        ),
        (
            "Profile",
            {
                "fields": (
                    "first_name",
                    "last_name",
                    "full_name",
                    "profile_image",
                    "preferred_language",
                )
            },
        ),
        (
            "Permissions",
            {
                "fields": (
                    "role",
                    "account_status",
                    "is_active",
                    "is_staff",
                    "is_superuser",
                    "groups",
                    "user_permissions",
                )
            },
        ),
        ("Timestamps", {"fields": ("last_login", "created_at", "updated_at")}),
    )
    add_fieldsets = (
        (
            None,
            {
                "classes": ("wide",),
                "fields": (
                    "email",
                    "phone",
                    "first_name",
                    "last_name",
                    "role",
                    "preferred_language",
                    "password1",
                    "password2",
                ),
            },
        ),
    )


@admin.register(CompanyMembership)
class CompanyMembershipAdmin(admin.ModelAdmin):
    list_display = ("id", "company", "user", "role", "status", "is_active", "created_at")
    list_filter = ("role", "status", "is_active")
    search_fields = ("company__name", "user__email", "user__phone", "user__full_name")


@admin.register(EmailOTP)
class EmailOTPAdmin(admin.ModelAdmin):
    list_display = (
        "id",
        "email",
        "purpose",
        "attempt_count",
        "resend_count",
        "expires_at",
        "consumed_at",
    )
    list_filter = ("purpose",)
    search_fields = ("email",)
    readonly_fields = (
        "id",
        "email",
        "otp_hash",
        "purpose",
        "user",
        "expires_at",
        "verified_at",
        "consumed_at",
        "attempt_count",
        "resend_count",
        "last_sent_at",
        "requested_ip",
        "created_at",
    )


@admin.register(OnboardingDraft)
class OnboardingDraftAdmin(admin.ModelAdmin):
    list_display = ("id", "verified_email", "current_step", "completed_company", "updated_at")
    list_filter = ("current_step",)
    search_fields = ("verified_email",)


@admin.register(PasswordResetToken)
class PasswordResetTokenAdmin(admin.ModelAdmin):
    list_display = ("id", "user", "expires_at", "used_at", "created_at")
    readonly_fields = (
        "id",
        "user",
        "token_hash",
        "expires_at",
        "used_at",
        "requested_ip",
        "created_at",
    )


@admin.register(CompanyInvitation)
class CompanyInvitationAdmin(admin.ModelAdmin):
    list_display = ("id", "company", "email", "role", "status", "expires_at", "created_at")
    list_filter = ("status", "role")
    search_fields = ("email", "full_name", "company__name")


@admin.register(UserSession)
class UserSessionAdmin(admin.ModelAdmin):
    list_display = ("id", "user", "active_company", "platform", "last_active_at", "revoked_at")
    list_filter = ("platform",)
    search_fields = ("user__email", "device_name")


@admin.register(UserPreferences)
class UserPreferencesAdmin(admin.ModelAdmin):
    list_display = ("id", "user", "theme_mode", "date_format", "updated_at")


@admin.register(SupportFeedbackReport)
class SupportFeedbackReportAdmin(admin.ModelAdmin):
    list_display = ("report_code", "report_type", "company", "submitted_by", "severity", "status")
    list_filter = ("report_type", "severity", "status")
    search_fields = ("report_code", "title", "submitted_by__email")
