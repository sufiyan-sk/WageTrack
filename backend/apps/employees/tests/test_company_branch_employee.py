import io
from datetime import date
from pathlib import Path

import pytest
from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from django.urls import reverse
from PIL import Image
from rest_framework.test import APIClient

from apps.accounts.models import AccountStatusChoices, CompanyMembership, RoleChoices
from apps.companies.models import (
    AttendancePolicy,
    Branch,
    Company,
    CompanySettings,
)
from apps.employees.models import EmploymentStatusChoices

User = get_user_model()


def _make_png(name: str = "avatar.png") -> SimpleUploadedFile:
    buf = io.BytesIO()
    Image.new("RGB", (10, 10), color=(105, 82, 216)).save(buf, format="PNG")
    return SimpleUploadedFile(name, buf.getvalue(), content_type="image/png")


def _login_client(email: str, password: str, company_id: str | None = None) -> APIClient:
    client = APIClient()
    resp = client.post(
        reverse("accounts:login"),
        {"email": email, "password": password},
        format="json",
    )
    assert resp.status_code == 200
    token = resp.json()["access"]
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")
    if company_id:
        client.credentials(
            HTTP_AUTHORIZATION=f"Bearer {token}",
            HTTP_X_COMPANY_ID=company_id,
        )
    return client


@pytest.fixture
def two_company_setup(db):
    comp_a = Company.objects.create(name="Alpha Works", slug="alpha-works")
    CompanySettings.objects.create(company=comp_a)
    AttendancePolicy.objects.create(company=comp_a)
    branch_a1 = Branch.objects.create(
        company=comp_a,
        name="Alpha Main",
        code="BR-01",
        city="Pune",
        is_primary=True,
    )
    branch_a2 = Branch.objects.create(
        company=comp_a,
        name="Alpha North",
        code="BR-02",
        city="Nashik",
    )

    owner_a = User.objects.create_user(
        email="owner.a@example.com",
        password="StrongPassword123!",
        first_name="Aarav",
        last_name="Mehta",
        role=RoleChoices.COMPANY_OWNER,
        account_status=AccountStatusChoices.ACTIVE,
        is_email_verified=True,
    )
    CompanyMembership.objects.create(
        company=comp_a, user=owner_a, role=RoleChoices.COMPANY_OWNER
    )

    employee_user_a = User.objects.create_user(
        email="worker.a@example.com",
        password="StrongPassword123!",
        first_name="Ramesh",
        last_name="Kumar",
        role=RoleChoices.EMPLOYEE,
        account_status=AccountStatusChoices.ACTIVE,
        is_email_verified=True,
    )
    CompanyMembership.objects.create(
        company=comp_a, user=employee_user_a, role=RoleChoices.EMPLOYEE
    )

    comp_b = Company.objects.create(name="Beta Traders", slug="beta-traders")
    CompanySettings.objects.create(company=comp_b)
    AttendancePolicy.objects.create(company=comp_b)
    branch_b1 = Branch.objects.create(
        company=comp_b,
        name="Beta Hub",
        code="BR-01",
        city="Surat",
        is_primary=True,
    )
    owner_b = User.objects.create_user(
        email="owner.b@example.com",
        password="StrongPassword123!",
        first_name="Vikram",
        last_name="Shah",
        role=RoleChoices.COMPANY_OWNER,
        account_status=AccountStatusChoices.ACTIVE,
        is_email_verified=True,
    )
    CompanyMembership.objects.create(
        company=comp_b, user=owner_b, role=RoleChoices.COMPANY_OWNER
    )

    return {
        "comp_a": comp_a,
        "comp_b": comp_b,
        "branch_a1": branch_a1,
        "branch_a2": branch_a2,
        "branch_b1": branch_b1,
        "owner_a": owner_a,
        "owner_b": owner_b,
        "employee_user_a": employee_user_a,
    }


