from django.urls import path

from apps.companies.views import BranchDetailView, BranchListCreateView

app_name = "branches"

urlpatterns = [
    path("", BranchListCreateView.as_view(), name="list-create"),
    path("<uuid:branch_id>/", BranchDetailView.as_view(), name="detail"),
]
