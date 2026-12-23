from datetime import date
from typing import Any
from uuid import UUID

from django.db.models import Q
from drf_spectacular.utils import extend_schema
from rest_framework import status
from rest_framework.exceptions import NotFound, PermissionDenied, ValidationError
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.permissions import (
    ADMIN_ROLES,
    HasCompanyPermission,
    IsCompanyAdmin,
    IsCompanyMember,
    has_company_permission,
    resolve_company_membership,
)
from apps.audit.services import record_audit_event
from apps.common.pagination import StandardResultsSetPagination
from apps.employees.models import EmployeeProfile
from apps.payroll.dashboard_service import get_admin_dashboard_summary
from apps.payroll.models import (
    EmployeeFinancialTransaction,
    PayrollRecord,
    SalaryPayment,
    TransactionTypeChoices,
)
from apps.payroll.serializers import (
    CreateFinancialTransactionSerializer,
    CreateSalaryPaymentSerializer,
    EmployeeFinancialTransactionSerializer,
    PayrollFinalizeSerializer,
    PayrollPreviewSerializer,
    PayrollRecordSerializer,
    ReverseReasonSerializer,
    SalaryPaymentSerializer,
)
from apps.payroll.services import (
    create_financial_transaction,
    create_salary_payment,
    finalize_payroll,
    get_employee_advance_totals,
    get_employee_financial_summary,
    get_salary_overview,
    preview_payroll,
    resolve_period_bounds,
    reverse_financial_transaction,
    reverse_salary_payment,
)
from apps.wages.serializers import CompensationProfileSerializer


def _parse_optional_uuid(raw: str, field: str) -> UUID | None:
    if not raw.strip():
        return None
    try:
        return UUID(raw.strip())
    except ValueError as exc:
        raise ValidationError({field: [f"Invalid {field} UUID."]}) from exc


def _parse_optional_date(raw: str, field: str) -> date | None:
    if not raw.strip():
        return None
    try:
        return date.fromisoformat(raw.strip())
    except ValueError as exc:
        raise ValidationError({field: [f"Invalid {field} format. Use YYYY-MM-DD."]}) from exc


def _is_company_admin(request: Request) -> bool:
    membership = resolve_company_membership(request)
    if membership is None:
        return False
    return membership.role in ADMIN_ROLES


def _require_company_permission(
    membership: Any,
    permission_key: str,
    request: Request,
) -> None:
    if not has_company_permission(membership, permission_key):
        record_audit_event(
            action="AUTH_ACCESS_DENIED",
            entity_type="PermissionCheck",
            company=membership.company,
            actor=request.user,
            actor_role=membership.role,
            reason=f"Missing required permission(s): {permission_key}",
            request=request,
        )
        raise PermissionDenied(f"You do not have permission ({permission_key}) for this action.")


def _resolve_read_employee_scope(
    request: Request,
    requested_employee_id: UUID | None = None,
) -> UUID | None:
    """Admins see company-wide (or filtered) records; EMPLOYEE users see only their own."""
    membership = resolve_company_membership(request)
    assert membership is not None
    if _is_company_admin(request):
        _require_company_permission(membership, "wages.view", request)
        return requested_employee_id
    own_emp = EmployeeProfile.objects.filter(
        company=membership.company, user=request.user
    ).first()
    if own_emp is None:
        raise PermissionDenied("Your account is not linked to an employee profile.")
    if requested_employee_id is not None and requested_employee_id != own_emp.id:
        raise PermissionDenied("Employees can only view their own financial information.")
    return own_emp.id