@pytest.mark.django_db
def test_company_create_view_and_update_timezone_currency_policy(two_company_setup) -> None:
    client = _login_client("owner.a@example.com", "StrongPassword123!")

    # List companies scoped to owner_a
    list_resp = client.get(reverse("companies:list-create"))
    assert list_resp.status_code == 200
    assert list_resp.json()["count"] == 1
    assert list_resp.json()["results"][0]["name"] == "Alpha Works"

    # Update current company timezone, currency, and attendance policy
    patch_resp = client.patch(
        reverse("companies:current"),
        {
            "currency_code": "usd",
            "timezone": "Asia/Dubai",
            "attendance_policy": {
                "work_start_time": "08:30:00",
                "work_end_time": "17:30:00",
                "late_grace_minutes": 10,
                "overtime_enabled": False,
            },
            "settings": {"default_work_hours": "9.00"},
        },
        format="json",
    )
    assert patch_resp.status_code == 200
    data = patch_resp.json()
    assert data["currency_code"] == "USD"
    assert data["timezone"] == "Asia/Dubai"
    assert data["attendance_policy"]["late_grace_minutes"] == 10
    assert data["attendance_policy"]["overtime_enabled"] is False
    assert data["settings"]["default_work_hours"] == "9.00"

    # Invalid timezone rejected
    bad_tz = client.patch(
        reverse("companies:current"),
        {"timezone": "Mars/Olympus"},
        format="json",
    )
    assert bad_tz.status_code == 400

    # Create additional company cleanly
    create_resp = client.post(
        reverse("companies:list-create"),
        {"name": "Alpha Logistics", "city": "Mumbai", "currency_code": "INR"},
        format="json",
    )
    assert create_resp.status_code == 201
    assert create_resp.json()["branches_count"] == 1


@pytest.mark.django_db
def test_branch_create_update_coordinates_and_deactivate(two_company_setup) -> None:
    client = _login_client("owner.a@example.com", "StrongPassword123!")

    # Create branch with coordinates
    create_resp = client.post(
        reverse("branches:list-create"),
        {
            "name": "Site Gamma",
            "address": "Plot 44 Sector 7",
            "city": "Thane",
            "state": "Maharashtra",
            "postal_code": "400601",
            "latitude": "19.218331",
            "longitude": "72.978090",
            "geofence_radius_meters": 150,
        },
        format="json",
    )
    assert create_resp.status_code == 201
    branch_id = create_resp.json()["id"]
    assert create_resp.json()["code"] == "BR-03"
    assert create_resp.json()["is_active"] is True

    # Deactivate branch
    deactivate_resp = client.patch(
        reverse("branches:detail", kwargs={"branch_id": branch_id}),
        {"is_active": False, "geofence_radius_meters": 250},
        format="json",
    )
    assert deactivate_resp.status_code == 200
    assert deactivate_resp.json()["status"] == "INACTIVE"
    assert deactivate_resp.json()["is_active"] is False

    # Filter active branches excludes deactivated
    active_list = client.get(reverse("branches:list-create"), {"is_active": "true"})
    assert active_list.status_code == 200
    assert active_list.json()["count"] == 2


