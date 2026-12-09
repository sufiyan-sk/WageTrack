export type AttendanceStatus =
    "NOT_MARKED" | "PRESENT" | "HALF_DAY" | "ABSENT" | "LEAVE" | "HOLIDAY" | "WEEKLY_OFF";

export type AttendanceFilterTab = "ALL" | AttendanceStatus;

export type AttendanceSource = "ADMIN_MANUAL" | "ADMIN_BULK" | "EMPLOYEE_APP";

export type AttendanceEventType = "MARKED" | "CHECK_IN" | "CHECK_OUT" | "CORRECTED";

export interface AttendanceEventItem {
    id: string;
    event_type: AttendanceEventType;
    event_time: string;
    event_time_local: string | null;
    event_time_display: string | null;
    source: AttendanceSource;
    branch_name: string;
    notes: string;
    metadata: Record<string, unknown>;
    recorded_by_name: string | null;
    created_at: string;
}

export interface AttendanceCorrectionLogItem {
    id: string;
    previous_state: Record<string, unknown>;
    new_state: Record<string, unknown>;
    reason: string;
    wage_adjustment_triggered: boolean;
    corrected_by_name: string | null;
    created_at: string;
}

export interface AttendanceSummaryCounts {
    present: number;
    absent: number;
    half_day: number;
    leave: number;
    holiday: number;
    weekly_off: number;
    not_marked: number;
    total: number;
}

export interface AttendanceRosterItem {
    id: string | null;
    employee_id: string;
    employee_code: string;
    employee_name: string;
    designation: string;
    profile_photo_url: string | null;
    branch_id: string;
    branch_name: string;
    attendance_date: string;
    status: AttendanceStatus;
    company_timezone: string;
    check_in_at: string | null;
    check_out_at: string | null;
    check_in_local: string | null;
    check_out_local: string | null;
    check_in_display: string | null;
    check_out_display: string | null;
    break_minutes: number;
    worked_minutes: number;
    overtime_minutes: number;
    is_overnight: boolean;
    source: AttendanceSource | null;
    notes: string;
    is_approved: boolean;
    version: number;
    events_count: number;
    corrections_count: number;
}

export interface AttendanceRecordDetail extends AttendanceRosterItem {
    id: string;
    is_locked: boolean;
    events: AttendanceEventItem[];
    correction_logs: AttendanceCorrectionLogItem[];
    created_at: string;
    updated_at: string;
}

export interface DailyAttendanceResponse {
    date: string;
    company_timezone: string;
    summary: AttendanceSummaryCounts;
    count: number;
    next: string | null;
    previous: string | null;
    results: AttendanceRosterItem[];
}

export interface EmployeeAttendanceHistoryResponse {
    employee: {
        id: string;
        employee_code: string;
        full_name: string;
        primary_branch_id: string;
        primary_branch_name: string;
    };
    company_timezone: string;
    summary: AttendanceSummaryCounts;
    count: number;
    next: string | null;
    previous: string | null;
    results: AttendanceRosterItem[];
}

export interface AttendanceEventsResponse {
    attendance_id: string;
    company_timezone: string;
    events: AttendanceEventItem[];
    correction_logs: AttendanceCorrectionLogItem[];
}

export interface AttendanceSessionInput {
    check_in_time?: string | null;
    check_out_time?: string | null;
    check_in_at?: string | null;
    check_out_at?: string | null;
    is_overnight?: boolean;
    notes?: string;
}

export interface ManualAttendancePayload {
    employee_id: string;
    attendance_date: string;
    branch_id?: string | null;
    status: AttendanceStatus;
    check_in_time?: string | null;
    check_out_time?: string | null;
    break_minutes?: number;
    is_overnight?: boolean;
    notes?: string;
    sessions?: AttendanceSessionInput[];
}

export interface BulkAttendanceItemInput {
    employee_id: string;
    status: AttendanceStatus;
    branch_id?: string | null;
    check_in_time?: string | null;
    check_out_time?: string | null;
    break_minutes?: number;
    is_overnight?: boolean;
    notes?: string;
}

export interface BulkAttendancePayload {
    attendance_date: string;
    mark_all_unmarked?: boolean;
    branch_id?: string | null;
    status?: AttendanceStatus;
    check_in_time?: string | null;
    check_out_time?: string | null;
    break_minutes?: number;
    is_overnight?: boolean;
    notes?: string;
    items?: BulkAttendanceItemInput[];
}

export interface BulkAttendanceResult {
    attendance_date: string;
    affected_count: number;
    skipped_count: number;
    affected_employee_ids: string[];
    skipped_employee_ids: string[];
}

export interface AttendanceCorrectionPayload {
    status?: AttendanceStatus;
    branch_id?: string;
    check_in_time?: string | null;
    check_out_time?: string | null;
    check_in_at?: string | null;
    check_out_at?: string | null;
    break_minutes?: number;
    is_overnight?: boolean;
    notes?: string;
    reason: string;
    add_session?: AttendanceSessionInput;
}

export const ATTENDANCE_STATUS_META: Record<
    AttendanceStatus,
    { label: string; shortLabel: string; dotColor: string; textColor: string; bgColor: string }
> = {
    PRESENT: {
        label: "Present",
        shortLabel: "P",
        dotColor: "#32B879",
        textColor: "#1B8A56",
        bgColor: "#E8F8F0",
    },
    HALF_DAY: {
        label: "Half Day",
        shortLabel: "H",
        dotColor: "#F3B94D",
        textColor: "#A87414",
        bgColor: "#FFF6E5",
    },
    ABSENT: {
        label: "Absent",
        shortLabel: "A",
        dotColor: "#E65C69",
        textColor: "#C23B48",
        bgColor: "#FDECEF",
    },
    LEAVE: {
        label: "Leave",
        shortLabel: "L",
        dotColor: "#3B82F6",
        textColor: "#2563C9",
        bgColor: "#EAF2FF",
    },
    HOLIDAY: {
        label: "Holiday",
        shortLabel: "HO",
        dotColor: "#8B5CF6",
        textColor: "#5B21B6",
        bgColor: "#F3EEFF",
    },
    WEEKLY_OFF: {
        label: "Weekly Off",
        shortLabel: "WO",
        dotColor: "#64748B",
        textColor: "#475569",
        bgColor: "#F1F5F9",
    },
    NOT_MARKED: {
        label: "Not Marked",
        shortLabel: "NM",
        dotColor: "#A99AF2",
        textColor: "#30245F",
        bgColor: "#EFEAFE",
    },
};
