from uuid import UUID

from drf_spectacular.utils import extend_schema
from rest_framework import status
from rest_framework.exceptions import PermissionDenied
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.models import RoleChoices
from apps.accounts.permissions import (
    HasCompanyPermission,
    IsCompanyMember,
    IsFullAuthenticatedUser,
    resolve_company_membership,
)
from apps.common.pagination import StandardResultsSetPagination
from apps.companies.serializers import (
    BranchSerializer,
    BranchWriteSerializer,
    CompanyCreateSerializer,
    CompanySerializer,
    CompanyUpdateSerializer,
)
from apps.companies.services import (
    create_branch,
    create_company_for_user,
    get_company_branch,
    get_enriched_company,
    list_company_branches,
    list_user_companies,
    update_branch,
    update_company_profile,
)


class CompanyListCreateView(APIView):
    permission_classes = [IsFullAuthenticatedUser]
    parser_classes = [JSONParser, MultiPartParser, FormParser]

    @extend_schema(
        summary="List companies accessible to the authenticated user",
        responses={200: CompanySerializer(many=True)},
        tags=["Company Management"],
    )
    def get(self, request: Request) -> Response:
        qs = list_user_companies(request.user)  # type: ignore[arg-type]
        paginator = StandardResultsSetPagination()
        page = paginator.paginate_queryset(qs, request, view=self)
        serializer = CompanySerializer(page, many=True, context={"request": request})
        return paginator.get_paginated_response(serializer.data)

    @extend_schema(
        summary="Create a new company workspace",
        request=CompanyCreateSerializer,
        responses={201: CompanySerializer},
        tags=["Company Management"],
    )
    def post(self, request: Request) -> Response:
        if getattr(request.user, "role", None) == RoleChoices.EMPLOYEE:
            raise PermissionDenied("Employees cannot create companies.")
        serializer = CompanyCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        company = create_company_for_user(
            user=request.user,  # type: ignore[arg-type]
            data=serializer.validated_data,
            request=request,
        )
        return Response(
            CompanySerializer(company, context={"request": request}).data,
            status=status.HTTP_201_CREATED,
        )


class CurrentCompanyDetailView(APIView):
    parser_classes = [JSONParser, MultiPartParser, FormParser]
    required_permissions = ("company.settings.manage",)

    def get_permissions(self):
        if self.request.method in ("PATCH", "PUT"):
            return [HasCompanyPermission()]
        return [IsCompanyMember()]

    @extend_schema(
        summary="Get details, settings, and attendance policy of active company",
        responses={200: CompanySerializer},
        tags=["Company Management"],
    )
    def get(self, request: Request) -> Response:
        membership = resolve_company_membership(request)
        assert membership is not None
        company = get_enriched_company(membership.company_id)
        return Response(
            CompanySerializer(company, context={"request": request}).data,
            status=status.HTTP_200_OK,
        )

    @extend_schema(
        summary="Update current company details, timezone, currency, and policies",
        request=CompanyUpdateSerializer,
        responses={200: CompanySerializer},
        tags=["Company Management"],
    )
    def patch(self, request: Request) -> Response:
        membership = resolve_company_membership(request)
        assert membership is not None
        serializer = CompanyUpdateSerializer(data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        company = update_company_profile(
            company=membership.company,
            actor=request.user,  # type: ignore[arg-type]
            actor_role=membership.role,
            data=serializer.validated_data,
            request=request,
        )
        return Response(
            CompanySerializer(company, context={"request": request}).data,
            status=status.HTTP_200_OK,
        )


class BranchListCreateView(APIView):
    required_permissions = ("company.settings.manage",)

    def get_permissions(self):
        if self.request.method == "POST":
            return [HasCompanyPermission()]
        return [IsCompanyMember()]

    @extend_schema(
        summary="List company branches with filtering and search",
        responses={200: BranchSerializer(many=True)},
        tags=["Branch Management"],
    )
    def get(self, request: Request) -> Response:
        membership = resolve_company_membership(request)
        assert membership is not None
        qs = list_company_branches(
            company=membership.company,
            user=request.user,  # type: ignore[arg-type]
            membership=membership,
            status_filter=request.query_params.get("status", ""),
            is_active_filter=request.query_params.get("is_active", ""),
            search=request.query_params.get("search", ""),
        )
        paginator = StandardResultsSetPagination()
        page = paginator.paginate_queryset(qs, request, view=self)
        serializer = BranchSerializer(page, many=True)
        return paginator.get_paginated_response(serializer.data)

    @extend_schema(
        summary="Create a new branch inside the active company",
        request=BranchWriteSerializer,
        responses={201: BranchSerializer},
        tags=["Branch Management"],
    )
    def post(self, request: Request) -> Response:
        membership = resolve_company_membership(request)
        assert membership is not None
        serializer = BranchWriteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        branch = create_branch(
            company=membership.company,
            actor=request.user,  # type: ignore[arg-type]
            actor_role=membership.role,
            data=serializer.validated_data,
            request=request,
        )
        return Response(BranchSerializer(branch).data, status=status.HTTP_201_CREATED)


class BranchDetailView(APIView):
    required_permissions = ("company.settings.manage",)

    def get_permissions(self):
        if self.request.method in ("PATCH", "PUT"):
            return [HasCompanyPermission()]
        return [IsCompanyMember()]

    @extend_schema(
        summary="Retrieve branch details",
        responses={200: BranchSerializer},
        tags=["Branch Management"],
    )
    def get(self, request: Request, branch_id: UUID) -> Response:
        membership = resolve_company_membership(request)
        assert membership is not None
        branch = get_company_branch(company=membership.company, branch_id=branch_id)
        return Response(BranchSerializer(branch).data, status=status.HTTP_200_OK)

    @extend_schema(
        summary="Update branch details, coordinates, or active status",
        request=BranchWriteSerializer,
        responses={200: BranchSerializer},
        tags=["Branch Management"],
    )
    def patch(self, request: Request, branch_id: UUID) -> Response:
        membership = resolve_company_membership(request)
        assert membership is not None
        serializer = BranchWriteSerializer(data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        branch = update_branch(
            company=membership.company,
            branch_id=branch_id,
            actor=request.user,  # type: ignore[arg-type]
            actor_role=membership.role,
            data=serializer.validated_data,
            request=request,
        )
        return Response(BranchSerializer(branch).data, status=status.HTTP_200_OK)
