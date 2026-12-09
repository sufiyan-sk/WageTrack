from datetime import UTC, date, datetime

import pytest
from django.contrib.auth import get_user_model
from django.urls import reverse
from rest_framework.test import APIClient

from apps.accounts.models import AccountStatusChoices, CompanyMembership, RoleChoices
from apps.attendance.models import (
    AttendanceCorrectionLog,
    AttendanceEvent,
    AttendanceRecord,
    AttendanceStatusChoices,
)
from apps.companies.models import AttendancePolicy, Branch, Company, CompanySettings
from apps.employees.models import EmployeeProfile

User = get_user_model()


def _auth_client(email: str, password: str) -> APIClient:
    client = APIClient()
    resp = client.post(
        reverse("accounts:login"),
        {"email": email, "password": password},
        format="json",
    )
    assert resp.status_code == 200
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {resp.json()['access']}")
    return client


@pytest.fixture
def attendance_setup(db):
    comp_in = Company.objects.create(
        name="Mumbai Works",
        slug="mumbai-works",
        timezone="Asia/Kolkata",
        currency_code="INR",
    )
    CompanySettings.objects.create(company=comp_in)
    AttendancePolicy.objects.create(company=comp_in, allow_multiple_checkins=True)
    branch_in = Branch.objects.create(
        company=comp_in, name="Main Plant", code="BR-01", is_primary=True
    )

    owner_in = User.objects.create_user(
        email="owner.in@example.com",
        password="StrongPassword123!",
        first_name="Aarav",
        role=RoleChoices.COMPANY_OWNER,
        account_status=AccountStatusChoices.ACTIVE,
        is_email_verified=True,
    )
    CompanyMembership.objects.create(company=comp_in, user=owner_in, role=RoleChoices.COMPANY_OWNER)

    worker_user = User.objects.create_user(
        email="worker.in@example.com",
        password="StrongPassword123!",
        first_name="Worker",
        role=RoleChoices.EMPLOYEE,
        account_status=AccountStatusChoices.ACTIVE,
        is_email_verified=True,
    )
    CompanyMembership.objects.create(company=comp_in, user=worker_user, role=RoleChoices.EMPLOYEE)

    emp1 = EmployeeProfile.objects.create(
        company=comp_in,
        employee_code="EMP-001",
        full_name="Rohan Patel",
        phone="+919820100001",
        joining_date=date(2026, 11, 1),
        primary_branch=branch_in,
        created_by=owner_in,
    )
    emp2 = EmployeeProfile.objects.create(
        company=comp_in,
        employee_code="EMP-002",
        full_name="Neha Desai",
        phone="+919820100002",
        joining_date=date(2026, 11, 1),
        primary_branch=branch_in,
        created_by=owner_in,
    )
    emp3 = EmployeeProfile.objects.create(
        company=comp_in,
        employee_code="EMP-003",
        full_name="Karan Shah",
        phone="+919820100003",
        joining_date=date(2026, 11, 1),
        primary_branch=branch_in,
        created_by=owner_in,
    )

    comp_us = Company.objects.create(
        name="NewYork Ops",
        slug="newyork-ops",
        timezone="America/New_York",
        currency_code="USD",
    )
    CompanySettings.objects.create(company=comp_us)
    AttendancePolicy.objects.create(company=comp_us, allow_multiple_checkins=False)
    branch_us = Branch.objects.create(
        company=comp_us, name="NYC Hub", code="BR-01", is_primary=True
    )
    owner_us = User.objects.create_user(
        email="owner.us@example.com",
        password="StrongPassword123!",
        first_name="Sam",
        role=RoleChoices.COMPANY_OWNER,
        account_status=AccountStatusChoices.ACTIVE,
        is_email_verified=True,
    )
    CompanyMembership.objects.create(company=comp_us, user=owner_us, role=RoleChoices.COMPANY_OWNER)
    emp_us = EmployeeProfile.objects.create(
        company=comp_us,
        employee_code="EMP-001",
        full_name="Alex Rivera",
        phone="+12125550101",
        joining_date=date(2026, 11, 1),
        primary_branch=branch_us,
        created_by=owner_us,
    )

    return {
        "comp_in": comp_in,
        "branch_in": branch_in,
        "emp1": emp1,
        "emp2": emp2,
        "emp3": emp3,
        "comp_us": comp_us,
        "branch_us": branch_us,
        "emp_us": emp_us,
    }


