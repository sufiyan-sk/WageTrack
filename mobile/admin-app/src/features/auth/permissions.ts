import type { AuthUserProfile, UserRole } from "./types";

export const ROLE_LABELS: Record<UserRole, string> = {
    COMPANY_OWNER: "Company Owner",
    ADMIN: "Company Admin",
    MANAGER: "Manager",
    ACCOUNTANT: "Accountant",
    EMPLOYEE: "Employee",
};

export function getRoleLabel(role: UserRole | string | undefined | null): string {
    if (!role) return "Administrator";
    return ROLE_LABELS[role as UserRole] ?? role;
}

export function getEffectiveRole(user: AuthUserProfile | null | undefined): UserRole | null {
    if (!user) return null;
    return user.active_membership?.role ?? user.company?.role ?? user.role ?? null;
}

export function hasPermission(
    user: AuthUserProfile | null | undefined,
    permissionKey: string,
): boolean {
    if (!user) return false;
    const role = getEffectiveRole(user);
    if (role === "COMPANY_OWNER") return true;
    const perms = user.active_membership?.permissions ?? user.company?.permissions ?? [];
    return perms.includes(permissionKey);
}

export function hasAnyPermission(
    user: AuthUserProfile | null | undefined,
    permissionKeys: string[],
): boolean {
    return permissionKeys.some((key) => hasPermission(user, key));
}
