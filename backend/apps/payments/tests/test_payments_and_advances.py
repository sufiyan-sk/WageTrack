import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from decimal import Decimal

import pytest
from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import close_old_connections
from django.urls import reverse
from rest_framework.test import APIClient

from apps.accounts.models import AccountStatusChoices, CompanyMembership, RoleChoices
from apps.companies.models import AttendancePolicy, Branch, Company, CompanySettings
from apps.employees.models import EmployeeProfile
from apps.payments.models import AdvanceRequest, PaymentAllocation, PaymentTransaction
from apps.wages.models import (
    LedgerDirectionChoices,
    WageLedgerEntry,
    WageLedgerStatusChoices,
    WageTypeChoices,
)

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


def _create_company_fixture():
    comp_a = Company.objects.create(
        name="PayFlow Logistics",
        slug=f"payflow-{uuid.uuid4().hex[:6]}",
        timezone="Asia/Kolkata",
        currency_code="INR",
    )
    CompanySettings.objects.create(company=comp_a)
    AttendancePolicy.objects.create(company=comp_a)
    branch_a = Branch.objects.create(company=comp_a, name="Main Hub", code="MH-1", is_primary=True)

    admin_email = f"admin.{uuid.uuid4().hex[:6]}@example.com"
    admin_a = User.objects.create_user(
        email=admin_email,
        password="StrongPassword123!",
        first_name="PayAdmin",
        role=RoleChoices.COMPANY_OWNER,
        account_status=AccountStatusChoices.ACTIVE,
        is_email_verified=True,
    )
    CompanyMembership.objects.create(company=comp_a, user=admin_a, role=RoleChoices.COMPANY_OWNER)

    emp_email = f"emp.{uuid.uuid4().hex[:6]}@example.com"
    emp_user = User.objects.create_user(
        email=emp_email,
        password="StrongPassword123!",
        first_name="Worker",
        role=RoleChoices.EMPLOYEE,
        account_status=AccountStatusChoices.ACTIVE,
        is_email_verified=True,
    )
    CompanyMembership.objects.create(company=comp_a, user=emp_user, role=RoleChoices.EMPLOYEE)

    emp1 = EmployeeProfile.objects.create(
        company=comp_a,
        employee_code="EMP-101",
        full_name="Aarav Worker",
        phone="+919810000101",
        joining_date=date(2026, 1, 1),
        primary_branch=branch_a,
        created_by=admin_a,
    )
    emp2 = EmployeeProfile.objects.create(
        company=comp_a,
        employee_code="EMP-102",
        full_name="Vikram Second",
        phone="+919810000102",
        joining_date=date(2026, 1, 1),
        primary_branch=branch_a,
        created_by=admin_a,
    )

    comp_b = Company.objects.create(
        name="Other Tenant",
        slug=f"other-{uuid.uuid4().hex[:6]}",
        timezone="Asia/Kolkata",
        currency_code="INR",
    )
    CompanySettings.objects.create(company=comp_b)
    AttendancePolicy.objects.create(company=comp_b)
    branch_b = Branch.objects.create(
        company=comp_b, name="Other Branch", code="OB", is_primary=True
    )
    admin_b = User.objects.create_user(
        email=f"adminb.{uuid.uuid4().hex[:6]}@example.com",
        password="StrongPassword123!",
        first_name="AdminB",
        role=RoleChoices.COMPANY_OWNER,
        account_status=AccountStatusChoices.ACTIVE,
        is_email_verified=True,
    )
    CompanyMembership.objects.create(company=comp_b, user=admin_b, role=RoleChoices.COMPANY_OWNER)
    emp_b = EmployeeProfile.objects.create(
        company=comp_b,
        employee_code="B-901",
        full_name="Cross Tenant",
        phone="+919890000901",
        joining_date=date(2026, 1, 1),
        primary_branch=branch_b,
        created_by=admin_b,
    )

    return {
        "company_a": comp_a,
        "branch_a": branch_a,
        "admin_a": admin_a,
        "admin_email": admin_email,
        "emp_email": emp_email,
        "emp1": emp1,
        "emp2": emp2,
        "emp_b": emp_b,
        "company_b": comp_b,
        "branch_b": branch_b,
        "admin_b": admin_b,
    }