class FinancialTransactionListCreateView(APIView):
    def get_permissions(self):
        if self.request.method == "POST":
            return [IsCompanyAdmin()]
        return [IsCompanyMember()]

    @extend_schema(
        summary="List company (or own) ADVANCE and BONUS transactions with recovery filters",
        responses={200: EmployeeFinancialTransactionSerializer(many=True)},
        tags=["Financial"],
    )
    def get(self, request: Request) -> Response:
        membership = resolve_company_membership(request)
        assert membership is not None
        req_emp_id = _parse_optional_uuid(
            request.query_params.get("employee_id", ""), "employee_id"
        )
        scoped_emp_id = _resolve_read_employee_scope(request, req_emp_id)

        qs = (
            EmployeeFinancialTransaction.objects.select_related(
                "employee", "employee__primary_branch", "created_by", "reversed_by"
            )
            .filter(company=membership.company)
            .order_by("-transaction_date", "-created_at")
        )
        if scoped_emp_id is not None:
            qs = qs.filter(employee_id=scoped_emp_id)

        tx_type = request.query_params.get("transaction_type", "").strip().upper()
        if tx_type in {TransactionTypeChoices.ADVANCE, TransactionTypeChoices.BONUS}:
            qs = qs.filter(transaction_type=tx_type)

        recovery_filter = request.query_params.get("recovery_status", "").strip().upper()
        if recovery_filter == "PENDING_RECOVERY":
            qs = qs.filter(
                transaction_type=TransactionTypeChoices.ADVANCE,
                status="ACTIVE",
                recovered_amount=0,
            )
        elif recovery_filter == "PARTIALLY_RECOVERED":
            from django.db.models import F

            qs = qs.filter(
                transaction_type=TransactionTypeChoices.ADVANCE,
                status="ACTIVE",
                recovered_amount__gt=0,
                recovered_amount__lt=F("amount"),
            )
        elif recovery_filter == "FULLY_RECOVERED":
            from django.db.models import F

            qs = qs.filter(
                transaction_type=TransactionTypeChoices.ADVANCE,
                status="ACTIVE",
                recovered_amount__gte=F("amount"),
            )

        status_filter = request.query_params.get("status", "").strip().upper()
        if status_filter:
            qs = qs.filter(status=status_filter)

        search = request.query_params.get("search", "").strip()
        if search:
            qs = qs.filter(
                Q(employee__full_name__icontains=search)
                | Q(employee__employee_code__icontains=search)
                | Q(reason__icontains=search)
                | Q(payment_reference__icontains=search)
            )

        paginator = StandardResultsSetPagination()
        page = paginator.paginate_queryset(qs, request, view=self)
        resp = paginator.get_paginated_response(
            EmployeeFinancialTransactionSerializer(page, many=True).data
        )
        resp.data["currency_code"] = membership.company.currency_code
        return resp

    @extend_schema(
        summary="Record an employee ADVANCE or BONUS transaction",
        request=CreateFinancialTransactionSerializer,
        responses={201: EmployeeFinancialTransactionSerializer},
        tags=["Financial"],
    )
    def post(self, request: Request) -> Response:
        membership = resolve_company_membership(request)
        assert membership is not None
        serializer = CreateFinancialTransactionSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        req_perm = (
            "advances.create"
            if serializer.validated_data["transaction_type"] == TransactionTypeChoices.ADVANCE
            else "bonuses.create"
        )
        _require_company_permission(membership, req_perm, request)
        tx, is_replay = create_financial_transaction(
            company=membership.company,
            actor=request.user,  # type: ignore[arg-type]
            actor_role=membership.role,
            data=serializer.validated_data,
            request=request,
        )
        payload = EmployeeFinancialTransactionSerializer(tx).data
        payload["idempotent_replay"] = is_replay
        return Response(
            payload,
            status=status.HTTP_200_OK if is_replay else status.HTTP_201_CREATED,
        )


class FinancialTransactionDetailView(APIView):
    permission_classes = [IsCompanyMember]

    @extend_schema(
        summary="Retrieve a single ADVANCE or BONUS transaction",
        responses={200: EmployeeFinancialTransactionSerializer},
        tags=["Financial"],
    )
    def get(self, request: Request, transaction_id: UUID) -> Response:
        membership = resolve_company_membership(request)
        assert membership is not None
        tx = (
            EmployeeFinancialTransaction.objects.select_related(
                "employee", "employee__primary_branch", "created_by", "reversed_by"
            )
            .filter(company=membership.company, id=transaction_id)
            .first()
        )
        if tx is None:
            raise NotFound("Financial transaction not found in this company.")
        _resolve_read_employee_scope(request, tx.employee_id)
        return Response(EmployeeFinancialTransactionSerializer(tx).data)


