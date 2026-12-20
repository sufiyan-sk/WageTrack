from typing import Any
from uuid import UUID

from django.db import transaction

from apps.audit.models import AuditLog
from apps.common.cache_utils import invalidate_admin_dashboard_cache


def extract_request_metadata(request: Any | None) -> dict[str, str]:
    """Extract safe request tracing metadata without storing sensitive credentials."""
    if request is None:
        return {}

    forwarded_for = request.META.get("HTTP_X_FORWARDED_FOR", "")
    ip_address = (
        forwarded_for.split(",")[0].strip()
        if forwarded_for
        else request.META.get("REMOTE_ADDR", "")
    )
    return {
        "ip_address": ip_address,
        "user_agent": str(request.META.get("HTTP_USER_AGENT", ""))[:256],
        "request_id": str(getattr(request, "request_id", "")),
        "path": str(getattr(request, "path", ""))[:200],
    }


def record_audit_event(
    *,
    action: str,
    entity_type: str,
    entity_id: UUID | None = None,
    company: Any | None = None,
    actor: Any | None = None,
    actor_role: str = "SYSTEM",
    before_state: dict[str, Any] | None = None,
    after_state: dict[str, Any] | None = None,
    reason: str = "",
    request: Any | None = None,
) -> AuditLog:
    """Create an immutable AuditLog entry."""
    log = AuditLog.objects.create(
        company=company,
        actor=actor if getattr(actor, "is_authenticated", False) else None,
        actor_role=actor_role,
        action=action,
        entity_type=entity_type,
        entity_id=entity_id,
        before_state=before_state,
        after_state=after_state,
        reason=reason,
        request_metadata=extract_request_metadata(request),
    )
    if company is not None and getattr(company, "id", None) is not None:
        cid = company.id
        invalidate_admin_dashboard_cache(cid)
        transaction.on_commit(lambda: invalidate_admin_dashboard_cache(cid))
    return log
