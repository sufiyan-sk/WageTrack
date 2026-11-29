from django.urls import path

from apps.audit.views import AdminAuditLogListView

app_name = "audit"

urlpatterns = [
    path("audit-logs/", AdminAuditLogListView.as_view(), name="admin-audit-logs"),
]
