"""Canonical role and granular permission definitions for WageTrack."""

ALL_ADMIN_PERMISSIONS: tuple[str, ...] = (
    "employees.view",
    "employees.create",
    "employees.edit",
    "employees.delete",
    "attendance.view",
    "attendance.mark",
    "attendance.edit",
    "wages.view",
    "advances.create",
    "bonuses.create",
    "salary_payments.create",
    "reports.view",
    "admins.invite",
    "admins.manage",
    "company.settings.manage",
)

ALL_ADMIN_PERMISSION_SET = frozenset(ALL_ADMIN_PERMISSIONS)

PERMISSION_METADATA: tuple[dict[str, str], ...] = (
    {"key": "employees.view", "label": "View Employees", "group": "Employees"},
    {"key": "employees.create", "label": "Add Employees", "group": "Employees"},
    {"key": "employees.edit", "label": "Edit Employees", "group": "Employees"},
    {"key": "employees.delete", "label": "Deactivate / Remove Employees", "group": "Employees"},
    {"key": "attendance.view", "label": "View Attendance", "group": "Attendance"},
    {"key": "attendance.mark", "label": "Mark Attendance", "group": "Attendance"},
    {"key": "attendance.edit", "label": "Correct Attendance", "group": "Attendance"},
    {"key": "wages.view", "label": "View Wages & Payroll", "group": "Wages & Pay"},
    {"key": "advances.create", "label": "Record & Reverse Advances", "group": "Wages & Pay"},
    {"key": "bonuses.create", "label": "Record & Reverse Bonuses", "group": "Wages & Pay"},
    {
        "key": "salary_payments.create",
        "label": "Finalize Payroll & Pay Salaries",
        "group": "Wages & Pay",
    },
    {"key": "reports.view", "label": "View Dashboard & Audit Reports", "group": "Reports"},
    {"key": "admins.invite", "label": "Invite Company Admins", "group": "Team & Settings"},
    {
        "key": "admins.manage",
        "label": "Manage Admin Roles & Permissions",
        "group": "Team & Settings",
    },
    {
        "key": "company.settings.manage",
        "label": "Manage Company & Branch Settings",
        "group": "Team & Settings",
    },
)

DEFAULT_ROLE_PERMISSIONS: dict[str, list[str]] = {
    "COMPANY_OWNER": list(ALL_ADMIN_PERMISSIONS),
    "ADMIN": [
        "employees.view",
        "employees.create",
        "employees.edit",
        "employees.delete",
        "attendance.view",
        "attendance.mark",
        "attendance.edit",
        "wages.view",
        "advances.create",
        "bonuses.create",
        "salary_payments.create",
        "reports.view",
        "admins.invite",
        "company.settings.manage",
    ],
    "MANAGER": [
        "employees.view",
        "employees.create",
        "employees.edit",
        "attendance.view",
        "attendance.mark",
        "attendance.edit",
        "reports.view",
    ],
    "ACCOUNTANT": [
        "employees.view",
        "attendance.view",
        "wages.view",
        "advances.create",
        "bonuses.create",
        "salary_payments.create",
        "reports.view",
    ],
    "EMPLOYEE": [],
}

ADMIN_ACCESS_ROLES = frozenset({"COMPANY_OWNER", "ADMIN", "MANAGER", "ACCOUNTANT"})
INVITABLE_ADMIN_ROLES = frozenset({"ADMIN", "MANAGER", "ACCOUNTANT"})
