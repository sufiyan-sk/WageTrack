from django.urls import path

from apps.accounts.support_views import SupportReportListCreateView

app_name = "support"

urlpatterns = [
    path("reports/", SupportReportListCreateView.as_view(), name="support-reports"),
]
