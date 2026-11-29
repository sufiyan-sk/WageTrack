import io
import re
import socket
import uuid
from datetime import timedelta
from pathlib import Path
from unittest.mock import patch

import pytest
from django.contrib.auth import get_user_model
from django.core import mail
from django.core.files.uploadedfile import SimpleUploadedFile
from django.core.mail import EmailMultiAlternatives
from django.test import override_settings
from django.urls import reverse
from django.utils import timezone
from PIL import Image
from rest_framework.test import APIClient

from apps.accounts.models import (
    AccountStatusChoices,
    CompanyMembership,
    EmailOTP,
    MembershipStatusChoices,
    OTPPurposeChoices,
    RoleChoices,
)
from apps.companies.models import AttendancePolicy, Branch, Company, CompanySettings

User = get_user_model()


def _extract_otp_from_mail(index: int = -1) -> str:
    body = mail.outbox[index].body
    match = re.search(r"\b(\d{6})\b", body)
    assert match is not None, f"Could not find 6-digit OTP in email body: {body}"
    return match.group(1)


def _auth_client(token: str) -> APIClient:
    client = APIClient()
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")
    return client


@pytest.mark.django_db
def test_complete_signup_otp_to_dashboard_workflow_single_default_branch() -> None:
    client = APIClient()

    # 1. Register new email
    reg_resp = client.post(
        reverse("accounts:register"),
        {"email": "  Owner.New@Example.com "},
        format="json",
    )
    assert reg_resp.status_code == 200
    assert reg_resp.json()["email"] == "owner.new@example.com"
    assert len(mail.outbox) == 1
    assert isinstance(mail.outbox[0], EmailMultiAlternatives)
    assert mail.outbox[0].subject == "Your Attendance Tracker verification code"
    assert len(mail.outbox[0].alternatives) == 1  # HTML version attached

    otp_code = _extract_otp_from_mail()
    otp_row = EmailOTP.objects.get(email="owner.new@example.com")
    # OTP must never be stored in plaintext
    assert otp_row.otp_hash != otp_code
    assert len(otp_row.otp_hash) == 64

    # 2. Verify OTP -> issues restricted onboarding token
    verify_resp = client.post(
        reverse("accounts:verify-otp"),
        {"email": "owner.new@example.com", "otp": otp_code, "purpose": OTPPurposeChoices.SIGNUP},
        format="json",
    )
    assert verify_resp.status_code == 200
    onboarding_token = verify_resp.json()["onboarding_token"]
    assert verify_resp.json()["onboarding_required"] is True

    onboard_client = _auth_client(onboarding_token)

    # Restricted onboarding token MUST NOT access full account or admin endpoints
    assert onboard_client.get(reverse("accounts:me")).status_code == 403
    assert onboard_client.get(reverse("audit:admin-audit-logs")).status_code == 403

    # 3. Set strong password
    pw_resp = onboard_client.post(
        reverse("accounts:set-password"),
        {"password": "StrongOwnerPass2026!"},
        format="json",
    )
    assert pw_resp.status_code == 200

    # 4. Step 1: Admin details
    step1_resp = onboard_client.post(
        reverse("onboarding:admin-details"),
        {"first_name": "Rohan", "last_name": "Desai", "phone": "+91 98201 11223"},
        format="json",
    )
    assert step1_resp.status_code == 200
    assert step1_resp.json()["verified_email"] == "owner.new@example.com"

    # 5. Step 2: Company details (India defaults)
    step2_resp = onboard_client.post(
        reverse("onboarding:company-details"),
        {
            "company_name": "Apex Fabrication",
            "industry": "Manufacturing",
            "phone": "+919820111999",
            "email": "ops@apexfab.in",
            "address": "Plot 14 MIDC",
            "state": "Maharashtra",
            "city": "Pune",
            "postal_code": "411019",
        },
        format="json",
    )
    assert step2_resp.status_code == 200
    assert step2_resp.json()["company_details"]["country"] == "India"
    assert step2_resp.json()["company_details"]["currency_code"] == "INR"
    assert step2_resp.json()["company_details"]["timezone"] == "Asia/Kolkata"

    # 6. Step 3: Single branch (auto-default from company name)
    step3_resp = onboard_client.post(
        reverse("onboarding:branches"),
        {"has_multiple_branches": False},
        format="json",
    )
    assert step3_resp.status_code == 200

    # 7. Step 4: Complete onboarding atomically
    idempotency_key = str(uuid.uuid4())
    complete_resp = onboard_client.post(
        reverse("onboarding:complete"),
        {"idempotency_key": idempotency_key},
        format="json",
    )
    assert complete_resp.status_code == 201
    data = complete_resp.json()
    assert data["user"]["role"] == RoleChoices.COMPANY_OWNER
    assert data["company"]["name"] == "Apex Fabrication"
    assert data["branches_count"] == 1
    assert Branch.objects.get(company_id=data["company"]["id"]).name == "Apex Fabrication"
    assert CompanySettings.objects.filter(company_id=data["company"]["id"]).exists()
    assert AttendancePolicy.objects.filter(company_id=data["company"]["id"]).exists()

    # 8. Owner full JWT can access admin endpoint
    owner_client = _auth_client(data["access"])
    assert owner_client.get(reverse("accounts:me")).status_code == 200
    assert owner_client.get(reverse("audit:admin-audit-logs")).status_code == 200

    # 9. Idempotent retry returns same company without duplicating
    retry_resp = onboard_client.post(
        reverse("onboarding:complete"),
        {"idempotency_key": idempotency_key},
        format="json",
    )
    assert retry_resp.status_code == 201
    assert Company.objects.filter(name="Apex Fabrication").count() == 1

    # 10. Duplicate company creation with different key is rejected (409)
    dup_resp = onboard_client.post(
        reverse("onboarding:complete"),
        {"idempotency_key": str(uuid.uuid4())},
        format="json",
    )
    assert dup_resp.status_code == 409


