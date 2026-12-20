from django.apps import AppConfig
from django.db import transaction
from django.db.models.signals import post_delete, post_save


def _invalidate_dashboard_on_model_change(sender, instance, **kwargs) -> None:  # noqa: ARG001
    from apps.common.cache_utils import invalidate_admin_dashboard_cache

    company_id = getattr(instance, "company_id", None)
    if company_id is None and sender._meta.model_name == "company":
        company_id = getattr(instance, "id", None)
    if company_id is not None:
        invalidate_admin_dashboard_cache(company_id)
        transaction.on_commit(lambda: invalidate_admin_dashboard_cache(company_id))


class PayrollConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "apps.payroll"

    def ready(self) -> None:
        from apps.attendance.models import AttendanceRecord
        from apps.companies.models import Branch, Company
        from apps.employees.models import EmployeeBranchAssignment, EmployeeProfile
        from apps.payroll.models import (
            EmployeeFinancialTransaction,
            PayrollRecord,
            SalaryPayment,
        )
        from apps.wages.models import CompensationProfile

        watched_models = (
            Company,
            Branch,
            EmployeeProfile,
            EmployeeBranchAssignment,
            AttendanceRecord,
            CompensationProfile,
            EmployeeFinancialTransaction,
            PayrollRecord,
            SalaryPayment,
        )
        for model in watched_models:
            uid_base = f"dash_inv_{model._meta.label_lower}"
            post_save.connect(
                _invalidate_dashboard_on_model_change,
                sender=model,
                dispatch_uid=f"{uid_base}_save",
            )
            post_delete.connect(
                _invalidate_dashboard_on_model_change,
                sender=model,
                dispatch_uid=f"{uid_base}_delete",
            )
