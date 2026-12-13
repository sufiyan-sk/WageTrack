from datetime import date
from uuid import UUID

from drf_spectacular.utils import extend_schema
from rest_framework import status
from rest_framework.exceptions import ValidationError
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.permissions import IsCompanyAdmin, resolve_company_membership
from apps.common.pagination import StandardResultsSetPagination
from apps.employees.services import get_company_employee
from apps.payments.serializers import (
    AdvanceApproveSerializer,
    AdvanceCreateSerializer,
    AdvanceRecoverSerializer,
    AdvanceRequestSerializer,
    PaymentCreateSerializer,
    PaymentReverseSerializer,
    PaymentTransactionSerializer,
)
from apps.payments.services import (
    approve_or_reject_advance,
    compute_advance_summary,
    compute_payment_totals,
    create_advance_request,
    create_payment,
    get_company_payment,
    get_employee_outstanding_overview,
    list_advances,
    list_payments,
    recover_advance_via_deduction,
    reverse_payment,
)
from apps.wages.serializers import WageLedgerEntrySerializer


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


class PaymentListCreateView(APIView):
    permission_classes = [IsCompanyAdmin]

    @extend_schema(
        summary="List company payment history with filters and disbursement totals",
        responses={200: PaymentTransactionSerializer(many=True)},
        tags=["Payments"],
    )
    def get(self, request: Request) -> Response:
        membership = resolve_company_membership(request)
        assert membership is not None
        company = membership.company

        qs = list_payments(
            company=company,
            employee_id=_parse_optional_uuid(
                request.query_params.get("employee_id", ""), "employee_id"
            ),
            branch_id=_parse_optional_uuid(request.query_params.get("branch_id", ""), "branch_id"),
            payment_type=request.query_params.get("payment_type", ""),
            payment_method=request.query_params.get("payment_method", ""),
            status_filter=request.query_params.get("status", ""),
            date_from=_parse_optional_date(request.query_params.get("date_from", ""), "date_from"),
            date_to=_parse_optional_date(request.query_params.get("date_to", ""), "date_to"),
            search=request.query_params.get("search", ""),
        )
        summary = compute_payment_totals(qs)

        paginator = StandardResultsSetPagination()
        page = paginator.paginate_queryset(qs, request, view=self)
        serializer = PaymentTransactionSerializer(page, many=True)
        resp = paginator.get_paginated_response(serializer.data)
        resp.data["currency_code"] = company.currency_code
        resp.data["summary"] = summary
        return resp

    @extend_schema(
        summary=(
            "Create an idempotent wage/salary/advance/bonus payment "
            "with FIFO or manual allocation"
        ),
        request=PaymentCreateSerializer,
        responses={201: PaymentTransactionSerializer},
        tags=["Payments"],
    )
    def post(self, request: Request) -> Response:
        membership = resolve_company_membership(request)
        assert membership is not None
        serializer = PaymentCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        tx, is_replay = create_payment(
            company=membership.company,
            actor=request.user,  # type: ignore[arg-type]
            actor_role=membership.role,
            data=serializer.validated_data,
            request=request,
        )
        payload = PaymentTransactionSerializer(tx).data
        payload["idempotent_replay"] = is_replay
        payload["currency_code"] = membership.company.currency_code
        return Response(
            payload,
            status=status.HTTP_200_OK if is_replay else status.HTTP_201_CREATED,
        )


class PaymentDetailView(APIView):
    permission_classes = [IsCompanyAdmin]

    @extend_schema(
        summary="Retrieve full payment receipt and allocation breakdown",
        responses={200: PaymentTransactionSerializer},
        tags=["Payments"],
    )
    def get(self, request: Request, payment_id: UUID) -> Response:
        membership = resolve_company_membership(request)
        assert membership is not None
        tx = get_company_payment(company=membership.company, payment_id=payment_id)
        payload = PaymentTransactionSerializer(tx).data
        payload["currency_code"] = membership.company.currency_code
        payload["company_name"] = membership.company.name
        return Response(payload)


class PaymentReverseView(APIView):
    permission_classes = [IsCompanyAdmin]

    @extend_schema(
        summary="Reverse a posted payment transaction cleanly and restore wage allocations",
        request=PaymentReverseSerializer,
        responses={200: PaymentTransactionSerializer},
        tags=["Payments"],
    )
    def post(self, request: Request, payment_id: UUID) -> Response:
        membership = resolve_company_membership(request)
        assert membership is not None
        serializer = PaymentReverseSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        orig, reversal = reverse_payment(
            company=membership.company,
            payment_id=payment_id,
            actor=request.user,  # type: ignore[arg-type]
            actor_role=membership.role,
            reason=serializer.validated_data["reason"],
            request=request,
        )
        return Response(
            {
                "original_payment": PaymentTransactionSerializer(orig).data,
                "reversal_transaction": PaymentTransactionSerializer(reversal).data,
            }
        )


