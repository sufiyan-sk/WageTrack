from django.urls import path

from apps.attendance.views import EmployeeAttendanceHistoryView
from apps.employees.views import (
    EmployeeDetailView,
    EmployeeHistoryView,
    EmployeeListCreateView,
    EmployeeStatusView,
)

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
]