@pytest.mark.django_db
def test_existing_email_signup_redirects_with_409() -> None:
    user = User.objects.create_user(
        email="registered@company.test",
        password="StrongPassword123!",
        first_name="Existing",
        last_name="Admin",
        role=RoleChoices.COMPANY_OWNER,
        account_status=AccountStatusChoices.ACTIVE,
        is_email_verified=True,
    )
    assert user.id is not None

    resp = APIClient().post(
        reverse("accounts:register"),
        {"email": "Registered@Company.test"},
        format="json",
    )
    assert resp.status_code == 409
    assert resp.json()["error"]["code"] == "EMAIL_ALREADY_REGISTERED"


@pytest.mark.django_db
def test_otp_invalid_expired_reused_and_brute_force_lock() -> None:
    client = APIClient()
    client.post(reverse("accounts:register"), {"email": "otp@test.in"}, format="json")
    valid_code = _extract_otp_from_mail()

    # Invalid OTP increments attempts and rejects
    bad = client.post(
        reverse("accounts:verify-otp"),
        {"email": "otp@test.in", "otp": "000000", "purpose": OTPPurposeChoices.SIGNUP},
        format="json",
    )
    assert bad.status_code == 400
    assert EmailOTP.objects.get(email="otp@test.in").attempt_count == 1

    # Valid OTP succeeds once
    ok = client.post(
        reverse("accounts:verify-otp"),
        {"email": "otp@test.in", "otp": valid_code, "purpose": OTPPurposeChoices.SIGNUP},
        format="json",
    )
    assert ok.status_code == 200

    # Reused OTP rejected
    reused = client.post(
        reverse("accounts:verify-otp"),
        {"email": "otp@test.in", "otp": valid_code, "purpose": OTPPurposeChoices.SIGNUP},
        format="json",
    )
    assert reused.status_code == 400

    # Expired OTP rejected
    client.post(reverse("accounts:register"), {"email": "exp@test.in"}, format="json")
    exp_code = _extract_otp_from_mail()
    EmailOTP.objects.filter(email="exp@test.in").update(
        expires_at=timezone.now() - timedelta(minutes=1)
    )
    exp_resp = client.post(
        reverse("accounts:verify-otp"),
        {"email": "exp@test.in", "otp": exp_code, "purpose": OTPPurposeChoices.SIGNUP},
        format="json",
    )
    assert exp_resp.status_code == 400

    # Brute force lock after max attempts
    client.post(reverse("accounts:register"), {"email": "lock@test.in"}, format="json")
    for _ in range(4):
        assert (
            client.post(
                reverse("accounts:verify-otp"),
                {"email": "lock@test.in", "otp": "111111", "purpose": OTPPurposeChoices.SIGNUP},
                format="json",
            ).status_code
            == 400
        )
    locked = client.post(
        reverse("accounts:verify-otp"),
        {"email": "lock@test.in", "otp": "111111", "purpose": OTPPurposeChoices.SIGNUP},
        format="json",
    )
    assert locked.status_code == 429


