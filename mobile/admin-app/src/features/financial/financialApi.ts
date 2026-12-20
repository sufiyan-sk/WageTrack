import { apiRequestWithRefresh } from "@/lib/httpClient";

import type {
    CreateFinancialTransactionPayload,
    CreateSalaryPaymentPayload,
    EmployeeAdvancesResponse,
    EmployeeFinancialSummaryResponse,
    FinancialTransactionItem,
    FinancialTransactionType,
    PaginatedSalaryPaymentResponse,
    PaginatedTransactionListResponse,
    PayrollFinalizeResponse,
    PayrollPreviewResponse,
    RecoveryStatusFilter,
    SalaryPaymentItem,
    SalarySummaryResponse,
} from "./types";

export function generateFinancialIdempotencyKey(prefix = "fin"): string {
    const rand = Math.random().toString(36).slice(2, 10);
    return `${prefix}-${Date.now().toString(36)}-${rand}`;
}

export const PAYMENT_METHOD_OPTIONS = [
    { label: "Cash", value: "CASH" as const, icon: "cash-outline" as const },
    { label: "UPI", value: "UPI" as const, icon: "phone-portrait-outline" as const },
    { label: "Bank", value: "BANK_TRANSFER" as const, icon: "business-outline" as const },
];

export const PAYMENT_METHOD_LABELS: Record<string, string> = {
    CASH: "Cash",
    UPI: "UPI",
    BANK_TRANSFER: "Bank Transfer",
};

export const RECOVERY_STATUS_LABELS: Record<string, string> = {
    PENDING_RECOVERY: "Pending Recovery",
    PARTIALLY_RECOVERED: "Partially Recovered",
    FULLY_RECOVERED: "Fully Recovered",
    INCLUDED_IN_SALARY: "Included in Salary",
    PAID_SEPARATELY: "Paid Separately",
    REVERSED: "Reversed",
    REVERSAL: "Reversal",
};

export const financialApi = {
    getSalarySummary(
        params: {
            month?: string;
            period_start?: string;
            period_end?: string;
            branch_id?: string;
            employee_id?: string;
            search?: string;
        } = {},
    ): Promise<SalarySummaryResponse> {
        const sp = new URLSearchParams();
        if (params.month) sp.set("month", params.month);
        if (params.period_start) sp.set("period_start", params.period_start);
        if (params.period_end) sp.set("period_end", params.period_end);
        if (params.branch_id) sp.set("branch_id", params.branch_id);
        if (params.employee_id) sp.set("employee_id", params.employee_id);
        if (params.search?.trim()) sp.set("search", params.search.trim());
        const qs = sp.toString();
        return apiRequestWithRefresh<SalarySummaryResponse>(
            `/api/v1/financial/salary-summary/${qs ? `?${qs}` : ""}`,
        );
    },

    listTransactions(
        params: {
            employee_id?: string;
            transaction_type?: FinancialTransactionType | "";
            recovery_status?: RecoveryStatusFilter;
            status?: string;
            search?: string;
            page?: number;
            page_size?: number;
        } = {},
    ): Promise<PaginatedTransactionListResponse> {
        const sp = new URLSearchParams();
        if (params.employee_id) sp.set("employee_id", params.employee_id);
        if (params.transaction_type) sp.set("transaction_type", params.transaction_type);
        if (params.recovery_status) sp.set("recovery_status", params.recovery_status);
        if (params.status) sp.set("status", params.status);
        if (params.search?.trim()) sp.set("search", params.search.trim());
        if (params.page) sp.set("page", String(params.page));
        if (params.page_size) sp.set("page_size", String(params.page_size));
        const qs = sp.toString();
        return apiRequestWithRefresh<PaginatedTransactionListResponse>(
            `/api/v1/financial/transactions/${qs ? `?${qs}` : ""}`,
        );
    },

    createTransaction(
        payload: CreateFinancialTransactionPayload,
    ): Promise<FinancialTransactionItem> {
        return apiRequestWithRefresh<FinancialTransactionItem>("/api/v1/financial/transactions/", {
            method: "POST",
            ...(payload.idempotency_key
                ? { extraHeaders: { "Idempotency-Key": payload.idempotency_key } }
                : {}),
            body: payload,
        });
    },

    reverseTransaction(transactionId: string, reason: string): Promise<unknown> {
        return apiRequestWithRefresh(`/api/v1/financial/transactions/${transactionId}/reverse/`, {
            method: "POST",
            body: { reason },
        });
    },

    getEmployeeAdvances(employeeId: string): Promise<EmployeeAdvancesResponse> {
        return apiRequestWithRefresh<EmployeeAdvancesResponse>(
            `/api/v1/financial/employees/${employeeId}/advances/`,
        );
    },

    getEmployeeSummary(employeeId: string): Promise<EmployeeFinancialSummaryResponse> {
        return apiRequestWithRefresh<EmployeeFinancialSummaryResponse>(
            `/api/v1/financial/employees/${employeeId}/summary/`,
        );
    },

    previewPayroll(payload: {
        employee_id: string;
        month?: string;
        period_start?: string;
        period_end?: string;
        advance_recovery_amount?: string | null;
        other_deductions?: string | null;
        notes?: string;
    }): Promise<PayrollPreviewResponse> {
        return apiRequestWithRefresh<PayrollPreviewResponse>("/api/v1/financial/payroll/preview/", {
            method: "POST",
            body: payload,
        });
    },

    finalizePayroll(
        payrollId: string,
        payload: {
            advance_recovery_amount?: string | null;
            other_deductions?: string | null;
            notes?: string;
        } = {},
    ): Promise<PayrollFinalizeResponse> {
        return apiRequestWithRefresh<PayrollFinalizeResponse>(
            `/api/v1/financial/payroll/${payrollId}/finalize/`,
            {
                method: "POST",
                body: payload,
            },
        );
    },

    listPayments(
        params: {
            employee_id?: string;
            payroll_record_id?: string;
            page?: number;
            page_size?: number;
        } = {},
    ): Promise<PaginatedSalaryPaymentResponse> {
        const sp = new URLSearchParams();
        if (params.employee_id) sp.set("employee_id", params.employee_id);
        if (params.payroll_record_id) sp.set("payroll_record_id", params.payroll_record_id);
        if (params.page) sp.set("page", String(params.page));
        if (params.page_size) sp.set("page_size", String(params.page_size));
        const qs = sp.toString();
        return apiRequestWithRefresh<PaginatedSalaryPaymentResponse>(
            `/api/v1/financial/payments/${qs ? `?${qs}` : ""}`,
        );
    },

    createPayment(payload: CreateSalaryPaymentPayload): Promise<SalaryPaymentItem> {
        return apiRequestWithRefresh<SalaryPaymentItem>("/api/v1/financial/payments/", {
            method: "POST",
            ...(payload.idempotency_key
                ? { extraHeaders: { "Idempotency-Key": payload.idempotency_key } }
                : {}),
            body: payload,
        });
    },

    reversePayment(paymentId: string, reason: string): Promise<unknown> {
        return apiRequestWithRefresh(`/api/v1/financial/payments/${paymentId}/reverse/`, {
            method: "POST",
            body: { reason },
        });
    },
};
