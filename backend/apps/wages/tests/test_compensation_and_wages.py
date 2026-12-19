from datetime import date
from decimal import Decimal

import pytest
from django.contrib.auth import get_user_model
from django.urls import reverse
from rest_framework.test import APIClient

from apps.accounts.models import AccountStatusChoices, CompanyMembership, RoleChoices
from apps.attendance.models import AttendanceCorrectionLog, AttendanceStatusChoices
from apps.companies.models import AttendancePolicy, Branch, Company, CompanySettings
from apps.employees.models import EmployeeProfile
from apps.wages.models import CompensationProfile, WageLedgerEntry, WageTypeChoices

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
def wages_setup(db):
    company_a = Company.objects.create(
        name="Alpha Craft Pvt Ltd",
        slug="alpha-craft",
        timezone="Asia/Kolkata",
        currency_code="INR",
    )
    CompanySettings.objects.create(company=company_a, default_work_hours=Decimal("8.00"))
    AttendancePolicy.objects.create(company=company_a, overtime_enabled=True)
    branch_a = Branch.objects.create(
        company=company_a, name="Gandhinagar Site", code="GND-01", is_primary=True
    )

    admin_a = User.objects.create_user(
        email="admin.a@example.com",
        password="StrongPassword123!",
        first_name="Admin",
        role=RoleChoices.COMPANY_OWNER,
        account_status=AccountStatusChoices.ACTIVE,
        is_email_verified=True,
    )
    CompanyMembership.objects.create(
        company=company_a, user=admin_a, role=RoleChoices.COMPANY_OWNER
    )

    employee_user = User.objects.create_user(
        email="worker.a@example.com",
        password="StrongPassword123!",
        first_name="Worker",
        role=RoleChoices.EMPLOYEE,
        account_status=AccountStatusChoices.ACTIVE,
        is_email_verified=True,
    )
    CompanyMembership.objects.create(
        company=company_a, user=employee_user, role=RoleChoices.EMPLOYEE
    )

    emp_daily = EmployeeProfile.objects.create(
        company=company_a,
        employee_code="EMP-001",
        full_name="Faizal Daily",
        phone="+919820010001",
        joining_date=date(2026, 1, 1),
        primary_branch=branch_a,
        created_by=admin_a,
    )
    emp_hourly = EmployeeProfile.objects.create(
        company=company_a,
        employee_code="EMP-002",
        full_name="Karan Hourly",
        phone="+919820010002",
        joining_date=date(2026, 1, 1),
        primary_branch=branch_a,
        created_by=admin_a,
    )
    emp_monthly = EmployeeProfile.objects.create(
        company=company_a,
        employee_code="EMP-003",
        full_name="Meera Monthly",
        phone="+919820010003",
        joining_date=date(2026, 1, 1),
        primary_branch=branch_a,
        created_by=admin_a,
    )

    # Second tenant for isolation checks
    company_b = Company.objects.create(
        name="Beta Builders",
        slug="beta-builders",
        timezone="Asia/Kolkata",
        currency_code="INR",
    )
    CompanySettings.objects.create(company=company_b)
    AttendancePolicy.objects.create(company=company_b)
    branch_b = Branch.objects.create(company=company_b, name="Beta HQ", code="BHQ", is_primary=True)
    admin_b = User.objects.create_user(
        email="admin.b@example.com",
        password="StrongPassword123!",
        first_name="Beta",
        role=RoleChoices.COMPANY_OWNER,
        account_status=AccountStatusChoices.ACTIVE,
        is_email_verified=True,
    )
    CompanyMembership.objects.create(
        company=company_b, user=admin_b, role=RoleChoices.COMPANY_OWNER
    )
    emp_b = EmployeeProfile.objects.create(
        company=company_b,
        employee_code="B-001",
        full_name="Beta Worker",
        phone="+919820090001",
        joining_date=date(2026, 1, 1),
        primary_branch=branch_b,
        created_by=admin_b,
    )

    return {
        "company_a": company_a,
        "branch_a": branch_a,
        "admin_a": admin_a,
        "employee_user": employee_user,
        "emp_daily": emp_daily,
        "emp_hourly": emp_hourly,
        "emp_monthly": emp_monthly,
        "company_b": company_b,
        "emp_b": emp_b,
    }


