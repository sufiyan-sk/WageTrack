"""Comprehensive Stage 2 tests for Multi-Admin RBAC, Company Isolation, and Settings."""

import io
import re
from datetime import date, timedelta

import pytest
from django.contrib.auth import get_user_model
from django.core import mail
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from django.urls import reverse
from django.utils import timezone
from PIL import Image
from rest_framework.test import APIClient

from apps.accounts.constants import ALL_ADMIN_PERMISSIONS
from apps.accounts.models import (
    CompanyInvitation,
    CompanyMembership,
    InvitationStatusChoices,
    MembershipStatusChoices,
    RoleChoices,
    SupportFeedbackReport,
    UserSession,
)
from apps.audit.models import AuditLog
from apps.companies.models import AttendancePolicy, Branch, Company, CompanySettings
from apps.employees.models import EmployeeProfile

User = get_user_model()


def _extract_invite_token(email_body: str) -> str:
    match = re.search(r"[?&]token=([A-Za-z0-9_\-]+)", email_body)
    if match:
        return match.group(1)
    token_match = re.search(r"Token:\s*([A-Za-z0-9_\-]+)", email_body)
    assert token_match is not None, f"Token not found in email body:\n{email_body}"
    return token_match.group(1)


def _extract_otp(email_body: str) -> str:
    match = re.search(r"\b(\d{6})\b", email_body)
    assert match is not None, f"6-digit OTP not found in:\n{email_body}"
    return match.group(1)


def _make_test_png(name: str = "avatar.png") -> SimpleUploadedFile:
    buf = io.BytesIO()
    Image.new("RGBA", (8, 8), color=(105, 82, 216, 255)).save(buf, format="PNG")
    return SimpleUploadedFile(name, buf.getvalue(), content_type="image/png")


def _auth_client(access_token: str, company_id: str | None = None) -> APIClient:
    client = APIClient()
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {access_token}")
    if company_id:
        client.defaults["HTTP_X_COMPANY_ID"] = company_id
    return client


@pytest.fixture
def multi_company_setup(db):
    company_a = Company.objects.create(
        name="Alpha Constructions",
        slug="alpha-constructions",
        currency_code="INR",
        timezone="Asia/Kolkata",
    )
    CompanySettings.objects.create(company=company_a)
    AttendancePolicy.objects.create(company=company_a)
    branch_a = Branch.objects.create(
        company=company_a, name="Alpha HQ", code="ALPH-HQ", city="Surat"
    )

    company_b = Company.objects.create(
        name="Beta Textiles",
        slug="beta-textiles",
        currency_code="INR",
        timezone="Asia/Kolkata",
    )
    CompanySettings.objects.create(company=company_b)
    AttendancePolicy.objects.create(company=company_b)
    branch_b = Branch.objects.create(
        company=company_b, name="Beta Mill", code="BETA-HQ", city="Navsari"
    )

    owner_a = User.objects.create_user(
        email="owner.a@alpha.test",
        phone="+919800001001",
        password="StrongPassword123!",
        first_name="Aarav",
        last_name="Owner",
        full_name="Aarav Owner",
        role=RoleChoices.COMPANY_OWNER,
        is_email_verified=True,
    )
    owner_a_mem = CompanyMembership.objects.create(
        company=company_a,
        user=owner_a,
        role=RoleChoices.COMPANY_OWNER,
        permissions=list(ALL_ADMIN_PERMISSIONS),
    )

    owner_b = User.objects.create_user(
        email="owner.b@beta.test",
        phone="+919800002001",
        password="StrongPassword123!",
        first_name="Vikram",
        last_name="Owner",
        full_name="Vikram Owner",
        role=RoleChoices.COMPANY_OWNER,
        is_email_verified=True,
    )
    CompanyMembership.objects.create(
        company=company_b,
        user=owner_b,
        role=RoleChoices.COMPANY_OWNER,
        permissions=list(ALL_ADMIN_PERMISSIONS),
    )

    emp_user_a = User.objects.create_user(
        email="worker@alpha.test",
        phone="+919800001009",
        password="StrongPassword123!",
        first_name="Ramesh",
        last_name="Worker",
        full_name="Ramesh Worker",
        role=RoleChoices.EMPLOYEE,
        is_email_verified=True,
    )
    CompanyMembership.objects.create(
        company=company_a,
        user=emp_user_a,
        role=RoleChoices.EMPLOYEE,
    )
    emp_a = EmployeeProfile.objects.create(
        company=company_a,
        user=emp_user_a,
        primary_branch=branch_a,
        employee_code="EMP-001",
        full_name="Ramesh Worker",
        phone="+919800001009",
        joining_date=date(2026, 1, 1),
        created_by=owner_a,
    )

    return {
        "company_a": company_a,
        "company_b": company_b,
        "branch_a": branch_a,
        "branch_b": branch_b,
        "owner_a": owner_a,
        "owner_a_mem": owner_a_mem,
        "owner_b": owner_b,
        "emp_user_a": emp_user_a,
        "emp_a": emp_a,
    }


