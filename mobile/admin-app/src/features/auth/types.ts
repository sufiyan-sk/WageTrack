export type UserRole = "COMPANY_OWNER" | "ADMIN" | "EMPLOYEE";

export type AccountStatus = "PENDING_ONBOARDING" | "ACTIVE" | "SUSPENDED" | "INACTIVE";

export type OTPPurpose = "SIGNUP" | "LOGIN" | "EMAIL_CHANGE";

export type OnboardingStep =
    "ADMIN_DETAILS" | "COMPANY_DETAILS" | "BRANCHES" | "REVIEW" | "COMPLETED";

export interface CompanyMembershipSummary {
    id: string;
    name: string;
    slug: string;
    currency_code: string;
    timezone: string;
    role: UserRole;
}

export interface AuthUserProfile {
    id: string;
    email: string | null;
    is_email_verified: boolean;
    phone: string | null;
    first_name: string;
    last_name: string;
    full_name: string;
    role: UserRole;
    account_status: AccountStatus;
    preferred_language: "en" | "hi";
    is_active: boolean;
    company: CompanyMembershipSummary | null;
}

export interface LoginResponse {
    access: string | null;
    refresh: string | null;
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
