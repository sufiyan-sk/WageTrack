import { apiRequestWithRefresh } from "@/lib/httpClient";

import type {
    BonusDeductionPayload,
    CompensationListResponse,
    CompensationProfileItem,
    CompensationType,
    CreateCompensationPayload,
    EmployeeCompensationResponse,
    EmployeeWageSummaryResponse,
    GenerateWagesPayload,
    GenerateWagesResponse,
    OutstandingWagesResponse,
    UpdateCompensationPayload,
    WageLedgerEntryItem,
    WageLedgerListResponse,
    WageType,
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

    listWages(
        params: {
            employee_id?: string;
            branch_id?: string;
            wage_type?: WageType | "";
            date_from?: string;
            date_to?: string;
            search?: string;
            page?: number;
            page_size?: number;
        } = {},
    ): Promise<WageLedgerListResponse> {
        const sp = new URLSearchParams();
        if (params.employee_id) sp.set("employee_id", params.employee_id);
        if (params.branch_id) sp.set("branch_id", params.branch_id);
        if (params.wage_type) sp.set("wage_type", params.wage_type);
        if (params.date_from) sp.set("date_from", params.date_from);
        if (params.date_to) sp.set("date_to", params.date_to);
        if (params.search?.trim()) sp.set("search", params.search.trim());
        if (params.page) sp.set("page", String(params.page));
        if (params.page_size) sp.set("page_size", String(params.page_size));
        const qs = sp.toString();
        return apiRequestWithRefresh<WageLedgerListResponse>(`/api/v1/wages/${qs ? `?${qs}` : ""}`);
    },

    generateWages(payload: GenerateWagesPayload): Promise<GenerateWagesResponse> {
        return apiRequestWithRefresh<GenerateWagesResponse>("/api/v1/wages/generate/", {
            method: "POST",
            body: payload,
        });
    },

    getOutstandingWages(
        params: { branch_id?: string; search?: string } = {},
    ): Promise<OutstandingWagesResponse> {
        const sp = new URLSearchParams();
        if (params.branch_id) sp.set("branch_id", params.branch_id);
        if (params.search?.trim()) sp.set("search", params.search.trim());
        const qs = sp.toString();
        return apiRequestWithRefresh<OutstandingWagesResponse>(
            `/api/v1/wages/outstanding/${qs ? `?${qs}` : ""}`,
        );
    },

    getEmployeeWages(
        employeeId: string,
        params: { date_from?: string; date_to?: string; page?: number; page_size?: number } = {},
    ): Promise<EmployeeWageSummaryResponse> {
        const sp = new URLSearchParams();
        if (params.date_from) sp.set("date_from", params.date_from);
        if (params.date_to) sp.set("date_to", params.date_to);
        if (params.page) sp.set("page", String(params.page));
        if (params.page_size) sp.set("page_size", String(params.page_size));
        const qs = sp.toString();
        return apiRequestWithRefresh<EmployeeWageSummaryResponse>(
            `/api/v1/employees/${employeeId}/wages/${qs ? `?${qs}` : ""}`,
        );
    },

    addBonus(payload: BonusDeductionPayload): Promise<WageLedgerEntryItem> {
        return apiRequestWithRefresh<WageLedgerEntryItem>("/api/v1/wages/bonuses/", {
            method: "POST",
            body: payload,
        });
    },

    addDeduction(payload: BonusDeductionPayload): Promise<WageLedgerEntryItem> {
        return apiRequestWithRefresh<WageLedgerEntryItem>("/api/v1/wages/deductions/", {
            method: "POST",
            body: payload,
        });
    },
};
