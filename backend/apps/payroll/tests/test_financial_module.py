import uuid
from datetime import date, time
from decimal import Decimal

import pytest
from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError as DjangoValidationError
from django.urls import reverse
from rest_framework.test import APIClient

from apps.accounts.models import AccountStatusChoices, CompanyMembership, RoleChoices
from apps.attendance.models import AttendanceStatusChoices
from apps.attendance.services import mark_manual_attendance
from apps.companies.models import AttendancePolicy, Branch, Company, CompanySettings
from apps.employees.models import EmployeeProfile
from apps.payroll.models import (
    AdvanceRecovery,
    EmployeeFinancialTransaction,
    PayrollRecord,
    SalaryPayment,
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


@pytest.fixture
def fin_setup(db):
    comp_a = Company.objects.create(
        name="FinCo Alpha",
        slug=f"finco-a-{uuid.uuid4().hex[:6]}",
        timezone="Asia/Kolkata",
        currency_code="INR",
    )
    CompanySettings.objects.create(
        company=comp_a,
        max_advance_recovery_percent=Decimal("50.00"),
        require_payment_reference=False,
    )
    AttendancePolicy.objects.create(company=comp_a, allow_multiple_checkins=True)
    branch_a = Branch.objects.create(company=comp_a, name="HQ", code="HQ", is_primary=True)

    admin_a = User.objects.create_user(
        email="fin.admin.a@example.com",
        password="StrongPassword123!",
        first_name="Aarav",
        last_name="Admin",
        role=RoleChoices.COMPANY_OWNER,
        account_status=AccountStatusChoices.ACTIVE,
        is_email_verified=True,
    )
    CompanyMembership.objects.create(company=comp_a, user=admin_a, role=RoleChoices.COMPANY_OWNER)

    emp1_user = User.objects.create_user(
        email="rajesh.emp@example.com",
        password="StrongPassword123!",
        first_name="Rajesh",
        last_name="Kumar",
        role=RoleChoices.EMPLOYEE,
        account_status=AccountStatusChoices.ACTIVE,
        is_email_verified=True,
    )
    CompanyMembership.objects.create(company=comp_a, user=emp1_user, role=RoleChoices.EMPLOYEE)

    emp2_user = User.objects.create_user(
        email="meera.emp@example.com",
        password="StrongPassword123!",
        first_name="Meera",
        last_name="Nair",
        role=RoleChoices.EMPLOYEE,
        account_status=AccountStatusChoices.ACTIVE,
        is_email_verified=True,
    )
    CompanyMembership.objects.create(company=comp_a, user=emp2_user, role=RoleChoices.EMPLOYEE)

    emp_daily = EmployeeProfile.objects.create(
        company=comp_a,
        user=emp1_user,
        employee_code="EMP-001",
        full_name="Rajesh Kumar",
        phone="+919820001001",
        joining_date=date(2026, 11, 1),
        primary_branch=branch_a,
        created_by=admin_a,
    )
    emp_weekly = EmployeeProfile.objects.create(
        company=comp_a,
        user=emp2_user,
        employee_code="EMP-002",
        full_name="Meera Nair",
        phone="+919820001002",
        joining_date=date(2026, 11, 1),
        primary_branch=branch_a,
        created_by=admin_a,
    )
    emp_hourly = EmployeeProfile.objects.create(
        company=comp_a,
        employee_code="EMP-003",
        full_name="Vikram Hourly",
        phone="+919820001003",
        joining_date=date(2026, 11, 1),
        primary_branch=branch_a,
        created_by=admin_a,
    )
    emp_monthly = EmployeeProfile.objects.create(
        company=comp_a,
        employee_code="EMP-004",
        full_name="Priya Monthly",
        phone="+919820001004",
        joining_date=date(2026, 11, 1),
        primary_branch=branch_a,
        created_by=admin_a,
    )

    comp_b = Company.objects.create(
        name="FinCo Beta",
        slug=f"finco-b-{uuid.uuid4().hex[:6]}",
        timezone="Asia/Kolkata",
        currency_code="INR",
    )
    CompanySettings.objects.create(company=comp_b)
    AttendancePolicy.objects.create(company=comp_b)
    branch_b = Branch.objects.create(company=comp_b, name="B1", code="B1", is_primary=True)
    admin_b = User.objects.create_user(
        email="fin.admin.b@example.com",
        password="StrongPassword123!",
        first_name="Beta",
        role=RoleChoices.COMPANY_OWNER,
        account_status=AccountStatusChoices.ACTIVE,
        is_email_verified=True,
    )
    CompanyMembership.objects.create(company=comp_b, user=admin_b, role=RoleChoices.COMPANY_OWNER)
    emp_b = EmployeeProfile.objects.create(
        company=comp_b,
        employee_code="EMP-B01",
        full_name="Beta Worker",
        phone="+919820009001",
        joining_date=date(2026, 11, 1),
        primary_branch=branch_b,
        created_by=admin_b,
    )

    return {
        "company_a": comp_a,
        "branch_a": branch_a,
        "admin_a": admin_a,
        "emp_daily": emp_daily,
        "emp_weekly": emp_weekly,
        "emp_hourly": emp_hourly,
        "emp_monthly": emp_monthly,
        "emp1_email": "rajesh.emp@example.com",
        "emp2_email": "meera.emp@example.com",
        "admin_a_email": "fin.admin.a@example.com",
        "admin_b_email": "fin.admin.b@example.com",
        "emp_b": emp_b,
    }


@pytest.mark.django_db
def test_advances_multiple_partial_full_recovery_carry_forward_and_reversal(fin_setup):
    client = _auth_client(fin_setup["admin_a_email"], "StrongPassword123!")
    emp = fin_setup["emp_daily"]
    branch = fin_setup["branch_a"]

    # Configure ₹2,000/day wage so 10 days = ₹20,000 earned
    create_compensation_profile(
        company=fin_setup["company_a"],
        actor=fin_setup["admin_a"],
        actor_role=RoleChoices.COMPANY_OWNER,
        data={
            "employee_id": emp.id,
            "compensation_type": CompensationTypeChoices.DAILY,
            "rate": Decimal("2000.00"),
            "effective_start_date": date(2026, 11, 1),
            "overtime_policy": "DISABLED",
        },
    )
    for d in range(1, 11):
        mark_manual_attendance(
            company=fin_setup["company_a"],
            actor=fin_setup["admin_a"],
            actor_role=RoleChoices.COMPANY_OWNER,
            data={
                "employee_id": emp.id,
                "branch_id": branch.id,
                "attendance_date": date(2026, 11, d),
                "status": AttendanceStatusChoices.PRESENT,
                "check_in_time": time(9, 0),
                "check_out_time": time(17, 0),
            },
        )

    # Multiple advances: ₹4,000 + ₹6,000 = ₹10,000 outstanding
    adv1 = client.post(
        reverse("financial:transaction-list-create"),
        {
            "employee_id": str(emp.id),
            "transaction_type": "ADVANCE",
            "amount": "4000.00",
            "reason": "Personal medical",
            "transaction_date": "2026-11-02",
            "payment_method": "UPI",
            "idempotency_key": "adv-1",
        },
        format="json",
    )
    assert adv1.status_code == 201
    assert adv1.json()["recovery_status"] == "PENDING_RECOVERY"

    # Duplicate idempotency key replays cleanly without creating a duplicate advance
    adv1_dup = client.post(
        reverse("financial:transaction-list-create"),
        {
            "employee_id": str(emp.id),
            "transaction_type": "ADVANCE",
            "amount": "4000.00",
            "reason": "Personal medical",
            "transaction_date": "2026-11-02",
            "idempotency_key": "adv-1",
        },
        format="json",
    )
    assert adv1_dup.status_code == 200
    assert adv1_dup.json()["idempotent_replay"] is True

    adv2 = client.post(
        reverse("financial:transaction-list-create"),
        {
            "employee_id": str(emp.id),
            "transaction_type": "ADVANCE",
            "amount": "6000.00",
            "reason": "Household need",
            "transaction_date": "2026-11-05",
            "payment_method": "CASH",
            "idempotency_key": "adv-2",
        },
        format="json",
    )
    assert adv2.status_code == 201

    # Wrongful third advance reversed before any recovery
    adv3 = client.post(
        reverse("financial:transaction-list-create"),
        {
            "employee_id": str(emp.id),
            "transaction_type": "ADVANCE",
            "amount": "1500.00",
            "reason": "Typo entry",
            "transaction_date": "2026-11-06",
            "idempotency_key": "adv-3",
        },
        format="json",
    )
    assert adv3.status_code == 201
    rev3 = client.post(
        reverse("financial:transaction-reverse", kwargs={"transaction_id": adv3.json()["id"]}),
        {"reason": "Entered by mistake"},
        format="json",
    )
    assert rev3.status_code == 200
    assert rev3.json()["original_transaction"]["status"] == "REVERSED"
    assert rev3.json()["reversal_transaction"]["status"] == "REVERSAL"

    adv_summary = client.get(
        reverse("financial:employee-advances", kwargs={"employee_id": emp.id})
    ).json()
    assert adv_summary["total_advances"] == "10000.00"
    assert adv_summary["outstanding_advance"] == "10000.00"

    # Preview November payroll: earned 20,000; 50% cap = 10,000 max recoverable
    # Test partial recovery of ₹7,000 -> leaves ₹3,000 carried forward!
    prev = client.post(
        reverse("financial:payroll-preview"),
        {
            "employee_id": str(emp.id),
            "month": "2026-11",
            "advance_recovery_amount": "7000.00",
        },
        format="json",
    )
    assert prev.status_code == 200
    payroll_id = prev.json()["payroll"]["id"]
    assert prev.json()["payroll"]["earned_wages"] == "20000.00"
    assert prev.json()["payroll"]["net_salary"] == "13000.00"
    assert prev.json()["review"]["carried_forward_advance"] == "3000.00"

    # Prevent recovery beyond outstanding advance balance
    over_rec = client.post(
        reverse("financial:payroll-preview"),
        {
            "employee_id": str(emp.id),
            "month": "2026-11",
            "advance_recovery_amount": "12000.00",
        },
        format="json",
    )
    assert over_rec.status_code == 400

    # Finalize with ₹7,000 partial recovery (FIFO: ₹4,000 adv1 full + ₹3,000 of adv2 partial)
    fin = client.post(
        reverse("financial:payroll-finalize", kwargs={"payroll_id": payroll_id}),
        {"advance_recovery_amount": "7000.00"},
        format="json",
    )
    assert fin.status_code == 200
    assert fin.json()["payroll"]["status"] == "FINALIZED"
    assert fin.json()["payroll"]["remaining_payable"] == "13000.00"

    # Cannot reverse adv1 now that recovery was posted
    blocked_rev = client.post(
        reverse("financial:transaction-reverse", kwargs={"transaction_id": adv1.json()["id"]}),
        {"reason": "Attempt after recovery"},
        format="json",
    )
    assert blocked_rev.status_code == 409

    # Remaining advance ₹3,000 carried forward cleanly
    adv_after = client.get(
        reverse("financial:employee-advances", kwargs={"employee_id": emp.id})
    ).json()
    assert adv_after["total_advances"] == "10000.00"
    assert adv_after["total_recovered"] == "7000.00"
    assert adv_after["outstanding_advance"] == "3000.00"

    # Next month (December): 3 days worked (₹6,000), auto-recovers remaining ₹3,000 -> 0 left!
    for d in range(1, 4):
        mark_manual_attendance(
            company=fin_setup["company_a"],
            actor=fin_setup["admin_a"],
            actor_role=RoleChoices.COMPANY_OWNER,
            data={
                "employee_id": emp.id,
                "branch_id": branch.id,
                "attendance_date": date(2026, 12, d),
                "status": AttendanceStatusChoices.PRESENT,
                "check_in_time": time(9, 0),
                "check_out_time": time(17, 0),
            },
        )
    dec_prev = client.post(
        reverse("financial:payroll-preview"),
        {"employee_id": str(emp.id), "month": "2026-12"},
        format="json",
    )
    assert dec_prev.status_code == 200
    dec_id = dec_prev.json()["payroll"]["id"]
    assert dec_prev.json()["payroll"]["advance_recovery_total"] == "3000.00"
    dec_fin = client.post(
        reverse("financial:payroll-finalize", kwargs={"payroll_id": dec_id}),
        {},
        format="json",
    )
    assert dec_fin.status_code == 200
    assert dec_fin.json()["payroll"]["net_salary"] == "3000.00"

    adv_end = client.get(
        reverse("financial:employee-advances", kwargs={"employee_id": emp.id})
    ).json()
    assert adv_end["outstanding_advance"] == "0.00"
    assert AdvanceRecovery.objects.filter(employee=emp, status="POSTED").count() == 3


@pytest.mark.django_db
def test_bonuses_partial_payments_and_historical_payroll_preservation(fin_setup):
    client = _auth_client(fin_setup["admin_a_email"], "StrongPassword123!")
    emp = fin_setup["emp_daily"]
    branch = fin_setup["branch_a"]

    create_compensation_profile(
        company=fin_setup["company_a"],
        actor=fin_setup["admin_a"],
        actor_role=RoleChoices.COMPANY_OWNER,
        data={
            "employee_id": emp.id,
            "compensation_type": CompensationTypeChoices.DAILY,
            "rate": Decimal("1800.00"),
            "effective_start_date": date(2026, 11, 1),
            "overtime_policy": "DISABLED",
        },
    )
    for d in range(1, 11):
        mark_manual_attendance(
            company=fin_setup["company_a"],
            actor=fin_setup["admin_a"],
            actor_role=RoleChoices.COMPANY_OWNER,
            data={
                "employee_id": emp.id,
                "branch_id": branch.id,
                "attendance_date": date(2026, 11, d),
                "status": AttendanceStatusChoices.PRESENT,
            },
        )

    # Bonus 1 (₹1,500) + Bonus 2 (₹500) + Reversed Bonus 3 + Paid-separately Bonus 4 (₹1,000)
    b1 = client.post(
        reverse("financial:transaction-list-create"),
        {
            "employee_id": str(emp.id),
            "transaction_type": "BONUS",
            "amount": "1500.00",
            "reason": "Performance bonus",
            "transaction_date": "2026-11-12",
        },
        format="json",
    )
    b2 = client.post(
        reverse("financial:transaction-list-create"),
        {
            "employee_id": str(emp.id),
            "transaction_type": "BONUS",
            "amount": "500.00",
            "reason": "Attendance bonus",
            "transaction_date": "2026-11-15",
        },
        format="json",
    )
    b3 = client.post(
        reverse("financial:transaction-list-create"),
        {
            "employee_id": str(emp.id),
            "transaction_type": "BONUS",
            "amount": "900.00",
            "reason": "Duplicate mistake",
            "transaction_date": "2026-11-16",
        },
        format="json",
    )
    b4 = client.post(
        reverse("financial:transaction-list-create"),
        {
            "employee_id": str(emp.id),
            "transaction_type": "BONUS",
            "amount": "1000.00",
            "reason": "Diwali gift paid via cash",
            "transaction_date": "2026-11-18",
            "payment_method": "CASH",
            "already_paid": True,
        },
        format="json",
    )
    assert all(r.status_code == 201 for r in (b1, b2, b3, b4))
    assert (
        client.post(
            reverse("financial:transaction-reverse", kwargs={"transaction_id": b3.json()["id"]}),
            {"reason": "Wrong entry"},
            format="json",
        ).status_code
        == 200
    )

    # Bonus must NEVER increase advance balance
    adv_chk = client.get(
        reverse("financial:employee-advances", kwargs={"employee_id": emp.id})
    ).json()
    assert adv_chk["outstanding_advance"] == "0.00"

    # Earned 18,000 + Bonuses 3,000 (1,000 paid separately) => Payable = 20,000
    prev = client.post(
        reverse("financial:payroll-preview"),
        {"employee_id": str(emp.id), "month": "2026-11"},
        format="json",
    )
    assert prev.status_code == 200
    payroll_id = prev.json()["payroll"]["id"]
    assert prev.json()["payroll"]["earned_wages"] == "18000.00"
    assert prev.json()["payroll"]["bonus_total"] == "3000.00"
    assert prev.json()["payroll"]["paid_separately_bonus_total"] == "1000.00"
    assert prev.json()["payroll"]["net_salary"] == "21000.00"
    assert prev.json()["payroll"]["remaining_payable"] == "20000.00"

    fin = client.post(
        reverse("financial:payroll-finalize", kwargs={"payroll_id": payroll_id}),
        {},
        format="json",
    )
    assert fin.status_code == 200

    # Partial salary payments: ₹8,000 -> ₹7,000 -> ₹5,000 -> ₹0
    p1 = client.post(
        reverse("financial:payment-list-create"),
        {
            "payroll_record_id": payroll_id,
            "employee_id": str(emp.id),
            "amount": "8000.00",
            "payment_method": "BANK_TRANSFER",
            "payment_date": "2026-11-30",
            "idempotency_key": "sal-p1",
        },
        format="json",
    )
    assert p1.status_code == 201
    p2 = client.post(
        reverse("financial:payment-list-create"),
        {
            "payroll_record_id": payroll_id,
            "amount": "7000.00",
            "payment_method": "UPI",
            "payment_date": "2026-12-01",
            "idempotency_key": "sal-p2",
        },
        format="json",
    )
    assert p2.status_code == 201
    # Overpayment > ₹5,000 must fail
    over_p = client.post(
        reverse("financial:payment-list-create"),
        {
            "payroll_record_id": payroll_id,
            "amount": "5500.00",
            "payment_method": "CASH",
        },
        format="json",
    )
    assert over_p.status_code == 400

    p3 = client.post(
        reverse("financial:payment-list-create"),
        {
            "payroll_record_id": payroll_id,
            "amount": "5000.00",
            "payment_method": "CASH",
            "payment_date": "2026-12-02",
            "idempotency_key": "sal-p3",
        },
        format="json",
    )
    assert p3.status_code == 201

    payroll_obj = PayrollRecord.objects.get(id=payroll_id)
    assert payroll_obj.total_payments == Decimal("20000.00")
    assert payroll_obj.remaining_payable == Decimal("0.00")
    assert payroll_obj.status == "PAID"

    # Attendance edit AFTER payroll finalization MUST NOT silently rewrite finalized snapshot
    att_day1 = emp.attendance_records.get(attendance_date=date(2026, 11, 1))
    corr = client.patch(
        reverse("attendance:detail", kwargs={"attendance_id": att_day1.id}),
        {"status": AttendanceStatusChoices.ABSENT, "reason": "Late audit check"},
        format="json",
    )
    assert corr.status_code == 200
    payroll_obj.refresh_from_db()
    assert payroll_obj.earned_wages == Decimal("18000.00")
    assert payroll_obj.net_salary == Decimal("21000.00")

    # Immutability check: models cannot be deleted directly
    with pytest.raises(DjangoValidationError):
        payroll_obj.delete()
    with pytest.raises(DjangoValidationError):
        SalaryPayment.objects.get(id=p1.json()["id"]).delete()
    with pytest.raises(DjangoValidationError):
        EmployeeFinancialTransaction.objects.get(id=b1.json()["id"]).delete()


@pytest.mark.django_db
def test_weekly_hourly_monthly_wage_structures_and_draft_attendance_update(fin_setup):
    client = _auth_client(fin_setup["admin_a_email"], "StrongPassword123!")
    branch = fin_setup["branch_a"]

    # 1. WEEKLY employee: ₹7,000 / week (7 days => ₹1,000/day), 1 absent day => ₹6,000 earned
    emp_w = fin_setup["emp_weekly"]
    create_compensation_profile(
        company=fin_setup["company_a"],
        actor=fin_setup["admin_a"],
        actor_role=RoleChoices.COMPANY_OWNER,
        data={
            "employee_id": emp_w.id,
            "compensation_type": CompensationTypeChoices.WEEKLY,
            "rate": Decimal("7000.00"),
            "effective_start_date": date(2026, 11, 1),
            "overtime_policy": "DISABLED",
        },
    )
    mark_manual_attendance(
        company=fin_setup["company_a"],
        actor=fin_setup["admin_a"],
        actor_role=RoleChoices.COMPANY_OWNER,
        data={
            "employee_id": emp_w.id,
            "branch_id": branch.id,
            "attendance_date": date(2026, 11, 2),
            "status": AttendanceStatusChoices.ABSENT,
        },
    )
    w_prev = client.post(
        reverse("financial:payroll-preview"),
        {
            "employee_id": str(emp_w.id),
            "period_start": "2026-11-01",
            "period_end": "2026-11-07",
        },
        format="json",
    )
    assert w_prev.status_code == 200
    assert w_prev.json()["payroll"]["earned_wages"] == "6000.00"

    # 2. HOURLY: ₹150/hr, 10h gross - 1h break = 9h worked (8h reg ₹1,200 + 1h OT ₹225 = ₹1,425)
    emp_h = fin_setup["emp_hourly"]
    create_compensation_profile(
        company=fin_setup["company_a"],
        actor=fin_setup["admin_a"],
        actor_role=RoleChoices.COMPANY_OWNER,
        data={
            "employee_id": emp_h.id,
            "compensation_type": CompensationTypeChoices.HOURLY,
            "rate": Decimal("150.00"),
            "effective_start_date": date(2026, 11, 1),
            "overtime_policy": "MULTIPLIER",
            "overtime_multiplier": Decimal("1.50"),
            "deduct_breaks": True,
        },
    )
    mark_manual_attendance(
        company=fin_setup["company_a"],
        actor=fin_setup["admin_a"],
        actor_role=RoleChoices.COMPANY_OWNER,
        data={
            "employee_id": emp_h.id,
            "branch_id": branch.id,
            "attendance_date": date(2026, 11, 2),
            "status": AttendanceStatusChoices.PRESENT,
            "check_in_time": time(9, 0),
            "check_out_time": time(19, 0),
            "break_minutes": 60,
        },
    )
    h_prev = client.post(
        reverse("financial:payroll-preview"),
        {"employee_id": str(emp_h.id), "month": "2026-11"},
        format="json",
    )
    assert h_prev.status_code == 200
    assert h_prev.json()["payroll"]["earned_wages"] == "1425.00"

    # 3. MONTHLY: ₹26,000 / 26 working days => DRAFT preview updates on attendance mark
    emp_m = fin_setup["emp_monthly"]
    create_compensation_profile(
        company=fin_setup["company_a"],
        actor=fin_setup["admin_a"],
        actor_role=RoleChoices.COMPANY_OWNER,
        data={
            "employee_id": emp_m.id,
            "compensation_type": CompensationTypeChoices.MONTHLY,
            "rate": Decimal("26000.00"),
            "effective_start_date": date(2026, 11, 1),
            "working_day_policy": WorkingDayPolicyChoices.FIXED_WORKING_DAYS,
            "monthly_working_days": 26,
            "overtime_policy": "DISABLED",
        },
    )
    m_prev = client.post(
        reverse("financial:payroll-preview"),
        {"employee_id": str(emp_m.id), "month": "2026-11"},
        format="json",
    )
    assert m_prev.status_code == 200
    assert m_prev.json()["payroll"]["earned_wages"] == "26000.00"

    # Mark Nov 4 ABSENT afterwards -> DRAFT PayrollRecord automatically updates to ₹25,000.00
    mark_abs = client.post(
        reverse("attendance:manual-create"),
        {
            "employee_id": str(emp_m.id),
            "branch_id": str(branch.id),
            "attendance_date": "2026-11-04",
            "status": AttendanceStatusChoices.ABSENT,
        },
        format="json",
    )
    assert mark_abs.status_code == 201
    m_obj = PayrollRecord.objects.get(id=m_prev.json()["payroll"]["id"])
    assert m_obj.earned_wages == Decimal("25000.00")


@pytest.mark.django_db
def test_financial_permissions_employee_self_service_and_company_isolation(fin_setup):
    admin_a = _auth_client(fin_setup["admin_a_email"], "StrongPassword123!")
    emp1_client = _auth_client(fin_setup["emp1_email"], "StrongPassword123!")
    admin_b = _auth_client(fin_setup["admin_b_email"], "StrongPassword123!")

    emp1 = fin_setup["emp_daily"]
    emp2 = fin_setup["emp_weekly"]
    emp_b = fin_setup["emp_b"]

    # Admin creates advance for emp1 and emp2
    tx1 = admin_a.post(
        reverse("financial:transaction-list-create"),
        {
            "employee_id": str(emp1.id),
            "transaction_type": "ADVANCE",
            "amount": "2000.00",
            "reason": "Own advance",
        },
        format="json",
    )
    tx2 = admin_a.post(
        reverse("financial:transaction-list-create"),
        {
            "employee_id": str(emp2.id),
            "transaction_type": "BONUS",
            "amount": "1200.00",
            "reason": "Peer bonus",
        },
        format="json",
    )
    assert tx1.status_code == 201 and tx2.status_code == 201

    # Employee CANNOT create transactions, preview/finalize payroll, record payments, or reverse
    assert (
        emp1_client.post(
            reverse("financial:transaction-list-create"),
            {
                "employee_id": str(emp1.id),
                "transaction_type": "ADVANCE",
                "amount": "500.00",
                "reason": "Self grant",
            },
            format="json",
        ).status_code
        == 403
    )
    assert (
        emp1_client.post(
            reverse("financial:payroll-preview"),
            {"employee_id": str(emp1.id), "month": "2026-11"},
            format="json",
        ).status_code
        == 403
    )
    assert (
        emp1_client.post(
            reverse("financial:transaction-reverse", kwargs={"transaction_id": tx1.json()["id"]}),
            {"reason": "Unauthorized"},
            format="json",
        ).status_code
        == 403
    )

    # Employee CAN view ONLY own financial summary, advances, and scoped list
    own_sum = emp1_client.get(
        reverse("financial:employee-summary", kwargs={"employee_id": emp1.id})
    )
    assert own_sum.status_code == 200
    assert own_sum.json()["money_summary"]["remaining_advance"] == "2000.00"

    own_list = emp1_client.get(reverse("financial:transaction-list-create")).json()
    assert own_list["count"] == 1
    assert own_list["results"][0]["id"] == tx1.json()["id"]

    # Employee CANNOT access another employee's summary or transaction
    assert (
        emp1_client.get(
            reverse("financial:employee-summary", kwargs={"employee_id": emp2.id})
        ).status_code
        == 403
    )
    assert (
        emp1_client.get(
            reverse("financial:transaction-detail", kwargs={"transaction_id": tx2.json()["id"]})
        ).status_code
        == 403
    )

    # Company B cannot access Company A records
    assert (
        admin_b.get(
            reverse("financial:employee-summary", kwargs={"employee_id": emp1.id})
        ).status_code
        == 404
    )
    assert (
        admin_b.post(
            reverse("financial:transaction-list-create"),
            {
                "employee_id": str(emp1.id),
                "transaction_type": "ADVANCE",
                "amount": "100.00",
                "reason": "Cross company",
            },
            format="json",
        ).status_code
        == 404
    )
    assert (
        admin_a.get(
            reverse("financial:employee-summary", kwargs={"employee_id": emp_b.id})
        ).status_code
        == 404
    )