def _seed_daily_wage(
    *,
    company: Company,
    employee: EmployeeProfile,
    branch: Branch,
    actor,
    earning_date: date,
    amount: Decimal = Decimal("700.00"),
) -> WageLedgerEntry:
    return WageLedgerEntry.objects.create(
        company=company,
        employee=employee,
        branch=branch,
        earning_date=earning_date,
        wage_type=WageTypeChoices.DAILY_WAGE,
        direction=LedgerDirectionChoices.CREDIT,
        quantity=Decimal("1.00"),
        rate=amount,
        gross_amount=amount,
        adjustments=Decimal("0.00"),
        final_amount=amount,
        paid_amount=Decimal("0.00"),
        status=WageLedgerStatusChoices.GENERATED,
        description=f"Daily wage on {earning_date}",
        created_by=actor,
    )


@pytest.fixture
def pay_setup(db):
    return _create_company_fixture()


@pytest.mark.django_db
def test_partial_payment_700_then_400_then_300_and_zero_outstanding(pay_setup):
    client = _auth_client(pay_setup["admin_email"], "StrongPassword123!")
    emp = pay_setup["emp1"]
    entry = _seed_daily_wage(
        company=pay_setup["company_a"],
        employee=emp,
        branch=pay_setup["branch_a"],
        actor=pay_setup["admin_a"],
        earning_date=date(2026, 12, 1),
        amount=Decimal("700.00"),
    )

    # Admin pays ₹400 against ₹700 earned
    pay1 = client.post(
        reverse("payments:list-create"),
        {
            "employee_id": str(emp.id),
            "payment_type": "WAGE_PAYMENT",
            "payment_method": "UPI",
            "amount": "400.00",
            "payment_date": "2026-12-02",
            "reference_number": "UPI-400-1",
            "idempotency_key": "pay-700-step1",
        },
        format="json",
    )
    assert pay1.status_code == 201
    assert pay1.json()["amount"] == "400.00"
    assert len(pay1.json()["allocations"]) == 1
    assert pay1.json()["allocations"][0]["allocated_amount"] == "400.00"

    out1 = client.get(
        reverse("employees:outstanding-detail", kwargs={"employee_id": emp.id})
    ).json()
    assert out1["summary"]["earned_total"] == "700.00"
    assert out1["summary"]["paid_total"] == "400.00"
    assert out1["summary"]["outstanding_balance"] == "300.00"

    entry.refresh_from_db()
    assert entry.final_amount == Decimal("700.00")
    assert entry.paid_amount == Decimal("400.00")
    assert entry.status == WageLedgerStatusChoices.PARTIALLY_PAID

    # Admin subsequently pays ₹300 -> ₹0 outstanding
    pay2 = client.post(
        reverse("payments:list-create"),
        {
            "employee_id": str(emp.id),
            "payment_type": "WAGE_PAYMENT",
            "payment_method": "CASH",
            "amount": "300.00",
            "payment_date": "2026-12-03",
            "idempotency_key": "pay-700-step2",
        },
        format="json",
    )
    assert pay2.status_code == 201

    out2 = client.get(
        reverse("employees:outstanding-detail", kwargs={"employee_id": emp.id})
    ).json()
    assert out2["summary"]["earned_total"] == "700.00"
    assert out2["summary"]["paid_total"] == "700.00"
    assert out2["summary"]["outstanding_balance"] == "0.00"
    assert out2["unpaid_entries"] == []

    entry.refresh_from_db()
    assert entry.final_amount == Decimal("700.00")
    assert entry.paid_amount == Decimal("700.00")
    assert entry.status == WageLedgerStatusChoices.PAID

    # Overpayment check: ₹1 more must fail
    over = client.post(
        reverse("payments:list-create"),
        {
            "employee_id": str(emp.id),
            "payment_type": "WAGE_PAYMENT",
            "payment_method": "CASH",
            "amount": "1.00",
        },
        format="json",
    )
    assert over.status_code == 400