@pytest.mark.django_db
def test_daily_half_day_overtime_and_critical_separation_invariant(wages_setup):
    client = _auth_client("admin.a@example.com", "StrongPassword123!")
    emp = wages_setup["emp_daily"]
    branch = wages_setup["branch_a"]

    # Configure DAILY ₹700/day with FIXED_HOURLY overtime ₹150/hr and 0.500 half-day ratio
    comp_resp = client.post(
        reverse("compensation:list-create"),
        {
            "employee_id": str(emp.id),
            "compensation_type": "DAILY",
            "rate": "700.00",
            "effective_start_date": "2026-11-01",
            "payment_frequency": "DAILY",
            "overtime_policy": "FIXED_HOURLY",
            "overtime_hourly_rate": "150.00",
            "half_day_policy": "RATIO",
            "half_day_ratio": "0.500",
            "pay_on_holiday": True,
            "pay_on_leave": False,
        },
        format="json",
    )
    assert comp_resp.status_code == 201
    assert comp_resp.json()["rate"] == "700.00"

    # Day 1: PRESENT 09:00-20:30 with 30 min break => 660 worked mins (11h), 180 mins OT (3h)
    att1 = client.post(
        reverse("attendance:manual-create"),
        {
            "employee_id": str(emp.id),
            "branch_id": str(branch.id),
            "attendance_date": "2026-11-01",
            "status": "PRESENT",
            "check_in_time": "09:00",
            "check_out_time": "20:30",
            "break_minutes": 30,
        },
        format="json",
    )
    assert att1.status_code == 201

    # Day 2: HALF_DAY => 0.500 * 700 = 350.00
    att2 = client.post(
        reverse("attendance:manual-create"),
        {
            "employee_id": str(emp.id),
            "branch_id": str(branch.id),
            "attendance_date": "2026-11-02",
            "status": "HALF_DAY",
            "check_in_time": "09:00",
            "check_out_time": "13:00",
        },
        format="json",
    )
    assert att2.status_code == 201

    # Day 3: LEAVE (unpaid when pay_on_leave=False => 0.00)
    att3 = client.post(
        reverse("attendance:manual-create"),
        {
            "employee_id": str(emp.id),
            "branch_id": str(branch.id),
            "attendance_date": "2026-11-03",
            "status": "LEAVE",
        },
        format="json",
    )
    assert att3.status_code == 201

    gen_resp = client.post(
        reverse("wages:generate"),
        {
            "employee_id": str(emp.id),
            "date_from": "2026-11-01",
            "date_to": "2026-11-03",
        },
        format="json",
    )
    assert gen_resp.status_code == 201
    # Expect: Day 1 DAILY_WAGE (700) + Day 1 OVERTIME (3 * 150 = 450) + Day 2 DAILY_WAGE (350)
    assert gen_resp.json()["generated_count"] == 3
    assert gen_resp.json()["skipped_zero_count"] == 1

    emp_wages = client.get(reverse("employees:wage-summary", kwargs={"employee_id": emp.id}))
    assert emp_wages.status_code == 200
    summary = emp_wages.json()["summary"]
    assert summary["net_earned"] == "1500.00"
    assert summary["overtime_total"] == "450.00"
    assert summary["paid_total"] == "0.00"
    assert summary["outstanding_balance"] == "1500.00"

    # Partial paid allocation never reduces final_amount of ledger entry
    day2_entry = WageLedgerEntry.objects.get(
        employee=emp,
        earning_date=date(2026, 11, 2),
        wage_type=WageTypeChoices.DAILY_WAGE,
    )
    day2_entry.paid_amount = Decimal("200.00")
    day2_entry.save(update_fields=["paid_amount"])

    refreshed = client.get(reverse("employees:wage-summary", kwargs={"employee_id": emp.id})).json()
    assert refreshed["summary"]["net_earned"] == "1500.00"
    assert refreshed["summary"]["paid_total"] == "200.00"
    assert refreshed["summary"]["outstanding_balance"] == "1300.00"


