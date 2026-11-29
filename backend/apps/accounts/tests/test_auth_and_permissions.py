from datetime import timedelta
from types import SimpleNamespace

import pytest
from django.contrib.auth import get_user_model
from django.core import mail
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APIClient, APIRequestFactory
from rest_framework_simplejwt.tokens import AccessToken, RefreshToken

from apps.accounts.models import CompanyMembership, PasswordResetToken, RoleChoices
from apps.accounts.permissions import IsCompanyAdmin, IsCompanyMember, IsEmployeeOwnRecord
from apps.accounts.views import MeView
from apps.audit.models import AuditLog
from apps.companies.models import Company

User = get_user_model()


@pytest.fixture
def companies_and_users(db):
    company_a = Company.objects.create(name="Alpha Builders", slug="alpha-builders")
    company_b = Company.objects.create(name="Beta Logistics", slug="beta-logistics")

    admin_a = User.objects.create_user(
        email="admin.a@alpha.test",
        phone="+919800000001",
        password="StrongPassword123!",
        first_name="Aarav",
        last_name="Mehta",
        role=RoleChoices.ADMIN,
    )
    CompanyMembership.objects.create(
        company=company_a,
        user=admin_a,
        role=RoleChoices.ADMIN,
    )

    emp_a1 = User.objects.create_user(
        email="emp1@alpha.test",
        phone="+919800000002",
        password="StrongPassword123!",
        first_name="Rajesh",
        last_name="Kumar",
        role=RoleChoices.EMPLOYEE,
    )
    CompanyMembership.objects.create(
        company=company_a,
        user=emp_a1,
        role=RoleChoices.EMPLOYEE,
    )

    emp_a2 = User.objects.create_user(
        email="emp2@alpha.test",
        phone="+919800000003",
        password="StrongPassword123!",
        first_name="Priya",
        last_name="Sharma",
        role=RoleChoices.EMPLOYEE,
    )
    CompanyMembership.objects.create(
        company=company_a,
        user=emp_a2,
        role=RoleChoices.EMPLOYEE,
    )

    admin_b = User.objects.create_user(
        email="admin.b@beta.test",
        phone="+919800000004",
        password="StrongPassword123!",
        first_name="Vikram",
        last_name="Patel",
        role=RoleChoices.ADMIN,
    )
    CompanyMembership.objects.create(
        company=company_b,
        user=admin_b,
        role=RoleChoices.ADMIN,
    )

    return SimpleNamespace(
        company_a=company_a,
        company_b=company_b,
        admin_a=admin_a,
        emp_a1=emp_a1,
        emp_a2=emp_a2,
        admin_b=admin_b,
    )


def _auth_client(access_token: str, company_id: str | None = None) -> APIClient:
    client = APIClient()
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {access_token}")
    if company_id:
        client.defaults["HTTP_X_COMPANY_ID"] = company_id
    return client


@pytest.mark.django_db
def test_valid_login_with_email_and_phone_and_audit(companies_and_users) -> None:
    client = APIClient()
    login_url = reverse("accounts:login")

    # Login by email
    resp_email = client.post(
        login_url,
        {"identifier": "Admin.A@alpha.test", "password": "StrongPassword123!"},
        format="json",
    )
    assert resp_email.status_code == 200
    body = resp_email.json()
    assert "access" in body
    assert "refresh" in body
    assert body["user"]["role"] == RoleChoices.ADMIN
    assert body["user"]["first_name"] == "Aarav"
    assert body["user"]["last_name"] == "Mehta"
    assert body["user"]["company"]["id"] == str(companies_and_users.company_a.id)

    # Login by phone
    resp_phone = client.post(
        login_url,
        {"identifier": "+919800000002", "password": "StrongPassword123!"},
        format="json",
    )
    assert resp_phone.status_code == 200
    assert resp_phone.json()["user"]["role"] == RoleChoices.EMPLOYEE

    assert (
        AuditLog.objects.filter(
            action="AUTH_LOGIN_SUCCESS",
            actor=companies_and_users.admin_a,
        ).count()
        == 1
    )