def _login_client(email: str, password: str = "StrongPassword123!") -> tuple[dict, APIClient]:
    client = APIClient()
    resp = client.post(
        reverse("accounts:login"),
        {"identifier": email, "password": password},
        format="json",
    )
    assert resp.status_code == 200, resp.content
    data = resp.json()
    return data, _auth_client(data["access"])


@override_settings(EMAIL_ASYNC_DELIVERY=False)
def test_invite_new_admin_preview_accept_and_token_security(multi_company_setup):
    mail.outbox.clear()
    _, owner_client = _login_client("owner.a@alpha.test")

    invite_resp = owner_client.post(
        reverse("company_team:company-admin-invite"),
        {
            "full_name": "Neha Accountant",
            "email": "neha.acc@alpha.test",
            "phone": "+919800001010",
            "role": "ACCOUNTANT",
        },
        format="json",
    )
    assert invite_resp.status_code == 201, invite_resp.content
    inv_id = invite_resp.json()["id"]

    # Duplicate pending invite blocked with 409
    dup_resp = owner_client.post(
        reverse("company_team:company-admin-invite"),
        {
            "full_name": "Neha Accountant",
            "email": "neha.acc@alpha.test",
            "role": "ACCOUNTANT",
        },
        format="json",
    )
    assert dup_resp.status_code == 409

    assert len(mail.outbox) == 1
    raw_token = _extract_invite_token(mail.outbox[0].body)
    inv_obj = CompanyInvitation.objects.get(id=inv_id)
    assert inv_obj.token_hash != raw_token
    assert raw_token not in inv_obj.token_hash

    anon = APIClient()
    preview = anon.get(reverse("invitations:invitation-preview"), {"token": raw_token})
    assert preview.status_code == 200
    assert preview.json()["user_exists"] is False
    assert preview.json()["company_name"] == "Alpha Constructions"
    assert preview.json()["role"] == "ACCOUNTANT"

    accept = anon.post(
        reverse("invitations:invitation-accept"),
        {"token": raw_token, "password": "VeryStrongPassword123!"},
        format="json",
    )
    assert accept.status_code == 200, accept.content
    payload = accept.json()
    assert payload["requires_company_selection"] is False
    assert payload["user"]["company"]["name"] == "Alpha Constructions"
    assert payload["user"]["role"] == "ACCOUNTANT"

    inv_obj.refresh_from_db()
    assert inv_obj.status == InvitationStatusChoices.ACCEPTED

    # Single-use replay rejected
    replay = anon.post(
        reverse("invitations:invitation-accept"),
        {"token": raw_token, "password": "VeryStrongPassword123!"},
        format="json",
    )
    assert replay.status_code == 400


