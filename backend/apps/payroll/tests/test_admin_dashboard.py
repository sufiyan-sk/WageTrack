import uuid
from datetime import time, timedelta
from decimal import Decimal

import pytest
from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.urls import reverse
from rest_framework.test import APIClient

from apps.accounts.models import AccountStatusChoices, CompanyMembership, RoleChoices
from apps.attendance.models import AttendanceStatusChoices
from apps.attendance.services import local_today_for_company, mark_manual_attendance
from apps.companies.models import AttendancePolicy, Branch, Company, CompanySettings
from apps.employees.models import EmployeeProfile, EmploymentStatusChoices
from apps.payroll.services import (
    create_financial_transaction,
    create_salary_payment,
    default_month_bounds,
    finalize_payroll,
    preview_payroll,
)
from apps.wages.models import CompensationTypeChoices, WorkingDayPolicyChoices
from apps.wages.services import create_compensation_profile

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


def _create_company_workspace(*, name: str, email: str, tz: str = "Asia/Kolkata"):
    company = Company.objects.create(
        name=name,
        slug=f"dash-{uuid.uuid4().hex[:6]}",
        timezone=tz,
        currency_code="INR",
    )
    CompanySettings.objects.create(
        company=company,
        max_advance_recovery_percent=Decimal("50.00"),
        require_payment_reference=False,
    )
    AttendancePolicy.objects.create(company=company, allow_multiple_checkins=True)
    primary_branch = Branch.objects.create(
        company=company, name="Main Plant", code="MAIN", is_primary=True
    )
    admin_user = User.objects.create_user(
        email=email,
        password="StrongPassword123!",
        first_name="Sufiyan",
        last_name="Shaikh",
        role=RoleChoices.COMPANY_OWNER,
        account_status=AccountStatusChoices.ACTIVE,
        is_email_verified=True,
    )
    CompanyMembership.objects.create(
        company=company, user=admin_user, role=RoleChoices.COMPANY_OWNER
    )
    return company, primary_branch, admin_user


@pytest.fixture(autouse=True)
def _clear_cache():
    cache.clear()
    yield
    cache.clear()


def test_dashboard_empty_company_and_single_employee_progression(db) -> None:
    company, branch, admin_user = _create_company_workspace(
        name="Solo Build",
        email="solo.admin@example.com",
    )
    client = _auth_client("solo.admin@example.com", "StrongPassword123!")
    url = reverse("admin-dashboard-summary")

    # 1. Company with zero employees
    resp_empty = client.get(url)
    assert resp_empty.status_code == 200
    data = resp_empty.json()
    assert data["admin"]["first_name"] == "Sufiyan"
    assert data["company"]["name"] == "Solo Build"
    assert data["workforce"]["total_active_employees"] == 0
    assert data["workforce"]["completion_percent"] == 0
    assert data["today_attendance"] == []
    assert data["wage_overview"]["has_records"] is False
    assert data["wage_overview"]["earned_wages"] == "0.00"
    assert data["pending_attention"] == []

    # 2. Add one employee -> 1 unmarked employee, 0% completion
    today = local_today_for_company(company)
    emp = EmployeeProfile.objects.create(
        company=company,
        employee_code="EMP-001",
        full_name="Rajesh Kumar",
        phone="+919800010001",
        joining_date=today.replace(day=1),
        primary_branch=branch,
        created_by=admin_user,
    )
    create_compensation_profile(
        company=company,
        actor=admin_user,
        actor_role=RoleChoices.COMPANY_OWNER,
        data={
            "employee_id": emp.id,
            "compensation_type": CompensationTypeChoices.DAILY,
            "rate": Decimal("700.00"),
            "effective_start_date": today.replace(day=1),
        },
    )

    resp_one = client.get(url)
    assert resp_one.status_code == 200
    d1 = resp_one.json()
    assert d1["workforce"]["total_active_employees"] == 1
    assert d1["workforce"]["not_marked"] == 1
    assert d1["workforce"]["absent"] == 0
    assert d1["workforce"]["completion_percent"] == 0
    assert len(d1["today_attendance"]) == 1
    assert d1["today_attendance"][0]["status"] == AttendanceStatusChoices.NOT_MARKED
    assert any(p["type"] == "ATTENDANCE_UNMARKED" for p in d1["pending_attention"])

    # 3. Mark PRESENT, finalize payroll, and pay full salary -> no pending items!
    mark_manual_attendance(
        company=company,
        actor=admin_user,
        actor_role=RoleChoices.COMPANY_OWNER,
        data={
            "employee_id": emp.id,
            "branch_id": branch.id,
            "attendance_date": today,
            "status": AttendanceStatusChoices.PRESENT,
            "check_in_time": time(9, 0),
            "check_out_time": time(17, 0),
        },
    )
    p_start, p_end = default_month_bounds(today)
    prev_payroll, _review = preview_payroll(
        company=company,
        actor=admin_user,
        employee_id=emp.id,
        period_start=p_start,
        period_end=p_end,
    )
    fin = finalize_payroll(
        company=company,
        payroll_id=prev_payroll.id,
        actor=admin_user,
        actor_role=RoleChoices.COMPANY_OWNER,
    )
    create_salary_payment(
        company=company,
        actor=admin_user,
        actor_role=RoleChoices.COMPANY_OWNER,
        data={
            "payroll_record_id": fin.id,
            "amount": Decimal("700.00"),
            "payment_method": "UPI",
            "payment_date": today,
        },
    )

    resp_done = client.get(url)
    assert resp_done.status_code == 200
    d2 = resp_done.json()
    assert d2["workforce"]["present"] == 1
    assert d2["workforce"]["not_marked"] == 0
    assert d2["workforce"]["completion_percent"] == 100
    assert d2["wage_overview"]["earned_wages"] == "700.00"
    assert d2["wage_overview"]["salary_paid"] == "700.00"
    assert d2["wage_overview"]["salary_payable"] == "0.00"
    assert d2["pending_attention"] == []