@pytest.mark.django_db
def test_invalid_password_returns_consistent_error_and_audits(companies_and_users) -> None:
    client = APIClient()
    resp = client.post(
        reverse("accounts:login"),
        {"identifier": "admin.a@alpha.test", "password": "WrongPassword!"},
        format="json",
    )
    assert resp.status_code == 401
    data = resp.json()
    assert "error" in data
    assert data["error"]["code"] == "AUTHENTICATION_FAILED"
    assert "request_id" in data["error"]
    assert AuditLog.objects.filter(action="AUTH_LOGIN_FAILED").count() == 1


@pytest.mark.django_db
def test_inactive_user_and_inactive_company_cannot_login(companies_and_users) -> None:
    client = APIClient()
    login_url = reverse("accounts:login")

    companies_and_users.emp_a1.is_active = False
    companies_and_users.emp_a1.save(update_fields=["is_active"])

    resp_inactive_user = client.post(
        login_url,
        {"identifier": "emp1@alpha.test", "password": "StrongPassword123!"},
        format="json",
    )
    assert resp_inactive_user.status_code == 401

    companies_and_users.company_b.is_active = False
    companies_and_users.company_b.save(update_fields=["is_active"])

    resp_inactive_company = client.post(
        login_url,
        {"identifier": "admin.b@beta.test", "password": "StrongPassword123!"},
        format="json",
    )
    assert resp_inactive_company.status_code == 401


@pytest.mark.django_db
def test_expired_access_and_refresh_tokens_rejected(companies_and_users) -> None:
    user = companies_and_users.admin_a

    expired_access = AccessToken.for_user(user)
    expired_access.set_exp(
        from_time=timezone.now() - timedelta(minutes=30),
        lifetime=timedelta(minutes=5),
    )

    client = _auth_client(str(expired_access))
    resp_me = client.get(reverse("accounts:me"))
    assert resp_me.status_code == 401
    assert resp_me.json()["error"]["code"] == "TOKEN_NOT_VALID"

    expired_refresh = RefreshToken.for_user(user)
    expired_refresh.set_exp(
        from_time=timezone.now() - timedelta(days=20),
        lifetime=timedelta(days=1),
    )

    resp_refresh = APIClient().post(
        reverse("accounts:refresh"),
        {"refresh": str(expired_refresh)},
        format="json",
    )
    assert resp_refresh.status_code == 401


@pytest.mark.django_db
def test_logout_revokes_refresh_token_and_blocks_reuse(companies_and_users) -> None:
    client = APIClient()
    login_resp = client.post(
        reverse("accounts:login"),
        {"identifier": "admin.a@alpha.test", "password": "StrongPassword123!"},
        format="json",
    )
    assert login_resp.status_code == 200
    tokens = login_resp.json()

    authed = _auth_client(tokens["access"])
    logout_resp = authed.post(
        reverse("accounts:logout"),
        {"refresh": tokens["refresh"]},
        format="json",
    )
    assert logout_resp.status_code == 200

    # Reusing revoked refresh token must fail
    refresh_resp = client.post(
        reverse("accounts:refresh"),
        {"refresh": tokens["refresh"]},
        format="json",
    )
    assert refresh_resp.status_code == 401

    assert (
        AuditLog.objects.filter(action="AUTH_LOGOUT", actor=companies_and_users.admin_a).count()
        == 1
    )


@pytest.mark.django_db
def test_refresh_rotation_revokes_previous_refresh_token(companies_and_users) -> None:
    client = APIClient()
    login_resp = client.post(
        reverse("accounts:login"),
        {"identifier": "emp1@alpha.test", "password": "StrongPassword123!"},
        format="json",
    )
    old_refresh = login_resp.json()["refresh"]

    refresh_resp = client.post(
        reverse("accounts:refresh"),
        {"refresh": old_refresh},
        format="json",
    )
    assert refresh_resp.status_code == 200
    new_refresh = refresh_resp.json()["refresh"]
    assert new_refresh != old_refresh

    # Old rotated token must be blacklisted
    reuse_resp = client.post(
        reverse("accounts:refresh"),
        {"refresh": old_refresh},
        format="json",
    )
    assert reuse_resp.status_code == 401