@override_settings(EMAIL_ASYNC_DELIVERY=False)
def test_invite_existing_user_multi_company_login_and_workspace_switch(multi_company_setup):
    mail.outbox.clear()
    company_a = multi_company_setup["company_a"]
    company_b = multi_company_setup["company_b"]
    owner_a_mem = multi_company_setup["owner_a_mem"]

    # Company B owner invites existing Alpha employee/user without creating duplicate User
    _, owner_b_client = _login_client("owner.b@beta.test")
    invite_resp = owner_b_client.post(
        reverse("company_team:company-admin-invite"),
        {
            "full_name": "Ramesh Worker",
            "email": "worker@alpha.test",
            "role": "MANAGER",
        },
        format="json",
    )
    assert invite_resp.status_code == 201
    raw_token = _extract_invite_token(mail.outbox[-1].body)

    anon = APIClient()
    preview = anon.get(reverse("invitations:invitation-preview"), {"token": raw_token})
    assert preview.status_code == 200
    assert preview.json()["user_exists"] is True

    wrong_pw = anon.post(
        reverse("invitations:invitation-accept"),
        {"token": raw_token, "password": "WrongPassword999!"},
        format="json",
    )
    assert wrong_pw.status_code == 401

    accept = anon.post(
        reverse("invitations:invitation-accept"),
        {"token": raw_token, "password": "StrongPassword123!"},
        format="json",
    )
    assert accept.status_code == 200, accept.content
    assert User.objects.filter(email="worker@alpha.test").count() == 1

    # Invite same user as ADMIN in Company A or switch between Alpha (employee) and Beta (manager)
    login_data, multi_client = _login_client("worker@alpha.test")
    assert login_data["requires_company_selection"] is True
    assert len(login_data["memberships"]) == 2
    assert {m["id"] for m in login_data["memberships"]} == {
        str(company_a.id),
        str(company_b.id),
    }

    # Switch to Company B -> gets Beta MANAGER scoped tokens and revokes old session
    switch_resp = multi_client.post(
        reverse("accounts:switch-company"),
        {"company_id": str(company_b.id)},
        format="json",
    )
    assert switch_resp.status_code == 200, switch_resp.content
    beta_access = switch_resp.json()["access"]

    # Old token session is now revoked
    old_me = multi_client.get(reverse("accounts:me"))
    assert old_me.status_code == 401

    beta_client = _auth_client(beta_access)
    emp_list = beta_client.get(reverse("employees:list-create"))
    assert emp_list.status_code == 200

    # Tampering X-Company-ID to Company A (where user is only EMPLOYEE, not MANAGER) -> 403
    tampered = _auth_client(beta_access, str(company_a.id))
    assert tampered.get(reverse("employees:list-create")).status_code == 403

    # Switching to non-member Company C fails cleanly
    company_c = Company.objects.create(name="Gamma Co", slug="gamma-co")
    denied_switch = beta_client.post(
        reverse("accounts:switch-company"),
        {"company_id": str(company_c.id)},
        format="json",
    )
    assert denied_switch.status_code == 403
    assert AuditLog.objects.filter(
        action="AUTH_ACCESS_DENIED", entity_id=company_c.id
    ).exists()
    assert owner_a_mem.is_active is True