def test_dashboard_branches_mixed_statuses_advances_bonuses_and_partial_pay(db) -> None:
    company, branch_a, admin_user = _create_company_workspace(
        name="MultiBranch Corp",
        email="multi.admin@example.com",
    )
    branch_b = Branch.objects.create(
        company=company, name="North Depot", code="NORTH", is_primary=False
    )
    today = local_today_for_company(company)
    month_start = today.replace(day=1)

    emp_daily = EmployeeProfile.objects.create(
        company=company,
        employee_code="EMP-101",
        full_name="Amit Daily",
        phone="+919800020001",
        joining_date=month_start,
        primary_branch=branch_a,
        created_by=admin_user,
    )
    emp_monthly = EmployeeProfile.objects.create(
        company=company,
        employee_code="EMP-102",
        full_name="Neha Monthly",
        phone="+919800020002",
        joining_date=month_start,
        primary_branch=branch_b,
        created_by=admin_user,
    )
    emp_overnight = EmployeeProfile.objects.create(
        company=company,
        employee_code="EMP-103",
        full_name="Vikram Night",
        phone="+919800020003",
        joining_date=month_start,
        primary_branch=branch_b,
        created_by=admin_user,
    )
    # Inactive and terminated employees must be excluded from active workforce!
    EmployeeProfile.objects.create(
        company=company,
        employee_code="EMP-901",
        full_name="Inactive Staff",
        phone="+919800020091",
        joining_date=month_start,
        primary_branch=branch_a,
        employment_status=EmploymentStatusChoices.INACTIVE,
        created_by=admin_user,
    )
    EmployeeProfile.objects.create(
        company=company,
        employee_code="EMP-902",
        full_name="Terminated Staff",
        phone="+919800020092",
        joining_date=month_start,
        primary_branch=branch_b,
        employment_status=EmploymentStatusChoices.TERMINATED,
        created_by=admin_user,
    )

    create_compensation_profile(
        company=company,
        actor=admin_user,
        actor_role=RoleChoices.COMPANY_OWNER,
        data={
            "employee_id": emp_daily.id,
            "compensation_type": CompensationTypeChoices.DAILY,
            "rate": Decimal("800.00"),
            "effective_start_date": month_start,
        },
    )
    create_compensation_profile(
        company=company,
        actor=admin_user,
        actor_role=RoleChoices.COMPANY_OWNER,
        data={
            "employee_id": emp_monthly.id,
            "compensation_type": CompensationTypeChoices.MONTHLY,
            "rate": Decimal("30000.00"),
            "working_day_policy": WorkingDayPolicyChoices.FIXED_30_DAYS,
            "effective_start_date": month_start,
        },
    )
    create_compensation_profile(
        company=company,
        actor=admin_user,
        actor_role=RoleChoices.COMPANY_OWNER,
        data={
            "employee_id": emp_overnight.id,
            "compensation_type": CompensationTypeChoices.DAILY,
            "rate": Decimal("900.00"),
            "effective_start_date": month_start,
        },
    )

    mark_manual_attendance(
        company=company,
        actor=admin_user,
        actor_role=RoleChoices.COMPANY_OWNER,
        data={
            "employee_id": emp_daily.id,
            "branch_id": branch_a.id,
            "attendance_date": today,
            "status": AttendanceStatusChoices.PRESENT,
            "check_in_time": time(9, 15),
            "check_out_time": time(17, 30),
        },
    )
    mark_manual_attendance(
        company=company,
        actor=admin_user,
        actor_role=RoleChoices.COMPANY_OWNER,
        data={
            "employee_id": emp_overnight.id,
            "branch_id": branch_b.id,
            "attendance_date": today,
            "status": AttendanceStatusChoices.HALF_DAY,
            "check_in_time": time(22, 0),
            "check_out_time": time(3, 0),
            "is_overnight": True,
        },
    )
    # Record a past open check-in missing checkout so correction alert triggers when in month
    if today.day > 1:
        mark_manual_attendance(
            company=company,
            actor=admin_user,
            actor_role=RoleChoices.COMPANY_OWNER,
            data={
                "employee_id": emp_daily.id,
                "branch_id": branch_a.id,
                "attendance_date": today - timedelta(days=1),
                "status": AttendanceStatusChoices.PRESENT,
                "check_in_time": time(9, 0),
            },
        )

    # Advance & Bonus
    create_financial_transaction(
        company=company,
        actor=admin_user,
        actor_role=RoleChoices.COMPANY_OWNER,
        data={
            "employee_id": emp_daily.id,
            "transaction_type": "ADVANCE",
            "amount": Decimal("2000.00"),
            "reason": "Medical emergency",
            "transaction_date": today,
        },
    )
    p_start, p_end = default_month_bounds(today)
    create_financial_transaction(
        company=company,
        actor=admin_user,
        actor_role=RoleChoices.COMPANY_OWNER,
        data={
            "employee_id": emp_daily.id,
            "transaction_type": "BONUS",
            "amount": Decimal("500.00"),
            "reason": "Site milestone",
            "transaction_date": today,
            "salary_period_start": p_start,
            "salary_period_end": p_end,
        },
    )

    # Finalize emp_daily and make a partial salary payment
    prev_payroll, _review = preview_payroll(
        company=company,
        actor=admin_user,
        employee_id=emp_daily.id,
        period_start=p_start,
        period_end=p_end,
    )
    fin = finalize_payroll(
        company=company,
        payroll_id=prev_payroll.id,
        actor=admin_user,
        actor_role=RoleChoices.COMPANY_OWNER,
    )
    create_salary_payment(
        company=company,
        actor=admin_user,
        actor_role=RoleChoices.COMPANY_OWNER,
        data={
            "payroll_record_id": fin.id,
            "amount": Decimal("300.00"),
            "payment_method": "CASH",
            "payment_date": today,
        },
    )

    client = _auth_client("multi.admin@example.com", "StrongPassword123!")
    url = reverse("admin-dashboard-summary")

    # All Branches
    resp_all = client.get(url)
    assert resp_all.status_code == 200
    all_data = resp_all.json()
    assert len(all_data["branches"]) == 2
    assert all_data["supports_branches"] is True
    assert all_data["workforce"]["total_active_employees"] == 3
    assert all_data["workforce"]["present"] == 1
    assert all_data["workforce"]["half_day"] == 1
    assert all_data["workforce"]["not_marked"] == 1
    assert all_data["workforce"]["absent"] == 0
    assert all_data["workforce"]["completion_percent"] == 67
    # Unmarked Neha Monthly must be prioritized first in today_attendance
    assert all_data["today_attendance"][0]["employee_name"] == "Neha Monthly"
    assert all_data["today_attendance"][0]["status"] == AttendanceStatusChoices.NOT_MARKED
    assert Decimal(all_data["wage_overview"]["salary_paid"]) == Decimal("300.00")
    assert Decimal(all_data["wage_overview"]["bonuses"]) == Decimal("500.00")
    assert Decimal(all_data["wage_overview"]["advance_outstanding"]) < Decimal("2000.00")

    # Filter by Branch A -> only Amit Daily
    resp_a = client.get(f"{url}?branch_id={branch_a.id}")
    assert resp_a.status_code == 200
    da = resp_a.json()
    assert da["selected_branch_id"] == str(branch_a.id)
    assert da["workforce"]["total_active_employees"] == 1
    assert da["workforce"]["present"] == 1
    assert da["workforce"]["not_marked"] == 0
    assert da["workforce"]["completion_percent"] == 100
    assert len(da["today_attendance"]) == 1
    assert da["today_attendance"][0]["employee_name"] == "Amit Daily"
    assert Decimal(da["wage_overview"]["salary_paid"]) == Decimal("300.00")
    assert "Main Plant" in da["wage_overview"]["reporting_scope"]
    if today.day > 1:
        assert any(p["type"] == "ATTENDANCE_CORRECTION" for p in da["pending_attention"])

    # Filter by Branch B -> Neha Monthly + Vikram Night (no advances, 0 paid)
    resp_b = client.get(f"{url}?branch_id={branch_b.id}")
    assert resp_b.status_code == 200
    db_data = resp_b.json()
    assert db_data["workforce"]["total_active_employees"] == 2
    assert db_data["workforce"]["half_day"] == 1
    assert db_data["workforce"]["not_marked"] == 1
    assert Decimal(db_data["wage_overview"]["salary_paid"]) == Decimal("0.00")
    assert Decimal(db_data["wage_overview"]["advance_outstanding"]) == Decimal("0.00")