class FinancialTransactionReverseView(APIView):
    permission_classes = [IsCompanyAdmin]

    @extend_schema(
        summary="Reverse an ADVANCE or BONUS transaction with mandatory reason",
        request=ReverseReasonSerializer,
        tags=["Financial"],
    )
    def post(self, request: Request, transaction_id: UUID) -> Response:
        membership = resolve_company_membership(request)
        assert membership is not None
        existing_tx = EmployeeFinancialTransaction.objects.filter(
            company=membership.company, id=transaction_id
        ).first()
        if existing_tx is not None:
            req_perm = (
                "advances.create"
                if existing_tx.transaction_type == TransactionTypeChoices.ADVANCE
                else "bonuses.create"
            )
            _require_company_permission(membership, req_perm, request)
        elif not (
            has_company_permission(membership, "advances.create")
            or has_company_permission(membership, "bonuses.create")
        ):
            _require_company_permission(membership, "advances.create", request)
        serializer = ReverseReasonSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        orig, rev = reverse_financial_transaction(
            company=membership.company,
            transaction_id=transaction_id,
            actor=request.user,  # type: ignore[arg-type]
            actor_role=membership.role,
            reason=serializer.validated_data["reason"],
            request=request,
        )
        return Response(
            {
                "original_transaction": EmployeeFinancialTransactionSerializer(orig).data,
                "reversal_transaction": EmployeeFinancialTransactionSerializer(rev).data,
            }
        )


class EmployeeFinancialSummaryView(APIView):
    permission_classes = [IsCompanyMember]

    @extend_schema(
        summary="Employee money summary (advances, recovery, bonuses, salary paid/payable)",
        tags=["Financial"],
    )
    def get(self, request: Request, employee_id: UUID) -> Response:
        membership = resolve_company_membership(request)
        assert membership is not None
        scoped_id = _resolve_read_employee_scope(request, employee_id)
        assert scoped_id is not None
        data = get_employee_financial_summary(company=membership.company, employee_id=scoped_id)
        emp = data["employee"]
        return Response(
            {
                "currency_code": data["currency_code"],
                "employee": {
                    "id": str(emp.id),
                    "employee_code": emp.employee_code,
                    "full_name": emp.full_name,
                    "branch_name": emp.primary_branch.name,
                    "payment_schedule": emp.payment_schedule,
                    "employment_status": emp.employment_status,
                },
                "active_compensation": (
                    CompensationProfileSerializer(data["active_compensation"]).data
                    if data["active_compensation"]
                    else None
                ),
                "money_summary": data["money_summary"],
                "current_period": data["current_period"],
                "recent_transactions": EmployeeFinancialTransactionSerializer(
                    data["recent_transactions"], many=True
                ).data,
                "recent_payments": SalaryPaymentSerializer(
                    data["recent_payments"], many=True
                ).data,
                "payroll_records": PayrollRecordSerializer(
                    data["payroll_records"], many=True
                ).data,
            }
        )


class EmployeeAdvancesView(APIView):
    permission_classes = [IsCompanyMember]

    @extend_schema(
        summary="Retrieve employee advance totals and advance transactions",
        tags=["Financial"],
    )
    def get(self, request: Request, employee_id: UUID) -> Response:
        membership = resolve_company_membership(request)
        assert membership is not None
        scoped_id = _resolve_read_employee_scope(request, employee_id)
        assert scoped_id is not None
        emp = EmployeeProfile.objects.filter(company=membership.company, id=scoped_id).first()
        if emp is None:
            raise NotFound("Employee not found in this company.")
        totals = get_employee_advance_totals(company=membership.company, employee=emp)
        advances = EmployeeFinancialTransaction.objects.select_related(
            "employee", "employee__primary_branch", "created_by", "reversed_by"
        ).filter(
            company=membership.company,
            employee=emp,
            transaction_type=TransactionTypeChoices.ADVANCE,
        )
        return Response(
            {
                "currency_code": membership.company.currency_code,
                "employee_id": str(emp.id),
                "employee_name": emp.full_name,
                "total_advances": str(totals["total_advances"]),
                "total_recovered": str(totals["total_recovered"]),
                "outstanding_advance": str(totals["outstanding_advance"]),
                "advances": EmployeeFinancialTransactionSerializer(advances, many=True).data,
            }
        )


class SalarySummaryView(APIView):
    permission_classes = [IsCompanyMember]

    @extend_schema(
        summary="Company & employee-wise salary overview for a period",
        tags=["Financial"],
    )
    def get(self, request: Request) -> Response:
        membership = resolve_company_membership(request)
        assert membership is not None
        req_emp_id = _parse_optional_uuid(
            request.query_params.get("employee_id", ""), "employee_id"
        )
        scoped_emp_id = _resolve_read_employee_scope(request, req_emp_id)
        branch_id = _parse_optional_uuid(request.query_params.get("branch_id", ""), "branch_id")
        p_start, p_end, p_label = resolve_period_bounds(
            company=membership.company,
            month_str=request.query_params.get("month", ""),
            period_start=_parse_optional_date(
                request.query_params.get("period_start", ""), "period_start"
            ),
            period_end=_parse_optional_date(
                request.query_params.get("period_end", ""), "period_end"
            ),
        )
        payload = get_salary_overview(
            company=membership.company,
            period_start=p_start,
            period_end=p_end,
            period_label=p_label,
            branch_id=branch_id,
            employee_id=scoped_emp_id,
            search=request.query_params.get("search", ""),
        )
        return Response(payload)


