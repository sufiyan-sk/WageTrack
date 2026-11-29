from celery import shared_task

from apps.accounts.services.email_service import send_otp_email_sync


@shared_task(bind=True, max_retries=3, default_retry_delay=10)
def send_otp_email_task(
    self,
    *,
    recipient_email: str,
    otp_code: str,
    purpose: str,
    greeting_name: str = "there",
    expiry_minutes: int = 5,
) -> None:
    """Async Celery task for transactional OTP delivery."""
    try:
        send_otp_email_sync(
            recipient_email=recipient_email,
            otp_code=otp_code,
            purpose=purpose,
            greeting_name=greeting_name,
            expiry_minutes=expiry_minutes,
        )
    except Exception as exc:
        raise self.retry(exc=exc) from exc
