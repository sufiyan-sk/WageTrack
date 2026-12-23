from uuid import UUID

from drf_spectacular.utils import extend_schema
from rest_framework import status
from rest_framework.exceptions import ValidationError
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.permissions import HasCompanyPermission, resolve_company_membership
from apps.common.pagination import StandardResultsSetPagination
from apps.wages.serializers import (
    CompensationProfileCreateSerializer,
    CompensationProfileSerializer,
    CompensationProfileUpdateSerializer,
)
from apps.wages.services import (
    create_compensation_profile,
    get_compensation_profile,
    get_employee_compensation_overview,
    list_compensation_profiles,
    update_compensation_profile,
)


def _parse_optional_uuid(raw: str, field: str) -> UUID | None:
    if not raw.strip():
        return None
    try:
        return UUID(raw.strip())
    except ValueError as exc:
        raise ValidationError({field: [f"Invalid {field} UUID."]}) from exc


class CompensationListCreateView(APIView):
    permission_classes = [HasCompanyPermission]
    required_permissions = ("wages.view",)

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
    permission_classes = [HasCompanyPermission]
    required_permissions = ("wages.view",)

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
        summary="Edit an active compensation profile before finalized payroll depends on it",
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
    permission_classes = [HasCompanyPermission]
    required_permissions = ("wages.view",)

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
