import type { WageLedgerEntryItem } from "@/features/wages/types";

export type PaymentType =
    | "WAGE_PAYMENT"
    | "SALARY_PAYMENT"
    | "ADVANCE_PAYMENT"
    | "BONUS_PAYMENT"
    | "OTHER_PAYMENT"
    | "PAYMENT_REVERSAL";

export type CreatablePaymentType = Exclude<PaymentType, "PAYMENT_REVERSAL">;

export type PaymentMethod = "CASH" | "UPI" | "BANK_TRANSFER" | "OTHER";

export type PaymentStatus = "COMPLETED" | "REVERSED";

export type AdvanceStatus =
    | "PENDING"
    | "APPROVED"
    | "REJECTED"
    | "DISBURSED"
    | "PARTIALLY_RECOVERED"
    | "RECOVERED"
    | "REVERSED";

export interface PaymentAllocationItem {
    id: string;
    wage_ledger_entry_id: string;
    earning_date: string;
    wage_type: string;
    entry_final_amount: string;
    entry_paid_amount: string;
    allocated_amount: string;
    allocation_type: "FIFO" | "MANUAL";
    is_reversed: boolean;
    reversed_at: string | null;
    created_at: string;
}

export interface PaymentTransactionItem {
    id: string;
    receipt_number: string;
    employee_id: string;
    employee_name: string;
    employee_code: string;
    branch_name: string;
    advance_id: string | null;
    reversed_transaction_id: string | null;
    reversal_transaction_id: string | null;
    payment_type: PaymentType;
    payment_method: PaymentMethod;
    amount: string;
    payment_date: string;
    paid_at: string;
    reference_number: string;
    notes: string;
    reversal_reason: string;
    status: PaymentStatus;
    idempotency_key: string | null;
    created_by_name: string | null;
    reversed_by_name: string | null;
    reversed_at: string | null;
    allocations: PaymentAllocationItem[];
    created_at: string;
    updated_at: string;
    idempotent_replay?: boolean;
    currency_code?: string;
    company_name?: string;
}

export interface PaymentSummaryTotals {
    wage_disbursed: string;
    advance_disbursed: string;
    total_disbursed: string;
    reversed_total: string;
}

export interface PaginatedPaymentListResponse {
    count: number;
    next: string | null;
    previous: string | null;
    currency_code: string;
    summary: PaymentSummaryTotals;
    results: PaymentTransactionItem[];
}

export interface AdvanceRecoveryItem {
    id: string;
    deduction_entry_id: string;
    recovered_amount: string;
    recovery_date: string;
    notes: string;
    created_by_name: string | null;
    created_at: string;
}

export interface AdvanceRequestItem {
    id: string;
    employee_id: string;
    employee_name: string;
    employee_code: string;
    branch_name: string;
    requested_amount: string;
    approved_amount: string | null;
    disbursed_amount: string;
    recovered_amount: string;
    outstanding_advance: string;
    request_date: string;
    reason: string;
    notes: string;
    status: AdvanceStatus;
    requested_by_name: string | null;
    approved_by_name: string | null;
    approved_at: string | null;
    approval_notes: string;
    recoveries: AdvanceRecoveryItem[];
    created_at: string;
    updated_at: string;
}

export interface AdvanceSummaryTotals {
    total_disbursed: string;
    total_recovered: string;
    total_outstanding_advance: string;
    pending_count: number;
}

export interface PaginatedAdvanceListResponse {
    count: number;
    next: string | null;
    previous: string | null;
    currency_code: string;
    summary: AdvanceSummaryTotals;
    results: AdvanceRequestItem[];
}

export interface EmployeeOutstandingSummary {
    earned_total: string;
    gross_credits: string;
    total_deductions: string;
    paid_total: string;
    outstanding_balance: string;
    advance_disbursed: string;
    advance_recovered: string;
    outstanding_advance: string;
}

export interface EmployeeOutstandingResponse {
    currency_code: string;
    employee: {
        id: string;
        employee_code: string;
        full_name: string;
        branch_name: string;
    };
    summary: EmployeeOutstandingSummary;
    unpaid_entries: WageLedgerEntryItem[];
    advances: AdvanceRequestItem[];
}

export interface ManualAllocationPayload {
    wage_ledger_entry_id: string;
    amount: string;
}

export interface CreatePaymentPayload {
    employee_id: string;
    payment_type: CreatablePaymentType;
    payment_method: PaymentMethod;
    amount: string;
    payment_date?: string;
    reference_number?: string;
    notes?: string;
    idempotency_key?: string;
    advance_id?: string | null;
    wage_ledger_entry_ids?: string[];
    allocations?: ManualAllocationPayload[];
}

export interface ReversePaymentResponse {
    original_payment: PaymentTransactionItem;
    reversal_transaction: PaymentTransactionItem;
}

export interface CreateAdvancePayload {
    employee_id: string;
    requested_amount: string;
    request_date?: string;
    reason?: string;
    notes?: string;
}

export interface ApproveAdvancePayload {
    action: "APPROVE" | "REJECT";
    approved_amount?: string;
    approval_notes?: string;
}

export interface RecoverAdvancePayload {
    amount: string;
    recovery_date?: string;
    notes?: string;
}
