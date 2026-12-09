import { apiRequestWithRefresh, appendImageField, type PaginatedResponse } from "@/lib/httpClient";

import type {
    EmployeeDetailData,
    EmployeeHistoryItem,
    EmployeeListItemData,
    EmployeeListParams,
    EmployeeWritePayload,
    EmploymentStatus,
} from "./types";

async function buildEmployeeMultipart(payload: EmployeeWritePayload): Promise<FormData> {
    const formData = new FormData();
    if (payload.employee_code?.trim()) {
        formData.append("employee_code", payload.employee_code.trim());
    }
    formData.append("full_name", payload.full_name.trim());
    formData.append("phone", payload.phone.trim());
    formData.append("email", payload.email?.trim() ?? "");
    formData.append("address", payload.address?.trim() ?? "");
    formData.append("joining_date", payload.joining_date);
    formData.append("designation", payload.designation?.trim() ?? "");
    formData.append("department", payload.department?.trim() ?? "");
    formData.append("primary_branch_id", payload.primary_branch_id);
    formData.append("branch_ids", JSON.stringify(payload.branch_ids ?? []));
    if (payload.employment_status) {
        formData.append("employment_status", payload.employment_status);
    }
    if (payload.payment_schedule) {
        formData.append("payment_schedule", payload.payment_schedule);
    }
    formData.append("emergency_contact_name", payload.emergency_contact_name?.trim() ?? "");
    formData.append("emergency_contact_phone", payload.emergency_contact_phone?.trim() ?? "");
    formData.append("emergency_contact_relation", payload.emergency_contact_relation?.trim() ?? "");
    if (payload.notes !== undefined) {
        formData.append("notes", payload.notes);
    }
    if (payload.profile_photo_file) {
        await appendImageField(
            formData,
            "profile_photo",
            payload.profile_photo_file,
            "employee_photo",
        );
    }
    return formData;
}

export const employeeApi = {
    listEmployees(
        params: EmployeeListParams = {},
    ): Promise<PaginatedResponse<EmployeeListItemData>> {
        const sp = new URLSearchParams();
        if (params.search?.trim()) sp.set("search", params.search.trim());
        if (params.branch_id) sp.set("branch_id", params.branch_id);
        if (params.status) sp.set("status", params.status);
        if (params.page) sp.set("page", String(params.page));
        if (params.page_size) sp.set("page_size", String(params.page_size));
        const qs = sp.toString();
        return apiRequestWithRefresh<PaginatedResponse<EmployeeListItemData>>(
            `/api/v1/employees/${qs ? `?${qs}` : ""}`,
        );
    },

    getEmployee(employeeId: string): Promise<EmployeeDetailData> {
        return apiRequestWithRefresh<EmployeeDetailData>(`/api/v1/employees/${employeeId}/`);
    },

    async createEmployee(payload: EmployeeWritePayload): Promise<EmployeeDetailData> {
        if (payload.profile_photo_file) {
            const formData = await buildEmployeeMultipart(payload);
            return apiRequestWithRefresh<EmployeeDetailData>("/api/v1/employees/", {
                method: "POST",
                body: formData,
                isMultipart: true,
            });
        }
        const { profile_photo_file: _omit, ...jsonBody } = payload;
        return apiRequestWithRefresh<EmployeeDetailData>("/api/v1/employees/", {
            method: "POST",
            body: jsonBody,
        });
    },

    async updateEmployee(
        employeeId: string,
        payload: EmployeeWritePayload,
    ): Promise<EmployeeDetailData> {
        if (payload.profile_photo_file) {
            const formData = await buildEmployeeMultipart(payload);
            return apiRequestWithRefresh<EmployeeDetailData>(`/api/v1/employees/${employeeId}/`, {
                method: "PATCH",
                body: formData,
                isMultipart: true,
            });
        }
        const { profile_photo_file: _omit, ...jsonBody } = payload;
        return apiRequestWithRefresh<EmployeeDetailData>(`/api/v1/employees/${employeeId}/`, {
            method: "PATCH",
            body: jsonBody,
        });
    },

    updateEmployeeStatus(
        employeeId: string,
        payload: { status: EmploymentStatus; reason?: string },
    ): Promise<EmployeeDetailData> {
        return apiRequestWithRefresh<EmployeeDetailData>(
            `/api/v1/employees/${employeeId}/status/`,
            {
                method: "PATCH",
                body: payload,
            },
        );
    },

    listEmployeeHistory(employeeId: string): Promise<PaginatedResponse<EmployeeHistoryItem>> {
        return apiRequestWithRefresh<PaginatedResponse<EmployeeHistoryItem>>(
            `/api/v1/employees/${employeeId}/history/`,
        );
    },
};
