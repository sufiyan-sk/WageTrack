from django.contrib import admin

from .models import AuditLog


@admin.register(AuditLog)
class AuditLogAdmin(admin.ModelAdmin):
    list_display = ("id", "company", "actor", "actor_role", "action", "entity_type", "created_at")
    list_filter = ("action", "actor_role", "entity_type")
    readonly_fields = (
        "id",
        "company",
        "actor",
        "actor_role",
        "action",
        "entity_type",
        "entity_id",
        "before_state",
        "after_state",
        "reason",
        "request_metadata",
        "created_at",
    )

    def has_add_permission(self, request) -> bool:
        return False

    def has_delete_permission(self, request, obj=None) -> bool:
        return False
