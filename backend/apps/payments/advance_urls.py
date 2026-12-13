from django.urls import path

from apps.payments.views import AdvanceApproveView, AdvanceListCreateView, AdvanceRecoverView

app_name = "advances"

urlpatterns = [
    path("", AdvanceListCreateView.as_view(), name="list-create"),
    path("<uuid:advance_id>/approve/", AdvanceApproveView.as_view(), name="approve"),
    path("<uuid:advance_id>/recover/", AdvanceRecoverView.as_view(), name="recover"),
]