@pytest.mark.django_db
def test_multiple_entries_fifo_partial_manual_allocation_and_cross_employee_guard(pay_setup):
    client = _auth_client(pay_setup["admin_email"], "StrongPassword123!")
    emp1 = pay_setup["emp1"]
    emp2 = pay_setup["emp2"]
    comp = pay_setup["company_a"]
    branch = pay_setup["branch_a"]
    admin = pay_setup["admin_a"]

    e1 = _seed_daily_wage(
        company=comp, employee=emp1, branch=branch, actor=admin, earning_date=date(2026, 12, 1)
    )
    e2 = _seed_daily_wage(
        company=comp, employee=emp1, branch=branch, actor=admin, earning_date=date(2026, 12, 2)
    )
    e3 = _seed_daily_wage(
        company=comp, employee=emp1, branch=branch, actor=admin, earning_date=date(2026, 12, 3)
    )
    other_emp_entry = _seed_daily_wage(
        company=comp, employee=emp2, branch=branch, actor=admin, earning_date=date(2026, 12, 1)
    )

    # Reject allocating to another employee's wage entry
    bad_alloc = client.post(
        reverse("payments:list-create"),
        {
            "employee_id": str(emp1.id),
            "payment_type": "WAGE_PAYMENT",
            "payment_method": "UPI",
            "amount": "500.00",
            "wage_ledger_entry_ids": [str(other_emp_entry.id)],
        },
        format="json",
    )
    assert bad_alloc.status_code == 400

    # Payment 1: ₹1,000 FIFO -> settles e1 (700) + 300 of e2
    p1 = client.post(
        reverse("payments:list-create"),
        {
            "employee_id": str(emp1.id),
            "payment_type": "WAGE_PAYMENT",
            "payment_method": "BANK_TRANSFER",
            "amount": "1000.00",
            "idempotency_key": "fifo-1",
        },
        format="json",
    )
    assert p1.status_code == 201
    allocs1 = {a["wage_ledger_entry_id"]: a["allocated_amount"] for a in p1.json()["allocations"]}
    assert allocs1 == {str(e1.id): "700.00", str(e2.id): "300.00"}

    # Payment 2: ₹600 FIFO -> finishes remaining 400 of e2 + 200 of e3
    p2 = client.post(
        reverse("payments:list-create"),
        {
            "employee_id": str(emp1.id),
            "payment_type": "SALARY_PAYMENT",
            "payment_method": "UPI",
            "amount": "600.00",
            "idempotency_key": "fifo-2",
        },
        format="json",
    )
    assert p2.status_code == 201
    allocs2 = {a["wage_ledger_entry_id"]: a["allocated_amount"] for a in p2.json()["allocations"]}
    assert allocs2 == {str(e2.id): "400.00", str(e3.id): "200.00"}

    # Reject manual allocation exceeding remaining 500 on e3
    over_entry = client.post(
        reverse("payments:list-create"),
        {
            "employee_id": str(emp1.id),
            "payment_type": "WAGE_PAYMENT",
            "payment_method": "CASH",
            "amount": "500.00",
            "allocations": [{"wage_ledger_entry_id": str(e3.id), "amount": "600.00"}],
        },
        format="json",
    )
    assert over_entry.status_code == 400

    # Final ledger balance: 2100 earned, 1600 paid, 500 outstanding
    out = client.get(
        reverse("employees:outstanding-detail", kwargs={"employee_id": emp1.id})
    ).json()
    assert out["summary"]["earned_total"] == "2100.00"
    assert out["summary"]["paid_total"] == "1600.00"
    assert out["summary"]["outstanding_balance"] == "500.00"


