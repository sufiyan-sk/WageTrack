import type { PaymentSchedule } from "@/features/company/types";

export type CompensationType = "DAILY" | "HOURLY" | "MONTHLY";
export type OvertimePolicy = "DISABLED" | "MULTIPLIER" | "FIXED_HOURLY";
export type HalfDayPolicy = "RATIO" | "FIXED_AMOUNT";
export type WorkingDayPolicy = "CALENDAR_DAYS" | "FIXED_30_DAYS" | "FIXED_WORKING_DAYS";

export type WageType =
    | "DAILY_WAGE"
    | "HOURLY_WAGE"
    | "MONTHLY_SALARY"
    | "OVERTIME"
    | "BONUS"
    | "DEDUCTION"
    | "ATTENDANCE_ADJUSTMENT"
    | "REVERSAL";

export type LedgerDirection = "CREDIT" | "DEBIT";
export type WageLedgerStatus =
    "GENERATED" | "APPROVED" | "PARTIALLY_PAID" | "PAID" | "ADJUSTED" | "VOIDED";

export interface CompensationProfileItem {
    id: string;
    employee_id: string;
    employee_name: string;
    employee_code: string;
    branch_name: string;
    compensation_type: CompensationType;
    rate: string;
    effective_start_date: string;
    effective_end_date: string | null;
    payment_frequency: PaymentSchedule;
    standard_work_hours: string;
    overtime_policy: OvertimePolicy;
    overtime_multiplier: string;
    overtime_hourly_rate: string | null;
    half_day_policy: HalfDayPolicy;
    half_day_ratio: string;
    half_day_fixed_amount: string | null;
    pay_on_holiday: boolean;
    pay_on_weekly_off: boolean;
    pay_on_leave: boolean;
    deduct_breaks: boolean;
    working_day_policy: WorkingDayPolicy;
    monthly_working_days: number;
    deduct_unpaid_absence: boolean;
    applicable_attendance_policy_id: string | null;
    notes: string;
    is_active: boolean;
    can_edit_in_place: boolean;
    created_by_name: string | null;
    created_at: string;
    updated_at: string;
}

export interface CreateCompensationPayload {
    employee_id: string;
    compensation_type: CompensationType;
    rate: string;
    effective_start_date: string;
    effective_end_date?: string | null;
    payment_frequency?: PaymentSchedule;
    standard_work_hours?: string;
    overtime_policy?: OvertimePolicy;
    overtime_multiplier?: string;
    overtime_hourly_rate?: string | null;
    half_day_policy?: HalfDayPolicy;
    half_day_ratio?: string;
    half_day_fixed_amount?: string | null;
    pay_on_holiday?: boolean;
    pay_on_weekly_off?: boolean;
    pay_on_leave?: boolean;
    deduct_breaks?: boolean;
    working_day_policy?: WorkingDayPolicy;
    monthly_working_days?: number;
    deduct_unpaid_absence?: boolean;
    notes?: string;
}

export type UpdateCompensationPayload = Omit<Partial<CreateCompensationPayload>, "employee_id">;

export interface CompensationListResponse {
    count: number;
    next: string | null;
    previous: string | null;
    results: CompensationProfileItem[];
}

export interface EmployeeCompensationResponse {
    employee: {
        id: string;
        employee_code: string;
        full_name: string;
        branch_name: string;
        payment_schedule: PaymentSchedule;
        employment_status: string;
    };
    current_profile: CompensationProfileItem | null;
    history: CompensationProfileItem[];
}

export interface WageLedgerEntryItem {
    id: string;
    employee_id: string;
    employee_name: string;
    employee_code: string;
    branch_id: string | null;
    branch_name: string | null;
    attendance_record_id: string | null;
    attendance_status: string | null;
    compensation_profile_id: string | null;
    reference_entry_id: string | null;
    earning_date: string;
    period_start: string | null;
    period_end: string | null;
    wage_type: WageType;
    direction: LedgerDirection;
    quantity: string;
    rate: string;
    gross_amount: string;
    adjustments: string;
    final_amount: string;
    paid_amount: string;
    outstanding_amount: string;
    status: WageLedgerStatus;
    description: string;
    calculation_meta: Record<string, unknown>;
    created_by_name: string | null;
    created_at: string;
    updated_at: string;
}

export interface WageSummaryTotals {
    gross_credits: string;
    total_debits: string;
    bonus_total: string;
    deduction_total: string;
    overtime_total: string;
    net_earned: string;
    paid_total: string;
    outstanding_balance: string;
}

export interface WageLedgerListResponse {
    count: number;
    next: string | null;
    previous: string | null;
    currency_code: string;
    summary: WageSummaryTotals;
    results: WageLedgerEntryItem[];
}

export interface EmployeeWageSummaryResponse {
    count: number;
    next: string | null;
    previous: string | null;
    currency_code: string;
    employee: {
        id: string;
        employee_code: string;
        full_name: string;
        branch_name: string;
        payment_schedule: PaymentSchedule;
        employment_status: string;
    };
    current_compensation: CompensationProfileItem | null;
    summary: WageSummaryTotals;
    period_summary: WageSummaryTotals;
    results: WageLedgerEntryItem[];
}

export interface OutstandingEmployeeWageItem {
    employee_id: string;
    employee_code: string;
    full_name: string;
    branch_name: string;
    employment_status: string;
    compensation_type: CompensationType | null;
    current_rate: string | null;
    net_earned: string;
    paid_total: string;
    outstanding_amount: string;
    entries_count: number;
    last_earning_date: string | null;
}

export interface OutstandingWagesResponse {
    currency_code: string;
    summary: {
        total_earned: string;
        total_paid: string;
        total_outstanding: string;
        employees_count: number;
    };
    results: OutstandingEmployeeWageItem[];
}

export interface GenerateWagesPayload {
    attendance_date?: string;
    date_from?: string;
    date_to?: string;
    month?: string;
    employee_id?: string;
    branch_id?: string;
    include_monthly?: boolean;
}

export interface GenerateWagesResponse {
    generated_count: number;
    skipped_duplicate_count: number;
    skipped_zero_count: number;
    missing_compensation_employee_ids: string[];
    results: WageLedgerEntryItem[];
}

export interface BonusDeductionPayload {
    employee_id: string;
    earning_date?: string;
    amount: string;
    description: string;
}

export const WAGE_TYPE_META: Record<
    WageType,
    {
        label: string;
        unitLabel: string;
        tone: "primary" | "success" | "warning" | "danger" | "info";
    }
> = {
    DAILY_WAGE: { label: "Daily Wage", unitLabel: "day(s)", tone: "success" },
    HOURLY_WAGE: { label: "Hourly Wage", unitLabel: "hr(s)", tone: "info" },
    MONTHLY_SALARY: { label: "Monthly Salary", unitLabel: "period", tone: "primary" },
    OVERTIME: { label: "Overtime", unitLabel: "hr(s)", tone: "warning" },
    BONUS: { label: "Bonus", unitLabel: "bonus", tone: "success" },
    DEDUCTION: { label: "Deduction", unitLabel: "deduction", tone: "danger" },
    ATTENDANCE_ADJUSTMENT: { label: "Adjustment", unitLabel: "adj", tone: "warning" },
    REVERSAL: { label: "Reversal", unitLabel: "rev", tone: "danger" },
};