@pytest.mark.django_db
def test_duplicate_prevention_and_not_marked_distinct_from_absent(attendance_setup) -> None:
    client = _auth_client("owner.in@example.com", "StrongPassword123!")
    emp1 = attendance_setup["emp1"]
    emp2 = attendance_setup["emp2"]
    target_date = "2026-12-09"

    # Initial roster: all 3 employees are NOT_MARKED, 0 ABSENT
    roster_resp = client.get(reverse("attendance:list"), {"date": target_date})
    assert roster_resp.status_code == 200
    assert roster_resp.json()["summary"]["not_marked"] == 3
    assert roster_resp.json()["summary"]["absent"] == 0

    # Mark emp1 ABSENT explicitly
    mark_absent = client.post(
        reverse("attendance:manual-create"),
        {
            "employee_id": str(emp1.id),
            "attendance_date": target_date,
            "status": AttendanceStatusChoices.ABSENT,
            "notes": "Uninformed absence",
        },
        format="json",
    )
    assert mark_absent.status_code == 201
    assert mark_absent.json()["worked_minutes"] == 0

    # Duplicate manual attendance on same employee + date MUST fail with 409
    dup_resp = client.post(
        reverse("attendance:manual-create"),
        {
            "employee_id": str(emp1.id),
            "attendance_date": target_date,
            "status": AttendanceStatusChoices.PRESENT,
        },
        format="json",
    )
    assert dup_resp.status_code == 409

    # Bulk mark remaining unmarked employees as PRESENT -> skips emp1 cleanly
    bulk_resp = client.post(
        reverse("attendance:bulk-create"),
        {"attendance_date": target_date, "mark_all_unmarked": True, "status": "PRESENT"},
        format="json",
    )
    assert bulk_resp.status_code == 201
    assert bulk_resp.json()["affected_count"] == 2
    assert bulk_resp.json()["skipped_count"] == 1
    assert (
        AttendanceRecord.objects.get(employee=emp1, attendance_date=target_date).status
        == "ABSENT"
    )
    assert (
        AttendanceRecord.objects.get(employee=emp2, attendance_date=target_date).status
        == "PRESENT"
    )


@pytest.mark.django_db
def test_half_day_leave_holiday_weekly_off_and_break_calculation(attendance_setup) -> None:
    client = _auth_client("owner.in@example.com", "StrongPassword123!")
    emp1 = attendance_setup["emp1"]
    emp2 = attendance_setup["emp2"]
    emp3 = attendance_setup["emp3"]

    # HALF_DAY with 30m break across 5h span -> 270 worked minutes
    half_resp = client.post(
        reverse("attendance:manual-create"),
        {
            "employee_id": str(emp1.id),
            "attendance_date": "2026-12-08",
            "status": AttendanceStatusChoices.HALF_DAY,
            "check_in_time": "09:00",
            "check_out_time": "14:00",
            "break_minutes": 30,
        },
        format="json",
    )
    assert half_resp.status_code == 201
    assert half_resp.json()["worked_minutes"] == 270
    assert half_resp.json()["break_minutes"] == 30

    # LEAVE, HOLIDAY, WEEKLY_OFF
    leave_resp = client.post(
        reverse("attendance:manual-create"),
        {
            "employee_id": str(emp2.id),
            "attendance_date": "2026-12-08",
            "status": AttendanceStatusChoices.LEAVE,
            "notes": "Sick leave",
        },
        format="json",
    )
    assert leave_resp.status_code == 201
    assert leave_resp.json()["status"] == "LEAVE"
    assert leave_resp.json()["worked_minutes"] == 0

    holiday_resp = client.post(
        reverse("attendance:manual-create"),
        {
            "employee_id": str(emp3.id),
            "attendance_date": "2026-12-08",
            "status": AttendanceStatusChoices.HOLIDAY,
            "notes": "Public holiday",
        },
        format="json",
    )
    assert holiday_resp.status_code == 201
    assert holiday_resp.json()["status"] == "HOLIDAY"

    weekly_off_resp = client.post(
        reverse("attendance:manual-create"),
        {
            "employee_id": str(emp1.id),
            "attendance_date": "2026-12-06",
            "status": AttendanceStatusChoices.WEEKLY_OFF,
        },
        format="json",
    )
    assert weekly_off_resp.status_code == 201
    assert weekly_off_resp.json()["status"] == "WEEKLY_OFF"


