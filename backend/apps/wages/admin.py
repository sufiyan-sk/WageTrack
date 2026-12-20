from django.contrib import admin

from apps.wages.models import CompensationProfile


@admin.register(CompensationProfile)
class CompensationProfileAdmin(admin.ModelAdmin):
    list_display = (
        "employee",
        "company",
        "compensation_type",
        "rate",
        "effective_start_date",
        "effective_end_date",
        "payment_frequency",
        "is_active",
    )
    list_filter = ("compensation_type", "payment_frequency", "is_active")
    search_fields = ("employee__full_name", "employee__employee_code")
    readonly_fields = ("id", "created_at", "updated_at")
