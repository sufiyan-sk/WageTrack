import type { PaymentSchedule } from "@/features/company/types";

export type CompensationType = "DAILY" | "WEEKLY" | "HOURLY" | "MONTHLY";
export type OvertimePolicy = "DISABLED" | "MULTIPLIER" | "FIXED_HOURLY";
export type HalfDayPolicy = "RATIO" | "FIXED_AMOUNT";
export type WorkingDayPolicy = "CALENDAR_DAYS" | "FIXED_30_DAYS" | "FIXED_WORKING_DAYS";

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
