from django.contrib import admin

from apps.employees.models import (
    EmployeeBranchAssignment,
    EmployeeEmploymentHistory,
    EmployeeProfile,
)


@admin.register(EmployeeProfile)
class EmployeeProfileAdmin(admin.ModelAdmin):
    list_display = (
        "id",
        "employee_code",
        "full_name",
        "phone",
        "company",
        "primary_branch",
        "employment_status",
        "joining_date",
    )
    list_filter = ("employment_status", "payment_schedule", "company")
    search_fields = ("employee_code", "full_name", "phone", "email", "designation", "department")


@admin.register(EmployeeBranchAssignment)
class EmployeeBranchAssignmentAdmin(admin.ModelAdmin):
    list_display = (
        "id",
        "employee",
        "branch",
        "is_primary",
        "assigned_from",
        "assigned_to",
        "is_active",
    )
    list_filter = ("is_active", "is_primary")


@admin.register(EmployeeEmploymentHistory)
class EmployeeEmploymentHistoryAdmin(admin.ModelAdmin):
    list_display = ("id", "employee", "event_type", "effective_date", "changed_by", "created_at")
    list_filter = ("event_type",)
