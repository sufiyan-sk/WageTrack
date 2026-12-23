from datetime import date
from uuid import UUID

from drf_spectacular.utils import extend_schema
from rest_framework import status
from rest_framework.exceptions import ValidationError
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.permissions import HasCompanyPermission, resolve_company_membership
from apps.attendance.serializers import (
    AttendanceCorrectionLogSerializer,
    AttendanceCorrectionSerializer,
    AttendanceEventSerializer,
    AttendanceRecordDetailSerializer,
    AttendanceRecordSerializer,
    BulkAttendanceSerializer,
    ManualAttendanceCreateSerializer,
)
from apps.attendance.services import (
    _base_attendance_queryset,
    build_daily_attendance_roster,
    bulk_mark_attendance,
    correct_attendance_record,
    get_company_attendance_record,
    list_employee_attendance_history,
    local_today_for_company,
    mark_manual_attendance,
)
from apps.common.pagination import StandardResultsSetPagination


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


class AttendanceListView(APIView):
    permission_classes = [HasCompanyPermission]
    required_permissions = ("attendance.view",)

    @extend_schema(
        summary="List daily attendance roster (including NOT_MARKED) or date-range records",
        responses={200: AttendanceRecordSerializer(many=True)},
        tags=["Attendance"],
    )
    def get(self, request: Request) -> Response:
        membership = resolve_company_membership(request)
        assert membership is not None
        company = membership.company

        date_from = _parse_optional_date(request.query_params.get("date_from", ""), "date_from")
        date_to = _parse_optional_date(request.query_params.get("date_to", ""), "date_to")
        branch_id = _parse_optional_uuid(request.query_params.get("branch_id", ""), "branch_id")
        status_filter = request.query_params.get("status", "")
        search = request.query_params.get("search", "")

        paginator = StandardResultsSetPagination()

        if date_from is not None or date_to is not None:
            qs = _base_attendance_queryset(company)
            if date_from is not None:
                qs = qs.filter(attendance_date__gte=date_from)
            if date_to is not None:
                qs = qs.filter(attendance_date__lte=date_to)
            if branch_id is not None:
                qs = qs.filter(branch_id=branch_id)
            if status_filter.strip() and status_filter.strip().upper() != "ALL":
                qs = qs.filter(status=status_filter.strip().upper())
            page = paginator.paginate_queryset(qs.order_by("-attendance_date"), request, view=self)
            data = AttendanceRecordSerializer(page, many=True).data
            resp = paginator.get_paginated_response(data)
            resp.data["company_timezone"] = company.timezone
            return resp

        target_date = _parse_optional_date(request.query_params.get("date", ""), "date")
        if target_date is None:
            target_date = local_today_for_company(company)

        summary, rows = build_daily_attendance_roster(
            company=company,
            target_date=target_date,
            branch_id=branch_id,
            status_filter=status_filter,
            search=search,
        )
        # Normalize relative photo URLs when request is available
        for row in rows:
            if row["profile_photo_url"]:
                row["profile_photo_url"] = request.build_absolute_uri(row["profile_photo_url"])

        page = paginator.paginate_queryset(rows, request, view=self)
        resp = paginator.get_paginated_response(page)
        resp.data["date"] = str(target_date)
        resp.data["company_timezone"] = company.timezone
        resp.data["summary"] = summary
        return resp


class ManualAttendanceCreateView(APIView):
    permission_classes = [HasCompanyPermission]
    required_permissions = ("attendance.mark",)

    @extend_schema(
        summary="Mark individual manual attendance with optional check-in/out and break",
        request=ManualAttendanceCreateSerializer,
        responses={201: AttendanceRecordDetailSerializer},
        tags=["Attendance"],
    )
    def post(self, request: Request) -> Response:
        membership = resolve_company_membership(request)
        assert membership is not None
        serializer = ManualAttendanceCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        record = mark_manual_attendance(
            company=membership.company,
            actor=request.user,  # type: ignore[arg-type]
            actor_role=membership.role,
            data=serializer.validated_data,
            request=request,
        )
        return Response(
            AttendanceRecordDetailSerializer(record).data,
            status=status.HTTP_201_CREATED,
        )


