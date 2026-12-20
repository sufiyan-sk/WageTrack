import type { AttendanceStatus } from "@/features/attendance/types";

export interface DashboardBranchItem {
    id: string;
    name: string;
    code: string;
    is_primary: boolean;
}

export interface DashboardWorkforceSummary {
    total_active_employees: number;
    present: number;
    half_day: number;
    absent: number;
    leave: number;
    holiday: number;
    weekly_off: number;
    not_marked: number;
    recorded_count: number;
    completion_percent: number;
}

export interface DashboardAttendanceItem {
    id: string | null;
    employee_id: string;
    employee_code: string;
    employee_name: string;
    profile_photo_url: string | null;
    branch_id: string;
    branch_name: string;
    status: AttendanceStatus;
    check_in_display: string | null;
    check_out_display: string | null;
    worked_minutes: number;
    is_overnight: boolean;
}

export interface DashboardWageOverview {
    period_start: string;
    period_end: string;
    period_label: string;
    period_display: string;
    currency_code: string;
    earned_wages: string;
    bonuses: string;
    salary_payable: string;
    advance_outstanding: string;
    advance_recovered: string;
    salary_paid: string;
    reporting_scope: string;
    has_records: boolean;
}

export interface DashboardPendingItem {
    id: string;
    type: "ATTENDANCE_UNMARKED" | "ATTENDANCE_CORRECTION" | "PAYROLL_REVIEW" | "PENDING_SALARY";
    title: string;
    subtitle: string;
    count: number;
    severity: "warning" | "info" | "primary";
    route: "/attendance" | "/wages" | "/payments";
    params?: Record<string, string>;
}

export interface AdminDashboardResponse {
    admin: {
        id: string;
        first_name: string;
        last_name: string;
        full_name: string;
        role: string;
    };
    company: {
        id: string;
        name: string;
        timezone: string;
        currency_code: string;
    };
    current_date: string;
    current_date_display: string;
    branches: DashboardBranchItem[];
    selected_branch_id: string | null;
    supports_branches: boolean;
    workforce: DashboardWorkforceSummary;
    today_attendance: DashboardAttendanceItem[];
    wage_overview: DashboardWageOverview;
    pending_attention: DashboardPendingItem[];
}