@pytest.mark.django_db
def test_hourly_break_deduction_overtime_and_decimal_precision(wages_setup):
    client = _auth_client("admin.a@example.com", "StrongPassword123!")
    emp = wages_setup["emp_hourly"]
    branch = wages_setup["branch_a"]

    # Hourly rate ₹123.45/hr, 1.50x overtime multiplier, deduct breaks
    resp = client.post(
        reverse("compensation:list-create"),
        {
            "employee_id": str(emp.id),
            "compensation_type": "HOURLY",
            "rate": "123.45",
            "effective_start_date": "2026-11-01",
            "overtime_policy": "MULTIPLIER",
            "overtime_multiplier": "1.50",
            "deduct_breaks": True,
        },
        format="json",
    )
    assert resp.status_code == 201

    # 09:00 to 19:20 with 30 min break => 620 - 30 = 590 worked mins (9h 50m).
    # Standard = 480 mins (8.00h) => regular = 480 mins, overtime = 110 mins (110/60 = 1.8333...h)
    # Regular earning: (480/60) * 123.45 = 987.60
    # OT rate = round_money(123.45 * 1.50) = 185.18
    # OT earning = round_money((110/60) * 185.18) = round_money(339.4966...) = 339.50
    att = client.post(
        reverse("attendance:manual-create"),
        {
            "employee_id": str(emp.id),
            "branch_id": str(branch.id),
            "attendance_date": "2026-11-05",
            "status": "PRESENT",
            "check_in_time": "09:00",
            "check_out_time": "19:20",
            "break_minutes": 30,
        },
        format="json",
    )
    assert att.status_code == 201
    att_id = att.json()["id"]

    gen = client.post(
        reverse("wages:generate"),
        {"attendance_record_id": att_id},
        format="json",
    )
    assert gen.status_code == 201
    entries = {e["wage_type"]: e for e in gen.json()["results"]}
    assert entries["HOURLY_WAGE"]["quantity"] == "8.00"
    assert entries["HOURLY_WAGE"]["final_amount"] == "987.60"
    assert entries["OVERTIME"]["rate"] == "185.18"
    assert entries["OVERTIME"]["quantity"] == "1.83"
    assert entries["OVERTIME"]["final_amount"] == "339.50"

    # Verify duplicate generation on same attendance_record_id is blocked with 409
    dup = client.post(
        reverse("wages:generate"),
        {"attendance_record_id": att_id},
        format="json",
    )
    assert dup.status_code == 409


@pytest.mark.django_db
def test_monthly_salary_working_days_unpaid_absence_and_bonus_deduction(wages_setup):
    client = _auth_client("admin.a@example.com", "StrongPassword123!")
    emp = wages_setup["emp_monthly"]
    branch = wages_setup["branch_a"]

    # Monthly ₹26,000, FIXED_WORKING_DAYS=26 => ₹1,000/day, unpaid absence deducted
    resp = client.post(
        reverse("compensation:list-create"),
        {
            "employee_id": str(emp.id),
            "compensation_type": "MONTHLY",
            "rate": "26000.00",
            "effective_start_date": "2026-11-01",
            "working_day_policy": "FIXED_WORKING_DAYS",
            "monthly_working_days": 26,
            "deduct_unpaid_absence": True,
            "half_day_ratio": "0.500",
        },
        format="json",
    )
    assert resp.status_code == 201

    # 2 ABSENT days + 1 HALF_DAY => deduction units = 2 + 0.5 = 2.5 days => ₹2,500.00 deducted
    client.post(
        reverse("attendance:manual-create"),
        {
            "employee_id": str(emp.id),
            "branch_id": str(branch.id),
            "attendance_date": "2026-11-02",
            "status": "ABSENT",
        },
        format="json",
    )
    client.post(
        reverse("attendance:manual-create"),
        {
            "employee_id": str(emp.id),
            "branch_id": str(branch.id),
            "attendance_date": "2026-11-03",
            "status": "ABSENT",
        },
        format="json",
    )
    client.post(
        reverse("attendance:manual-create"),
        {
            "employee_id": str(emp.id),
            "branch_id": str(branch.id),
            "attendance_date": "2026-11-04",
            "status": "HALF_DAY",
            "check_in_time": "09:00",
            "check_out_time": "13:00",
        },
        format="json",
    )

    gen = client.post(
        reverse("wages:generate"),
        {"employee_id": str(emp.id), "month": "2026-11"},
        format="json",
    )
    assert gen.status_code == 201
    monthly_entry = gen.json()["results"][0]
    assert monthly_entry["wage_type"] == "MONTHLY_SALARY"
    assert monthly_entry["gross_amount"] == "26000.00"
    assert monthly_entry["adjustments"] == "-2500.00"
    assert monthly_entry["final_amount"] == "23500.00"

    # Batch duplicate check for same month skips instead of creating duplicate
    dup_batch = client.post(
        reverse("wages:generate"),
        {"employee_id": str(emp.id), "month": "2026-11"},
        format="json",
    )
    assert dup_batch.status_code == 200
    assert dup_batch.json()["generated_count"] == 0
    assert dup_batch.json()["skipped_duplicate_count"] == 1

    # Add Bonus ₹1,500 and Deduction ₹500
    bonus_resp = client.post(
        reverse("wages:bonuses"),
        {
            "employee_id": str(emp.id),
            "earning_date": "2026-11-30",
            "amount": "1500.00",
            "description": "Diwali performance bonus",
        },
        format="json",
    )
    assert bonus_resp.status_code == 201

    ded_resp = client.post(
        reverse("wages:deductions"),
        {
            "employee_id": str(emp.id),
            "earning_date": "2026-11-30",
            "amount": "500.00",
            "description": "Uniform safety gear recovery",
        },
        format="json",
    )
    assert ded_resp.status_code == 201

    summary_resp = client.get(reverse("wages:outstanding")).json()
    emp_row = next(r for r in summary_resp["results"] if r["employee_id"] == str(emp.id))
    # 23500 + 1500 - 500 = 24500.00
    assert emp_row["net_earned"] == "24500.00"
    assert emp_row["outstanding_amount"] == "24500.00"


