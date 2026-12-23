from __future__ import annotations

import os
from typing import Any

from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from apps.accounts.models import SupportFeedbackReport, SupportReportTypeChoices, User
from apps.audit.services import record_audit_event
from apps.companies.models import Company

_REPORT_PREFIX = {
    SupportReportTypeChoices.BUG: "BUG",
    SupportReportTypeChoices.FEATURE: "FTR",
    SupportReportTypeChoices.FEEDBACK: "FDB",
}


def _generate_report_code(report_type: str) -> str:
    prefix = f"{_REPORT_PREFIX.get(report_type, 'SUP')}-{timezone.now().strftime('%Y%m%d')}"
    existing = SupportFeedbackReport.objects.filter(report_code__startswith=prefix).count()
    seq = existing + 1
    while True:
        code = f"{prefix}-{seq:04d}"
        if not SupportFeedbackReport.objects.filter(report_code=code).exists():
            return code
        seq += 1


@transaction.atomic
def create_support_report(
    *,
    company: Company,
    user: User,
    actor_role: str,
    data: dict[str, Any],
    attachment: Any | None = None,
    request: Any | None = None,
) -> SupportFeedbackReport:
    report_type = str(data.get("report_type", SupportReportTypeChoices.BUG)).strip().upper()
    if attachment is not None:
        ext = os.path.splitext(getattr(attachment, "name", "") or "")[1].lower()
        if ext not in {".jpg", ".jpeg", ".png", ".webp", ".pdf"}:
            raise ValidationError(
                {"attachment": ["Allowed attachment types: JPG, PNG, WEBP, or PDF."]}
            )
        if getattr(attachment, "size", 0) > 5 * 1024 * 1024:
            raise ValidationError({"attachment": ["Attachment size must be 5 MB or smaller."]})

    report = SupportFeedbackReport.objects.create(
        report_code=_generate_report_code(report_type),
        report_type=report_type,
        company=company,
        submitted_by=user,
        title=str(data["title"]).strip(),
        description=str(data["description"]).strip(),
        category=str(data.get("category", "GENERAL")).strip() or "GENERAL",
        severity=str(data.get("severity", "") or "").strip().upper(),
        attachment=attachment,
        app_version=str(data.get("app_version", "") or "").strip()[:32],
        device_info=str(data.get("device_info", "") or "").strip()[:120],
        os_info=str(data.get("os_info", "") or "").strip()[:64],
        current_screen=str(data.get("current_screen", "") or "").strip()[:120],
    )

    record_audit_event(
        action="SUPPORT_REPORT_SUBMITTED",
        entity_type="SupportFeedbackReport",
        entity_id=report.id,
        company=company,
        actor=user,
        actor_role=actor_role,
        after_state={"report_code": report.report_code, "report_type": report.report_type},
        request=request,
    )
    return report


def list_company_user_support_reports(*, company: Company, user: User):
    return SupportFeedbackReport.objects.filter(company=company, submitted_by=user).order_by(
        "-created_at"
    )
