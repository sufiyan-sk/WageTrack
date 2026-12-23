from drf_spectacular.utils import extend_schema
from rest_framework.generics import ListAPIView

from apps.accounts.permissions import HasCompanyPermission, resolve_company_membership
from apps.audit.models import AuditLog
from apps.audit.serializers import AuditLogSerializer


@extend_schema(
    summary="List company-scoped audit logs (Admin only)",
    tags=["Admin Audit"],
)
class AdminAuditLogListView(ListAPIView):
    permission_classes = [HasCompanyPermission]
    required_permissions = ("reports.view",)
    serializer_class = AuditLogSerializer
    filterset_fields = ("action", "entity_type", "actor_role")
    ordering = ("-created_at",)

    def get_queryset(self):
        membership = resolve_company_membership(self.request)
        if membership is None:
            return AuditLog.objects.none()
        return AuditLog.objects.filter(company_id=membership.company_id)