@pytest.mark.django_db
def test_historical_rate_change_and_attendance_correction_adjustment(wages_setup):
    client = _auth_client("admin.a@example.com", "StrongPassword123!")
    emp = wages_setup["emp_daily"]
    branch = wages_setup["branch_a"]

    # Rate 1: ₹700/day effective Nov 1
    c1 = client.post(
        reverse("compensation:list-create"),
        {
            "employee_id": str(emp.id),
            "compensation_type": "DAILY",
            "rate": "700.00",
            "effective_start_date": "2026-11-01",
            "overtime_policy": "DISABLED",
        },
        format="json",
    )
    assert c1.status_code == 201

    # Rate 2: ₹850/day effective Nov 16 (automatically closes Rate 1 at Nov 15 without overwriting)
    c2 = client.post(
        reverse("compensation:list-create"),
        {
            "employee_id": str(emp.id),
            "compensation_type": "DAILY",
            "rate": "850.00",
            "effective_start_date": "2026-11-16",
            "overtime_policy": "DISABLED",
        },
        format="json",
    )
    assert c2.status_code == 201

    # Overlapping earlier start date must be rejected cleanly
    overlap = client.post(
        reverse("compensation:list-create"),
        {
            "employee_id": str(emp.id),
            "compensation_type": "DAILY",
            "rate": "999.00",
            "effective_start_date": "2026-11-10",
        },
        format="json",
    )
    assert overlap.status_code == 400

    old_profile = CompensationProfile.objects.get(id=c1.json()["id"])
    assert old_profile.rate == Decimal("700.00")
    assert old_profile.effective_end_date == date(2026, 11, 15)

    # Mark Nov 10 (uses ₹700) and Nov 20 (uses ₹850)
    a_nov10 = client.post(
        reverse("attendance:manual-create"),
        {
            "employee_id": str(emp.id),
            "branch_id": str(branch.id),
            "attendance_date": "2026-11-10",
            "status": "PRESENT",
            "check_in_time": "09:00",
            "check_out_time": "18:00",
        },
        format="json",
    )
    assert a_nov10.status_code == 201
    a_nov20 = client.post(
        reverse("attendance:manual-create"),
        {
            "employee_id": str(emp.id),
            "branch_id": str(branch.id),
            "attendance_date": "2026-11-20",
            "status": "PRESENT",
            "check_in_time": "09:00",
            "check_out_time": "18:00",
        },
        format="json",
    )
    assert a_nov20.status_code == 201

    gen = client.post(
        reverse("wages:generate"),
        {"employee_id": str(emp.id), "date_from": "2026-11-01", "date_to": "2026-11-30"},
        format="json",
    )
    assert gen.status_code == 201
    assert gen.json()["generated_count"] == 2

    entry_nov10 = WageLedgerEntry.objects.get(employee=emp, earning_date=date(2026, 11, 10))
    entry_nov20 = WageLedgerEntry.objects.get(employee=emp, earning_date=date(2026, 11, 20))
    assert entry_nov10.rate == Decimal("700.00")
    assert entry_nov20.rate == Decimal("850.00")

    # Correct Nov 10 attendance from PRESENT -> HALF_DAY after wages generated!
    corr = client.patch(
        reverse("attendance:detail", kwargs={"attendance_id": a_nov10.json()["id"]}),
        {
            "status": AttendanceStatusChoices.HALF_DAY,
            "reason": "Left early at noon per supervisor",
        },
        format="json",
    )
    assert corr.status_code == 200

    corr_log = AttendanceCorrectionLog.objects.filter(
        attendance_record_id=a_nov10.json()["id"]
    ).first()
    assert corr_log is not None
    assert corr_log.wage_adjustment_triggered is True

    # Original entry_nov10 stays ₹700.00; new DEBIT ATTENDANCE_ADJUSTMENT entry of ₹350.00 created
    entry_nov10.refresh_from_db()
    assert entry_nov10.final_amount == Decimal("700.00")

    adj = WageLedgerEntry.objects.get(
        employee=emp,
        attendance_record_id=a_nov10.json()["id"],
        wage_type=WageTypeChoices.ATTENDANCE_ADJUSTMENT,
    )
    assert adj.direction == "DEBIT"
    assert adj.final_amount == Decimal("350.00")

    # Total net earned: (700 - 350) + 850 = 1200.00
    emp_comp = client.get(reverse("employees:compensation-history", kwargs={"employee_id": emp.id}))
    assert emp_comp.status_code == 200
    assert len(emp_comp.json()["history"]) == 2
    assert emp_comp.json()["current_profile"]["rate"] == "850.00"

    emp_wages = client.get(reverse("employees:wage-summary", kwargs={"employee_id": emp.id}))
    assert emp_wages.json()["summary"]["net_earned"] == "1200.00"