@pytest.mark.django_db
def test_employee_crud_search_filter_status_history_and_photo(
    two_company_setup, tmp_path: Path
) -> None:
    branch_a1 = two_company_setup["branch_a1"]
    branch_a2 = two_company_setup["branch_a2"]
    client = _login_client("owner.a@example.com", "StrongPassword123!")

    with override_settings(MEDIA_ROOT=tmp_path):
        # 1. Create employee with photo & multi-branch
        create_resp = client.post(
            reverse("employees:list-create"),
            {
                "full_name": "Karan Verma",
                "phone": "+919820111222",
                "email": "karan@alpha.in",
                "address": "Lane 4, Pune",
                "joining_date": "2026-11-01",
                "designation": "Electrician",
                "department": "Maintenance",
                "primary_branch_id": str(branch_a1.id),
                "branch_ids": f'["{branch_a2.id}"]',
                "emergency_contact_name": "Sunil Verma",
                "emergency_contact_phone": "+919820111223",
                "emergency_contact_relation": "Brother",
                "profile_photo": _make_png(),
            },
            format="multipart",
        )
    assert create_resp.status_code == 201
    emp = create_resp.json()
    emp_id = emp["id"]
    assert emp["employee_code"] == "EMP-001"
    assert emp["user_id"] is None  # separate from accounts.User
    assert len(emp["assigned_branches"]) == 2
    assert emp["profile_photo_url"] is not None

    # Create second employee at branch_a2 only
    create_resp_2 = client.post(
        reverse("employees:list-create"),
        {
            "employee_code": "EMP-010",
            "full_name": "Neha Joshi",
            "phone": "+919820111333",
            "designation": "Supervisor",
            "department": "Operations",
            "primary_branch_id": str(branch_a2.id),
            "joining_date": str(date(2026, 11, 15)),
        },
        format="json",
    )
    assert create_resp_2.status_code == 201

    # 2. Search & filter
    search_resp = client.get(reverse("employees:list-create"), {"search": "Karan"})
    assert search_resp.status_code == 200
    assert search_resp.json()["count"] == 1

    branch_filter = client.get(
        reverse("employees:list-create"), {"branch_id": str(branch_a1.id)}
    )
    assert branch_filter.status_code == 200
    assert branch_filter.json()["count"] == 1

    # 3. Edit employee & transfer branch
    edit_resp = client.patch(
        reverse("employees:detail", kwargs={"employee_id": emp_id}),
        {
            "designation": "Senior Electrician",
            "primary_branch_id": str(branch_a2.id),
            "branch_ids": [],
            "notes": "Promoted and shifted to Alpha North",
        },
        format="json",
    )
    assert edit_resp.status_code == 200
    assert edit_resp.json()["designation"] == "Senior Electrician"
    assert edit_resp.json()["primary_branch"]["id"] == str(branch_a2.id)
    assert len(edit_resp.json()["assigned_branches"]) == 1

    # 4. Deactivate employee -> reflected in status filter & history
    status_resp = client.patch(
        reverse("employees:status", kwargs={"employee_id": emp_id}),
        {"status": EmploymentStatusChoices.INACTIVE, "reason": "Seasonal break"},
        format="json",
    )
    assert status_resp.status_code == 200
    assert status_resp.json()["employment_status"] == "INACTIVE"

    inactive_list = client.get(
        reverse("employees:list-create"), {"status": "INACTIVE"}
    )
    assert inactive_list.status_code == 200
    assert inactive_list.json()["count"] == 1

    history_resp = client.get(
        reverse("employees:history", kwargs={"employee_id": emp_id})
    )
    assert history_resp.status_code == 200
    events = [item["event_type"] for item in history_resp.json()["results"]]
    assert "JOINED" in events
    assert "BRANCH_CHANGED" in events
    assert "ROLE_CHANGED" in events
    assert "STATUS_CHANGED" in events


@pytest.mark.django_db
def test_cross_company_isolation_and_employee_role_denied(two_company_setup) -> None:
    owner_a_client = _login_client("owner.a@example.com", "StrongPassword123!")
    owner_b_client = _login_client("owner.b@example.com", "StrongPassword123!")
    emp_client = _login_client("worker.a@example.com", "StrongPassword123!")

    branch_b1 = two_company_setup["branch_b1"]
    branch_a1 = two_company_setup["branch_a1"]

    # Owner B creates employee in Company B
    b_emp_resp = owner_b_client.post(
        reverse("employees:list-create"),
        {
            "full_name": "Beta Worker",
            "phone": "+919900000001",
            "primary_branch_id": str(branch_b1.id),
        },
        format="json",
    )
    assert b_emp_resp.status_code == 201
    b_emp_id = b_emp_resp.json()["id"]

    # Owner A cannot see Company B branch or employee
    assert (
        owner_a_client.get(
            reverse("branches:detail", kwargs={"branch_id": branch_b1.id})
        ).status_code
        == 404
    )
    assert (
        owner_a_client.get(
            reverse("employees:detail", kwargs={"employee_id": b_emp_id})
        ).status_code
        == 404
    )
    assert (
        owner_a_client.patch(
            reverse("employees:status", kwargs={"employee_id": b_emp_id}),
            {"status": "INACTIVE"},
            format="json",
        ).status_code
        == 404
    )

    # Owner A cannot assign Company B's branch to a new employee in Company A
    bad_branch_resp = owner_a_client.post(
        reverse("employees:list-create"),
        {
            "full_name": "Cross Tenant Try",
            "phone": "+919900000002",
            "primary_branch_id": str(branch_b1.id),
        },
        format="json",
    )
    assert bad_branch_resp.status_code == 400

    # EMPLOYEE role is strictly blocked from admin company/branch/employee mutations
    assert emp_client.patch(
        reverse("companies:current"), {"name": "Hacked"}, format="json"
    ).status_code == 403
    assert emp_client.post(
        reverse("branches:list-create"), {"name": "Rogue Branch"}, format="json"
    ).status_code == 403
    assert emp_client.get(reverse("employees:list-create")).status_code == 403
    assert emp_client.post(
        reverse("employees:list-create"),
        {
            "full_name": "Self Add",
            "phone": "+919900000003",
            "primary_branch_id": str(branch_a1.id),
        },
        format="json",
    ).status_code == 403
