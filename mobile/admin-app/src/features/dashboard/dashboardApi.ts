import { apiRequestWithRefresh } from "@/lib/httpClient";

import type { AdminDashboardResponse } from "./types";

export const dashboardApi = {
    getSummary(
        params: {
            branch_id?: string;
            month?: string;
        } = {},
    ): Promise<AdminDashboardResponse> {
        const sp = new URLSearchParams();
        if (params.branch_id) sp.set("branch_id", params.branch_id);
        if (params.month) sp.set("month", params.month);
        const qs = sp.toString();
        return apiRequestWithRefresh<AdminDashboardResponse>(
            `/api/v1/admin/dashboard/${qs ? `?${qs}` : ""}`,
        );
    },
};