@pytest.mark.django_db
def test_overnight_shift_and_invalid_checkout_rejection(attendance_setup) -> None:
    client = _auth_client("owner.in@example.com", "StrongPassword123!")
    emp1 = attendance_setup["emp1"]

    # Checkout earlier than check-in WITHOUT overnight flag must be rejected
    bad_resp = client.post(
        reverse("attendance:manual-create"),
        {
            "employee_id": str(emp1.id),
            "attendance_date": "2026-12-07",
            "status": AttendanceStatusChoices.PRESENT,
            "check_in_time": "22:00",
            "check_out_time": "06:00",
            "is_overnight": False,
        },
        format="json",
    )
    assert bad_resp.status_code == 400

    # Overnight shift enabled: 22:00 -> 06:00 next day with 45 min break = 435 mins
    ok_resp = client.post(
        reverse("attendance:manual-create"),
        {
            "employee_id": str(emp1.id),
            "attendance_date": "2026-12-07",
            "status": AttendanceStatusChoices.PRESENT,
            "check_in_time": "22:00",
            "check_out_time": "06:00",
            "break_minutes": 45,
            "is_overnight": True,
        },
        format="json",
    )
    assert ok_resp.status_code == 201
    data = ok_resp.json()
    assert data["is_overnight"] is True
    assert data["worked_minutes"] == 435
    # Verify UTC conversion for Asia/Kolkata (+05:30): 22:00 IST == 16:30 UTC
    rec = AttendanceRecord.objects.get(id=data["id"])
    assert rec.check_in_at.astimezone(UTC).hour == 16
    assert rec.check_in_at.astimezone(UTC).minute == 30


@pytest.mark.django_db
def test_attendance_correction_audit_and_multiple_events(attendance_setup) -> None:
    client = _auth_client("owner.in@example.com", "StrongPassword123!")
    emp1 = attendance_setup["emp1"]

    # Create record with 2 check-in/check-out sessions (09:00-13:00 & 14:00-18:00)
    create_resp = client.post(
        reverse("attendance:manual-create"),
        {
            "employee_id": str(emp1.id),
            "attendance_date": "2026-12-05",
            "status": AttendanceStatusChoices.PRESENT,
            "sessions": [
                {"check_in_time": "09:00", "check_out_time": "13:00"},
                {"check_in_time": "14:00", "check_out_time": "18:00"},
            ],
        },
        format="json",
    )
    assert create_resp.status_code == 201
    att_id = create_resp.json()["id"]
    assert create_resp.json()["worked_minutes"] == 480
    assert create_resp.json()["events_count"] == 5  # 2 in + 2 out + 1 MARKED

    # Correction without reason MUST fail
    no_reason_resp = client.patch(
        reverse("attendance:detail", kwargs={"attendance_id": att_id}),
        {"status": AttendanceStatusChoices.HALF_DAY, "reason": "   "},
        format="json",
    )
    assert no_reason_resp.status_code == 400

    # Correction with reason + additional session preserves original events & logs audit
    patch_resp = client.patch(
        reverse("attendance:detail", kwargs={"attendance_id": att_id}),
        {
            "reason": "Added extra evening shift hour",
            "add_session": {"check_in_time": "19:00", "check_out_time": "20:00"},
        },
        format="json",
    )
    assert patch_resp.status_code == 200
    assert patch_resp.json()["worked_minutes"] == 540
    assert patch_resp.json()["overtime_minutes"] == 60
    assert patch_resp.json()["version"] == 2

    events_resp = client.get(reverse("attendance:events", kwargs={"attendance_id": att_id}))
    assert events_resp.status_code == 200
    assert len(events_resp.json()["events"]) == 8  # + 1 in + 1 out + 1 CORRECTED
    assert len(events_resp.json()["correction_logs"]) == 1
    assert AttendanceCorrectionLog.objects.filter(attendance_record_id=att_id).count() == 1
    assert AttendanceEvent.objects.filter(attendance_record_id=att_id).count() == 8