class PayrollListView(APIView):
    permission_classes = [IsCompanyMember]

    @extend_schema(
        summary="List payroll records (filtered to own records for EMPLOYEE role)",
        responses={200: PayrollRecordSerializer(many=True)},
        tags=["Financial"],
    )
    def get(self, request: Request) -> Response:
        membership = resolve_company_membership(request)
        assert membership is not None
        req_emp_id = _parse_optional_uuid(
            request.query_params.get("employee_id", ""), "employee_id"
        )
        scoped_emp_id = _resolve_read_employee_scope(request, req_emp_id)
        qs = (
            PayrollRecord.objects.select_related(
                "employee", "employee__primary_branch", "finalized_by"
            )
            .prefetch_related("advance_recoveries")
            .filter(company=membership.company)
            .order_by("-period_end", "employee__full_name")
        )
        if scoped_emp_id is not None:
            qs = qs.filter(employee_id=scoped_emp_id)
        status_filter = request.query_params.get("status", "").strip().upper()
        if status_filter:
            qs = qs.filter(status=status_filter)

        paginator = StandardResultsSetPagination()
        page = paginator.paginate_queryset(qs, request, view=self)
        resp = paginator.get_paginated_response(PayrollRecordSerializer(page, many=True).data)
        resp.data["currency_code"] = membership.company.currency_code
        return resp


class PayrollPreviewView(APIView):
    permission_classes = [HasCompanyPermission]
    required_permissions = ("wages.view",)

    @extend_schema(
        summary="Preview or refresh a DRAFT payroll snapshot with proposed advance recovery",
        request=PayrollPreviewSerializer,
        responses={200: PayrollRecordSerializer},
        tags=["Financial"],
    )
    def post(self, request: Request) -> Response:
        membership = resolve_company_membership(request)
        assert membership is not None
        serializer = PayrollPreviewSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        vd = serializer.validated_data
        p_start, p_end, p_label = resolve_period_bounds(
            company=membership.company,
            month_str=vd.get("month", ""),
            period_start=vd.get("period_start"),
            period_end=vd.get("period_end"),
        )
        payroll, review = preview_payroll(
            company=membership.company,
            actor=request.user,  # type: ignore[arg-type]
            employee_id=vd["employee_id"],
            period_start=p_start,
            period_end=p_end,
            period_label=p_label,
            requested_advance_recovery=vd.get("advance_recovery_amount"),
            other_deductions=vd.get("other_deductions"),
            notes=vd.get("notes", ""),
        )
        return Response(
            {
                "currency_code": membership.company.currency_code,
                "payroll": PayrollRecordSerializer(payroll).data,
                "review": review,
            }
        )


class PayrollFinalizeView(APIView):
    permission_classes = [HasCompanyPermission]
    required_permissions = ("salary_payments.create",)

    @extend_schema(
        summary="Finalize a payroll record, posting immutable snapshot and advance recoveries",
        request=PayrollFinalizeSerializer,
        responses={200: PayrollRecordSerializer},
        tags=["Financial"],
    )
    def post(self, request: Request, payroll_id: UUID) -> Response:
        membership = resolve_company_membership(request)
        assert membership is not None
        serializer = PayrollFinalizeSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        vd = serializer.validated_data
        payroll = finalize_payroll(
            company=membership.company,
            payroll_id=payroll_id,
            actor=request.user,  # type: ignore[arg-type]
            actor_role=membership.role,
            requested_advance_recovery=vd.get("advance_recovery_amount"),
            other_deductions=vd.get("other_deductions"),
            notes=vd.get("notes"),
            request=request,
        )
        return Response(
            {
                "currency_code": membership.company.currency_code,
                "payroll": PayrollRecordSerializer(payroll).data,
            }
        )