def test_dashboard_many_employees_permissions_and_cross_company_isolation(db) -> None:
    comp_a, branch_a, admin_a = _create_company_workspace(
        name="Scale Co",
        email="scale.admin@example.com",
    )
    comp_b, branch_b, _admin_b = _create_company_workspace(
        name="Other Co",
        email="other.admin@example.com",
    )
    today = local_today_for_company(comp_a)
    month_start = today.replace(day=1)

    for idx in range(18):
        emp = EmployeeProfile.objects.create(
            company=comp_a,
            employee_code=f"SC-{idx:03d}",
            full_name=f"Worker {idx:02d}",
            phone=f"+91990000{idx:04d}",
            joining_date=month_start,
            primary_branch=branch_a,
            created_by=admin_a,
        )
        create_compensation_profile(
            company=comp_a,
            actor=admin_a,
            actor_role=RoleChoices.COMPANY_OWNER,
            data={
                "employee_id": emp.id,
                "compensation_type": CompensationTypeChoices.DAILY,
                "rate": Decimal("500.00"),
                "effective_start_date": month_start,
            },
        )
        if idx < 12:
            mark_manual_attendance(
                company=comp_a,
                actor=admin_a,
                actor_role=RoleChoices.COMPANY_OWNER,
                data={
                    "employee_id": emp.id,
                    "branch_id": branch_a.id,
                    "attendance_date": today,
                    "status": (
                        AttendanceStatusChoices.PRESENT
                        if idx < 10
                        else AttendanceStatusChoices.ABSENT
                    ),
                },
            )

    # Employee user account in Company A -> must get 403 Forbidden
    emp_user = User.objects.create_user(
        email="worker0@example.com",
        password="StrongPassword123!",
        first_name="Worker",
        last_name="Zero",
        role=RoleChoices.EMPLOYEE,
        account_status=AccountStatusChoices.ACTIVE,
        is_email_verified=True,
    )
    CompanyMembership.objects.create(company=comp_a, user=emp_user, role=RoleChoices.EMPLOYEE)

    url = reverse("admin-dashboard-summary")
    anon_client = APIClient()
    assert anon_client.get(url).status_code == 401

    emp_client = _auth_client("worker0@example.com", "StrongPassword123!")
    assert emp_client.get(url).status_code == 403

    admin_client = _auth_client("scale.admin@example.com", "StrongPassword123!")
    # Cross-company branch_id must fail with 400
    assert admin_client.get(f"{url}?branch_id={branch_b.id}").status_code == 400

    resp = admin_client.get(url)
    assert resp.status_code == 200
    data = resp.json()
    assert data["workforce"]["total_active_employees"] == 18
    assert data["workforce"]["present"] == 10
    assert data["workforce"]["absent"] == 2
    assert data["workforce"]["not_marked"] == 6
    assert data["workforce"]["completion_percent"] == 67
    # Capped at 5 preview rows
    assert len(data["today_attendance"]) == 5
    assert all(
        row["status"] == AttendanceStatusChoices.NOT_MARKED for row in data["today_attendance"]
    )
    # 10 present * 500 = 5000
    assert data["wage_overview"]["earned_wages"] == "5000.00"

    # Company B admin must not see any of Company A's 18 employees or wages
    other_client = _auth_client("other.admin@example.com", "StrongPassword123!")
    other_resp = other_client.get(url)
    assert other_resp.status_code == 200
    assert other_resp.json()["workforce"]["total_active_employees"] == 0
    assert other_resp.json()["wage_overview"]["earned_wages"] == "0.00"