class EmployeePaymentHistoryView(APIView):
    permission_classes = [IsCompanyAdmin]

    @extend_schema(
        summary="List payment history for a single employee",
        responses={200: PaymentTransactionSerializer(many=True)},
        tags=["Payments"],
    )
    def get(self, request: Request, employee_id: UUID) -> Response:
        membership = resolve_company_membership(request)
        assert membership is not None
        emp = get_company_employee(company=membership.company, employee_id=employee_id)
        qs = list_payments(company=membership.company, employee_id=emp.id)
        summary = compute_payment_totals(qs)

        paginator = StandardResultsSetPagination()
        page = paginator.paginate_queryset(qs, request, view=self)
        serializer = PaymentTransactionSerializer(page, many=True)
        resp = paginator.get_paginated_response(serializer.data)
        resp.data["currency_code"] = membership.company.currency_code
        resp.data["summary"] = summary
        return resp


class EmployeeOutstandingDetailView(APIView):
    permission_classes = [IsCompanyAdmin]

    @extend_schema(
        summary="Get employee earned/paid/outstanding balances, unpaid ledger items, and advances",
        tags=["Payments"],
    )
    def get(self, request: Request, employee_id: UUID) -> Response:
        membership = resolve_company_membership(request)
        assert membership is not None
        overview = get_employee_outstanding_overview(
            company=membership.company,
            employee_id=employee_id,
        )
        emp = overview["employee"]
        return Response(
            {
                "currency_code": overview["currency_code"],
                "employee": {
                    "id": str(emp.id),
                    "employee_code": emp.employee_code,
                    "full_name": emp.full_name,
                    "branch_name": emp.primary_branch.name,
                    "payment_schedule": emp.payment_schedule,
                    "employment_status": emp.employment_status,
                },
                "summary": overview["summary"],
                "unpaid_entries": WageLedgerEntrySerializer(
                    overview["unpaid_entries"], many=True
                ).data,
                "advances": AdvanceRequestSerializer(overview["advances"], many=True).data,
            }
        )


class AdvanceListCreateView(APIView):
    permission_classes = [IsCompanyAdmin]

    @extend_schema(
        summary="List company advance requests and outstanding advance balances",
        responses={200: AdvanceRequestSerializer(many=True)},
        tags=["Advances"],
    )
    def get(self, request: Request) -> Response:
        membership = resolve_company_membership(request)
        assert membership is not None
        qs = list_advances(
            company=membership.company,
            employee_id=_parse_optional_uuid(
                request.query_params.get("employee_id", ""), "employee_id"
            ),
            status_filter=request.query_params.get("status", ""),
            search=request.query_params.get("search", ""),
        )
        summary = compute_advance_summary(qs)

        paginator = StandardResultsSetPagination()
        page = paginator.paginate_queryset(qs, request, view=self)
        serializer = AdvanceRequestSerializer(page, many=True)
        resp = paginator.get_paginated_response(serializer.data)
        resp.data["currency_code"] = membership.company.currency_code
        resp.data["summary"] = summary
        return resp

    @extend_schema(
        summary="Create an employee salary/wage advance request",
        request=AdvanceCreateSerializer,
        responses={201: AdvanceRequestSerializer},
        tags=["Advances"],
    )
    def post(self, request: Request) -> Response:
        membership = resolve_company_membership(request)
        assert membership is not None
        serializer = AdvanceCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        adv = create_advance_request(
            company=membership.company,
            actor=request.user,  # type: ignore[arg-type]
            actor_role=membership.role,
            data=serializer.validated_data,
            request=request,
        )
        return Response(AdvanceRequestSerializer(adv).data, status=status.HTTP_201_CREATED)


class AdvanceApproveView(APIView):
    permission_classes = [IsCompanyAdmin]

    @extend_schema(
        summary="Approve or reject a pending advance request",
        request=AdvanceApproveSerializer,
        responses={200: AdvanceRequestSerializer},
        tags=["Advances"],
    )
    def post(self, request: Request, advance_id: UUID) -> Response:
        membership = resolve_company_membership(request)
        assert membership is not None
        serializer = AdvanceApproveSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        adv = approve_or_reject_advance(
            company=membership.company,
            advance_id=advance_id,
            actor=request.user,  # type: ignore[arg-type]
            actor_role=membership.role,
            data=serializer.validated_data,
            request=request,
        )
        return Response(AdvanceRequestSerializer(adv).data)


class AdvanceRecoverView(APIView):
    permission_classes = [IsCompanyAdmin]

    @extend_schema(
        summary="Recover a disbursed advance via an approved deduction entry in the wage ledger",
        request=AdvanceRecoverSerializer,
        responses={200: AdvanceRequestSerializer},
        tags=["Advances"],
    )
    def post(self, request: Request, advance_id: UUID) -> Response:
        membership = resolve_company_membership(request)
        assert membership is not None
        serializer = AdvanceRecoverSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        adv = recover_advance_via_deduction(
            company=membership.company,
            advance_id=advance_id,
            actor=request.user,  # type: ignore[arg-type]
            actor_role=membership.role,
            data=serializer.validated_data,
            request=request,
        )
        return Response(AdvanceRequestSerializer(adv).data)
