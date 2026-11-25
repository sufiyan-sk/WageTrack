# Development Roadmap & Open Decisions — WageTrack

## 1. Staged Implementation Plan

Each stage is small, independently testable, and requires approval before moving to the next.

| Stage | Name | Scope & Deliverables | Verification Criteria |
|---|---|---|---|
| **Stage 1** | **System Architecture & Database Design** *(Current)* | Architecture, PostgreSQL schema + Mermaid ER diagram, business rules, scenarios A–G, permissions matrix, API spec, roadmap. | Documentation review & resolution of open business decisions. |
| **Stage 2** | **Backend Project Foundation, Auth & Multi-Tenancy** | Django project scaffold (`config/`, `apps/common`, `apps/accounts`, `apps/companies`, `apps/audit`), PostgreSQL + Docker/Compose dev setup, Celery/Redis config, `User`, `Company`, `Branch`, `CompanyMembership`, SimpleJWT, `drf-spectacular` OpenAPI, EN/HI i18n setup. | Unit & API tests for JWT login/refresh, company isolation, role guards, `/health/`, `/api/schema/`. |
| **Stage 3** | **Employees & Versioned Wage Structures** | `apps/employees`: `EmployeeProfile`, `EmployeeBranchAssignment`, effective-dated `WageStructure` with PostgreSQL exclusion constraint, service layer, Admin & `/me/profile/` endpoints. | Tests for Scenario D (non-overlapping wage rate changes), multi-branch assignments, and `EMPLOYEE` 403 guards. |
| **Stage 4** | **Attendance & Location Tracking** | `apps/attendance`: `AttendanceRecord`, `AttendanceLocationEvent`, `AttendanceCorrectionLog`, Haversine distance calculation, single & bulk attendance mark, correction workflow, Celery reverse-geocoding stub/task, Admin & Employee check-in/out APIs. | Tests for bulk mark idempotency, GPS storage, correction audit log, and cross-branch same-day attendance (Scenario G). |
| **Stage 5** | **Wage Ledger, Payments, Advances & Reversals** | `apps/wages` & `apps/payments`: `WageLedgerEntry`, `PaymentTransaction`, `PaymentAllocation`, FIFO allocation engine, advance auto-offset, bonuses/deductions, attendance correction delta adjustments, payment reversal, idempotency keys & `SELECT FOR UPDATE` concurrency tests. | Automated test suite proving Scenarios A, B, C, D, E, F, G invariants to the exact paisa. |
| **Stage 6** | **Payroll Runs, Reports & Async Exports** | `apps/payroll` & `apps/reports`: `PayrollRun`, `PayrollRunItem`, draft/recalculate/finalize/payout lifecycle, attendance locking, dashboard & branch reports, Celery CSV/PDF export tasks. | End-to-end payroll lifecycle tests, locked-attendance correction tests, report accuracy tests. |
| **Stage 7** | **Admin Mobile App Foundation & Design System** | Expo + TypeScript + Expo Router + NativeWind setup, Design System tokens & primitives (purple gradient hero cards, light-grey surfaces, circular controls, soft shadows), i18n (`en`/`hi`), SecureStore JWT auth flow, TanStack Query client. | Design System gallery / component verification, auth login/refresh test, language toggle test. |
| **Stage 8** | **Admin App Core Modules (Employees & Attendance)** | Dashboard Home, Employee directory/create/profile/wage-history screens, Daily & Bulk Attendance marking, Correction modal with reason, In-app Location Map viewer + "Open in Google Maps" action. | React Hook Form + Zod validation tests, API integration tests, Android/iOS responsive checks. |
| **Stage 9** | **Admin App Finance, Payroll & Reports** | Employee financial ledger screen, Full/Partial Payment flow, Salary Advance flow, Bonus/Deduction flow, Payment Reversal modal, Payroll Run wizard & disbursement, Reports & Audit log viewer. | Full manual + automated E2E QA against Scenarios A–G on mobile UI. |
| **Stage 10** | **Production Hardening & Release Readiness** | Security audit, rate limiting, production Django settings, Sentry/structured logging hooks, DB backup/migration checks, EAS build configuration, performance tuning. | Full regression test suite, OpenAPI contract validation, production checklist sign-off. |
| **Stage 11** | **Future Employee Mobile App** *(Separate Release)* | Expo Employee app reusing Design System & `/api/v1/me/*` APIs: circular Check-In/Out with GPS, personal history, earnings & outstanding balance, payslips. | Employee app E2E verification and permission boundary audit. |

---

## 2. Unresolved Business Decisions (Require Stakeholder Confirmation)

To avoid inventing accounting or HR policies, please confirm the following before Stage 3–6 implementation:

1. **Monthly Salary (`MONTHLY`) Proration & Attendance Rule**:
   - Should monthly salaried employees accrue daily (`monthly_rate / days_in_month` or `monthly_rate / 30` or `monthly_rate / working_days_in_month`), or accrue as a single `MONTHLY_SALARY` entry at month-end minus `ABSENT` / `UNPAID_LEAVE` deductions?
   - How should `HALF_DAY` and `OVERTIME` apply to `MONTHLY` employees?
2. **Holiday (`HOLIDAY`) Default Pay Rule**:
   - Is a marked `HOLIDAY` paid at `1.00×` daily rate by default for `DAILY` workers, or only for `MONTHLY` workers unless configured per company?
3. **Same-Day Multi-Branch Attendance (Scenario G)**:
   - If a `DAILY`-rated employee works at Branch A and Branch B on the **same calendar date**, should that earn two separate branch wages, be capped at 1 day (split), or require `HOURLY` / explicit Admin override?
4. **Overpayment & Advance Validation Policy**:
   - When recording a `WAGE_PAYMENT` that exceeds the employee's current unpaid wages, should the backend:
     - **Option A**: Reject with a validation error telling Admin to record the excess as a `SALARY_ADVANCE`?
     - **Option B**: Allow it and automatically carry the excess as unallocated advance credit?
   - When issuing a `SALARY_ADVANCE` to an employee who already has unpaid earned wages, should it automatically offset existing unpaid wages immediately, or strictly offset *future* wages / payroll runs?
5. **Salary Advance Auto-Offset vs Manual Deduction in Payroll**:
   - Should advances automatically offset newly generated daily wages as they are earned (FIFO), or remain unallocated until the Admin explicitly chooses how much advance to deduct during Payment/Payroll?
6. **Employee Visibility of Correction Logs & Audit Trails**:
   - In the future Employee app, should employees see the Admin's `reason` on `AttendanceCorrectionLog`, or only the updated attendance status and wage adjustment entry?
7. **Geofencing Policy for Future Employee Check-In**:
   - When an employee checks in outside a branch's `geofence_radius_meters`, should the API **warn/flag** (`is_out_of_geofence`) and allow check-in, or **block** check-in?
8. **Payroll Locking vs Late Corrections**:
   - When an Admin corrects attendance inside an already `FINALIZED` payroll period, should the resulting `ATTENDANCE_ADJUSTMENT` carry into the **next** open payroll run, or reopen the finalized run? (Recommended: carry forward into the next open period to preserve finalized payroll immutability.)
9. **Employee Login Credentials**:
   - Will employees log in using **Phone + OTP** (SMS provider needed), **Phone + Password/PIN** set by Admin, or **Email + Password**?