@pytest.mark.django_db
def test_advance_before_wages_recovery_and_reversal(pay_setup):
    client = _auth_client(pay_setup["admin_email"], "StrongPassword123!")
    emp = pay_setup["emp1"]

    # 1. Create advance ₹2,000 before any wages exist
    req_resp = client.post(
        reverse("advances:list-create"),
        {
            "employee_id": str(emp.id),
            "requested_amount": "2000.00",
            "request_date": "2026-12-01",
            "reason": "Family medical need",
        },
        format="json",
    )
    assert req_resp.status_code == 201
    adv_id = req_resp.json()["id"]
    assert req_resp.json()["status"] == "PENDING"

    # Cannot disburse before approval
    pre_disb = client.post(
        reverse("payments:list-create"),
        {
            "employee_id": str(emp.id),
            "payment_type": "ADVANCE_PAYMENT",
            "payment_method": "UPI",
            "amount": "2000.00",
            "advance_id": adv_id,
        },
        format="json",
    )
    assert pre_disb.status_code == 400

    # 2. Approve advance
    app_resp = client.post(
        reverse("advances:approve", kwargs={"advance_id": adv_id}),
        {"action": "APPROVE", "approved_amount": "2000.00", "approval_notes": "Approved"},
        format="json",
    )
    assert app_resp.status_code == 200
    assert app_resp.json()["status"] == "APPROVED"

    # 3. Disburse advance payment
    disb_resp = client.post(
        reverse("payments:list-create"),
        {
            "employee_id": str(emp.id),
            "payment_type": "ADVANCE_PAYMENT",
            "payment_method": "BANK_TRANSFER",
            "amount": "2000.00",
            "advance_id": adv_id,
            "payment_date": "2026-12-01",
            "idempotency_key": "adv-disb-1",
        },
        format="json",
    )
    assert disb_resp.status_code == 201

    # Advance is NOT an earned wage!
    out0 = client.get(
        reverse("employees:outstanding-detail", kwargs={"employee_id": emp.id})
    ).json()
    assert out0["summary"]["earned_total"] == "0.00"
    assert out0["summary"]["paid_total"] == "0.00"
    assert out0["summary"]["outstanding_balance"] == "0.00"
    assert out0["summary"]["outstanding_advance"] == "2000.00"

    # 4. Employee later earns ₹3,000 in wages
    _seed_daily_wage(
        company=pay_setup["company_a"],
        employee=emp,
        branch=pay_setup["branch_a"],
        actor=pay_setup["admin_a"],
        earning_date=date(2026, 12, 5),
        amount=Decimal("3000.00"),
    )

    # 5. Recover ₹2,000 advance through approved payroll deduction
    rec_resp = client.post(
        reverse("advances:recover", kwargs={"advance_id": adv_id}),
        {
            "amount": "2000.00",
            "recovery_date": "2026-12-10",
            "notes": "Recovered from Dec cycle wages",
        },
        format="json",
    )
    assert rec_resp.status_code == 200
    assert rec_resp.json()["status"] == "RECOVERED"
    assert rec_resp.json()["outstanding_advance"] == "0.00"

    # Verify final ledger balance: 3000 gross - 2000 recovery deduction = 1000 payable
    out1 = client.get(
        reverse("employees:outstanding-detail", kwargs={"employee_id": emp.id})
    ).json()
    assert out1["summary"]["gross_credits"] == "3000.00"
    assert out1["summary"]["total_deductions"] == "2000.00"
    assert out1["summary"]["earned_total"] == "1000.00"
    assert out1["summary"]["outstanding_balance"] == "1000.00"
    assert out1["summary"]["outstanding_advance"] == "0.00"

    # 6. Incorrect advance transaction reversal
    wrong_adv = client.post(
        reverse("payments:list-create"),
        {
            "employee_id": str(emp.id),
            "payment_type": "ADVANCE_PAYMENT",
            "payment_method": "CASH",
            "amount": "500.00",
            "notes": "Entered against wrong worker",
            "idempotency_key": "adv-wrong-500",
        },
        format="json",
    )
    assert wrong_adv.status_code == 201
    wrong_adv_tx_id = wrong_adv.json()["id"]
    wrong_adv_req_id = wrong_adv.json()["advance_id"]

    rev = client.post(
        reverse("payments:reverse", kwargs={"payment_id": wrong_adv_tx_id}),
        {"reason": "Wrong employee selected"},
        format="json",
    )
    assert rev.status_code == 200
    assert rev.json()["original_payment"]["status"] == "REVERSED"
    assert rev.json()["reversal_transaction"]["payment_type"] == "PAYMENT_REVERSAL"

    adv_obj = AdvanceRequest.objects.get(id=wrong_adv_req_id)
    assert adv_obj.status == "REVERSED"
    assert adv_obj.disbursed_amount == Decimal("0.00")

    final_out = client.get(
        reverse("employees:outstanding-detail", kwargs={"employee_id": emp.id})
    ).json()
    assert final_out["summary"]["outstanding_advance"] == "0.00"
    assert final_out["summary"]["outstanding_balance"] == "1000.00"


