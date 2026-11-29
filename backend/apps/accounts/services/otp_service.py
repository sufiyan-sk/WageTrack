import hashlib
import hmac
import secrets
from datetime import timedelta
from typing import Any

from django.conf import settings
from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import Throttled, ValidationError

from apps.accounts.models import EmailOTP, OTPPurposeChoices, User
from apps.accounts.services.email_service import dispatch_otp_email
from apps.audit.services import extract_request_metadata, record_audit_event


def normalize_email(email: str) -> str:
    return email.strip().lower()


def _hash_otp(*, email: str, purpose: str, otp_code: str) -> str:
    payload = f"{purpose}:{normalize_email(email)}:{otp_code.strip()}".encode()
    key = settings.SECRET_KEY.encode("utf-8")
    return hmac.new(key, payload, hashlib.sha256).hexdigest()


def _generate_six_digit_otp() -> str:
    return f"{secrets.randbelow(1_000_000):06d}"


def _enforce_email_rate_limit(email: str, purpose: str) -> None:
    hourly_limit = getattr(settings, "OTP_EMAIL_HOURLY_LIMIT", 5)
    since = timezone.now() - timedelta(hours=1)
    recent_count = EmailOTP.objects.filter(
        email=email,
        purpose=purpose,
        created_at__gte=since,
    ).count()
    if recent_count >= hourly_limit:
        raise Throttled(
            wait=3600,
            detail="Too many OTP requests for this email address. Please try again later.",
        )


def issue_email_otp(
    *,
    email: str,
    purpose: str,
    user: User | None = None,
    greeting_name: str = "there",
    is_resend: bool = False,
    request: Any | None = None,
) -> EmailOTP:
    """Create a cryptographically secure, hashed, single-use 6-digit OTP and send via email."""
    normalized = normalize_email(email)
    now = timezone.now()
    cooldown_seconds = getattr(settings, "OTP_RESEND_COOLDOWN_SECONDS", 45)
    expiry_minutes = getattr(settings, "OTP_EXPIRY_MINUTES", 5)
    max_attempts = getattr(settings, "OTP_MAX_ATTEMPTS", 5)

    _enforce_email_rate_limit(normalized, purpose)

    latest_active = (
        EmailOTP.objects.filter(
            email=normalized,
            purpose=purpose,
            consumed_at__isnull=True,
        )
        .order_by("-created_at")
        .first()
    )

    if is_resend and latest_active is not None:
        elapsed = (now - latest_active.last_sent_at).total_seconds()
        if elapsed < cooldown_seconds:
            remaining = max(1, int(cooldown_seconds - elapsed))
            raise Throttled(
                wait=remaining,
                detail=f"Please wait {remaining} seconds before requesting a new code.",
            )

    raw_otp = _generate_six_digit_otp()
    otp_hash = _hash_otp(email=normalized, purpose=purpose, otp_code=raw_otp)
    meta = extract_request_metadata(request)
    ip_addr = meta.get("ip_address") or None
    resend_count = (latest_active.resend_count + 1) if (is_resend and latest_active) else 0

    with transaction.atomic():
        # Invalidate any previous unconsumed OTPs for the same email and purpose
        EmailOTP.objects.filter(
            email=normalized,
            purpose=purpose,
            consumed_at__isnull=True,
        ).update(consumed_at=now)

        otp_record = EmailOTP.objects.create(
            email=normalized,
            otp_hash=otp_hash,
            purpose=purpose,
            user=user,
            expires_at=now + timedelta(minutes=expiry_minutes),
            max_attempts=max_attempts,
            resend_count=resend_count,
            last_sent_at=now,
            requested_ip=ip_addr,
        )

    try:
        dispatch_otp_email(
            recipient_email=normalized,
            otp_code=raw_otp,
            purpose=purpose,
            greeting_name=greeting_name,
            expiry_minutes=expiry_minutes,
        )
    except Exception:
        otp_record.delete()
        raise

    record_audit_event(
        action="AUTH_OTP_RESENT" if is_resend else "AUTH_OTP_SENT",
        entity_type="EmailOTP",
        entity_id=otp_record.id,
        actor=user,
        actor_role=user.role if user else "ANONYMOUS",
        after_state={"purpose": purpose},
        request=request,
    )
    return otp_record


