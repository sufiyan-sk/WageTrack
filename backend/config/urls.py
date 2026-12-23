"""Root URL configuration for WageTrack."""

from django.conf import settings
from django.conf.urls.static import static
from django.contrib import admin
from django.urls import include, path
from drf_spectacular.views import SpectacularAPIView, SpectacularSwaggerView

from apps.common.views import HealthCheckView
from apps.payroll.views import AdminDashboardSummaryView

urlpatterns = [
    path("admin/", admin.site.urls),
    path("health/", HealthCheckView.as_view(), name="health-check"),
    path("api/v1/auth/", include("apps.accounts.urls")),
    path("api/v1/company/", include("apps.accounts.team_urls")),
    path("api/v1/invitations/", include("apps.accounts.invitation_urls")),
    path("api/v1/support/", include("apps.accounts.support_urls")),
    path("api/v1/onboarding/", include("apps.accounts.onboarding_urls")),
    path("api/v1/companies/", include("apps.companies.urls")),
    path("api/v1/branches/", include("apps.companies.branch_urls")),
    path("api/v1/employees/", include("apps.employees.urls")),
    path("api/v1/attendance/", include("apps.attendance.urls")),
    path("api/v1/compensation/", include("apps.wages.compensation_urls")),
    path("api/v1/financial/", include("apps.payroll.urls")),
    path(
        "api/v1/admin/dashboard/",
        AdminDashboardSummaryView.as_view(),
        name="admin-dashboard-summary",
    ),
    path("api/v1/admin/", include("apps.audit.urls")),
]

if settings.ENABLE_OPENAPI_DOCS:
    urlpatterns += [
        path("api/schema/", SpectacularAPIView.as_view(), name="schema"),
        path(
            "api/docs/",
            SpectacularSwaggerView.as_view(url_name="schema"),
            name="swagger-ui",
        ),
    ]

if settings.DEBUG:
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)