@pytest.mark.django_db
def test_otp_resend_cooldown_and_hourly_rate_limiting() -> None:
    client = APIClient()
    client.post(reverse("accounts:register"), {"email": "resend@test.in"}, format="json")
    first_code = _extract_otp_from_mail()

    # Immediate resend blocked by 45s cooldown
    too_soon = client.post(
        reverse("accounts:resend-otp"),
        {"email": "resend@test.in", "purpose": OTPPurposeChoices.SIGNUP},
        format="json",
    )
    assert too_soon.status_code == 429

    # Backdate last_sent_at -> resend succeeds and invalidates first_code
    EmailOTP.objects.filter(email="resend@test.in").update(
        last_sent_at=timezone.now() - timedelta(seconds=60)
    )
    resend_ok = client.post(
        reverse("accounts:resend-otp"),
        {"email": "resend@test.in", "purpose": OTPPurposeChoices.SIGNUP},
        format="json",
    )
    assert resend_ok.status_code == 200
    second_code = _extract_otp_from_mail()

    old_attempt = client.post(
        reverse("accounts:verify-otp"),
        {"email": "resend@test.in", "otp": first_code, "purpose": OTPPurposeChoices.SIGNUP},
        format="json",
    )
    assert old_attempt.status_code == 400

    new_attempt = client.post(
        reverse("accounts:verify-otp"),
        {"email": "resend@test.in", "otp": second_code, "purpose": OTPPurposeChoices.SIGNUP},
        format="json",
    )
    assert new_attempt.status_code == 200

    # Email hourly rate limit (default 5/hour)
    with override_settings(OTP_EMAIL_HOURLY_LIMIT=2):
        client.post(reverse("accounts:register"), {"email": "limit@test.in"}, format="json")
        client.post(reverse("accounts:register"), {"email": "limit@test.in"}, format="json")
        limited = client.post(
            reverse("accounts:register"), {"email": "limit@test.in"}, format="json"
        )
        assert limited.status_code == 429


@pytest.mark.django_db
def test_onboarding_validation_multiple_branches_and_atomic_rollback() -> None:
    client = APIClient()
    client.post(reverse("accounts:register"), {"email": "multi@test.in"}, format="json")
    otp_code = _extract_otp_from_mail()
    verify = client.post(
        reverse("accounts:verify-otp"),
        {"email": "multi@test.in", "otp": otp_code, "purpose": OTPPurposeChoices.SIGNUP},
        format="json",
    )
    onboard_client = _auth_client(verify.json()["onboarding_token"])
    onboard_client.post(
        reverse("accounts:set-password"),
        {"password": "StrongMultiPass2026!"},
        format="json",
    )

    # Invalid phone number rejected
    bad_phone = onboard_client.post(
        reverse("onboarding:admin-details"),
        {"first_name": "Neha", "last_name": "Shah", "phone": "abc-123"},
        format="json",
    )
    assert bad_phone.status_code == 400

    onboard_client.post(
        reverse("onboarding:admin-details"),
        {"first_name": "Neha", "last_name": "Shah", "phone": "+919820199887"},
        format="json",
    )

    # Missing company information rejected
    missing_company = onboard_client.post(
        reverse("onboarding:company-details"),
        {"company_name": "Only Name"},
        format="json",
    )
    assert missing_company.status_code == 400

    onboard_client.post(
        reverse("onboarding:company-details"),
        {
            "company_name": "Multi Branch Co",
            "phone": "+919820100100",
            "address": "Suite 10",
            "state": "Karnataka",
            "city": "Bengaluru",
            "postal_code": "560001",
        },
        format="json",
    )

    # Multiple branches saved
    branches_resp = onboard_client.post(
        reverse("onboarding:branches"),
        {
            "has_multiple_branches": True,
            "branches": [
                {
                    "name": "Bengaluru HQ",
                    "address": "MG Road",
                    "city": "Bengaluru",
                    "state": "Karnataka",
                    "postal_code": "560001",
                    "latitude": "12.971599",
                    "longitude": "77.594566",
                },
                {
                    "name": "Mysuru Warehouse",
                    "address": "Ring Road",
                    "city": "Mysuru",
                    "state": "Karnataka",
                    "postal_code": "570001",
                },
            ],
        },
        format="json",
    )
    assert branches_resp.status_code == 200

    # Atomic rollback test: failed AttendancePolicy create must roll back Company/Branch/Membership
    with patch(
        "apps.accounts.services.onboarding_service.AttendancePolicy.objects.create",
        side_effect=RuntimeError("Simulated DB failure"),
    ):
        with pytest.raises(RuntimeError):
            onboard_client.post(reverse("onboarding:complete"), {}, format="json")

    assert Company.objects.filter(name="Multi Branch Co").count() == 0
    assert Branch.objects.filter(name="Bengaluru HQ").count() == 0

    # Retry succeeds and creates 2 branches
    ok_resp = onboard_client.post(reverse("onboarding:complete"), {}, format="json")
    assert ok_resp.status_code == 201
    assert ok_resp.json()["branches_count"] == 2


