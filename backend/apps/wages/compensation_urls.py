from django.urls import path

from apps.wages.views import CompensationDetailView, CompensationListCreateView

app_name = "compensation"

urlpatterns = [
    path("", CompensationListCreateView.as_view(), name="list-create"),
    path("<uuid:profile_id>/", CompensationDetailView.as_view(), name="detail"),
]