@pytest.mark.django_db
def test_duplicate_payment_idempotency_and_reversal_restores_allocations(pay_setup):
    client = _auth_client(pay_setup["admin_email"], "StrongPassword123!")
    emp = pay_setup["emp1"]
    entry = _seed_daily_wage(
        company=pay_setup["company_a"],
        employee=emp,
        branch=pay_setup["branch_a"],
        actor=pay_setup["admin_a"],
        earning_date=date(2026, 12, 1),
        amount=Decimal("700.00"),
    )

    payload = {
        "employee_id": str(emp.id),
        "payment_type": "WAGE_PAYMENT",
        "payment_method": "UPI",
        "amount": "400.00",
        "idempotency_key": "idem-unique-key-1",
    }
    first = client.post(reverse("payments:list-create"), payload, format="json")
    assert first.status_code == 201
    assert first.json()["idempotent_replay"] is False

    # Exact replay with same Idempotency-Key returns 200 without duplicating payment
    replay = client.post(reverse("payments:list-create"), payload, format="json")
    assert replay.status_code == 200
    assert replay.json()["idempotent_replay"] is True
    assert replay.json()["id"] == first.json()["id"]
    assert PaymentTransaction.objects.filter(employee=emp).count() == 1

    # Conflicting payload with same key fails with 409
    conflict = client.post(
        reverse("payments:list-create"),
        {**payload, "amount": "500.00"},
        format="json",
    )
    assert conflict.status_code == 409

    # Receipt detail check
    receipt = client.get(
        reverse("payments:detail", kwargs={"payment_id": first.json()["id"]})
    )
    assert receipt.status_code == 200
    assert receipt.json()["receipt_number"].startswith("PAY-")

    # Cannot delete completed payment
    tx_obj = PaymentTransaction.objects.get(id=first.json()["id"])
    with pytest.raises(DjangoValidationError):
        tx_obj.delete()

    # Reverse payment -> restores allocation balance back to ₹700
    rev = client.post(
        reverse("payments:reverse", kwargs={"payment_id": first.json()["id"]}),
        {"reason": "Incorrect UPI transfer"},
        format="json",
    )
    assert rev.status_code == 200
    assert rev.json()["original_payment"]["status"] == "REVERSED"
    assert rev.json()["reversal_transaction"]["reversed_transaction_id"] == first.json()["id"]

    # Double reversal blocked
    double_rev = client.post(
        reverse("payments:reverse", kwargs={"payment_id": first.json()["id"]}),
        {"reason": "Second attempt"},
        format="json",
    )
    assert double_rev.status_code == 409

    entry.refresh_from_db()
    assert entry.paid_amount == Decimal("0.00")
    assert entry.status == WageLedgerStatusChoices.GENERATED
    assert (
        PaymentAllocation.objects.filter(payment_transaction=tx_obj, is_reversed=True).count()
        == 1
    )

    out = client.get(reverse("employees:outstanding-detail", kwargs={"employee_id": emp.id})).json()
    assert out["summary"]["earned_total"] == "700.00"
    assert out["summary"]["paid_total"] == "0.00"
    assert out["summary"]["outstanding_balance"] == "700.00"


@pytest.mark.django_db(transaction=True)
def test_simultaneous_admin_payment_requests_serialize_and_prevent_overpayment():
    data = _create_company_fixture()
    emp = data["emp1"]
    _seed_daily_wage(
        company=data["company_a"],
        employee=emp,
        branch=data["branch_a"],
        actor=data["admin_a"],
        earning_date=date(2026, 12, 1),
        amount=Decimal("700.00"),
    )

    def attempt_pay(idx: int) -> int:
        close_old_connections()
        try:
            c = _auth_client(data["admin_email"], "StrongPassword123!")
            resp = c.post(
                reverse("payments:list-create"),
                {
                    "employee_id": str(emp.id),
                    "payment_type": "WAGE_PAYMENT",
                    "payment_method": "CASH",
                    "amount": "500.00",
                    "idempotency_key": f"concurrent-{idx}",
                },
                format="json",
            )
            return resp.status_code
        finally:
            close_old_connections()

    with ThreadPoolExecutor(max_workers=2) as pool:
        statuses = list(pool.map(attempt_pay, [1, 2]))

    # Row-level locking on EmployeeProfile serializes concurrent payments (one 201, one 400)
    assert sorted(statuses) == [201, 400]

    verify_client = _auth_client(data["admin_email"], "StrongPassword123!")
    out = verify_client.get(
        reverse("employees:outstanding-detail", kwargs={"employee_id": emp.id})
    ).json()
    assert out["summary"]["earned_total"] == "700.00"
    assert out["summary"]["paid_total"] == "500.00"
    assert out["summary"]["outstanding_balance"] == "200.00"


@pytest.mark.django_db
def test_payment_permissions_and_cross_company_isolation(pay_setup):
    emp_client = _auth_client(pay_setup["emp_email"], "StrongPassword123!")
    assert emp_client.get(reverse("payments:list-create")).status_code == 403
    assert emp_client.get(reverse("advances:list-create")).status_code == 403

    admin_a = _auth_client(pay_setup["admin_email"], "StrongPassword123!")
    emp_b = pay_setup["emp_b"]

    assert (
        admin_a.get(
            reverse("employees:outstanding-detail", kwargs={"employee_id": emp_b.id})
        ).status_code
        == 404
    )
    assert (
        admin_a.get(
            reverse("employees:payment-history", kwargs={"employee_id": emp_b.id})
        ).status_code
        == 404
    )
    assert (
        admin_a.post(
            reverse("advances:list-create"),
            {"employee_id": str(emp_b.id), "requested_amount": "500.00"},
            format="json",
        ).status_code
        == 404
    )
