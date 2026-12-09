from django.urls import path

from apps.attendance.views import (
    AttendanceDetailCorrectionView,
    AttendanceEventsView,
    AttendanceListView,
    BulkAttendanceCreateView,
    ManualAttendanceCreateView,
)

app_name = "attendance"

urlpatterns = [
    path("", AttendanceListView.as_view(), name="list"),
    path("manual/", ManualAttendanceCreateView.as_view(), name="manual-create"),
    path("bulk/", BulkAttendanceCreateView.as_view(), name="bulk-create"),
    path("<uuid:attendance_id>/", AttendanceDetailCorrectionView.as_view(), name="detail"),
    path("<uuid:attendance_id>/events/", AttendanceEventsView.as_view(), name="events"),
]
