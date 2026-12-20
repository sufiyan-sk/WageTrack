import { apiRequestWithRefresh } from "@/lib/httpClient";

import type {
    CompensationListResponse,
    CompensationProfileItem,
    CompensationType,
    CreateCompensationPayload,
    EmployeeCompensationResponse,
    UpdateCompensationPayload,
} from "./types";

const CURRENCY_SYMBOLS: Record<string, string> = {
    INR: "₹",
    USD: "$",
    EUR: "€",
    GBP: "£",
    AED: "AED ",
};

export function formatCurrency(
    amount: string | number | null | undefined,
    currencyCode = "INR",
): string {
    const numeric = Number(amount ?? 0);
    const symbol = CURRENCY_SYMBOLS[currencyCode.toUpperCase()] ?? `${currencyCode} `;
    if (Number.isNaN(numeric)) return `${symbol}0.00`;
    const sign = numeric < 0 ? "-" : "";
    const absFormatted = Math.abs(numeric).toLocaleString("en-IN", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    });
    return `${sign}${symbol}${absFormatted}`;
}

export const wagesApi = {
    listCompensation(
        params: {
            employee_id?: string;
            compensation_type?: CompensationType | "";
            active_only?: boolean;
            page?: number;
            page_size?: number;
        } = {},
    ): Promise<CompensationListResponse> {
        const sp = new URLSearchParams();
        if (params.employee_id) sp.set("employee_id", params.employee_id);
        if (params.compensation_type) sp.set("compensation_type", params.compensation_type);
        if (params.active_only) sp.set("active_only", "true");
        if (params.page) sp.set("page", String(params.page));
        if (params.page_size) sp.set("page_size", String(params.page_size));
        const qs = sp.toString();
        return apiRequestWithRefresh<CompensationListResponse>(
            `/api/v1/compensation/${qs ? `?${qs}` : ""}`,
        );
    },

    createCompensation(payload: CreateCompensationPayload): Promise<CompensationProfileItem> {
        return apiRequestWithRefresh<CompensationProfileItem>("/api/v1/compensation/", {
            method: "POST",
            body: payload,
        });
    },

    getCompensationProfile(profileId: string): Promise<CompensationProfileItem> {
        return apiRequestWithRefresh<CompensationProfileItem>(`/api/v1/compensation/${profileId}/`);
    },

    updateCompensation(
        profileId: string,
        payload: UpdateCompensationPayload,
    ): Promise<CompensationProfileItem> {
        return apiRequestWithRefresh<CompensationProfileItem>(
            `/api/v1/compensation/${profileId}/`,
            {
                method: "PATCH",
                body: payload,
            },
        );
    },

    getEmployeeCompensation(employeeId: string): Promise<EmployeeCompensationResponse> {
        return apiRequestWithRefresh<EmployeeCompensationResponse>(
            `/api/v1/employees/${employeeId}/compensation/`,
        );
    },
};
