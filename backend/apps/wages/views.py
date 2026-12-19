from datetime import date
from uuid import UUID

from drf_spectacular.utils import extend_schema
from rest_framework import status
from rest_framework.exceptions import ValidationError
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.permissions import IsCompanyAdmin, resolve_company_membership
from apps.attendance.services import get_company_attendance_record
from apps.common.pagination import StandardResultsSetPagination
from apps.employees.services import get_company_employee
from apps.wages.models import WageTypeChoices
from apps.wages.serializers import (
    BonusDeductionCreateSerializer,
    CompensationProfileCreateSerializer,
    CompensationProfileSerializer,
    CompensationProfileUpdateSerializer,
    WageGenerateSerializer,
    WageLedgerEntrySerializer,
    WageRecalculateSerializer,
)
from apps.wages.services import (
    compute_ledger_totals,
    create_bonus_or_deduction_entry,
    create_compensation_profile,
    generate_wages,
    get_compensation_profile,
    get_employee_compensation_overview,
    get_employee_wage_summary,
    list_compensation_profiles,
    list_outstanding_wages,
    list_wage_entries,
    recalculate_wages_for_attendance_correction,
    update_compensation_profile,
)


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


class CompensationListCreateView(APIView):
    permission_classes = [IsCompanyAdmin]

    @extend_schema(
        summary="List company compensation profiles (active and historical)",
        responses={200: CompensationProfileSerializer(many=True)},
        tags=["Compensation"],
    )
    def get(self, request: Request) -> Response:
        membership = resolve_company_membership(request)
        assert membership is not None
        employee_id = _parse_optional_uuid(
            request.query_params.get("employee_id", ""),
            "employee_id",
        )
        active_only = request.query_params.get("active_only", "").lower() in {"true", "1", "yes"}
        qs = list_compensation_profiles(
            company=membership.company,
            employee_id=employee_id,
            compensation_type=request.query_params.get("compensation_type", ""),
            active_only=active_only,
        )
        paginator = StandardResultsSetPagination()
        page = paginator.paginate_queryset(qs, request, view=self)
        serializer = CompensationProfileSerializer(page, many=True)
        return paginator.get_paginated_response(serializer.data)

    @extend_schema(
        summary="Create a new effective-dated compensation profile",
        request=CompensationProfileCreateSerializer,
        responses={201: CompensationProfileSerializer},
        tags=["Compensation"],
    )
    def post(self, request: Request) -> Response:
        membership = resolve_company_membership(request)
        assert membership is not None
        serializer = CompensationProfileCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        profile = create_compensation_profile(
            company=membership.company,
            actor=request.user,  # type: ignore[arg-type]
            actor_role=membership.role,
            data=serializer.validated_data,
            request=request,
        )
        return Response(
            CompensationProfileSerializer(profile).data,
            status=status.HTTP_201_CREATED,
        )