@override_settings(EMAIL_ASYNC_DELIVERY=False)
def test_invitation_resend_revoke_expiry_and_privilege_escalation_blocked(multi_company_setup):
    mail.outbox.clear()
    company_a = multi_company_setup["company_a"]

    # Create a standard ADMIN (has admins.invite, lacks admins.manage)
    sub_admin = User.objects.create_user(
        email="sub.admin@alpha.test",
        phone="+919800001055",
        password="StrongPassword123!",
        first_name="Sub",
        last_name="Admin",
        full_name="Sub Admin",
        role=RoleChoices.ADMIN,
        is_email_verified=True,
    )
    CompanyMembership.objects.create(
        company=company_a,
        user=sub_admin,
        role=RoleChoices.ADMIN,
    )
    _, sub_client = _login_client("sub.admin@alpha.test")

    # Non-owner ADMIN cannot grant admins.manage
    escalate = sub_client.post(
        reverse("company_team:company-admin-invite"),
        {
            "full_name": "Try Escalate",
            "email": "esc@alpha.test",
            "role": "ADMIN",
            "permissions": ["employees.view", "admins.manage"],
        },
        format="json",
    )
    assert escalate.status_code == 403

    # Resend rotates token hash; old token becomes invalid
    inv_resp = sub_client.post(
        reverse("company_team:company-admin-invite"),
        {"full_name": "First Target", "email": "target1@alpha.test", "role": "MANAGER"},
        format="json",
    )
    assert inv_resp.status_code == 201
    inv_id = inv_resp.json()["id"]
    token_1 = _extract_invite_token(mail.outbox[-1].body)

    resend_resp = sub_client.post(
        reverse("company_team:company-invitation-resend", args=[inv_id]),
        format="json",
    )
    assert resend_resp.status_code == 200
    assert resend_resp.json()["resend_count"] == 1
    token_2 = _extract_invite_token(mail.outbox[-1].body)
    assert token_2 != token_1

    anon = APIClient()
    preview_url = reverse("invitations:invitation-preview")
    assert anon.get(preview_url, {"token": token_1}).status_code == 404
    assert anon.get(preview_url, {"token": token_2}).status_code == 200

    # Revoke blocks preview/accept
    revoke_resp = sub_client.post(
        reverse("company_team:company-invitation-revoke", args=[inv_id]),
        format="json",
    )
    assert revoke_resp.status_code == 200
    assert revoke_resp.json()["status"] == InvitationStatusChoices.REVOKED
    assert anon.get(preview_url, {"token": token_2}).status_code == 400

    # Expired invitation transitions cleanly
    inv2_resp = sub_client.post(
        reverse("company_team:company-admin-invite"),
        {"full_name": "Expired Target", "email": "exp@alpha.test", "role": "MANAGER"},
        format="json",
    )
    inv2 = CompanyInvitation.objects.get(id=inv2_resp.json()["id"])
    token_exp = _extract_invite_token(mail.outbox[-1].body)
    inv2.expires_at = timezone.now() - timedelta(minutes=5)
    inv2.save(update_fields=["expires_at"])

    exp_preview = anon.get(reverse("invitations:invitation-preview"), {"token": token_exp})
    assert exp_preview.status_code == 400
    inv2.refresh_from_db()
    assert inv2.status == InvitationStatusChoices.EXPIRED


