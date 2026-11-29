from django.conf import settings
from django.db import models

from apps.common.models import UUIDModel


class AuditLog(UUIDModel):
    """Append-only audit trail for security, authentication, and financial actions."""

    company = models.ForeignKey(
        "companies.Company",
        on_delete=models.RESTRICT,
        null=True,
        blank=True,
        related_name="audit_logs",
    )
    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.RESTRICT,
        null=True,
        blank=True,
        related_name="audit_logs",
    )
    actor_role = models.CharField(max_length=20, default="SYSTEM")
    action = models.CharField(max_length=64, db_index=True)
    entity_type = models.CharField(max_length=64)
    entity_id = models.UUIDField(null=True, blank=True)
    before_state = models.JSONField(null=True, blank=True)
    after_state = models.JSONField(null=True, blank=True)
    reason = models.TextField(blank=True, default="")
    request_metadata = models.JSONField(default=dict)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        db_table = "audit_auditlog"
        ordering = ("-created_at",)
        indexes = [
            models.Index(fields=["company", "-created_at"], name="idx_audit_company_time"),
            models.Index(
                fields=["company", "entity_type", "entity_id", "-created_at"],
                name="idx_audit_entity",
            ),
            models.Index(fields=["company", "actor", "-created_at"], name="idx_audit_actor"),
        ]

    def __str__(self) -> str:
        return f"{self.action} ({self.entity_type})"