class SalaryPaymentListCreateView(APIView):
    required_permissions = ("salary_payments.create",)

    def get_permissions(self):
        if self.request.method == "POST":
            return [HasCompanyPermission()]
        return [IsCompanyMember()]

    @extend_schema(
        summary="List salary payments (filtered to own payments for EMPLOYEE role)",
        responses={200: SalaryPaymentSerializer(many=True)},
        tags=["Financial"],
    )
    def get(self, request: Request) -> Response:
        membership = resolve_company_membership(request)
        assert membership is not None
        req_emp_id = _parse_optional_uuid(
            request.query_params.get("employee_id", ""), "employee_id"
        )
        scoped_emp_id = _resolve_read_employee_scope(request, req_emp_id)
        qs = (
            SalaryPayment.objects.select_related(
                "employee",
                "employee__primary_branch",
                "payroll_record",
                "recorded_by",
                "reversed_by",
            )
            .filter(company=membership.company)
            .order_by("-payment_date", "-created_at")
        )
        if scoped_emp_id is not None:
            qs = qs.filter(employee_id=scoped_emp_id)
        payroll_id = _parse_optional_uuid(
            request.query_params.get("payroll_record_id", ""), "payroll_record_id"
        )
        if payroll_id is not None:
            qs = qs.filter(payroll_record_id=payroll_id)

        paginator = StandardResultsSetPagination()
        page = paginator.paginate_queryset(qs, request, view=self)
        resp = paginator.get_paginated_response(SalaryPaymentSerializer(page, many=True).data)
        resp.data["currency_code"] = membership.company.currency_code
        return resp

    @extend_schema(
        summary="Record a full or partial salary payment against a finalized payroll record",
        request=CreateSalaryPaymentSerializer,
        responses={201: SalaryPaymentSerializer},
        tags=["Financial"],
    )
    def post(self, request: Request) -> Response:
        membership = resolve_company_membership(request)
        assert membership is not None
        serializer = CreateSalaryPaymentSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        payment, is_replay = create_salary_payment(
            company=membership.company,
            actor=request.user,  # type: ignore[arg-type]
            actor_role=membership.role,
            data=serializer.validated_data,
            request=request,
        )
        payload = SalaryPaymentSerializer(payment).data
        payload["idempotent_replay"] = is_replay
        return Response(
            payload,
            status=status.HTTP_200_OK if is_replay else status.HTTP_201_CREATED,
        )


class SalaryPaymentReverseView(APIView):
    permission_classes = [HasCompanyPermission]
    required_permissions = ("salary_payments.create",)

    @extend_schema(
        summary="Reverse a salary payment and restore payroll remaining payable balance",
        request=ReverseReasonSerializer,
        tags=["Financial"],
    )
    def post(self, request: Request, payment_id: UUID) -> Response:
        membership = resolve_company_membership(request)
        assert membership is not None
        serializer = ReverseReasonSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        orig, rev = reverse_salary_payment(
            company=membership.company,
            payment_id=payment_id,
            actor=request.user,  # type: ignore[arg-type]
            actor_role=membership.role,
            reason=serializer.validated_data["reason"],
            request=request,
        )
        return Response(
            {
                "original_payment": SalaryPaymentSerializer(orig).data,
                "reversal_payment": SalaryPaymentSerializer(rev).data,
            }
        )


class AdminDashboardSummaryView(APIView):
    permission_classes = [HasCompanyPermission]
    required_permissions = ("reports.view",)

    @extend_schema(
        summary=(
            "Consolidated Admin Home Dashboard summary "
            "(workforce, attendance, wages, pending attention)"
        ),
        tags=["Admin Dashboard"],
    )
    def get(self, request: Request) -> Response:
        membership = resolve_company_membership(request)
        assert membership is not None

        branch_id = _parse_optional_uuid(request.query_params.get("branch_id", ""), "branch_id")
        month_str = request.query_params.get("month", "").strip()
        if month_str:
            try:
                yr_s, mn_s = month_str.split("-")
                date(int(yr_s), int(mn_s), 1)
            except Exception as exc:
                raise ValidationError(
                    {"month": ["Use YYYY-MM month format (e.g. 2026-12)."]}
                ) from exc

        raw_payload = get_admin_dashboard_summary(
            company=membership.company,
            actor=request.user,  # type: ignore[arg-type]
            actor_role=membership.role,
            branch_id=branch_id,
            month_str=month_str,
        )
        attendance_rows = []
        for row in raw_payload.get("today_attendance", []):
            item = dict(row)
            photo_path = item.pop("profile_photo_path", None)
            item["profile_photo_url"] = (
                request.build_absolute_uri(photo_path) if photo_path else None
            )
            attendance_rows.append(item)

        response_payload = {**raw_payload, "today_attendance": attendance_rows}
        return Response(response_payload, status=status.HTTP_200_OK)