def test_granular_rbac_permissions_and_cross_company_isolation(multi_company_setup):
    company_a = multi_company_setup["company_a"]
    branch_a = multi_company_setup["branch_a"]
    emp_a = multi_company_setup["emp_a"]

    manager_user = User.objects.create_user(
        email="mgr@alpha.test",
        phone="+919800001020",
        password="StrongPassword123!",
        first_name="Maya",
        last_name="Manager",
        full_name="Maya Manager",
        role=RoleChoices.MANAGER,
        is_email_verified=True,
    )
    mgr_mem = CompanyMembership.objects.create(
        company=company_a,
        user=manager_user,
        role=RoleChoices.MANAGER,
    )

    acc_user = User.objects.create_user(
        email="acc@alpha.test",
        phone="+919800001021",
        password="StrongPassword123!",
        first_name="Arjun",
        last_name="Accountant",
        full_name="Arjun Accountant",
        role=RoleChoices.ACCOUNTANT,
        is_email_verified=True,
    )
    CompanyMembership.objects.create(
        company=company_a,
        user=acc_user,
        role=RoleChoices.ACCOUNTANT,
    )

    _, mgr_client = _login_client("mgr@alpha.test")
    _, acc_client = _login_client("acc@alpha.test")
    _, owner_a_client = _login_client("owner.a@alpha.test")
    _, owner_b_client = _login_client("owner.b@beta.test")

    # MANAGER permissions: employees + attendance + dashboard OK; delete/settings/wages blocked
    assert mgr_client.get(reverse("employees:list-create")).status_code == 200
    assert (
        mgr_client.post(
            reverse("attendance:manual-create"),
            {
                "employee_id": str(emp_a.id),
                "attendance_date": "2026-12-20",
                "status": "PRESENT",
            },
            format="json",
        ).status_code
        == 201
    )
    assert (
        mgr_client.patch(
            reverse("employees:status", args=[emp_a.id]),
            {"status": "INACTIVE", "effective_date": "2026-12-20", "reason": "Test"},
            format="json",
        ).status_code
        == 403
    )
    assert (
        mgr_client.patch(
            reverse("companies:current"),
            {"name": "Hacked Alpha"},
            format="json",
        ).status_code
        == 403
    )
    assert (
        mgr_client.post(
            reverse("financial:transaction-list-create"),
            {
                "employee_id": str(emp_a.id),
                "transaction_type": "ADVANCE",
                "amount": "500.00",
                "reason": "Blocked",
            },
            format="json",
        ).status_code
        == 403
    )

    # ACCOUNTANT permissions: compensation/financials OK; employee create & attendance mark blocked
    assert (
        acc_client.post(
            reverse("compensation:list-create"),
            {
                "employee_id": str(emp_a.id),
                "compensation_type": "DAILY",
                "rate": "600.00",
                "effective_start_date": "2026-12-01",
            },
            format="json",
        ).status_code
        == 201
    )
    assert (
        acc_client.post(
            reverse("financial:transaction-list-create"),
            {
                "employee_id": str(emp_a.id),
                "transaction_type": "ADVANCE",
                "amount": "500.00",
                "reason": "Medical",
            },
            format="json",
        ).status_code
        == 201
    )
    assert (
        acc_client.post(
            reverse("employees:list-create"),
            {
                "full_name": "Blocked Worker",
                "phone": "+919899999999",
                "primary_branch_id": str(branch_a.id),
                "joining_date": "2026-12-01",
            },
            format="json",
        ).status_code
        == 403
    )
    assert (
        acc_client.post(
            reverse("attendance:manual-create"),
            {
                "employee_id": str(emp_a.id),
                "attendance_date": "2026-12-21",
                "status": "PRESENT",
            },
            format="json",
        ).status_code
        == 403
    )

    # Owner updates Manager permissions -> removes employees.create -> immediate session revocation
    update_resp = owner_a_client.patch(
        reverse("company_team:company-admin-detail", args=[mgr_mem.id]),
        {
            "role": "MANAGER",
            "permissions": ["employees.view", "attendance.view", "reports.view"],
        },
        format="json",
    )
    assert update_resp.status_code == 200
    assert mgr_client.get(reverse("employees:list-create")).status_code == 401

    # Re-login reflects restricted permissions
    _, mgr_new_client = _login_client("mgr@alpha.test")
    assert mgr_new_client.get(reverse("employees:list-create")).status_code == 200
    assert (
        mgr_new_client.post(
            reverse("employees:list-create"),
            {
                "full_name": "NoPerm Worker",
                "phone": "+919811111111",
                "primary_branch_id": str(branch_a.id),
                "joining_date": "2026-12-01",
            },
            format="json",
        ).status_code
        == 403
    )

    # Cross-company IDOR with manipulated X-Company-ID rejected everywhere
    owner_b_client.defaults["HTTP_X_COMPANY_ID"] = str(company_a.id)
    assert owner_b_client.get(reverse("employees:list-create")).status_code == 403
    assert owner_b_client.get(reverse("company_team:company-admins")).status_code == 403
    assert owner_b_client.get(reverse("financial:transaction-list-create")).status_code == 403
    assert owner_b_client.get(reverse("audit:admin-audit-logs")).status_code == 403


