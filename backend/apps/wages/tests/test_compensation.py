import uuid
from datetime import date

import pytest
from django.contrib.auth import get_user_model
from django.urls import reverse
from rest_framework.test import APIClient

from apps.accounts.models import AccountStatusChoices, CompanyMembership, RoleChoices
from apps.companies.models import AttendancePolicy, Branch, Company, CompanySettings
from apps.employees.models import EmployeeProfile

User = get_user_model()


@pytest.mark.django_db
def test_compensation_crud_weekly_type_and_in_place_edit_lock_on_finalized_payroll():
    comp = Company.objects.create(
        name="Comp Test Co",
        slug=f"comp-co-{uuid.uuid4().hex[:6]}",
        timezone="Asia/Kolkata",
        currency_code="INR",
    )
    CompanySettings.objects.create(company=comp)
    AttendancePolicy.objects.create(company=comp)
    branch = Branch.objects.create(company=comp, name="Main", code="MN", is_primary=True)
    admin = User.objects.create_user(
        email="comp.admin@example.com",
        password="StrongPassword123!",
        first_name="Admin",
        role=RoleChoices.COMPANY_OWNER,
        account_status=AccountStatusChoices.ACTIVE,
        is_email_verified=True,
    )
    CompanyMembership.objects.create(company=comp, user=admin, role=RoleChoices.COMPANY_OWNER)
    emp = EmployeeProfile.objects.create(
        company=comp,
        employee_code="EMP-101",
        full_name="Weekly Worker",
        phone="+919820012345",
        joining_date=date(2026, 11, 1),
        primary_branch=branch,
        created_by=admin,
    )

    client = APIClient()
    login = client.post(
        reverse("accounts:login"),
        {"email": "comp.admin@example.com", "password": "StrongPassword123!"},
        format="json",
    )
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {login.json()['access']}")

    created = client.post(
        reverse("compensation:list-create"),
        {
            "employee_id": str(emp.id),
            "compensation_type": "WEEKLY",
            "rate": "4200.00",
            "effective_start_date": "2026-11-01",
        },
        format="json",
    )
    assert created.status_code == 201
    prof_id = created.json()["id"]
    assert created.json()["can_edit_in_place"] is True

    patched = client.patch(
        reverse("compensation:detail", kwargs={"profile_id": prof_id}),
        {"rate": "4500.00"},
        format="json",
    )
    assert patched.status_code == 200
    assert patched.json()["rate"] == "4500.00"

    prev = client.post(
        reverse("financial:payroll-preview"),
        {"employee_id": str(emp.id), "period_start": "2026-11-01", "period_end": "2026-11-07"},
        format="json",
    )
    assert prev.status_code == 200
    assert (
        client.post(
            reverse(
                "financial:payroll-finalize",
                kwargs={"payroll_id": prev.json()["payroll"]["id"]},
            ),
            {},
            format="json",
        ).status_code
        == 200
    )

    # Once finalized payroll exists covering its dates, in-place edit is locked (409)
    locked = client.patch(
        reverse("compensation:detail", kwargs={"profile_id": prof_id}),
        {"rate": "5000.00"},
        format="json",
    )
    assert locked.status_code == 409
