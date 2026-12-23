import html
import logging
import smtplib
from pathlib import Path

from django.conf import settings
from django.core.mail import EmailMultiAlternatives
from rest_framework import status
from rest_framework.exceptions import APIException

from apps.accounts.models import OTPPurposeChoices

logger = logging.getLogger(__name__)


class EmailDeliveryError(APIException):
    status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    default_detail = (
        "Unable to send verification email right now. "
        "Please check your internet connection or SMTP settings and try again."
    )
    default_code = "EMAIL_DELIVERY_FAILED"

PURPOSE_DESCRIPTIONS = {
    OTPPurposeChoices.SIGNUP: "verify your email and create your WageTrack company account",
    OTPPurposeChoices.LOGIN: "sign in to your WageTrack account",
    OTPPurposeChoices.EMAIL_CHANGE: "confirm your new WageTrack email address",
    OTPPurposeChoices.PHONE_CHANGE: "confirm your new WageTrack phone number",
}

TEMPLATE_DIR = Path(settings.BASE_DIR) / "templates" / "emails"


def _render_email_template(filename: str, context: dict[str, str], *, escape_html: bool) -> str:
    content = (TEMPLATE_DIR / filename).read_text(encoding="utf-8")
    for key, value in context.items():
        rendered_value = html.escape(value, quote=True) if escape_html else value
        content = content.replace(f"{{{{ {key} }}}}", rendered_value)
    return content


def send_otp_email_sync(
    *,
    recipient_email: str,
    otp_code: str,
    purpose: str,
    greeting_name: str = "there",
    expiry_minutes: int = 5,
) -> None:
    """Render responsive HTML + plain-text OTP email and send via configured SMTP backend.

    Never log the OTP code itself.
    """
    purpose_description = PURPOSE_DESCRIPTIONS.get(
        purpose,
        "verify your WageTrack email address",
    )
    context = {
        "greeting_name": greeting_name,
        "otp_code": otp_code,
        "purpose_description": purpose_description,
        "expiry_minutes": str(expiry_minutes),
    }
    subject = "Your Attendance Tracker verification code"
    text_body = _render_email_template("otp_verification.txt", context, escape_html=False)
    html_body = _render_email_template("otp_verification.html", context, escape_html=True)

    message = EmailMultiAlternatives(
        subject=subject,
        body=text_body,
        from_email=settings.DEFAULT_FROM_EMAIL,
        to=[recipient_email],
    )
    message.attach_alternative(html_body, "text/html")
    try:
        message.send(fail_silently=False)
    except (OSError, smtplib.SMTPException) as exc:
        logger.warning(
            "Failed to send OTP verification email for purpose=%s (host=%s, error=%s)",
            purpose,
            getattr(settings, "EMAIL_HOST", ""),
            type(exc).__name__,
        )
        raise EmailDeliveryError() from exc

    logger.info("Dispatched OTP verification email for purpose=%s", purpose)


def dispatch_otp_email(
    *,
    recipient_email: str,
    otp_code: str,
    purpose: str,
    greeting_name: str = "there",
    expiry_minutes: int = 5,
) -> None:
    """Send OTP email synchronously or via Celery based on EMAIL_ASYNC_DELIVERY."""
    if getattr(settings, "EMAIL_ASYNC_DELIVERY", False):
        from apps.accounts.tasks import send_otp_email_task

        send_otp_email_task.delay(
            recipient_email=recipient_email,
            otp_code=otp_code,
            purpose=purpose,
            greeting_name=greeting_name,
            expiry_minutes=expiry_minutes,
        )
        return

    send_otp_email_sync(
        recipient_email=recipient_email,
        otp_code=otp_code,
        purpose=purpose,
        greeting_name=greeting_name,
        expiry_minutes=expiry_minutes,
    )


def send_invitation_email_sync(
    *,
    recipient_email: str,
    invitee_name: str,
    inviter_name: str,
    company_name: str,
    role_label: str,
    invite_token: str,
    invite_link: str,
    expiry_hours: int = 72,
) -> None:
    """Send responsive HTML + text admin invitation email without logging secrets."""
    context = {
        "invitee_name": invitee_name or "there",
        "inviter_name": inviter_name or "A Company Administrator",
        "company_name": company_name,
        "role_label": role_label,
        "invite_token": invite_token,
        "invite_link": invite_link,
        "expiry_hours": str(expiry_hours),
    }
    subject = f"Invitation to join {company_name} on WageTrack Admin"
    text_body = _render_email_template("admin_invitation.txt", context, escape_html=False)
    html_body = _render_email_template("admin_invitation.html", context, escape_html=True)

    message = EmailMultiAlternatives(
        subject=subject,
        body=text_body,
        from_email=settings.DEFAULT_FROM_EMAIL,
        to=[recipient_email],
    )
    message.attach_alternative(html_body, "text/html")
    try:
        message.send(fail_silently=False)
    except (OSError, smtplib.SMTPException) as exc:
        logger.warning(
            "Failed to send admin invitation email (host=%s, error=%s)",
            getattr(settings, "EMAIL_HOST", ""),
            type(exc).__name__,
        )
        raise EmailDeliveryError() from exc

    logger.info("Dispatched admin invitation email for company=%s", company_name)


def dispatch_invitation_email(
    *,
    recipient_email: str,
    invitee_name: str,
    inviter_name: str,
    company_name: str,
    role_label: str,
    invite_token: str,
    invite_link: str,
    expiry_hours: int = 72,
) -> None:
    send_invitation_email_sync(
        recipient_email=recipient_email,
        invitee_name=invitee_name,
        inviter_name=inviter_name,
        company_name=company_name,
        role_label=role_label,
        invite_token=invite_token,
        invite_link=invite_link,
        expiry_hours=expiry_hours,
    )
