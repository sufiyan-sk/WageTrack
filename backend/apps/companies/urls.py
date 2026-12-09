from django.urls import path

from apps.companies.views import CompanyListCreateView, CurrentCompanyDetailView

app_name = "companies"

urlpatterns = [
    path("", CompanyListCreateView.as_view(), name="list-create"),
    path("current/", CurrentCompanyDetailView.as_view(), name="current"),
]