@pytest.mark.django_db
def test_different_company_timezones_policy_block_and_isolation(attendance_setup) -> None:
    us_client = _auth_client("owner.us@example.com", "StrongPassword123!")
    in_client = _auth_client("owner.in@example.com", "StrongPassword123!")
    worker_client = _auth_client("worker.in@example.com", "StrongPassword123!")
    emp_us = attendance_setup["emp_us"]
    emp1_in = attendance_setup["emp1"]

    # Company US has allow_multiple_checkins=False -> 2 sessions rejected
    multi_blocked = us_client.post(
        reverse("attendance:manual-create"),
        {
            "employee_id": str(emp_us.id),
            "attendance_date": "2026-12-09",
            "status": AttendanceStatusChoices.PRESENT,
            "sessions": [
                {"check_in_time": "09:00", "check_out_time": "12:00"},
                {"check_in_time": "13:00", "check_out_time": "17:00"},
            ],
        },
        format="json",
    )
    assert multi_blocked.status_code == 400

    # Mark single session in America/New_York (EST = UTC-5 in December)
    us_ok = us_client.post(
        reverse("attendance:manual-create"),
        {
            "employee_id": str(emp_us.id),
            "attendance_date": "2026-12-09",
            "status": AttendanceStatusChoices.PRESENT,
            "check_in_time": "09:00",
            "check_out_time": "17:30",
            "break_minutes": 30,
        },
        format="json",
    )
    assert us_ok.status_code == 201
    us_data = us_ok.json()
    assert us_data["company_timezone"] == "America/New_York"
    assert us_data["check_in_display"] == "09:00 AM"
    assert us_data["worked_minutes"] == 480
    # 09:00 EST == 14:00 UTC
    assert datetime.fromisoformat(us_data["check_in_at"].replace("Z", "+00:00")).hour == 14

    # Employee attendance history endpoint
    hist_resp = us_client.get(
        reverse("employees:attendance-history", kwargs={"employee_id": emp_us.id}),
        {"month": "2026-12"},
    )
    assert hist_resp.status_code == 200
    assert hist_resp.json()["summary"]["present"] == 1

    # Cross-company isolation: Mumbai owner cannot view US attendance or employee attendance
    assert (
        in_client.get(
            reverse("attendance:detail", kwargs={"attendance_id": us_data["id"]})
        ).status_code
        == 404
    )
    assert (
        in_client.get(
            reverse("employees:attendance-history", kwargs={"employee_id": emp_us.id})
        ).status_code
        == 404
    )
    assert (
        in_client.post(
            reverse("attendance:manual-create"),
            {
                "employee_id": str(emp_us.id),
                "attendance_date": "2026-12-08",
                "status": "PRESENT",
            },
            format="json",
        ).status_code
        == 400
    )

    # Employee role cannot access admin attendance routes
    assert worker_client.get(reverse("attendance:list")).status_code == 403
    assert (
        worker_client.post(
            reverse("attendance:manual-create"),
            {
                "employee_id": str(emp1_in.id),
                "attendance_date": "2026-12-08",
                "status": "PRESENT",
            },
            format="json",
        ).status_code
        == 403
    )
