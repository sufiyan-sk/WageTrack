import { apiRequestWithRefresh } from "@/lib/httpClient";

import type {
    AdvanceRequestItem,
    AdvanceStatus,
    ApproveAdvancePayload,
    CreateAdvancePayload,
    CreatePaymentPayload,
    EmployeeOutstandingResponse,
    PaginatedAdvanceListResponse,
    PaginatedPaymentListResponse,
    PaymentMethod,
    PaymentStatus,
    PaymentTransactionItem,
    PaymentType,
    RecoverAdvancePayload,
    ReversePaymentResponse,
} from "./types";

export function generateIdempotencyKey(prefix = "pay"): string {
    const rand = Math.random().toString(36).slice(2, 10);
    return `${prefix}-${Date.now().toString(36)}-${rand}`;
}

export const PAYMENT_TYPE_LABELS: Record<PaymentType, string> = {
    WAGE_PAYMENT: "Wage Payment",
    SALARY_PAYMENT: "Salary Payment",
    ADVANCE_PAYMENT: "Advance Payout",
    BONUS_PAYMENT: "Bonus Payment",
    OTHER_PAYMENT: "Other Payment",
    PAYMENT_REVERSAL: "Payment Reversal",
};

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
    CASH: "Cash",
    UPI: "UPI",
    BANK_TRANSFER: "Bank Transfer",
    OTHER: "Other",
};

export const ADVANCE_STATUS_META: Record<
    AdvanceStatus,
    { label: string; tone: "neutral" | "success" | "warning" | "danger" | "primary" | "info" }
> = {
    PENDING: { label: "Pending", tone: "warning" },
    APPROVED: { label: "Approved", tone: "primary" },
    REJECTED: { label: "Rejected", tone: "danger" },
    DISBURSED: { label: "Disbursed", tone: "success" },
    PARTIALLY_RECOVERED: { label: "Recovering", tone: "info" },
    RECOVERED: { label: "Recovered", tone: "neutral" },
    REVERSED: { label: "Reversed", tone: "danger" },
};

function buildPaymentListQuery(params: {
    employee_id?: string;
    branch_id?: string;
    payment_type?: PaymentType | "";
    payment_method?: PaymentMethod | "";
    status?: PaymentStatus | "";
    date_from?: string;
    date_to?: string;
    search?: string;
    page?: number;
    page_size?: number;
}): string {
    const sp = new URLSearchParams();
    if (params.employee_id) sp.set("employee_id", params.employee_id);
    if (params.branch_id) sp.set("branch_id", params.branch_id);
    if (params.payment_type) sp.set("payment_type", params.payment_type);
    if (params.payment_method) sp.set("payment_method", params.payment_method);
    if (params.status) sp.set("status", params.status);
    if (params.date_from) sp.set("date_from", params.date_from);
    if (params.date_to) sp.set("date_to", params.date_to);
    if (params.search?.trim()) sp.set("search", params.search.trim());
    if (params.page) sp.set("page", String(params.page));
    if (params.page_size) sp.set("page_size", String(params.page_size));
    const qs = sp.toString();
    return qs ? `?${qs}` : "";
}

export const paymentsApi = {
    listPayments(
        params: Parameters<typeof buildPaymentListQuery>[0] = {},
    ): Promise<PaginatedPaymentListResponse> {
        const qs = buildPaymentListQuery(params);
        return apiRequestWithRefresh<PaginatedPaymentListResponse>(`/api/v1/payments/${qs}`);
    },

    getPayment(paymentId: string): Promise<PaymentTransactionItem> {
        return apiRequestWithRefresh<PaymentTransactionItem>(`/api/v1/payments/${paymentId}/`);
    },

    createPayment(payload: CreatePaymentPayload): Promise<PaymentTransactionItem> {
        return apiRequestWithRefresh<PaymentTransactionItem>("/api/v1/payments/", {
            method: "POST",
            ...(payload.idempotency_key
                ? { extraHeaders: { "Idempotency-Key": payload.idempotency_key } }
                : {}),
            body: payload,
        });
    },

    reversePayment(paymentId: string, reason: string): Promise<ReversePaymentResponse> {
        return apiRequestWithRefresh<ReversePaymentResponse>(
            `/api/v1/payments/${paymentId}/reverse/`,
            {
                method: "POST",
                body: { reason },
            },
        );
    },

    getEmployeePayments(
        employeeId: string,
        params: Parameters<typeof buildPaymentListQuery>[0] = {},
    ): Promise<PaginatedPaymentListResponse> {
        const qs = buildPaymentListQuery(params);
        return apiRequestWithRefresh<PaginatedPaymentListResponse>(
            `/api/v1/employees/${employeeId}/payments/${qs}`,
        );
    },

    getEmployeeOutstanding(employeeId: string): Promise<EmployeeOutstandingResponse> {
        return apiRequestWithRefresh<EmployeeOutstandingResponse>(
            `/api/v1/employees/${employeeId}/outstanding/`,
        );
    },

    listAdvances(
        params: {
            employee_id?: string;
            status?: AdvanceStatus | "";
            search?: string;
            page?: number;
            page_size?: number;
        } = {},
    ): Promise<PaginatedAdvanceListResponse> {
        const sp = new URLSearchParams();
        if (params.employee_id) sp.set("employee_id", params.employee_id);
        if (params.status) sp.set("status", params.status);
        if (params.search?.trim()) sp.set("search", params.search.trim());
        if (params.page) sp.set("page", String(params.page));
        if (params.page_size) sp.set("page_size", String(params.page_size));
        const qs = sp.toString();
        return apiRequestWithRefresh<PaginatedAdvanceListResponse>(
            `/api/v1/advances/${qs ? `?${qs}` : ""}`,
        );
    },

    createAdvance(payload: CreateAdvancePayload): Promise<AdvanceRequestItem> {
        return apiRequestWithRefresh<AdvanceRequestItem>("/api/v1/advances/", {
            method: "POST",
            body: payload,
        });
    },

    approveAdvance(advanceId: string, payload: ApproveAdvancePayload): Promise<AdvanceRequestItem> {
        return apiRequestWithRefresh<AdvanceRequestItem>(`/api/v1/advances/${advanceId}/approve/`, {
            method: "POST",
            body: payload,
        });
    },

    recoverAdvance(advanceId: string, payload: RecoverAdvancePayload): Promise<AdvanceRequestItem> {
        return apiRequestWithRefresh<AdvanceRequestItem>(`/api/v1/advances/${advanceId}/recover/`, {
            method: "POST",
            body: payload,
        });
    },
};