@pytest.mark.django_db
def test_compensation_and_wages_permissions_and_cross_company_isolation(wages_setup):
    emp_client = _auth_client("worker.a@example.com", "StrongPassword123!")
    assert emp_client.get(reverse("compensation:list-create")).status_code == 403
    assert emp_client.get(reverse("wages:ledger-list")).status_code == 403
    assert emp_client.get(reverse("wages:outstanding")).status_code == 403
    assert emp_client.post(reverse("wages:generate"), {}, format="json").status_code == 403

    admin_a_client = _auth_client("admin.a@example.com", "StrongPassword123!")
    emp_b = wages_setup["emp_b"]
    # Cross-company employee must fail with 404
    assert (
        admin_a_client.get(
            reverse("employees:compensation-history", kwargs={"employee_id": emp_b.id})
        ).status_code
        == 404
    )
    assert (
        admin_a_client.get(
            reverse("employees:wage-summary", kwargs={"employee_id": emp_b.id})
        ).status_code
        == 404
    )
    assert (
        admin_a_client.post(
            reverse("compensation:list-create"),
            {
                "employee_id": str(emp_b.id),
                "compensation_type": "DAILY",
                "rate": "500.00",
                "effective_start_date": "2026-11-01",
            },
            format="json",
        ).status_code
        == 404
    )


@pytest.mark.django_db
def test_compensation_in_place_edit_allowed_only_before_wages_generated(wages_setup):
    client = _auth_client("admin.a@example.com", "StrongPassword123!")
    emp = wages_setup["emp_daily"]
    branch = wages_setup["branch_a"]

    created = client.post(
        reverse("compensation:list-create"),
        {
            "employee_id": str(emp.id),
            "compensation_type": "DAILY",
            "rate": "700.00",
            "effective_start_date": "2026-11-01",
            "overtime_policy": "DISABLED",
        },
        format="json",
    )
    assert created.status_code == 201
    profile_id = created.json()["id"]
    assert created.json()["can_edit_in_place"] is True

    # Typo correction succeeds while no wage ledger entries depend on this profile
    patched = client.patch(
        reverse("compensation:detail", kwargs={"profile_id": profile_id}),
        {"rate": "750.00", "notes": "Fixed initial rate typo"},
        format="json",
    )
    assert patched.status_code == 200
    assert patched.json()["rate"] == "750.00"
    assert patched.json()["notes"] == "Fixed initial rate typo"
    assert patched.json()["can_edit_in_place"] is True

    # Generate a daily wage entry from this profile
    att = client.post(
        reverse("attendance:manual-create"),
        {
            "employee_id": str(emp.id),
            "branch_id": str(branch.id),
            "attendance_date": "2026-11-02",
            "status": "PRESENT",
            "check_in_time": "09:00",
            "check_out_time": "17:00",
        },
        format="json",
    )
    assert att.status_code == 201
    gen = client.post(
        reverse("wages:generate"),
        {"employee_id": str(emp.id), "attendance_date": "2026-11-02"},
        format="json",
    )
    assert gen.status_code == 201

    detail_after = client.get(
        reverse("compensation:detail", kwargs={"profile_id": profile_id})
    )
    assert detail_after.status_code == 200
    assert detail_after.json()["can_edit_in_place"] is False

    # In-place edit is now blocked (409) once wages exist
    blocked = client.patch(
        reverse("compensation:detail", kwargs={"profile_id": profile_id}),
        {"rate": "900.00"},
        format="json",
    )
    assert blocked.status_code == 409

    # Permissions & cross-company checks
    emp_client = _auth_client("worker.a@example.com", "StrongPassword123!")
    assert (
        emp_client.patch(
            reverse("compensation:detail", kwargs={"profile_id": profile_id}),
            {"rate": "900.00"},
            format="json",
        ).status_code
        == 403
    )
    admin_b_client = _auth_client("admin.b@example.com", "StrongPassword123!")
    assert (
        admin_b_client.patch(
            reverse("compensation:detail", kwargs={"profile_id": profile_id}),
            {"rate": "900.00"},
            format="json",
        ).status_code
        == 404
    )


