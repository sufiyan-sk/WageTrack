"""Support, bug report, and feature suggestion views."""

from drf_spectacular.utils import extend_schema
from rest_framework import status
from rest_framework.exceptions import PermissionDenied
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.permissions import IsCompanyMember, resolve_company_membership
from apps.accounts.serializers import CreateSupportReportSerializer, SupportReportSerializer
from apps.accounts.services.support_service import (
    create_support_report,
    list_company_user_support_reports,
)


class SupportReportListCreateView(APIView):
    permission_classes = [IsCompanyMember]
    parser_classes = [JSONParser, MultiPartParser, FormParser]

    @extend_schema(
        summary="List bug reports and feature feedback submitted by the current user",
        responses={200: SupportReportSerializer(many=True)},
        tags=["Support"],
    )
    def get(self, request: Request) -> Response:
        membership = resolve_company_membership(request)
        if membership is None:
            raise PermissionDenied("Active company membership is required.")
        reports = list_company_user_support_reports(
            company=membership.company,
            user=request.user,  # type: ignore[arg-type]
        )
        return Response(
            {
                "results": SupportReportSerializer(
                    reports, many=True, context={"request": request}
                ).data
            },
            status=status.HTTP_200_OK,
        )

    @extend_schema(
        summary="Submit a bug report, feature request, or general feedback",
        request=CreateSupportReportSerializer,
        responses={201: SupportReportSerializer},
        tags=["Support"],
    )
    def post(self, request: Request) -> Response:
        membership = resolve_company_membership(request)
        if membership is None:
            raise PermissionDenied("Active company membership is required.")
        serializer = CreateSupportReportSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        report = create_support_report(
            company=membership.company,
            user=request.user,  # type: ignore[arg-type]
            actor_role=membership.role,
            data=serializer.validated_data,
            attachment=serializer.validated_data.get("attachment"),
            request=request,
        )
        return Response(
            SupportReportSerializer(report, context={"request": request}).data,
            status=status.HTTP_201_CREATED,
        )
