import type { PaymentSchedule } from "@/features/company/types";
import type { CompensationProfileItem } from "@/features/wages/types";

export type FinancialTransactionType = "ADVANCE" | "BONUS";
export type FinancialTransactionStatus = "ACTIVE" | "REVERSED" | "REVERSAL";
export type SalaryPaymentMethod = "CASH" | "UPI" | "BANK_TRANSFER";
export type PayrollStatus = "DRAFT" | "FINALIZED" | "PARTIALLY_PAID" | "PAID";
export type RecoveryStatusFilter =
    "" | "PENDING_RECOVERY" | "PARTIALLY_RECOVERED" | "FULLY_RECOVERED";

export interface FinancialTransactionItem {
    id: string;
    employee_id: string;
    employee_name: string;
    employee_code: string;
    branch_name: string;
    transaction_type: FinancialTransactionType;
    amount: string;
    currency: string;
    reason: string;
    transaction_date: string;
    salary_period_start: string | null;
    salary_period_end: string | null;
    payroll_record_id: string | null;
    payment_method: SalaryPaymentMethod | "";
    payment_reference: string;
    notes: string;
    already_paid: boolean;
    recovered_amount: string;
    outstanding_amount: string;
    recovery_status: string;
    status: FinancialTransactionStatus;
    reversed_transaction_id: string | null;
    reversal_transaction_id: string | null;
    reversal_reason: string;
    reversed_by_name: string | null;
    reversed_at: string | null;
    recorded_by_name: string | null;
    created_at: string;
    updated_at: string;
    idempotent_replay?: boolean;
}

export interface PaginatedTransactionListResponse {
    count: number;
    next: string | null;
    previous: string | null;
    currency_code: string;
    results: FinancialTransactionItem[];
}

export interface AdvanceRecoveryItem {
    id: string;
    original_advance_id: string;
    payroll_record_id: string;
    recovery_amount: string;
    recovery_date: string;
    status: "POSTED" | "REVERSED";
    created_by_name: string | null;
    created_at: string;
}

export interface PayrollRecordItem {
    id: string;
    employee_id: string;
    employee_name: string;
    employee_code: string;
    branch_name: string;
    period_start: string;
    period_end: string;
    period_label: string;
    attendance_summary: Record<string, unknown>;
    earned_wages: string;
    bonus_total: string;
    paid_separately_bonus_total: string;
    advance_recovery_total: string;
    other_deductions: string;
    gross_earnings: string;
    net_salary: string;
    total_payments: string;
    remaining_payable: string;
    status: PayrollStatus;
    finalized_at: string | null;
    finalized_by_name: string | null;
    notes: string;
    advance_recoveries: AdvanceRecoveryItem[];
    created_at: string;
    updated_at: string;
}

export interface PayrollPreviewReview {
    already_finalized: boolean;
    available_outstanding_advance: string;
    max_permitted_recovery: string;
    proposed_recovery_amount: string;
    carried_forward_advance: string;
    bonus_count?: number;
    recovery_plan: {
        advance_id: string;
        transaction_date: string;
        reason: string;
        outstanding_before: string;
        recover_amount: string;
        outstanding_after: string;
    }[];
}

export interface PayrollPreviewResponse {
    currency_code: string;
    payroll: PayrollRecordItem;
    review: PayrollPreviewReview;
}

export interface PayrollFinalizeResponse {
    currency_code: string;
    payroll: PayrollRecordItem;
}

export interface SalaryPaymentItem {
    id: string;
    receipt_number: string;
    employee_id: string;
    employee_name: string;
    employee_code: string;
    branch_name: string;
    payroll_record_id: string;
    period_label: string;
    amount: string;
    payment_method: SalaryPaymentMethod;
    payment_reference: string;
    payment_date: string;
    paid_at: string;
    notes: string;
    status: "COMPLETED" | "REVERSED" | "REVERSAL";
    reversed_payment_id: string | null;
    reversal_reason: string;
    reversed_by_name: string | null;
    reversed_at: string | null;
    recorded_by_name: string | null;
    created_at: string;
    updated_at: string;
    idempotent_replay?: boolean;
}

export interface PaginatedSalaryPaymentResponse {
    count: number;
    next: string | null;
    previous: string | null;
    currency_code: string;
    results: SalaryPaymentItem[];
}

export interface SalaryOverviewEmployeeRow {
    employee_id: string;
    employee_code: string;
    full_name: string;
    branch_name: string;
    payment_schedule: PaymentSchedule;
    employment_status: string;
    payroll_record_id: string | null;
    payroll_status: PayrollStatus | "PREVIEW";
    period_start: string;
    period_end: string;
    period_label: string;
    earned_wages: string;
    bonuses: string;
    paid_separately_bonuses: string;
    outstanding_advance: string;
    advance_recovered_total: string;
    period_advance_recovery: string;
    salary_paid: string;
    remaining_payable: string;
    attendance_summary: Record<string, unknown>;
}

export interface SalarySummaryResponse {
    currency_code: string;
    period_start: string;
    period_end: string;
    period_label: string;
    summary: {
        total_earned_wages: string;
        total_bonuses: string;
        outstanding_advances: string;
        amount_recovered: string;
        salary_paid: string;
        remaining_payable: string;
    };
    employees: SalaryOverviewEmployeeRow[];
}

export interface EmployeeAdvancesResponse {
    currency_code: string;
    employee_id: string;
    employee_name: string;
    total_advances: string;
    total_recovered: string;
    outstanding_advance: string;
    advances: FinancialTransactionItem[];
}

export interface EmployeeFinancialSummaryResponse {
    currency_code: string;
    employee: {
        id: string;
        employee_code: string;
        full_name: string;
        branch_name: string;
        payment_schedule: PaymentSchedule;
        employment_status: string;
    };
    active_compensation: CompensationProfileItem | null;
    money_summary: {
        total_advances: string;
        total_recovered: string;
        remaining_advance: string;
        total_bonuses: string;
        salary_paid: string;
        salary_payable: string;
    };
    current_period: SalaryOverviewEmployeeRow | null;
    recent_transactions: FinancialTransactionItem[];
    recent_payments: SalaryPaymentItem[];
    payroll_records: PayrollRecordItem[];
}

export interface CreateFinancialTransactionPayload {
    employee_id: string;
    transaction_type: FinancialTransactionType;
    amount: string;
    reason: string;
    transaction_date?: string;
    salary_period_start?: string | null;
    salary_period_end?: string | null;
    payment_method?: SalaryPaymentMethod | "";
    payment_reference?: string;
    notes?: string;
    already_paid?: boolean;
    idempotency_key?: string;
}

export interface CreateSalaryPaymentPayload {
    payroll_record_id: string;
    employee_id?: string;
    amount: string;
    payment_method: SalaryPaymentMethod;
    payment_reference?: string;
    payment_date?: string;
    notes?: string;
    idempotency_key?: string;
}