@pytest.mark.django_db
def test_login_multi_company_suspended_membership_and_employee_blocked() -> None:
    c1 = Company.objects.create(name="Org One", slug="org-one")
    c2 = Company.objects.create(name="Org Two", slug="org-two")

    owner = User.objects.create_user(
        email="multi.owner@test.in",
        password="StrongPassword123!",
        first_name="Multi",
        last_name="Owner",
        role=RoleChoices.COMPANY_OWNER,
        account_status=AccountStatusChoices.ACTIVE,
        is_email_verified=True,
    )
    CompanyMembership.objects.create(company=c1, user=owner, role=RoleChoices.COMPANY_OWNER)
    CompanyMembership.objects.create(company=c2, user=owner, role=RoleChoices.ADMIN)

    client = APIClient()
    login_resp = client.post(
        reverse("accounts:login"),
        {"email": "multi.owner@test.in", "password": "StrongPassword123!"},
        format="json",
    )
    assert login_resp.status_code == 200
    assert login_resp.json()["requires_company_selection"] is True
    assert len(login_resp.json()["memberships"]) == 2

    # Employee cannot call onboarding endpoints even with a forged onboarding claim
    emp = User.objects.create_user(
        email="worker@org.in",
        password="StrongPassword123!",
        first_name="Worker",
        last_name="One",
        role=RoleChoices.EMPLOYEE,
        account_status=AccountStatusChoices.ACTIVE,
        is_email_verified=True,
    )
    m_emp = CompanyMembership.objects.create(company=c1, user=emp, role=RoleChoices.EMPLOYEE)
    emp_login = client.post(
        reverse("accounts:login"),
        {"email": "worker@org.in", "password": "StrongPassword123!"},
        format="json",
    )
    assert emp_login.status_code == 200
    emp_client = _auth_client(emp_login.json()["access"])
    assert emp_client.get(reverse("onboarding:status")).status_code == 403
    assert emp_client.get(reverse("audit:admin-audit-logs")).status_code == 403

    # Suspended membership blocks login
    m_emp.status = MembershipStatusChoices.SUSPENDED
    m_emp.is_active = False
    m_emp.save()
    suspended_login = client.post(
        reverse("accounts:login"),
        {"email": "worker@org.in", "password": "StrongPassword123!"},
        format="json",
    )
    assert suspended_login.status_code == 401


@pytest.mark.django_db
def test_email_change_otp_and_refresh_revocation() -> None:
    company = Company.objects.create(name="Mail Co", slug="mail-co")
    user = User.objects.create_user(
        email="old.email@test.in",
        password="StrongPassword123!",
        first_name="Maya",
        last_name="Rao",
        role=RoleChoices.COMPANY_OWNER,
        account_status=AccountStatusChoices.ACTIVE,
        is_email_verified=True,
    )
    CompanyMembership.objects.create(company=company, user=user, role=RoleChoices.COMPANY_OWNER)

    client = APIClient()
    login_data = client.post(
        reverse("accounts:login"),
        {"email": "old.email@test.in", "password": "StrongPassword123!"},
        format="json",
    ).json()
    authed = _auth_client(login_data["access"])

    req_resp = authed.post(
        reverse("accounts:request-email-change-otp"),
        {"new_email": "new.email@test.in"},
        format="json",
    )
    assert req_resp.status_code == 200
    otp_code = _extract_otp_from_mail()

    verify_resp = authed.post(
        reverse("accounts:verify-email-change"),
        {"new_email": "new.email@test.in", "otp": otp_code},
        format="json",
    )
    assert verify_resp.status_code == 200
    assert verify_resp.json()["email"] == "new.email@test.in"

    # Prior refresh token revoked upon email change
    old_refresh_resp = client.post(
        reverse("accounts:refresh"),
        {"refresh": login_data["refresh"]},
        format="json",
    )
    assert old_refresh_resp.status_code == 401


