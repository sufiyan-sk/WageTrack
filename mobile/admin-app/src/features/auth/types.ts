export type UserRole = "COMPANY_OWNER" | "ADMIN" | "MANAGER" | "ACCOUNTANT" | "EMPLOYEE";

export type InvitableAdminRole = "ADMIN" | "MANAGER" | "ACCOUNTANT";

export type AccountStatus = "PENDING_ONBOARDING" | "ACTIVE" | "SUSPENDED" | "INACTIVE";

export type OTPPurpose = "SIGNUP" | "LOGIN" | "EMAIL_CHANGE" | "PHONE_CHANGE";

export type OnboardingStep =
    | "ADMIN_DETAILS"
    | "COMPANY_DETAILS"
    | "BRANCHES"
    | "REVIEW"
    | "COMPLETED";

export type InvitationStatus = "PENDING" | "ACCEPTED" | "EXPIRED" | "REVOKED";

export type ThemeMode = "LIGHT" | "DARK" | "SYSTEM";

export type DateFormatOption = "DD/MM/YYYY" | "MM/DD/YYYY" | "YYYY-MM-DD";

export interface CompanyMembershipSummary {
    id: string;
    name: string;
    slug: string;
    logo_url?: string | null;
    currency_code: string;
    timezone: string;
    role: UserRole;
    status?: string;
    invitation_status?: InvitationStatus | "REMOVED";
    last_active_at?: string | null;
    permissions?: string[];
}

export interface ActiveMembershipDetail {
    id: string;
    role: UserRole;
    permissions: string[];
    membership_version: number;
    status: string;
}

export interface AuthUserProfile {
    id: string;
    email: string | null;
    is_email_verified: boolean;
    phone: string | null;
    first_name: string;
    last_name: string;
    full_name: string;
    profile_image_url?: string | null;
    role: UserRole;
    account_status: AccountStatus;
    preferred_language: "en" | "hi";
    is_active: boolean;
    last_login?: string | null;
    created_at?: string;
    updated_at?: string;
    company: CompanyMembershipSummary | null;
    active_membership?: ActiveMembershipDetail | null;
    memberships?: CompanyMembershipSummary[];
}

export interface LoginResponse {
    access: string | null;
    refresh: string | null;
    session_id?: string;
    onboarding_required: boolean;
    onboarding_token?: string;
    requires_company_selection: boolean;
    memberships: CompanyMembershipSummary[];
    user: AuthUserProfile;
}

export interface RegisterResponse {
    detail: string;
    email: string;
    expires_at: string;
    resend_cooldown_seconds: number;
}

export interface VerifyOTPResponse {
    verified: boolean;
    purpose: OTPPurpose;
    onboarding_required?: boolean;
    onboarding_token?: string;
    has_password?: boolean;
    access?: string;
    refresh?: string;
    requires_company_selection?: boolean;
    memberships?: CompanyMembershipSummary[];
    user: AuthUserProfile;
}

export interface UploadImageFile {
    uri: string;
    fileName?: string | null;
    mimeType?: string | null;
    file?: Blob | null;
}

export interface OnboardingAdminDetails {
    first_name: string;
    last_name: string;
    phone: string;
    verified_email?: string;
    profile_image_file?: UploadImageFile | null;
}

export interface OnboardingCompanyDetails {
    company_name: string;
    industry?: string;
    phone: string;
    email?: string;
    address: string;
    country: string;
    state: string;
    city: string;
    postal_code: string;
    timezone: string;
    currency_code: string;
    logo_file?: UploadImageFile | null;
}

export interface OnboardingBranchItem {
    name: string;
    address: string;
    city: string;
    state: string;
    postal_code: string;
    latitude?: string | null;
    longitude?: string | null;
}

export interface OnboardingBranchesData {
    has_multiple_branches: boolean;
    branches: OnboardingBranchItem[];
}

export interface OnboardingStatusResponse {
    verified_email: string;
    has_password: boolean;
    current_step: OnboardingStep;
    admin_details: Partial<OnboardingAdminDetails>;
    company_details: Partial<OnboardingCompanyDetails>;
    branches_data: Partial<OnboardingBranchesData>;
    completed: boolean;
    completed_company_id: string | null;
}

export interface UserPreferencesData {
    notify_attendance: boolean;
    notify_employees: boolean;
    notify_salary_payments: boolean;
    notify_advances_bonuses: boolean;
    notify_account_alerts: boolean;
    notify_admin_invitations: boolean;
    theme_mode: ThemeMode;
    date_format: DateFormatOption;
    preferred_language: "en" | "hi";
}

export interface ActiveSessionItem {
    id: string;
    device_name: string;
    platform: string;
    ip_address: string | null;
    active_company_name: string | null;
    last_active_at: string;
    created_at: string;
    is_current: boolean;
}

export interface LoginHistoryItem {
    id: string;
    company_name: string | null;
    method: string;
    ip_address: string;
    user_agent: string;
    created_at: string;
}

export interface SessionsResponse {
    active_sessions: ActiveSessionItem[];
    login_history: LoginHistoryItem[];
}

export interface PermissionMeta {
    key: string;
    label: string;
    group: string;
}

export interface CompanyAdminMember {
    id: string;
    user_id: string;
    full_name: string;
    email: string;
    phone: string | null;
    profile_image_url: string | null;
    role: UserRole;
    permissions: string[];
    status: "ACTIVE" | "SUSPENDED";
    is_active: boolean;
    invitation_status: InvitationStatus | "REMOVED";
    invited_by_name: string | null;
    last_login: string | null;
    last_active_at: string | null;
    created_at: string;
}

export interface CompanyInvitationItem {
    id: string;
    email: string;
    phone: string;
    full_name: string;
    role: InvitableAdminRole;
    permissions: string[];
    status: InvitationStatus;
    resend_count: number;
    expires_at: string;
    last_sent_at: string | null;
    accepted_at: string | null;
    revoked_at: string | null;
    invited_by_name: string | null;
    created_at: string;
}

export interface TeamOverviewResponse {
    admins: CompanyAdminMember[];
    invitations: CompanyInvitationItem[];
    permissions_catalog: PermissionMeta[];
    role_defaults: Record<string, string[]>;
}

export interface InvitationPreviewResponse {
    company_id: string;
    company_name: string;
    company_logo_url: string | null;
    masked_email: string;
    invitee_name: string;
    role: InvitableAdminRole;
    expires_at: string;
    user_exists: boolean;
}

export type SupportReportType = "BUG" | "FEATURE" | "FEEDBACK";
export type BugSeverity = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL" | "";

export interface SupportReportItem {
    id: string;
    report_code: string;
    report_type: SupportReportType;
    title: string;
    description: string;
    category: string;
    severity: BugSeverity;
    attachment_url: string | null;
    app_version: string;
    device_info: string;
    os_info: string;
    current_screen: string;
    status: "OPEN" | "IN_REVIEW" | "RESOLVED" | "CLOSED";
    created_at: string;
}