class CompensationDetailView(APIView):
    permission_classes = [IsCompanyAdmin]

    @extend_schema(
        summary="Retrieve a compensation profile by ID",
        responses={200: CompensationProfileSerializer},
        tags=["Compensation"],
    )
    def get(self, request: Request, profile_id: UUID) -> Response:
        membership = resolve_company_membership(request)
        assert membership is not None
        profile = get_compensation_profile(company=membership.company, profile_id=profile_id)
        return Response(CompensationProfileSerializer(profile).data)

    @extend_schema(
        summary="Edit an unused active compensation profile in place (blocked once wages exist)",
        request=CompensationProfileUpdateSerializer,
        responses={200: CompensationProfileSerializer},
        tags=["Compensation"],
    )
    def patch(self, request: Request, profile_id: UUID) -> Response:
        membership = resolve_company_membership(request)
        assert membership is not None
        serializer = CompensationProfileUpdateSerializer(data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        profile = update_compensation_profile(
            company=membership.company,
            profile_id=profile_id,
            actor=request.user,  # type: ignore[arg-type]
            actor_role=membership.role,
            data=serializer.validated_data,
            request=request,
        )
        return Response(CompensationProfileSerializer(profile).data)


class EmployeeCompensationView(APIView):
    permission_classes = [IsCompanyAdmin]

    @extend_schema(
        summary="Retrieve employee current and historical compensation profiles",
        responses={200: CompensationProfileSerializer(many=True)},
        tags=["Compensation"],
    )
    def get(self, request: Request, employee_id: UUID) -> Response:
        membership = resolve_company_membership(request)
        assert membership is not None
        overview = get_employee_compensation_overview(
            company=membership.company,
            employee_id=employee_id,
        )
        emp = overview["employee"]
        return Response(
            {
                "employee": {
                    "id": str(emp.id),
                    "employee_code": emp.employee_code,
                    "full_name": emp.full_name,
                    "branch_name": emp.primary_branch.name,
                    "payment_schedule": emp.payment_schedule,
                    "employment_status": emp.employment_status,
                },
                "current_profile": (
                    CompensationProfileSerializer(overview["current_profile"]).data
                    if overview["current_profile"]
                    else None
                ),
                "history": CompensationProfileSerializer(overview["profiles"], many=True).data,
            }
        )


class WageLedgerListView(APIView):
    permission_classes = [IsCompanyAdmin]

    @extend_schema(
        summary="List company-wide employee wage ledger entries with filters and summary totals",
        responses={200: WageLedgerEntrySerializer(many=True)},
        tags=["Wages"],
    )
    def get(self, request: Request) -> Response:
        membership = resolve_company_membership(request)
        assert membership is not None
        company = membership.company

        employee_id = _parse_optional_uuid(
            request.query_params.get("employee_id", ""),
            "employee_id",
        )
        branch_id = _parse_optional_uuid(request.query_params.get("branch_id", ""), "branch_id")
        date_from = _parse_optional_date(request.query_params.get("date_from", ""), "date_from")
        date_to = _parse_optional_date(request.query_params.get("date_to", ""), "date_to")

        qs = list_wage_entries(
            company=company,
            employee_id=employee_id,
            branch_id=branch_id,
            wage_type=request.query_params.get("wage_type", ""),
            direction=request.query_params.get("direction", ""),
            status_filter=request.query_params.get("status", ""),
            date_from=date_from,
            date_to=date_to,
            search=request.query_params.get("search", ""),
        )
        summary = compute_ledger_totals(qs)

        paginator = StandardResultsSetPagination()
        page = paginator.paginate_queryset(qs, request, view=self)
        serializer = WageLedgerEntrySerializer(page, many=True)
        resp = paginator.get_paginated_response(serializer.data)
        resp.data["currency_code"] = company.currency_code
        resp.data["summary"] = summary
        return resp


class WageGenerateView(APIView):
    permission_classes = [IsCompanyAdmin]

    @extend_schema(
        summary="Generate daily, hourly, or monthly wages into the append-only wage ledger",
        request=WageGenerateSerializer,
        responses={201: WageLedgerEntrySerializer(many=True)},
        tags=["Wages"],
    )
    def post(self, request: Request) -> Response:
        membership = resolve_company_membership(request)
        assert membership is not None
        serializer = WageGenerateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        result = generate_wages(
            company=membership.company,
            actor=request.user,  # type: ignore[arg-type]
            actor_role=membership.role,
            data=serializer.validated_data,
            request=request,
        )
        http_status = (
            status.HTTP_201_CREATED if result["generated_count"] > 0 else status.HTTP_200_OK
        )
        return Response(
            {
                "generated_count": result["generated_count"],
                "skipped_duplicate_count": result["skipped_duplicate_count"],
                "skipped_zero_count": result["skipped_zero_count"],
                "missing_compensation_employee_ids": result["missing_compensation_employee_ids"],
                "results": WageLedgerEntrySerializer(result["entries"], many=True).data,
            },
            status=http_status,
        )


class WageOutstandingListView(APIView):
    permission_classes = [IsCompanyAdmin]

    @extend_schema(
        summary="Get employee-wise earned, paid, and outstanding balances",
        tags=["Wages"],
    )
    def get(self, request: Request) -> Response:
        membership = resolve_company_membership(request)
        assert membership is not None
        branch_id = _parse_optional_uuid(request.query_params.get("branch_id", ""), "branch_id")
        payload = list_outstanding_wages(
            company=membership.company,
            branch_id=branch_id,
            search=request.query_params.get("search", ""),
        )
        return Response(payload)


class EmployeeWageSummaryView(APIView):
    permission_classes = [IsCompanyAdmin]

    @extend_schema(
        summary="Retrieve employee wage profile, totals, and paginated wage ledger entries",
        responses={200: WageLedgerEntrySerializer(many=True)},
        tags=["Wages"],
    )
    def get(self, request: Request, employee_id: UUID) -> Response:
        membership = resolve_company_membership(request)
        assert membership is not None
        company = membership.company

        date_from = _parse_optional_date(request.query_params.get("date_from", ""), "date_from")
        date_to = _parse_optional_date(request.query_params.get("date_to", ""), "date_to")

        emp, current_profile, totals, entries_qs = get_employee_wage_summary(
            company=company,
            employee_id=employee_id,
            date_from=date_from,
            date_to=date_to,
        )

        paginator = StandardResultsSetPagination()
        page = paginator.paginate_queryset(entries_qs, request, view=self)
        serializer = WageLedgerEntrySerializer(page, many=True)
        resp = paginator.get_paginated_response(serializer.data)
        resp.data["currency_code"] = company.currency_code
        resp.data["employee"] = {
            "id": str(emp.id),
            "employee_code": emp.employee_code,
            "full_name": emp.full_name,
            "branch_name": emp.primary_branch.name,
            "payment_schedule": emp.payment_schedule,
            "employment_status": emp.employment_status,
        }
        resp.data["current_compensation"] = (
            CompensationProfileSerializer(current_profile).data if current_profile else None
        )
        resp.data["summary"] = totals["all_time"]
        resp.data["period_summary"] = totals["period"]
        return resp


class WageBonusCreateView(APIView):
    permission_classes = [IsCompanyAdmin]

    @extend_schema(
        summary="Create a bonus credit entry in the wage ledger",
        request=BonusDeductionCreateSerializer,
        responses={201: WageLedgerEntrySerializer},
        tags=["Wages"],
    )
    def post(self, request: Request) -> Response:
        membership = resolve_company_membership(request)
        assert membership is not None
        serializer = BonusDeductionCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        entry = create_bonus_or_deduction_entry(
            company=membership.company,
            actor=request.user,  # type: ignore[arg-type]
            actor_role=membership.role,
            entry_kind=WageTypeChoices.BONUS,
            data=serializer.validated_data,
            request=request,
        )
        return Response(WageLedgerEntrySerializer(entry).data, status=status.HTTP_201_CREATED)


class WageDeductionCreateView(APIView):
    permission_classes = [IsCompanyAdmin]

    @extend_schema(
        summary="Create a deduction debit entry in the wage ledger",
        request=BonusDeductionCreateSerializer,
        responses={201: WageLedgerEntrySerializer},
        tags=["Wages"],
    )
    def post(self, request: Request) -> Response:
        membership = resolve_company_membership(request)
        assert membership is not None
        serializer = BonusDeductionCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        entry = create_bonus_or_deduction_entry(
            company=membership.company,
            actor=request.user,  # type: ignore[arg-type]
            actor_role=membership.role,
            entry_kind=WageTypeChoices.DEDUCTION,
            data=serializer.validated_data,
            request=request,
        )
        return Response(WageLedgerEntrySerializer(entry).data, status=status.HTTP_201_CREATED)


class WageRecalculateView(APIView):
    permission_classes = [IsCompanyAdmin]

    @extend_schema(
        summary="Recalculate wages for an attendance record via controlled adjustment entry",
        request=WageRecalculateSerializer,
        responses={200: WageLedgerEntrySerializer(many=True)},
        tags=["Wages"],
    )
    def post(self, request: Request) -> Response:
        membership = resolve_company_membership(request)
        assert membership is not None
        serializer = WageRecalculateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        record = get_company_attendance_record(
            company=membership.company,
            attendance_id=serializer.validated_data["attendance_record_id"],
        )
        get_company_employee(company=membership.company, employee_id=record.employee_id)
        adjustments = recalculate_wages_for_attendance_correction(
            company=membership.company,
            attendance_record=record,
            actor=request.user,  # type: ignore[arg-type]
            actor_role=membership.role,
            reason=serializer.validated_data.get("reason", ""),
            request=request,
        )
        return Response(
            {
                "adjustments_created": len(adjustments),
                "results": WageLedgerEntrySerializer(adjustments, many=True).data,
            }
        )
