export type BranchStatus = "ACTIVE" | "INACTIVE";

export type PaymentSchedule = "DAILY" | "WEEKLY" | "BIWEEKLY" | "MONTHLY" | "FLEXIBLE";

export interface CompanySettingsData {
    default_work_hours: string;
    default_payment_schedule: PaymentSchedule;
    require_gps_for_employee_checkin: boolean;
    max_advance_recovery_percent?: string;
    require_payment_reference?: boolean;
    date_format?: "DD/MM/YYYY" | "MM/DD/YYYY" | "YYYY-MM-DD";
}

export interface AttendancePolicyData {
    work_start_time: string;
    work_end_time: string;
    late_grace_minutes: number;
    half_day_threshold_minutes: number;
    overtime_enabled: boolean;
    allow_multiple_checkins?: boolean;
}

export interface CompanyProfile {
    id: string;
    name: string;
    slug: string;
    logo_url: string | null;
    industry: string;
    phone: string;
    email: string;
    address: string;
    country: string;
    state: string;
    city: string;
    postal_code: string;
    currency_code: string;
    timezone: string;
    default_language: "en" | "hi";
    status: "ACTIVE" | "SUSPENDED" | "INACTIVE";
    is_active: boolean;
    settings: CompanySettingsData;
    attendance_policy: AttendancePolicyData;
    branches_count: number;
    active_employees_count: number;
}

export interface CompanyUpdatePayload {
    name?: string;
    industry?: string;
    phone?: string;
    email?: string;
    address?: string;
    country?: string;
    state?: string;
    city?: string;
    postal_code?: string;
    currency_code?: string;
    timezone?: string;
    default_language?: "en" | "hi";
    settings?: Partial<CompanySettingsData>;
    attendance_policy?: Partial<AttendancePolicyData>;
}

export interface BranchItem {
    id: string;
    name: string;
    code: string;
    address: string;
    city: string;
    state: string;
    postal_code: string;
    latitude: string | null;
    longitude: string | null;
    geofence_radius_meters: number | null;
    is_primary: boolean;
    status: BranchStatus;
    is_active: boolean;
    employees_count: number;
}

export interface BranchWritePayload {
    name?: string;
    code?: string;
    address?: string;
    city?: string;
    state?: string;
    postal_code?: string;
    latitude?: string | null;
    longitude?: string | null;
    geofence_radius_meters?: number | null;
    is_primary?: boolean;
    status?: BranchStatus;
    is_active?: boolean;
}