def test_admin_suspend_reactivate_remove_owner_protection_and_transfer(multi_company_setup):
    company_a = multi_company_setup["company_a"]
    company_b = multi_company_setup["company_b"]
    owner_a_mem = multi_company_setup["owner_a_mem"]

    admin_user = User.objects.create_user(
        email="ops@alpha.test",
        phone="+919800001030",
        password="StrongPassword123!",
        first_name="Kabir",
        last_name="Ops",
        full_name="Kabir Ops",
        role=RoleChoices.ADMIN,
        is_email_verified=True,
    )
    ops_mem_a = CompanyMembership.objects.create(
        company=company_a,
        user=admin_user,
        role=RoleChoices.ADMIN,
    )
    CompanyMembership.objects.create(
        company=company_b,
        user=admin_user,
        role=RoleChoices.ADMIN,
    )

    _, owner_client = _login_client("owner.a@alpha.test")
    login_ops, ops_client = _login_client("ops@alpha.test")
    ops_client.defaults["HTTP_X_COMPANY_ID"] = str(company_a.id)
    assert ops_client.get(reverse("employees:list-create")).status_code == 200

    # Owner cannot be suspended or removed
    assert (
        owner_client.post(
            reverse("company_team:company-admin-suspend", args=[owner_a_mem.id]),
            {"reason": "Invalid"},
            format="json",
        ).status_code
        == 403
    )
    assert (
        owner_client.post(
            reverse("company_team:company-admin-remove", args=[owner_a_mem.id]),
            {"reason": "Invalid"},
            format="json",
        ).status_code
        == 403
    )

    # Suspend Kabir in Company A -> immediate block on Company A; Company B remains accessible!
    susp = owner_client.post(
        reverse("company_team:company-admin-suspend", args=[ops_mem_a.id]),
        {"reason": "Policy review"},
        format="json",
    )
    assert susp.status_code == 200
    assert susp.json()["status"] == MembershipStatusChoices.SUSPENDED

    assert ops_client.get(reverse("employees:list-create")).status_code in (401, 403)
    # Refresh with revoked session rejected
    assert (
        APIClient()
        .post(reverse("accounts:refresh"), {"refresh": login_ops["refresh"]}, format="json")
        .status_code
        == 401
    )

    # Company B login & access still works for Kabir
    login_ops_2, ops_b_client = _login_client("ops@alpha.test")
    assert login_ops_2["requires_company_selection"] is False
    assert login_ops_2["user"]["company"]["id"] == str(company_b.id)
    assert ops_b_client.get(reverse("employees:list-create")).status_code == 200

    # Reactivate in Company A
    react = owner_client.post(
        reverse("company_team:company-admin-reactivate", args=[ops_mem_a.id]),
        format="json",
    )
    assert react.status_code == 200
    assert react.json()["status"] == MembershipStatusChoices.ACTIVE

    # Wrong password for ownership transfer rejected
    bad_transfer = owner_client.post(
        reverse("company_team:company-transfer-ownership"),
        {"target_membership_id": str(ops_mem_a.id), "password": "WrongPassword!"},
        format="json",
    )
    assert bad_transfer.status_code == 401

    # Valid ownership transfer promotes Kabir to COMPANY_OWNER and demotes Aarav to ADMIN
    ok_transfer = owner_client.post(
        reverse("company_team:company-transfer-ownership"),
        {"target_membership_id": str(ops_mem_a.id), "password": "StrongPassword123!"},
        format="json",
    )
    assert ok_transfer.status_code == 200, ok_transfer.content
    assert ok_transfer.json()["new_owner"]["role"] == RoleChoices.COMPANY_OWNER
    assert ok_transfer.json()["previous_owner"]["role"] == RoleChoices.ADMIN
    assert AuditLog.objects.filter(
        company=company_a, action="TEAM_OWNERSHIP_TRANSFERRED"
    ).exists()

    # Previous owner (now ADMIN) can no longer transfer ownership; new owner can remove old admin
    _, new_owner_client = _login_client("ops@alpha.test")
    new_owner_client.defaults["HTTP_X_COMPANY_ID"] = str(company_a.id)
    rem = new_owner_client.post(
        reverse("company_team:company-admin-remove", args=[owner_a_mem.id]),
        {"reason": "Offboarded"},
        format="json",
    )
    assert rem.status_code == 200
    assert rem.json()["invitation_status"] == "REMOVED"


