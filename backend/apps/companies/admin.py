from django.contrib import admin

from .models import AttendancePolicy, Branch, Company, CompanySettings


@admin.register(Company)
class CompanyAdmin(admin.ModelAdmin):
    list_display = (
        "id",
        "name",
        "slug",
        "country",
        "currency_code",
        "timezone",
        "status",
        "is_active",
        "created_at",
    )
    list_filter = ("status", "is_active", "currency_code", "country")
    search_fields = ("name", "slug", "email", "phone")


@admin.register(Branch)
class BranchAdmin(admin.ModelAdmin):
    list_display = ("id", "name", "code", "company", "city", "is_primary", "status", "created_at")
    list_filter = ("status", "is_primary")
    search_fields = ("name", "code", "company__name", "city")


@admin.register(CompanySettings)
class CompanySettingsAdmin(admin.ModelAdmin):
    list_display = ("id", "company", "default_work_hours", "default_payment_schedule")


@admin.register(AttendancePolicy)
class AttendancePolicyAdmin(admin.ModelAdmin):
    list_display = ("id", "company", "work_start_time", "work_end_time", "late_grace_minutes")