@pytest.mark.django_db
def test_monthly_wage_recalculates_when_not_marked_changes_to_absent(wages_setup):
    client = _auth_client("admin.a@example.com", "StrongPassword123!")
    emp = wages_setup["emp_monthly"]
    branch = wages_setup["branch_a"]

    # Configure ₹26,000 / month over 26 working days => ₹1,000/day deduction per ABSENT day
    comp = client.post(
        reverse("compensation:list-create"),
        {
            "employee_id": str(emp.id),
            "compensation_type": "MONTHLY",
            "rate": "26000.00",
            "effective_start_date": "2026-11-01",
            "working_day_policy": "FIXED_WORKING_DAYS",
            "monthly_working_days": 26,
            "deduct_unpaid_absence": True,
        },
        format="json",
    )
    assert comp.status_code == 201

    # Explicit NOT_MARKED record on Nov 5; Nov 6 has no attendance row at all (unmarked)
    not_marked_resp = client.post(
        reverse("attendance:manual-create"),
        {
            "employee_id": str(emp.id),
            "branch_id": str(branch.id),
            "attendance_date": "2026-11-05",
            "status": AttendanceStatusChoices.NOT_MARKED,
        },
        format="json",
    )
    assert not_marked_resp.status_code == 201
    not_marked_id = not_marked_resp.json()["id"]

    # Generate November monthly salary before those days are marked ABSENT
    gen = client.post(
        reverse("wages:generate"),
        {"employee_id": str(emp.id), "month": "2026-11"},
        format="json",
    )
    assert gen.status_code == 201
    assert gen.json()["results"][0]["final_amount"] == "26000.00"

    # 1. Change explicit NOT_MARKED record to ABSENT via correction -> -₹1,000 adjustment
    corr = client.patch(
        reverse("attendance:detail", kwargs={"attendance_id": not_marked_id}),
        {
            "status": AttendanceStatusChoices.ABSENT,
            "reason": "Confirmed absent after payroll run",
        },
        format="json",
    )
    assert corr.status_code == 200

    # 2. Mark previously unmarked Nov 6 as ABSENT via manual create -> -₹1,000 adjustment
    absent_new = client.post(
        reverse("attendance:manual-create"),
        {
            "employee_id": str(emp.id),
            "branch_id": str(branch.id),
            "attendance_date": "2026-11-06",
            "status": AttendanceStatusChoices.ABSENT,
            "notes": "Marked absent afterwards",
        },
        format="json",
    )
    assert absent_new.status_code == 201

    # Net earned must now reflect 2 absent days deducted: 26,000 - 2,000 = 24,000.00
    emp_wages = client.get(reverse("employees:wage-summary", kwargs={"employee_id": emp.id}))
    assert emp_wages.status_code == 200
    assert emp_wages.json()["summary"]["net_earned"] == "24000.00"
    assert (
        WageLedgerEntry.objects.filter(
            employee=emp,
            wage_type=WageTypeChoices.ATTENDANCE_ADJUSTMENT,
            direction="DEBIT",
        ).count()
        == 2
    )
