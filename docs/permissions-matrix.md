# Permissions Matrix & Data Isolation — WageTrack

## 1. Access Control Architecture

1. **Authentication**: Every `/api/v1/` endpoint (except `/auth/login/`, `/auth/refresh/`, `/health/`) requires a valid SimpleJWT Bearer access token.
2. **Company Membership Verification**:
   - Every authenticated request resolves the user's active `CompanyMembership` (`company_id`, `role`, `is_active=True`).
   - Users cannot pass an arbitrary `company_id` in URL/body to access another tenant; if a user belongs to multiple companies in the future, `X-Company-ID` header is validated against their active `CompanyMembership` records, returning `403 Forbidden` on mismatch.
3. **Role Isolation**:
   - `ADMIN`: Full operational control within **their own company only**.
   - `EMPLOYEE`: Restricted strictly to `/api/v1/me/...` self-service endpoints and their own `EmployeeProfile`. **All `/api/v1/admin/...` or management endpoints explicitly deny `EMPLOYEE` tokens with `403 Forbidden`.**
4. **Object-Level Ownership**:
   - For `ADMIN`: `obj.company_id == request.company_id`. Cross-company IDs return `404 Not Found` (to prevent tenant enumeration) or `403`.
   - For `EMPLOYEE`: `obj.company_id == request.company_id AND obj.employee_id == request.employee_profile.id`.

---

## 2. Role Permissions Matrix

Legend: **C** = Create, **R** = Read, **U** = Update, **D** = Soft-Deactivate / Reverse (never hard delete financial data), **—** = Denied (`403 Forbidden`).

| Resource / Action | `ADMIN` (Own Company) | `EMPLOYEE` (Own Records Only) | Notes |
|---|---|---|---|
| **Auth & Session** | | | |
| Login / Refresh / Logout | C | C | JWT issuance & blacklist |
| Switch Language (`en` / `hi`) | U | U | Updates `User.preferred_language` |
| **Company & Branches** | | | |
| View Company Settings | R | R (limited: name, currency, timezone) | Employee gets read-only subset |
| Update Company Settings | U | — | |
| Create / Update / Deactivate Branch | C, R, U, D | R (assigned active branches only) | |
| **Employees & Wage Structures** | | | |
| List / Search Company Employees | R | — | |
| Create Employee Profile | C | — | |
| Update Employee Profile (Status, Branch, Schedule) | U | — | |
| Update Own Permitted Profile Fields (e.g., language, emergency contact/email if allowed) | U (self) | U (permitted fields only) | Cannot edit `employee_code`, `salary`, `status`, `branch` |
| View Employee Wage Structure & History | R | R (own active rate & history) | |
| Create / Update Effective-Dated Wage Structure | C | — | Closes prior row, creates new row |
| **Attendance & Location** | | | |
| View All Company Attendance | R | — | Filterable by date, branch, employee |
| View Own Attendance History | R | R | |
| Admin Mark Single Attendance | C | — | |
| Admin Bulk Mark Attendance | C | — | |
| Admin Correct Attendance (with Reason) | U | — | Creates `AttendanceCorrectionLog` + wage delta |
| Employee Self Check-In / Check-Out (with GPS) | C (if employee profile linked) | C | Captures `AttendanceLocationEvent` |
| View Check-In/Out Coordinates & Google Maps Link | R | R (own only) | |
| View Attendance Correction Logs | R | R (own summary, or Admin-only*) | *See Unresolved Decisions |
| **Wage Ledger (Earnings, Bonuses, Deductions)** | | | |
| View Company Wage Ledger | R | — | |
| View Own Wage Ledger & Earnings Summary | R | R | |
| Add Bonus (`CREDIT`) | C | — | |
| Add Deduction (`DEBIT`) | C | — | |
| Reverse Ledger Adjustment | C (reversal entry) | — | Never hard-deleted |
| **Payments, Advances & Reversals** | | | |
| Record Wage Payment (Full / Partial) | C | — | Requires `Idempotency-Key` |
| Give Salary Advance | C | — | Requires `Idempotency-Key` |
| Reverse Payment Transaction | C | — | Requires `reason` |
| View Payment History & Allocations | R | R (own only) | |
| View Outstanding Balance | R | R (own only) | |
| **Payroll** | | | |
| Create / Preview Draft Payroll Run | C, R | — | |
| Finalize Payroll Run | U | — | Locks included attendance |
| Record Payroll Payouts | C | — | |
| View Own Finalized Payslip / Run Item | R | R (finalized items only) | Draft runs hidden from employees |
| **Reports & Audit Logs** | | | |
| Company Attendance & Financial Reports / Exports | R | — | |
| View Immutable `AuditLog` | R | — | Strictly Admin-only |

---

## 3. Explicit Security Guarantees

1. **No Cross-Company Leakage**: A `COMPANY_ADMIN` in Company A can never read, list, aggregate, or mutate employees, branches, attendance, payments, or payroll belonging to Company B.
2. **No Privilege Escalation**: `EMPLOYEE` users cannot assign themselves `ADMIN` role, modify `WageStructure`, mark attendance for other employees, backdate/correct attendance after marking, record payments, or access `/api/v1/admin/*` routes.
3. **Immutable Financial History**: Neither `ADMIN` nor `EMPLOYEE` has any API endpoint to `DELETE` a `WageLedgerEntry`, `PaymentTransaction`, `PaymentAllocation`, `AttendanceCorrectionLog`, or `AuditLog`.
4. **OpenAPI Documentation Access**: `drf-spectacular` schema/Swagger UI is enabled in development/staging and restricted to authenticated staff or disabled in production unless explicitly enabled via env var.
