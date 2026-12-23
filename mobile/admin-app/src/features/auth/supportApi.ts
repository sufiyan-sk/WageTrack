import { apiRequestWithRefresh, appendImageField } from "@/lib/httpClient";

import type { BugSeverity, SupportReportItem, SupportReportType, UploadImageFile } from "./types";

export const supportApi = {
    listReports(): Promise<{ results: SupportReportItem[] }> {
        return apiRequestWithRefresh<{ results: SupportReportItem[] }>("/api/v1/support/reports/");
    },

    async createReport(payload: {
        report_type: SupportReportType;
        title: string;
        description: string;
        category?: string;
        severity?: BugSeverity;
        attachment_file?: UploadImageFile | null;
        app_version?: string;
        device_info?: string;
        os_info?: string;
        current_screen?: string;
    }): Promise<SupportReportItem> {
        if (payload.attachment_file) {
            const formData = new FormData();
            formData.append("report_type", payload.report_type);
            formData.append("title", payload.title.trim());
            formData.append("description", payload.description.trim());
            formData.append("category", payload.category ?? "GENERAL");
            if (payload.severity) formData.append("severity", payload.severity);
            if (payload.app_version) formData.append("app_version", payload.app_version);
            if (payload.device_info) formData.append("device_info", payload.device_info);
            if (payload.os_info) formData.append("os_info", payload.os_info);
            if (payload.current_screen) formData.append("current_screen", payload.current_screen);
            await appendImageField(formData, "attachment", payload.attachment_file, "attachment");
            return apiRequestWithRefresh<SupportReportItem>("/api/v1/support/reports/", {
                method: "POST",
                body: formData,
                isMultipart: true,
            });
        }

        return apiRequestWithRefresh<SupportReportItem>("/api/v1/support/reports/", {
            method: "POST",
            body: {
                report_type: payload.report_type,
                title: payload.title.trim(),
                description: payload.description.trim(),
                category: payload.category ?? "GENERAL",
                ...(payload.severity ? { severity: payload.severity } : {}),
                ...(payload.app_version ? { app_version: payload.app_version } : {}),
                ...(payload.device_info ? { device_info: payload.device_info } : {}),
                ...(payload.os_info ? { os_info: payload.os_info } : {}),
                ...(payload.current_screen ? { current_screen: payload.current_screen } : {}),
            },
        });
    },
};