@pytest.mark.django_db
def test_change_password_and_forgot_reset_password_flow(companies_and_users) -> None:
    client = APIClient()
    login_resp = client.post(
        reverse("accounts:login"),
        {"identifier": "emp1@alpha.test", "password": "StrongPassword123!"},
        format="json",
    )
    tokens = login_resp.json()
    authed = _auth_client(tokens["access"])

    # Wrong current password rejected
    bad_change = authed.post(
        reverse("accounts:change-password"),
        {"current_password": "WrongPassword!", "new_password": "EvenStrongerPassword99!"},
        format="json",
    )
    assert bad_change.status_code == 400

    # Valid change password succeeds and revokes prior refresh token
    ok_change = authed.post(
        reverse("accounts:change-password"),
        {"current_password": "StrongPassword123!", "new_password": "EvenStrongerPassword99!"},
        format="json",
    )
    assert ok_change.status_code == 200

    old_refresh_reuse = client.post(
        reverse("accounts:refresh"),
        {"refresh": tokens["refresh"]},
        format="json",
    )
    assert old_refresh_reuse.status_code == 401

    # Forgot password sends token via email without exposing user existence
    forgot_unknown = client.post(
        reverse("accounts:forgot-password"),
        {"identifier": "nobody@unknown.test"},
        format="json",
    )
    assert forgot_unknown.status_code == 200
    assert len(mail.outbox) == 0

    forgot_known = client.post(
        reverse("accounts:forgot-password"),
        {"identifier": "emp1@alpha.test"},
        format="json",
    )
    assert forgot_known.status_code == 200
    assert len(mail.outbox) == 1

    # Extract token from email body
    raw_token = mail.outbox[0].body.strip().splitlines()[2].strip()
    assert PasswordResetToken.objects.filter(user=companies_and_users.emp_a1).count() == 1

    reset_resp = client.post(
        reverse("accounts:reset-password"),
        {"token": raw_token, "new_password": "FinalResetPassword2026!"},
        format="json",
    )
    assert reset_resp.status_code == 200

    # Token is single-use: second attempt fails
    reuse_reset = client.post(
        reverse("accounts:reset-password"),
        {"token": raw_token, "new_password": "AnotherPassword2026!"},
        format="json",
    )
    assert reuse_reset.status_code == 400

    # Can login with the reset password
    final_login = client.post(
        reverse("accounts:login"),
        {"identifier": "emp1@alpha.test", "password": "FinalResetPassword2026!"},
        format="json",
    )
    assert final_login.status_code == 200


@pytest.mark.django_db
def test_login_rate_limiting_blocks_excess_attempts(companies_and_users) -> None:
    client = APIClient()
    login_url = reverse("accounts:login")

    for _ in range(10):
        resp = client.post(
            login_url,
            {"identifier": "admin.a@alpha.test", "password": "WrongPassword!"},
            format="json",
        )
        assert resp.status_code == 401

    throttled = client.post(
        login_url,
        {"identifier": "admin.a@alpha.test", "password": "WrongPassword!"},
        format="json",
    )
    assert throttled.status_code == 429
    assert throttled.json()["error"]["code"] == "THROTTLED"


