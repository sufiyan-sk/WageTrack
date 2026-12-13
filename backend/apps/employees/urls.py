from django.urls import path

from apps.attendance.views import EmployeeAttendanceHistoryView
from apps.employees.views import (
    EmployeeDetailView,
    EmployeeHistoryView,
    EmployeeListCreateView,
    EmployeeStatusView,
)
from apps.payments.views import EmployeeOutstandingDetailView, EmployeePaymentHistoryView
from apps.wages.views import EmployeeCompensationView, EmployeeWageSummaryView

app_name = "employees"

urlpatterns = [
    path("", EmployeeListCreateView.as_view(), name="list-create"),
    path("<uuid:employee_id>/", EmployeeDetailView.as_view(), name="detail"),
    path("<uuid:employee_id>/status/", EmployeeStatusView.as_view(), name="status"),
    path("<uuid:employee_id>/history/", EmployeeHistoryView.as_view(), name="history"),
    path(
        "<uuid:employee_id>/attendance/",
        EmployeeAttendanceHistoryView.as_view(),
        name="attendance-history",
    ),
    path(
        "<uuid:employee_id>/compensation/",
        EmployeeCompensationView.as_view(),
        name="compensation-history",
    ),
    path(
        "<uuid:employee_id>/wages/",
        EmployeeWageSummaryView.as_view(),
        name="wage-summary",
    ),
    path(
        "<uuid:employee_id>/payments/",
        EmployeePaymentHistoryView.as_view(),
        name="payment-history",
    ),
    path(
        "<uuid:employee_id>/outstanding/",
        EmployeeOutstandingDetailView.as_view(),
        name="outstanding-detail",
    ),
]