def verify_email_otp(
    *,
    email: str,
    otp_code: str,
    purpose: str,
    request: Any | None = None,
) -> EmailOTP:
    """Verify a 6-digit OTP atomically, enforcing expiry, single-use, and attempt limits."""
    normalized = normalize_email(email)
    cleaned_code = otp_code.strip()
    now = timezone.now()

    if len(cleaned_code) != 6 or not cleaned_code.isdigit():
        raise ValidationError({"otp": ["Enter a valid 6-digit verification code."]})

    with transaction.atomic():
        otp_record = (
            EmailOTP.objects.select_for_update()
            .filter(email=normalized, purpose=purpose)
            .order_by("-created_at")
            .first()
        )

        if otp_record is None or otp_record.consumed_at is not None:
            outcome = "missing"
        elif otp_record.expires_at <= now:
            otp_record.consumed_at = now
            otp_record.save(update_fields=["consumed_at"])
            outcome = "expired"
        elif otp_record.attempt_count >= otp_record.max_attempts:
            otp_record.consumed_at = now
            otp_record.save(update_fields=["consumed_at"])
            outcome = "locked"
        else:
            expected_hash = _hash_otp(email=normalized, purpose=purpose, otp_code=cleaned_code)
            if not hmac.compare_digest(expected_hash, otp_record.otp_hash):
                otp_record.attempt_count += 1
                fields_to_update = ["attempt_count"]
                if otp_record.attempt_count >= otp_record.max_attempts:
                    otp_record.consumed_at = now
                    fields_to_update.append("consumed_at")
                    outcome = "locked"
                else:
                    outcome = "invalid"
                otp_record.save(update_fields=fields_to_update)
            else:
                otp_record.verified_at = now
                otp_record.consumed_at = now
                otp_record.save(update_fields=["verified_at", "consumed_at"])
                outcome = "ok"

    if outcome == "missing":
        record_audit_event(
            action="AUTH_OTP_VERIFY_FAILED",
            entity_type="EmailOTP",
            reason="Missing or already consumed OTP.",
            after_state={"purpose": purpose},
            request=request,
        )
        raise ValidationError({"otp": ["Verification code is invalid or has already been used."]})

    if outcome == "expired":
        record_audit_event(
            action="AUTH_OTP_VERIFY_FAILED",
            entity_type="EmailOTP",
            entity_id=otp_record.id if otp_record else None,
            actor=otp_record.user if otp_record else None,
            reason="Expired OTP.",
            after_state={"purpose": purpose},
            request=request,
        )
        raise ValidationError(
            {"otp": ["Verification code has expired. Please request a new one."]}
        )

    if outcome in ("invalid", "locked"):
        record_audit_event(
            action="AUTH_OTP_VERIFY_FAILED",
            entity_type="EmailOTP",
            entity_id=otp_record.id if otp_record else None,
            actor=otp_record.user if otp_record else None,
            reason="Too many attempts." if outcome == "locked" else "Incorrect OTP.",
            after_state={"purpose": purpose, "locked": outcome == "locked"},
            request=request,
        )
        if outcome == "locked":
            raise Throttled(
                wait=900,
                detail="Too many invalid verification attempts. Request a new code.",
            )
        raise ValidationError({"otp": ["Invalid verification code."]})

    record_audit_event(
        action="AUTH_OTP_VERIFIED",
        entity_type="EmailOTP",
        entity_id=otp_record.id,
        actor=otp_record.user,
        actor_role=otp_record.user.role if otp_record.user else "ANONYMOUS",
        after_state={"purpose": purpose},
        request=request,
    )
    return otp_record


def purpose_choices_values() -> set[str]:
    return {choice[0] for choice in OTPPurposeChoices.choices}