@pytest.mark.django_db
def test_admin_and_employee_permissions_and_me_endpoint(companies_and_users) -> None:
    client = APIClient()
    login_url = reverse("accounts:login")

    admin_tokens = client.post(
        login_url,
        {"identifier": "admin.a@alpha.test", "password": "StrongPassword123!"},
        format="json",
    ).json()
    emp_tokens = client.post(
        login_url,
        {"identifier": "emp1@alpha.test", "password": "StrongPassword123!"},
        format="json",
    ).json()

    admin_client = _auth_client(admin_tokens["access"])
    emp_client = _auth_client(emp_tokens["access"])

    # Admin can access admin audit-logs endpoint
    admin_audit_resp = admin_client.get(reverse("audit:admin-audit-logs"))
    assert admin_audit_resp.status_code == 200

    # Employee is strictly denied admin endpoints
    emp_audit_resp = emp_client.get(reverse("audit:admin-audit-logs"))
    assert emp_audit_resp.status_code == 403

    # Employee can view own /me/ and update permitted profile fields, but role stays EMPLOYEE
    me_resp = emp_client.get(reverse("accounts:me"))
    assert me_resp.status_code == 200
    assert me_resp.json()["role"] == RoleChoices.EMPLOYEE

    patch_resp = emp_client.patch(
        reverse("accounts:me"),
        {"first_name": "Raj", "preferred_language": "hi", "role": "ADMIN"},
        format="json",
    )
    assert patch_resp.status_code == 200
    assert patch_resp.json()["first_name"] == "Raj"
    assert patch_resp.json()["preferred_language"] == "hi"
    assert patch_resp.json()["role"] == RoleChoices.EMPLOYEE

    companies_and_users.emp_a1.refresh_from_db()
    assert companies_and_users.emp_a1.role == RoleChoices.EMPLOYEE

    # Object-level permission check: employee accesses own record only; admin accesses company
    factory = APIRequestFactory()
    view = MeView.as_view()

    req_emp = factory.get("/api/v1/auth/me/")
    req_emp.user = companies_and_users.emp_a1
    own_obj = SimpleNamespace(
        company_id=companies_and_users.company_a.id,
        user_id=companies_and_users.emp_a1.id,
    )
    other_emp_obj = SimpleNamespace(
        company_id=companies_and_users.company_a.id,
        user_id=companies_and_users.emp_a2.id,
    )

    perm_own = IsEmployeeOwnRecord()
    assert perm_own.has_object_permission(req_emp, view, own_obj) is True
    assert perm_own.has_object_permission(req_emp, view, other_emp_obj) is False
    assert IsCompanyAdmin().has_permission(req_emp, view) is False

    req_admin = factory.get("/api/v1/admin/audit-logs/")
    req_admin.user = companies_and_users.admin_a
    assert IsCompanyAdmin().has_permission(req_admin, view) is True
    assert perm_own.has_object_permission(req_admin, view, other_emp_obj) is True


@pytest.mark.django_db
def test_cross_company_data_access_prevented(companies_and_users) -> None:
    client = APIClient()
    login_url = reverse("accounts:login")

    admin_a_tokens = client.post(
        login_url,
        {"identifier": "admin.a@alpha.test", "password": "StrongPassword123!"},
        format="json",
    ).json()
    admin_b_tokens = client.post(
        login_url,
        {"identifier": "admin.b@beta.test", "password": "StrongPassword123!"},
        format="json",
    ).json()

    # Admin A cannot query Company B by passing X-Company-ID header
    cross_header_client = _auth_client(
        admin_a_tokens["access"],
        company_id=str(companies_and_users.company_b.id),
    )
    cross_resp = cross_header_client.get(reverse("audit:admin-audit-logs"))
    assert cross_resp.status_code == 403

    # Admin A's audit log query never leaks Company B's events
    admin_a_client = _auth_client(admin_a_tokens["access"])
    a_logs = admin_a_client.get(reverse("audit:admin-audit-logs")).json()["results"]
    assert len(a_logs) >= 1
    assert all(log["company_id"] == str(companies_and_users.company_a.id) for log in a_logs)

    # Admin B's audit log query never leaks Company A's events
    admin_b_client = _auth_client(admin_b_tokens["access"])
    b_logs = admin_b_client.get(reverse("audit:admin-audit-logs")).json()["results"]
    assert len(b_logs) >= 1
    assert all(log["company_id"] == str(companies_and_users.company_b.id) for log in b_logs)

    # Object-level tenant isolation check rejects cross-company objects
    factory = APIRequestFactory()
    req_admin_a = factory.get("/api/v1/admin/audit-logs/")
    req_admin_a.user = companies_and_users.admin_a
    company_b_obj = SimpleNamespace(
        company_id=companies_and_users.company_b.id,
        user_id=companies_and_users.admin_b.id,
    )
    assert (
        IsCompanyMember().has_object_permission(req_admin_a, MeView.as_view(), company_b_obj)
        is False
    )
    assert (
        IsEmployeeOwnRecord().has_object_permission(req_admin_a, MeView.as_view(), company_b_obj)
        is False
    )


@pytest.mark.django_db
def test_openapi_schema_includes_all_auth_endpoints() -> None:
    client = APIClient()
    resp = client.get(reverse("schema"))
    assert resp.status_code == 200
    content = resp.content.decode("utf-8")
    for path in (
        "/api/v1/auth/login/",
        "/api/v1/auth/refresh/",
        "/api/v1/auth/logout/",
        "/api/v1/auth/me/",
        "/api/v1/auth/change-password/",
        "/api/v1/auth/forgot-password/",
        "/api/v1/auth/reset-password/",
    ):
        assert path in content
