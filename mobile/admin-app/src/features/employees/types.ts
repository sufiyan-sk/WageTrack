import type { UploadImageFile } from "@/features/auth/types";
import type { PaymentSchedule } from "@/features/company/types";

export type EmploymentStatus = "ACTIVE" | "INACTIVE" | "TERMINATED";

export interface EmployeeBranchRef {
    id: string;
    name: string;
    code: string;
    city: string;
    is_active: boolean;
    is_primary?: boolean;
}

export interface EmployeeBranchAssignmentItem {
    id: string;
    branch_id: string;
    branch_name: string;
    branch_code: string;
    is_primary: boolean;
    assigned_from: string;
    assigned_to: string | null;
    is_active: boolean;
}

export interface EmployeeHistoryItem {
    id: string;
    event_type: "JOINED" | "PROFILE_UPDATED" | "BRANCH_CHANGED" | "ROLE_CHANGED" | "STATUS_CHANGED";
    effective_date: string;
    previous_value: Record<string, unknown> | null;
    new_value: Record<string, unknown> | null;
    notes: string;
    changed_by_name: string | null;
    created_at: string;
}

export interface EmployeeListItemData {
    id: string;
    employee_code: string;
    full_name: string;
    phone: string;
    email: string;
    profile_photo_url: string | null;
    joining_date: string;
    designation: string;
    department: string;
    employment_status: EmploymentStatus;
    payment_schedule: PaymentSchedule;
    primary_branch: EmployeeBranchRef;
    assigned_branches: EmployeeBranchRef[];
    created_at: string;
}

export interface EmployeeDetailData extends EmployeeListItemData {
    user_id: string | null;
    address: string;
    emergency_contact_name: string;
    emergency_contact_phone: string;
    emergency_contact_relation: string;
    branch_assignments: EmployeeBranchAssignmentItem[];
    employment_history: EmployeeHistoryItem[];
    updated_at: string;
}

export interface EmployeeWritePayload {
    employee_code?: string;
    full_name: string;
    phone: string;
    email?: string;
    address?: string;
    joining_date: string;
    designation?: string;
    department?: string;
    primary_branch_id: string;
    branch_ids?: string[];
    employment_status?: EmploymentStatus;
    payment_schedule?: PaymentSchedule;
    emergency_contact_name?: string;
    emergency_contact_phone?: string;
    emergency_contact_relation?: string;
    profile_photo_file?: UploadImageFile | null;
    notes?: string;
}

export interface EmployeeListParams {
    search?: string;
    branch_id?: string;
    status?: EmploymentStatus | "";
    page?: number;
    page_size?: number;
}