class BulkAttendanceCreateView(APIView):
    permission_classes = [HasCompanyPermission]
    required_permissions = ("attendance.mark",)

    @extend_schema(
        summary="Bulk mark NOT_MARKED employees without overwriting existing attendance",
        request=BulkAttendanceSerializer,
        tags=["Attendance"],
    )
    def post(self, request: Request) -> Response:
        membership = resolve_company_membership(request)
        assert membership is not None
        serializer = BulkAttendanceSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        result = bulk_mark_attendance(
            company=membership.company,
            actor=request.user,  # type: ignore[arg-type]
            actor_role=membership.role,
            data=serializer.validated_data,
            request=request,
        )
        return Response(result, status=status.HTTP_201_CREATED)


class AttendanceDetailCorrectionView(APIView):
    permission_classes = [HasCompanyPermission]
    required_permissions_by_method = {
        "GET": ("attendance.view",),
        "PATCH": ("attendance.edit",),
    }

    @extend_schema(
        summary="Retrieve attendance record details with event and correction history",
        responses={200: AttendanceRecordDetailSerializer},
        tags=["Attendance"],
    )
    def get(self, request: Request, attendance_id: UUID) -> Response:
        membership = resolve_company_membership(request)
        assert membership is not None
        record = get_company_attendance_record(
            company=membership.company, attendance_id=attendance_id
        )
        return Response(AttendanceRecordDetailSerializer(record).data, status=status.HTTP_200_OK)

    @extend_schema(
        summary="Correct an attendance record (requires audit reason)",
        request=AttendanceCorrectionSerializer,
        responses={200: AttendanceRecordDetailSerializer},
        tags=["Attendance"],
    )
    def patch(self, request: Request, attendance_id: UUID) -> Response:
        membership = resolve_company_membership(request)
        assert membership is not None
        serializer = AttendanceCorrectionSerializer(data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        record = correct_attendance_record(
            company=membership.company,
            attendance_id=attendance_id,
            actor=request.user,  # type: ignore[arg-type]
            actor_role=membership.role,
            data=serializer.validated_data,
            request=request,
        )
        return Response(AttendanceRecordDetailSerializer(record).data, status=status.HTTP_200_OK)


class AttendanceEventsView(APIView):
    permission_classes = [HasCompanyPermission]
    required_permissions = ("attendance.view",)

    @extend_schema(
        summary="List immutable event history and correction logs for an attendance record",
        responses={200: AttendanceEventSerializer(many=True)},
        tags=["Attendance"],
    )
    def get(self, request: Request, attendance_id: UUID) -> Response:
        membership = resolve_company_membership(request)
        assert membership is not None
        record = get_company_attendance_record(
            company=membership.company, attendance_id=attendance_id
        )
        events = AttendanceEventSerializer(record.events.all(), many=True).data
        corrections = AttendanceCorrectionLogSerializer(
            record.correction_logs.all(), many=True
        ).data
        return Response(
            {
                "attendance_id": str(record.id),
                "company_timezone": membership.company.timezone,
                "events": events,
                "correction_logs": corrections,
            },
            status=status.HTTP_200_OK,
        )


class EmployeeAttendanceHistoryView(APIView):
    permission_classes = [HasCompanyPermission]
    required_permissions = ("attendance.view",)

    @extend_schema(
        summary="Retrieve employee attendance history and monthly summary",
        responses={200: AttendanceRecordSerializer(many=True)},
        tags=["Attendance"],
    )
    def get(self, request: Request, employee_id: UUID) -> Response:
        membership = resolve_company_membership(request)
        assert membership is not None
        date_from = _parse_optional_date(request.query_params.get("date_from", ""), "date_from")
        date_to = _parse_optional_date(request.query_params.get("date_to", ""), "date_to")
        employee, summary, qs = list_employee_attendance_history(
            company=membership.company,
            employee_id=employee_id,
            month=request.query_params.get("month", ""),
            date_from=date_from,
            date_to=date_to,
            status_filter=request.query_params.get("status", ""),
        )
        paginator = StandardResultsSetPagination()
        page = paginator.paginate_queryset(qs, request, view=self)
        data = AttendanceRecordSerializer(page, many=True).data
        resp = paginator.get_paginated_response(data)
        resp.data["employee"] = {
            "id": str(employee.id),
            "employee_code": employee.employee_code,
            "full_name": employee.full_name,
            "primary_branch_id": str(employee.primary_branch_id),
            "primary_branch_name": employee.primary_branch.name,
        }
        resp.data["company_timezone"] = membership.company.timezone
        resp.data["summary"] = summary
        return resp