@override_settings(EMAIL_ASYNC_DELIVERY=False)
def test_profile_photo_phone_otp_sessions_preferences_and_support_reports(multi_company_setup):
    mail.outbox.clear()
    company_a = multi_company_setup["company_a"]
    company_b = multi_company_setup["company_b"]

    # Two distinct sessions for owner_a
    d1_data, client_d1 = _login_client("owner.a@alpha.test")
    d2_data, client_d2 = _login_client("owner.a@alpha.test")
    assert (
        UserSession.objects.filter(
            user=multi_company_setup["owner_a"], revoked_at__isnull=True
        ).count()
        >= 2
    )

    # Profile photo + self edit (role escalation ignored)
    patch_me = client_d2.patch(
        reverse("accounts:me"),
        {
            "first_name": "AaravUpdated",
            "preferred_language": "hi",
            "role": "EMPLOYEE",
            "profile_image": _make_test_png("owner.png"),
        },
        format="multipart",
    )
    assert patch_me.status_code == 200, patch_me.content
    assert patch_me.json()["first_name"] == "AaravUpdated"
    assert patch_me.json()["preferred_language"] == "hi"
    assert patch_me.json()["role"] == RoleChoices.COMPANY_OWNER
    assert patch_me.json()["profile_image_url"] is not None

    # Phone change OTP workflow
    req_phone = client_d2.post(
        reverse("accounts:request-phone-change-otp"),
        {"new_phone": "+919800099988"},
        format="json",
    )
    assert req_phone.status_code == 200
    otp_code = _extract_otp(mail.outbox[-1].body)
    ver_phone = client_d2.post(
        reverse("accounts:verify-phone-change"),
        {"new_phone": "+919800099988", "otp": otp_code},
        format="json",
    )
    assert ver_phone.status_code == 200
    assert ver_phone.json()["phone"] == "+919800099988"

    # Sessions & revoke-others
    sessions_resp = client_d2.get(reverse("accounts:sessions"))
    assert sessions_resp.status_code == 200
    assert len(sessions_resp.json()["active_sessions"]) >= 2
    assert len(sessions_resp.json()["login_history"]) >= 2

    revoke_others = client_d2.post(reverse("accounts:sessions-revoke-others"), format="json")
    assert revoke_others.status_code == 200
    assert revoke_others.json()["revoked_count"] >= 1

    # Device 1's access & refresh tokens are now blocked; Device 2 remains active
    assert client_d1.get(reverse("accounts:me")).status_code == 401
    assert (
        APIClient()
        .post(reverse("accounts:refresh"), {"refresh": d1_data["refresh"]}, format="json")
        .status_code
        == 401
    )
    assert client_d2.get(reverse("accounts:me")).status_code == 200

    # User Preferences
    prefs_patch = client_d2.patch(
        reverse("accounts:preferences"),
        {
            "notify_attendance": False,
            "theme_mode": "DARK",
            "date_format": "YYYY-MM-DD",
            "preferred_language": "en",
        },
        format="json",
    )
    assert prefs_patch.status_code == 200
    assert prefs_patch.json()["notify_attendance"] is False
    assert prefs_patch.json()["theme_mode"] == "DARK"
    assert prefs_patch.json()["date_format"] == "YYYY-MM-DD"
    assert prefs_patch.json()["preferred_language"] == "en"

    # Company Settings date_format update
    comp_patch = client_d2.patch(
        reverse("companies:current"),
        {"settings": {"date_format": "MM/DD/YYYY"}},
        format="json",
    )
    assert comp_patch.status_code == 200
    assert comp_patch.json()["settings"]["date_format"] == "MM/DD/YYYY"

    # Support bug report & feature suggestion with isolation
    bug_resp = client_d2.post(
        reverse("support:support-reports"),
        {
            "report_type": "BUG",
            "title": "Attendance filter flicker",
            "description": "Quick filter flashes once when toggling",
            "category": "ATTENDANCE",
            "severity": "MEDIUM",
            "attachment": _make_test_png("bug.png"),
            "app_version": "1.2.0",
            "current_screen": "AttendanceScreen",
        },
        format="multipart",
    )
    assert bug_resp.status_code == 201, bug_resp.content
    assert bug_resp.json()["report_code"].startswith("BUG-")
    assert bug_resp.json()["attachment_url"] is not None

    list_a = client_d2.get(reverse("support:support-reports"))
    assert list_a.status_code == 200
    assert len(list_a.json()["results"]) == 1

    # Owner B in Company B cannot see Owner A's support reports
    _, owner_b_client = _login_client("owner.b@beta.test")
    list_b = owner_b_client.get(reverse("support:support-reports"))
    assert list_b.status_code == 200
    assert len(list_b.json()["results"]) == 0
    assert SupportFeedbackReport.objects.filter(company=company_a).count() == 1
    assert SupportFeedbackReport.objects.filter(company=company_b).count() == 0
    assert d2_data["user"]["id"] == str(multi_company_setup["owner_a"].id)
