import { apiRequestWithRefresh } from "@/lib/httpClient";

import type {
    AttendanceCorrectionPayload,
    AttendanceEventsResponse,
    AttendanceFilterTab,
    AttendanceRecordDetail,
    BulkAttendancePayload,
    BulkAttendanceResult,
    DailyAttendanceResponse,
    EmployeeAttendanceHistoryResponse,
    ManualAttendancePayload,
} from "./types";

export function formatWorkedMinutes(minutes: number): string {
    if (!minutes || minutes <= 0) return "0h 00m";
    const hrs = Math.floor(minutes / 60);
    const mins = minutes % 60;
    return `${hrs}h ${String(mins).padStart(2, "0")}m`;
}

export const attendanceApi = {
    listDailyAttendance(
        params: {
            date?: string;
            branch_id?: string;
            status?: AttendanceFilterTab;
            search?: string;
            page?: number;
            page_size?: number;
        } = {},
    ): Promise<DailyAttendanceResponse> {
        const sp = new URLSearchParams();
        if (params.date) sp.set("date", params.date);
        if (params.branch_id) sp.set("branch_id", params.branch_id);
        if (params.status && params.status !== "ALL") sp.set("status", params.status);
        if (params.search?.trim()) sp.set("search", params.search.trim());
        if (params.page) sp.set("page", String(params.page));
        if (params.page_size) sp.set("page_size", String(params.page_size));
        const qs = sp.toString();
        return apiRequestWithRefresh<DailyAttendanceResponse>(
            `/api/v1/attendance/${qs ? `?${qs}` : ""}`,
        );
    },

    markManualAttendance(payload: ManualAttendancePayload): Promise<AttendanceRecordDetail> {
        return apiRequestWithRefresh<AttendanceRecordDetail>("/api/v1/attendance/manual/", {
            method: "POST",
            body: payload,
        });
    },

    bulkMarkAttendance(payload: BulkAttendancePayload): Promise<BulkAttendanceResult> {
        return apiRequestWithRefresh<BulkAttendanceResult>("/api/v1/attendance/bulk/", {
            method: "POST",
            body: payload,
        });
    },

    getAttendanceDetail(attendanceId: string): Promise<AttendanceRecordDetail> {
        return apiRequestWithRefresh<AttendanceRecordDetail>(`/api/v1/attendance/${attendanceId}/`);
    },

    correctAttendance(
        attendanceId: string,
        payload: AttendanceCorrectionPayload,
    ): Promise<AttendanceRecordDetail> {
        return apiRequestWithRefresh<AttendanceRecordDetail>(
            `/api/v1/attendance/${attendanceId}/`,
            {
                method: "PATCH",
                body: payload,
            },
        );
    },

    getAttendanceEvents(attendanceId: string): Promise<AttendanceEventsResponse> {
        return apiRequestWithRefresh<AttendanceEventsResponse>(
            `/api/v1/attendance/${attendanceId}/events/`,
        );
    },

    getEmployeeAttendanceHistory(
        employeeId: string,
        params: {
            month?: string;
            date_from?: string;
            date_to?: string;
            status?: AttendanceFilterTab;
            page_size?: number;
        } = {},
    ): Promise<EmployeeAttendanceHistoryResponse> {
        const sp = new URLSearchParams();
        if (params.month) sp.set("month", params.month);
        if (params.date_from) sp.set("date_from", params.date_from);
        if (params.date_to) sp.set("date_to", params.date_to);
        if (params.status && params.status !== "ALL") sp.set("status", params.status);
        if (params.page_size) sp.set("page_size", String(params.page_size));
        const qs = sp.toString();
        return apiRequestWithRefresh<EmployeeAttendanceHistoryResponse>(
            `/api/v1/employees/${employeeId}/attendance/${qs ? `?${qs}` : ""}`,
        );
    },
};
