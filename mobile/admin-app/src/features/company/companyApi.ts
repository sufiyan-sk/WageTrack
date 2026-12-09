import { apiRequestWithRefresh, type PaginatedResponse } from "@/lib/httpClient";

import type { BranchItem, BranchWritePayload, CompanyProfile, CompanyUpdatePayload } from "./types";

export const companyApi = {
    listCompanies(): Promise<PaginatedResponse<CompanyProfile>> {
        return apiRequestWithRefresh<PaginatedResponse<CompanyProfile>>("/api/v1/companies/");
    },

    getCurrentCompany(): Promise<CompanyProfile> {
        return apiRequestWithRefresh<CompanyProfile>("/api/v1/companies/current/");
    },

    updateCurrentCompany(payload: CompanyUpdatePayload): Promise<CompanyProfile> {
        return apiRequestWithRefresh<CompanyProfile>("/api/v1/companies/current/", {
            method: "PATCH",
            body: payload,
        });
    },

    listBranches(
        params: {
            is_active?: boolean;
            search?: string;
            page_size?: number;
        } = {},
    ): Promise<PaginatedResponse<BranchItem>> {
        const searchParams = new URLSearchParams();
        if (params.is_active !== undefined) {
            searchParams.set("is_active", String(params.is_active));
        }
        if (params.search?.trim()) {
            searchParams.set("search", params.search.trim());
        }
        if (params.page_size) {
            searchParams.set("page_size", String(params.page_size));
        }
        const qs = searchParams.toString();
        return apiRequestWithRefresh<PaginatedResponse<BranchItem>>(
            `/api/v1/branches/${qs ? `?${qs}` : ""}`,
        );
    },

    createBranch(payload: BranchWritePayload): Promise<BranchItem> {
        return apiRequestWithRefresh<BranchItem>("/api/v1/branches/", {
            method: "POST",
            body: payload,
        });
    },

    updateBranch(branchId: string, payload: BranchWritePayload): Promise<BranchItem> {
        return apiRequestWithRefresh<BranchItem>(`/api/v1/branches/${branchId}/`, {
            method: "PATCH",
            body: payload,
        });
    },
};
