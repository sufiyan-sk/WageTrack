from uuid import UUID

from drf_spectacular.utils import extend_schema
from rest_framework import status
from rest_framework.exceptions import ValidationError
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.permissions import HasCompanyPermission, resolve_company_membership
from apps.common.pagination import StandardResultsSetPagination
from apps.employees.serializers import (
    EmployeeCreateSerializer,
    EmployeeDetailSerializer,
    EmployeeEmploymentHistorySerializer,
    EmployeeListSerializer,
    EmployeeStatusUpdateSerializer,
    EmployeeUpdateSerializer,
)
from apps.employees.services import (
    create_employee,
    get_company_employee,
    list_employee_history,
    list_employees,
    update_employee,
    update_employee_status,
)


def _parse_optional_uuid(raw: str) -> UUID | None:
    if not raw.strip():
        return None
    try:
        return UUID(raw.strip())
    except ValueError as exc:
        raise ValidationError({"branch_id": ["Invalid branch UUID."]}) from exc


class EmployeeListCreateView(APIView):
    permission_classes = [HasCompanyPermission]
    required_permissions_by_method = {
        "GET": ("employees.view",),
        "POST": ("employees.create",),
    }
    parser_classes = [JSONParser, MultiPartParser, FormParser]

    @extend_schema(
        summary="List company employees with search, branch, and status filters",
        responses={200: EmployeeListSerializer(many=True)},
        tags=["Employees"],
    )
    def get(self, request: Request) -> Response:
        membership = resolve_company_membership(request)
        assert membership is not None
        branch_id = _parse_optional_uuid(request.query_params.get("branch_id", ""))
        qs = list_employees(
            company=membership.company,
            search=request.query_params.get("search", ""),
            branch_id=branch_id,
            status_filter=request.query_params.get("status", ""),
            department=request.query_params.get("department", ""),
            ordering=request.query_params.get("ordering", "full_name"),
        )
        paginator = StandardResultsSetPagination()
        page = paginator.paginate_queryset(qs, request, view=self)
        serializer = EmployeeListSerializer(page, many=True, context={"request": request})
        return paginator.get_paginated_response(serializer.data)

    @extend_schema(
        summary="Create a new employee profile and branch assignments",
        request=EmployeeCreateSerializer,
        responses={201: EmployeeDetailSerializer},
        tags=["Employees"],
    )
    def post(self, request: Request) -> Response:
        membership = resolve_company_membership(request)
        assert membership is not None
        serializer = EmployeeCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        employee = create_employee(
            company=membership.company,
            actor=request.user,  # type: ignore[arg-type]
            actor_role=membership.role,
            data=serializer.validated_data,
            request=request,
        )
        return Response(
            EmployeeDetailSerializer(employee, context={"request": request}).data,
            status=status.HTTP_201_CREATED,
        )


class EmployeeDetailView(APIView):
    permission_classes = [HasCompanyPermission]
    required_permissions_by_method = {
        "GET": ("employees.view",),
        "PATCH": ("employees.edit",),
        "PUT": ("employees.edit",),
    }
    parser_classes = [JSONParser, MultiPartParser, FormParser]

    @extend_schema(
        summary="Retrieve full employee profile and employment history",
        responses={200: EmployeeDetailSerializer},
        tags=["Employees"],
    )
    def get(self, request: Request, employee_id: UUID) -> Response:
        membership = resolve_company_membership(request)
        assert membership is not None
        employee = get_company_employee(company=membership.company, employee_id=employee_id)
        return Response(
            EmployeeDetailSerializer(employee, context={"request": request}).data,
            status=status.HTTP_200_OK,
        )

    @extend_schema(
        summary="Update employee profile details and branch assignments",
        request=EmployeeUpdateSerializer,
        responses={200: EmployeeDetailSerializer},
        tags=["Employees"],
    )
    def patch(self, request: Request, employee_id: UUID) -> Response:
        membership = resolve_company_membership(request)
        assert membership is not None
        serializer = EmployeeUpdateSerializer(data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        employee = update_employee(
            company=membership.company,
            employee_id=employee_id,
            actor=request.user,  # type: ignore[arg-type]
            actor_role=membership.role,
            data=serializer.validated_data,
            request=request,
        )
        return Response(
            EmployeeDetailSerializer(employee, context={"request": request}).data,
            status=status.HTTP_200_OK,
        )


class EmployeeStatusView(APIView):
    permission_classes = [HasCompanyPermission]
    required_permissions = ("employees.delete",)

    @extend_schema(
        summary="Activate, deactivate, or terminate an employee",
        request=EmployeeStatusUpdateSerializer,
        responses={200: EmployeeDetailSerializer},
        tags=["Employees"],
    )
    def patch(self, request: Request, employee_id: UUID) -> Response:
        membership = resolve_company_membership(request)
        assert membership is not None
        serializer = EmployeeStatusUpdateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        employee = update_employee_status(
            company=membership.company,
            employee_id=employee_id,
            new_status=serializer.validated_data["status"],
            reason=serializer.validated_data.get("reason", ""),
            effective_date=serializer.validated_data["effective_date"],
            actor=request.user,  # type: ignore[arg-type]
            actor_role=membership.role,
            request=request,
        )
        return Response(
            EmployeeDetailSerializer(employee, context={"request": request}).data,
            status=status.HTTP_200_OK,
        )


class EmployeeHistoryView(APIView):
    permission_classes = [HasCompanyPermission]
    required_permissions = ("employees.view",)

    @extend_schema(
        summary="List employment history events for an employee",
        responses={200: EmployeeEmploymentHistorySerializer(many=True)},
        tags=["Employees"],
    )
    def get(self, request: Request, employee_id: UUID) -> Response:
        membership = resolve_company_membership(request)
        assert membership is not None
        qs = list_employee_history(company=membership.company, employee_id=employee_id)
        paginator = StandardResultsSetPagination()
        page = paginator.paginate_queryset(qs, request, view=self)
        serializer = EmployeeEmploymentHistorySerializer(page, many=True)
        return paginator.get_paginated_response(serializer.data)
