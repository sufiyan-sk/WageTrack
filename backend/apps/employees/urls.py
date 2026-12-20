from django.urls import path

from apps.attendance.views import EmployeeAttendanceHistoryView
from apps.employees.views import (
    EmployeeDetailView,
    EmployeeHistoryView,
    EmployeeListCreateView,
    EmployeeStatusView,
)
from apps.wages.views import EmployeeCompensationView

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
]