def _make_test_png(filename: str = "logo.png") -> SimpleUploadedFile:
    buf = io.BytesIO()
    Image.new("RGB", (8, 8), color=(105, 82, 216)).save(buf, format="PNG")
    return SimpleUploadedFile(filename, buf.getvalue(), content_type="image/png")


@pytest.mark.django_db
def test_onboarding_multipart_image_uploads_persist_with_default_storage(tmp_path: Path) -> None:
    with override_settings(MEDIA_ROOT=tmp_path):
        client = APIClient()
        assert (
            client.post(
                reverse("accounts:register"),
                {"email": "media.owner@example.com"},
                format="json",
            ).status_code
            == 200
        )
        otp_code = _extract_otp_from_mail()
        verify_resp = client.post(
            reverse("accounts:verify-otp"),
            {
                "email": "media.owner@example.com",
                "otp": otp_code,
                "purpose": OTPPurposeChoices.SIGNUP,
            },
            format="json",
        )
        assert verify_resp.status_code == 200
        onboard_client = _auth_client(verify_resp.json()["onboarding_token"])
        assert (
            onboard_client.post(
                reverse("accounts:set-password"),
                {"password": "StrongOwnerPass2026!"},
                format="json",
            ).status_code
            == 200
        )

        step1 = onboard_client.post(
            reverse("onboarding:admin-details"),
            {
                "first_name": "Sufiyan",
                "last_name": "Shaikh",
                "phone": "+919727163316",
                "profile_image": _make_test_png("avatar.png"),
            },
            format="multipart",
        )
        assert step1.status_code == 200

        step2 = onboard_client.post(
            reverse("onboarding:company-details"),
            {
                "company_name": "Ayesha Jewels",
                "phone": "+919727163316",
                "address": "Digi Street",
                "state": "Gujarat",
                "city": "Navsari",
                "postal_code": "396445",
                "logo": _make_test_png("company_logo.png"),
            },
            format="multipart",
        )
        assert step2.status_code == 200
        assert "logo_storage_path" in step2.json()["company_details"]

        assert (
            onboard_client.post(
                reverse("onboarding:branches"),
                {"has_multiple_branches": False},
                format="json",
            ).status_code
            == 200
        )
        complete_resp = onboard_client.post(
            reverse("onboarding:complete"),
            {"idempotency_key": str(uuid.uuid4())},
            format="json",
        )
        assert complete_resp.status_code == 201

        owner = User.objects.get(email="media.owner@example.com")
        company = Company.objects.get(id=complete_resp.json()["company"]["id"])
        assert bool(owner.profile_image.name)
        assert bool(company.logo.name)
        assert (tmp_path / owner.profile_image.name).exists()


@pytest.mark.django_db
def test_register_smtp_network_error_returns_503_and_cleans_up_otp() -> None:
    client = APIClient()
    with patch.object(
        EmailMultiAlternatives,
        "send",
        side_effect=socket.gaierror(11001, "getaddrinfo failed"),
    ):
        resp = client.post(
            reverse("accounts:register"),
            {"email": "offline.retry@example.com"},
            format="json",
        )

    assert resp.status_code == 503
    assert resp.json()["error"]["code"] == "EMAIL_DELIVERY_FAILED"
    assert EmailOTP.objects.filter(email="offline.retry@example.com").count() == 0


def test_cors_preflight_allows_idempotency_key_and_company_id() -> None:
    with override_settings(CORS_ALLOWED_ORIGINS=["http://localhost:8081"]):
        client = APIClient()
        resp = client.options(
            reverse("onboarding:complete"),
            HTTP_ORIGIN="http://localhost:8081",
            HTTP_ACCESS_CONTROL_REQUEST_METHOD="POST",
            HTTP_ACCESS_CONTROL_REQUEST_HEADERS="authorization,content-type,idempotency-key",
        )
    assert resp.status_code == 200
    allow_headers = resp["Access-Control-Allow-Headers"].lower()
    assert "idempotency-key" in allow_headers
    assert "x-company-id" in allow_headers
