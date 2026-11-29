from django.urls import path

from apps.accounts.views import (
    OnboardingAdminDetailsView,
    OnboardingBranchesView,
    OnboardingCompanyDetailsView,
    OnboardingCompleteView,
    OnboardingStatusView,
)

app_name = "onboarding"

urlpatterns = [
    path("status/", OnboardingStatusView.as_view(), name="status"),
    path("admin-details/", OnboardingAdminDetailsView.as_view(), name="admin-details"),
    path("company-details/", OnboardingCompanyDetailsView.as_view(), name="company-details"),
    path("branches/", OnboardingBranchesView.as_view(), name="branches"),
    path("complete/", OnboardingCompleteView.as_view(), name="complete"),
]
