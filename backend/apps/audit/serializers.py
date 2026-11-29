from rest_framework import serializers

from apps.audit.models import AuditLog


class AuditLogSerializer(serializers.ModelSerializer):
    class Meta:
        model = AuditLog
        fields = (
            "id",
            "company_id",
            "actor_id",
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
        read_only_fields = fields
