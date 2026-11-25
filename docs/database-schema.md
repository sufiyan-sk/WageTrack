# PostgreSQL Database Schema — WageTrack

All tables use **UUID primary keys** (`uuid.uuid4`), **timezone-aware timestamps** (`TIMESTAMPTZ`), and **`NUMERIC(12, 2)` (`DecimalField`)** for monetary values. Financial and audit records use `ON DELETE PROTECT` / `RESTRICT` so historical data can never be silently cascaded away.

---

## 1. Entity Relationship Diagram

```mermaid
erDiagram
    Company ||--o{ Branch : has
    Company ||--o{ CompanyMembership : has
    Company ||--o{ EmployeeProfile : employs
    User ||--o{ CompanyMembership : holds
    User ||--o| EmployeeProfile : links_to

    EmployeeProfile ||--o{ EmployeeBranchAssignment : assigned_to
    Branch ||--o{ EmployeeBranchAssignment : hosts
    EmployeeProfile ||--o{ WageStructure : has_rates

    EmployeeProfile ||--o{ AttendanceRecord : logs
    Branch ||--o{ AttendanceRecord : occurs_at
    AttendanceRecord ||--o{ AttendanceLocationEvent : captures
    AttendanceRecord ||--o{ AttendanceCorrectionLog : audited_by

    EmployeeProfile ||--o{ WageLedgerEntry : accrues
    AttendanceRecord ||--o{ WageLedgerEntry : generates
    Branch ||--o{ WageLedgerEntry : attributed_to
    WageStructure ||--o{ WageLedgerEntry : calculated_with
    WageLedgerEntry ||--o{ WageLedgerEntry : adjusts_or_reverses

    EmployeeProfile ||--o{ PaymentTransaction : receives
    PaymentTransaction ||--o{ PaymentTransaction : reverses
    PaymentTransaction ||--o{ PaymentAllocation : allocates
    WageLedgerEntry ||--o{ PaymentAllocation : settled_by

    Company ||--o{ PayrollRun : runs
    Branch ||--o{ PayrollRun : scoped_to
    PayrollRun ||--o{ PayrollRunItem : contains
    EmployeeProfile ||--o{ PayrollRunItem : summarized_in
    PayrollRunItem ||--o{ PaymentTransaction : settled_via

    Company ||--o{ AuditLog : records
    User ||--o{ AuditLog : performs
```

---

## 2. Table Definitions, Constraints & Indexes

### 2.1 Identity & Multi-Tenancy

#### `accounts_user`
Platform user identity (authentication principal).
| Column | Type | Constraints / Notes |
|---|---|---|
| `id` | `UUID` | PK |
| `email` | `VARCHAR(255)` | NULLable, unique when not null |
| `phone` | `VARCHAR(20)` | NULLable, unique when not null |
| `password` | `VARCHAR(128)` | NOT NULL (Argon2/PBKDF2 hash) |
| `full_name` | `VARCHAR(150)` | NOT NULL |
| `preferred_language` | `VARCHAR(10)` | NOT NULL, default `'en'`, CHECK IN (`'en'`, `'hi'`) |
| `is_active` | `BOOLEAN` | NOT NULL, default `true` |
| `is_staff` | `BOOLEAN` | NOT NULL, default `false` (platform ops only) |
| `last_login` | `TIMESTAMPTZ` | NULLable |
| `created_at` | `TIMESTAMPTZ` | NOT NULL, default `now()` |
| `updated_at` | `TIMESTAMPTZ` | NOT NULL, default `now()` |

- **Constraints**:
  - `CHECK (email IS NOT NULL OR phone IS NOT NULL)`
  - Partial unique indexes: `UNIQUE (lower(email)) WHERE email IS NOT NULL`, `UNIQUE (phone) WHERE phone IS NOT NULL`

#### `companies_company`
Tenant root. Every operational record belongs to exactly one company.
| Column | Type | Constraints / Notes |
|---|---|---|
| `id` | `UUID` | PK |
| `name` | `VARCHAR(150)` | NOT NULL |
| `slug` | `VARCHAR(100)` | UNIQUE, NOT NULL |
| `currency_code` | `VARCHAR(3)` | NOT NULL, default `'INR'` |
| `timezone` | `VARCHAR(64)` | NOT NULL, default `'Asia/Kolkata'` |
| `default_language` | `VARCHAR(10)` | NOT NULL, default `'en'` |
| `default_work_hours` | `NUMERIC(4,2)` | NOT NULL, default `8.00`, `CHECK (> 0 AND <= 24)` |
| `is_active` | `BOOLEAN` | NOT NULL, default `true` |
| `created_at` | `TIMESTAMPTZ` | NOT NULL |
| `updated_at` | `TIMESTAMPTZ` | NOT NULL |

#### `companies_branch`
Physical or operational work locations within a company (supports Scenario G).
| Column | Type | Constraints / Notes |
|---|---|---|
| `id` | `UUID` | PK |
| `company_id` | `UUID` | FK -> `companies_company(id)` ON DELETE RESTRICT, NOT NULL |
| `name` | `VARCHAR(150)` | NOT NULL |
| `code` | `VARCHAR(32)` | NOT NULL |
| `address` | `TEXT` | NOT NULL, default `''` |
| `latitude` | `NUMERIC(9,6)` | NULLable, `CHECK (latitude BETWEEN -90 AND 90)` |
| `longitude` | `NUMERIC(9,6)` | NULLable, `CHECK (longitude BETWEEN -180 AND 180)` |
| `geofence_radius_meters` | `INTEGER` | NULLable, `CHECK (> 0)` |
| `is_active` | `BOOLEAN` | NOT NULL, default `true` |
| `created_at` | `TIMESTAMPTZ` | NOT NULL |
| `updated_at` | `TIMESTAMPTZ` | NOT NULL |

- **Constraints & Indexes**:
  - `UNIQUE (company_id, code)`
  - `UNIQUE (company_id, id)` (supports composite tenant-safe FKs)
  - `INDEX idx_branch_company_active ON (company_id, is_active)`

#### `accounts_companymembership`
Links users to companies with an explicit role.
| Column | Type | Constraints / Notes |
|---|---|---|
| `id` | `UUID` | PK |
| `company_id` | `UUID` | FK -> `companies_company(id)` ON DELETE RESTRICT, NOT NULL |
| `user_id` | `UUID` | FK -> `accounts_user(id)` ON DELETE RESTRICT, NOT NULL |
| `role` | `VARCHAR(20)` | NOT NULL, CHECK IN (`'ADMIN'`, `'EMPLOYEE'`) |
| `is_active` | `BOOLEAN` | NOT NULL, default `true` |
| `created_at` | `TIMESTAMPTZ` | NOT NULL |
| `updated_at` | `TIMESTAMPTZ` | NOT NULL |

- **Constraints & Indexes**:
  - `UNIQUE (company_id, user_id)`
  - `INDEX idx_membership_user_active ON (user_id, is_active)`

---

### 2.2 Employees & Versioned Wage Structures

#### `employees_employeeprofile`
Represents a worker on payroll. `user_id` is nullable so Admins can register and manage employees before Employee App accounts are provisioned.
| Column | Type | Constraints / Notes |
|---|---|---|
| `id` | `UUID` | PK |
| `company_id` | `UUID` | FK -> `companies_company(id)` ON DELETE RESTRICT, NOT NULL |
| `user_id` | `UUID` | FK -> `accounts_user(id)` ON DELETE SET NULL, NULLable |
| `employee_code` | `VARCHAR(32)` | NOT NULL (e.g. `EMP-001`) |
| `full_name` | `VARCHAR(150)` | NOT NULL |
| `phone` | `VARCHAR(20)` | NOT NULL |
| `email` | `VARCHAR(255)` | NULLable |
| `primary_branch_id` | `UUID` | FK -> `companies_branch(id)` ON DELETE RESTRICT, NOT NULL |
| `designation` | `VARCHAR(100)` | NOT NULL, default `''` |
| `department` | `VARCHAR(100)` | NOT NULL, default `''` |
| `joining_date` | `DATE` | NOT NULL |
| `employment_status` | `VARCHAR(20)` | NOT NULL, default `'ACTIVE'`, CHECK IN (`'ACTIVE'`, `'INACTIVE'`, `'TERMINATED'`) |
| `payment_schedule` | `VARCHAR(20)` | NOT NULL, default `'MONTHLY'`, CHECK IN (`'DAILY'`, `'WEEKLY'`, `'BIWEEKLY'`, `'MONTHLY'`, `'FLEXIBLE'`) |
| `payout_details` | `JSONB` | NOT NULL, default `'{}'` (UPI ID / masked bank ref — never raw secrets) |
| `created_by_id` | `UUID` | FK -> `accounts_user(id)` ON DELETE RESTRICT, NOT NULL |
| `created_at` | `TIMESTAMPTZ` | NOT NULL |
| `updated_at` | `TIMESTAMPTZ` | NOT NULL |

- **Constraints & Indexes**:
  - `UNIQUE (company_id, employee_code)`
  - `UNIQUE (company_id, phone)`
  - Partial unique index: `UNIQUE (company_id, user_id) WHERE user_id IS NOT NULL`
  - `INDEX idx_emp_company_status ON (company_id, employment_status)`
  - `INDEX idx_emp_company_branch ON (company_id, primary_branch_id)`

#### `employees_employeebranchassignment`
Allows an employee to be authorized and tracked across multiple branches (Scenario G).
| Column | Type | Constraints / Notes |
|---|---|---|
| `id` | `UUID` | PK |
| `company_id` | `UUID` | FK -> `companies_company(id)` ON DELETE RESTRICT, NOT NULL |
| `employee_id` | `UUID` | FK -> `employees_employeeprofile(id)` ON DELETE RESTRICT, NOT NULL |
| `branch_id` | `UUID` | FK -> `companies_branch(id)` ON DELETE RESTRICT, NOT NULL |
| `is_primary` | `BOOLEAN` | NOT NULL, default `false` |
| `assigned_from` | `DATE` | NOT NULL |
| `assigned_to` | `DATE` | NULLable, `CHECK (assigned_to IS NULL OR assigned_to >= assigned_from)` |
| `is_active` | `BOOLEAN` | NOT NULL, default `true` |
| `created_at` | `TIMESTAMPTZ` | NOT NULL |
| `updated_at` | `TIMESTAMPTZ` | NOT NULL |

- **Constraints & Indexes**:
  - `INDEX idx_emp_branch_lookup ON (company_id, employee_id, branch_id, is_active)`

#### `employees_wagestructure`
Effective-dated wage rates (Scenario D). Historical rows are closed (`effective_to`), never overwritten.
| Column | Type | Constraints / Notes |
|---|---|---|
| `id` | `UUID` | PK |
| `company_id` | `UUID` | FK -> `companies_company(id)` ON DELETE RESTRICT, NOT NULL |
| `employee_id` | `UUID` | FK -> `employees_employeeprofile(id)` ON DELETE RESTRICT, NOT NULL |
| `wage_type` | `VARCHAR(20)` | NOT NULL, CHECK IN (`'DAILY'`, `'HOURLY'`, `'MONTHLY'`) |
| `base_rate` | `NUMERIC(12,2)` | NOT NULL, `CHECK (base_rate > 0)` |
| `standard_work_hours` | `NUMERIC(4,2)` | NOT NULL, default `8.00`, `CHECK (standard_work_hours > 0 AND standard_work_hours <= 24)` |
| `overtime_hourly_rate` | `NUMERIC(12,2)` | NULLable, `CHECK (overtime_hourly_rate IS NULL OR overtime_hourly_rate >= 0)` |
| `half_day_ratio` | `NUMERIC(4,3)` | NOT NULL, default `0.500`, `CHECK (half_day_ratio > 0 AND half_day_ratio <= 1)` |
| `effective_from` | `DATE` | NOT NULL |
| `effective_to` | `DATE` | NULLable, `CHECK (effective_to IS NULL OR effective_to >= effective_from)` |
| `notes` | `TEXT` | NOT NULL, default `''` |
| `created_by_id` | `UUID` | FK -> `accounts_user(id)` ON DELETE RESTRICT, NOT NULL |
| `created_at` | `TIMESTAMPTZ` | NOT NULL |

- **Constraints & Indexes**:
  - PostgreSQL exclusion constraint (requires `btree_gist` extension):
    `EXCLUDE USING gist (employee_id WITH =, daterange(effective_from, COALESCE(effective_to, 'infinity'::date), '[]') WITH &&)`
    Prevents overlapping wage rate periods for the same employee at the database level!
  - `INDEX idx_wage_emp_dates ON (company_id, employee_id, effective_from DESC)`

---

### 2.3 Attendance & Location Tracking

#### `attendance_attendancerecord`
Daily / shift-branch attendance log.
| Column | Type | Constraints / Notes |
|---|---|---|
| `id` | `UUID` | PK |
| `company_id` | `UUID` | FK -> `companies_company(id)` ON DELETE RESTRICT, NOT NULL |
| `employee_id` | `UUID` | FK -> `employees_employeeprofile(id)` ON DELETE RESTRICT, NOT NULL |
| `branch_id` | `UUID` | FK -> `companies_branch(id)` ON DELETE RESTRICT, NOT NULL |
| `attendance_date` | `DATE` | NOT NULL (in company local timezone) |
| `status` | `VARCHAR(20)` | NOT NULL, CHECK IN (`'PRESENT'`, `'HALF_DAY'`, `'ABSENT'`, `'PAID_LEAVE'`, `'UNPAID_LEAVE'`, `'HOLIDAY'`) |
| `check_in_at` | `TIMESTAMPTZ` | NULLable |
| `check_out_at` | `TIMESTAMPTZ` | NULLable, `CHECK (check_out_at IS NULL OR check_in_at IS NULL OR check_out_at >= check_in_at)` |
| `worked_minutes` | `INTEGER` | NOT NULL, default `0`, `CHECK (worked_minutes >= 0 AND worked_minutes <= 1440)` |
| `overtime_minutes` | `INTEGER` | NOT NULL, default `0`, `CHECK (overtime_minutes >= 0 AND overtime_minutes <= 720)` |
| `source` | `VARCHAR(20)` | NOT NULL, CHECK IN (`'ADMIN_MANUAL'`, `'ADMIN_BULK'`, `'EMPLOYEE_APP'`) |
| `notes` | `TEXT` | NOT NULL, default `''` |
| `is_locked` | `BOOLEAN` | NOT NULL, default `false` (locked once finalized in payroll; corrections require adjustment workflow) |
| `version` | `INTEGER` | NOT NULL, default `1` |
| `created_by_id` | `UUID` | FK -> `accounts_user(id)` ON DELETE RESTRICT, NOT NULL |
| `updated_by_id` | `UUID` | FK -> `accounts_user(id)` ON DELETE RESTRICT, NOT NULL |
| `created_at` | `TIMESTAMPTZ` | NOT NULL |
| `updated_at` | `TIMESTAMPTZ` | NOT NULL |

- **Constraints & Indexes**:
  - `UNIQUE (company_id, employee_id, attendance_date, branch_id)` — Allows an employee to work across two branches even on the same calendar day (Scenario G) while preventing duplicate records at the same branch on the same date.
  - `INDEX idx_att_company_date ON (company_id, attendance_date DESC, branch_id)`
  - `INDEX idx_att_emp_date ON (company_id, employee_id, attendance_date DESC)`

#### `attendance_attendancelocationevent`
Immutable GPS capture records for check-in / check-out events.
| Column | Type | Constraints / Notes |
|---|---|---|
| `id` | `UUID` | PK |
| `company_id` | `UUID` | FK -> `companies_company(id)` ON DELETE RESTRICT, NOT NULL |
| `attendance_record_id` | `UUID` | FK -> `attendance_attendancerecord(id)` ON DELETE RESTRICT, NOT NULL |
| `employee_id` | `UUID` | FK -> `employees_employeeprofile(id)` ON DELETE RESTRICT, NOT NULL |
| `branch_id` | `UUID` | FK -> `companies_branch(id)` ON DELETE RESTRICT, NOT NULL |
| `event_type` | `VARCHAR(16)` | NOT NULL, CHECK IN (`'CHECK_IN'`, `'CHECK_OUT'`) |
| `latitude` | `NUMERIC(9,6)` | NOT NULL, `CHECK (latitude BETWEEN -90 AND 90)` |
| `longitude` | `NUMERIC(9,6)` | NOT NULL, `CHECK (longitude BETWEEN -180 AND 180)` |
| `accuracy_meters` | `NUMERIC(8,2)` | NULLable, `CHECK (accuracy_meters IS NULL OR accuracy_meters >= 0)` |
| `captured_at` | `TIMESTAMPTZ` | NOT NULL |
| `received_at` | `TIMESTAMPTZ` | NOT NULL, default `now()` |
| `address_snapshot` | `TEXT` | NOT NULL, default `''` |
| `distance_from_branch_meters` | `NUMERIC(10,2)` | NULLable |
| `is_mock_location_suspected` | `BOOLEAN` | NOT NULL, default `false` |
| `device_metadata` | `JSONB` | NOT NULL, default `'{}'` |

- **Constraints & Indexes**:
  - `UNIQUE (attendance_record_id, event_type)`
  - `INDEX idx_loc_company_emp_time ON (company_id, employee_id, captured_at DESC)`

#### `attendance_attendancecorrectionlog`
Append-only audit trail specifically for attendance corrections (Scenario E).
| Column | Type | Constraints / Notes |
|---|---|---|
| `id` | `UUID` | PK |
| `company_id` | `UUID` | FK -> `companies_company(id)` ON DELETE RESTRICT, NOT NULL |
| `attendance_record_id` | `UUID` | FK -> `attendance_attendancerecord(id)` ON DELETE RESTRICT, NOT NULL |
| `corrected_by_id` | `UUID` | FK -> `accounts_user(id)` ON DELETE RESTRICT, NOT NULL |
| `previous_state` | `JSONB` | NOT NULL |
| `new_state` | `JSONB` | NOT NULL |
| `reason` | `TEXT` | NOT NULL, `CHECK (length(trim(reason)) > 0)` |
| `wage_adjustment_triggered` | `BOOLEAN` | NOT NULL, default `false` |
| `created_at` | `TIMESTAMPTZ` | NOT NULL |

- **Indexes**:
  - `INDEX idx_att_corr_record ON (company_id, attendance_record_id, created_at DESC)`

---

### 2.4 Financial Ledger, Payments, Advances & Payroll

#### `wages_wageledgerentry`
Append-only ledger of everything **earned** or **adjusted** (Scenario A, B, D, E, G). Never deleted; payments never reduce rows in this table.
| Column | Type | Constraints / Notes |
|---|---|---|
| `id` | `UUID` | PK |
| `company_id` | `UUID` | FK -> `companies_company(id)` ON DELETE RESTRICT, NOT NULL |
| `employee_id` | `UUID` | FK -> `employees_employeeprofile(id)` ON DELETE RESTRICT, NOT NULL |
| `branch_id` | `UUID` | FK -> `companies_branch(id)` ON DELETE RESTRICT, NULLable |
| `attendance_record_id` | `UUID` | FK -> `attendance_attendancerecord(id)` ON DELETE RESTRICT, NULLable |
| `wage_structure_id` | `UUID` | FK -> `employees_wagestructure(id)` ON DELETE RESTRICT, NULLable |
| `payroll_run_id` | `UUID` | FK -> `payroll_payrollrun(id)` ON DELETE RESTRICT, NULLable |
| `reference_entry_id` | `UUID` | FK -> `wages_wageledgerentry(id)` ON DELETE RESTRICT, NULLable |
| `entry_type` | `VARCHAR(30)` | NOT NULL, CHECK IN (`'DAILY_WAGE'`, `'HOURLY_WAGE'`, `'MONTHLY_SALARY'`, `'OVERTIME'`, `'BONUS'`, `'DEDUCTION'`, `'ATTENDANCE_ADJUSTMENT'`, `'REVERSAL'`) |
| `direction` | `VARCHAR(10)` | NOT NULL, CHECK IN (`'CREDIT'`, `'DEBIT'`) |
| `amount` | `NUMERIC(12,2)` | NOT NULL, `CHECK (amount > 0)` |
| `effective_date` | `DATE` | NOT NULL |
| `rate_applied` | `NUMERIC(12,2)` | NULLable (snapshot from `WageStructure` at calculation time) |
| `units_worked` | `NUMERIC(6,2)` | NULLable (e.g., `1.00`, `0.50`, `8.00`) |
| `description` | `TEXT` | NOT NULL |
| `idempotency_key` | `VARCHAR(128)` | NULLable |
| `created_by_id` | `UUID` | FK -> `accounts_user(id)` ON DELETE RESTRICT, NOT NULL |
| `created_at` | `TIMESTAMPTZ` | NOT NULL |

- **Constraints & Indexes**:
  - Partial unique index: `UNIQUE (company_id, idempotency_key) WHERE idempotency_key IS NOT NULL`
  - Partial unique index: `UNIQUE (attendance_record_id, entry_type) WHERE attendance_record_id IS NOT NULL AND entry_type IN ('DAILY_WAGE', 'HOURLY_WAGE', 'OVERTIME')` (prevents duplicate base wage generation for a single attendance record; subsequent edits create `ATTENDANCE_ADJUSTMENT`)
  - `INDEX idx_ledger_emp_date ON (company_id, employee_id, effective_date DESC)`
  - `INDEX idx_ledger_branch ON (company_id, branch_id, effective_date DESC)`
  - `INDEX idx_ledger_attendance ON (attendance_record_id) WHERE attendance_record_id IS NOT NULL`

#### `payments_paymenttransaction`
Immutable log of disbursements and payment reversals (Scenarios A, B, C, F).
| Column | Type | Constraints / Notes |
|---|---|---|
| `id` | `UUID` | PK |
| `company_id` | `UUID` | FK -> `companies_company(id)` ON DELETE RESTRICT, NOT NULL |
| `employee_id` | `UUID` | FK -> `employees_employeeprofile(id)` ON DELETE RESTRICT, NOT NULL |
| `payroll_run_item_id` | `UUID` | FK -> `payroll_payrollrunitem(id)` ON DELETE RESTRICT, NULLable |
| `reversed_transaction_id` | `UUID` | FK -> `payments_paymenttransaction(id)` ON DELETE RESTRICT, NULLable |
| `transaction_type` | `VARCHAR(24)` | NOT NULL, CHECK IN (`'WAGE_PAYMENT'`, `'SALARY_ADVANCE'`, `'PAYROLL_PAYOUT'`, `'PAYMENT_REVERSAL'`) |
| `amount` | `NUMERIC(12,2)` | NOT NULL, `CHECK (amount > 0)` |
| `payment_method` | `VARCHAR(20)` | NOT NULL, CHECK IN (`'CASH'`, `'UPI'`, `'BANK_TRANSFER'`, `'CHEQUE'`, `'OTHER'`) |
| `payment_date` | `DATE` | NOT NULL |
| `paid_at` | `TIMESTAMPTZ` | NOT NULL |
| `reference_number` | `VARCHAR(100)` | NOT NULL, default `''` |
| `status` | `VARCHAR(16)` | NOT NULL, default `'POSTED'`, CHECK IN (`'POSTED'`, `'REVERSED'`) |
| `idempotency_key` | `VARCHAR(128)` | NOT NULL |
| `notes` | `TEXT` | NOT NULL, default `''` |
| `created_by_id` | `UUID` | FK -> `accounts_user(id)` ON DELETE RESTRICT, NOT NULL |
| `created_at` | `TIMESTAMPTZ` | NOT NULL |

- **Constraints & Indexes**:
  - `UNIQUE (company_id, idempotency_key)`
  - Partial unique index: `UNIQUE (reversed_transaction_id) WHERE reversed_transaction_id IS NOT NULL` (a payment can only be reversed once!)
  - `CHECK ((transaction_type = 'PAYMENT_REVERSAL' AND reversed_transaction_id IS NOT NULL) OR (transaction_type != 'PAYMENT_REVERSAL' AND reversed_transaction_id IS NULL))`
  - `INDEX idx_pay_emp_date ON (company_id, employee_id, payment_date DESC, status)`

#### `payments_paymentallocation`
Links `PaymentTransaction` (including `SALARY_ADVANCE`) to specific `WageLedgerEntry` records (Scenarios A, B, C, F).
| Column | Type | Constraints / Notes |
|---|---|---|
| `id` | `UUID` | PK |
| `company_id` | `UUID` | FK -> `companies_company(id)` ON DELETE RESTRICT, NOT NULL |
| `payment_transaction_id` | `UUID` | FK -> `payments_paymenttransaction(id)` ON DELETE RESTRICT, NOT NULL |
| `wage_ledger_entry_id` | `UUID` | FK -> `wages_wageledgerentry(id)` ON DELETE RESTRICT, NOT NULL |
| `allocated_amount` | `NUMERIC(12,2)` | NOT NULL, `CHECK (allocated_amount > 0)` |
| `allocation_type` | `VARCHAR(24)` | NOT NULL, CHECK IN (`'WAGE_SETTLEMENT'`, `'ADVANCE_OFFSET'`) |
| `is_reversed` | `BOOLEAN` | NOT NULL, default `false` |
| `reversed_at` | `TIMESTAMPTZ` | NULLable |
| `created_at` | `TIMESTAMPTZ` | NOT NULL |

- **Constraints & Indexes**:
  - `INDEX idx_alloc_payment ON (payment_transaction_id, is_reversed)`
  - `INDEX idx_alloc_ledger ON (wage_ledger_entry_id, is_reversed)`
  - `INDEX idx_alloc_company ON (company_id, created_at DESC)`

#### `payroll_payrollrun`
Groups a payroll cycle for a company (optionally filtered to a branch).
| Column | Type | Constraints / Notes |
|---|---|---|
| `id` | `UUID` | PK |
| `company_id` | `UUID` | FK -> `companies_company(id)` ON DELETE RESTRICT, NOT NULL |
| `branch_id` | `UUID` | FK -> `companies_branch(id)` ON DELETE RESTRICT, NULLable |
| `title` | `VARCHAR(150)` | NOT NULL |
| `period_start` | `DATE` | NOT NULL |
| `period_end` | `DATE` | NOT NULL, `CHECK (period_end >= period_start)` |
| `schedule_type` | `VARCHAR(20)` | NOT NULL, CHECK IN (`'DAILY'`, `'WEEKLY'`, `'BIWEEKLY'`, `'MONTHLY'`, `'CUSTOM'`) |
| `status` | `VARCHAR(20)` | NOT NULL, default `'DRAFT'`, CHECK IN (`'DRAFT'`, `'FINALIZED'`, `'PARTIALLY_PAID'`, `'PAID'`, `'VOIDED'`) |
| `total_gross_earnings` | `NUMERIC(14,2)` | NOT NULL, default `0.00` |
| `total_bonuses` | `NUMERIC(14,2)` | NOT NULL, default `0.00` |
| `total_deductions` | `NUMERIC(14,2)` | NOT NULL, default `0.00` |
| `total_prior_payments` | `NUMERIC(14,2)` | NOT NULL, default `0.00` |
| `total_advance_offset` | `NUMERIC(14,2)` | NOT NULL, default `0.00` |
| `total_net_payable` | `NUMERIC(14,2)` | NOT NULL, default `0.00` |
| `finalized_by_id` | `UUID` | FK -> `accounts_user(id)` ON DELETE RESTRICT, NULLable |
| `finalized_at` | `TIMESTAMPTZ` | NULLable |
| `created_by_id` | `UUID` | FK -> `accounts_user(id)` ON DELETE RESTRICT, NOT NULL |
| `created_at` | `TIMESTAMPTZ` | NOT NULL |
| `updated_at` | `TIMESTAMPTZ` | NOT NULL |

- **Indexes**:
  - `INDEX idx_payroll_company_period ON (company_id, period_start DESC, period_end DESC, status)`

#### `payroll_payrollrunitem`
Per-employee statement within a `PayrollRun`.
| Column | Type | Constraints / Notes |
|---|---|---|
| `id` | `UUID` | PK |
| `company_id` | `UUID` | FK -> `companies_company(id)` ON DELETE RESTRICT, NOT NULL |
| `payroll_run_id` | `UUID` | FK -> `payroll_payrollrun(id)` ON DELETE RESTRICT, NOT NULL |
| `employee_id` | `UUID` | FK -> `employees_employeeprofile(id)` ON DELETE RESTRICT, NOT NULL |
| `days_present` | `NUMERIC(5,2)` | NOT NULL, default `0.00` |
| `hours_worked` | `NUMERIC(7,2)` | NOT NULL, default `0.00` |
| `gross_earnings` | `NUMERIC(12,2)` | NOT NULL, default `0.00` |
| `overtime_amount` | `NUMERIC(12,2)` | NOT NULL, default `0.00` |
| `bonuses_amount` | `NUMERIC(12,2)` | NOT NULL, default `0.00` |
| `deductions_amount` | `NUMERIC(12,2)` | NOT NULL, default `0.00` |
| `prior_payments_amount` | `NUMERIC(12,2)` | NOT NULL, default `0.00` |
| `advance_offset_amount` | `NUMERIC(12,2)` | NOT NULL, default `0.00` |
| `net_payable` | `NUMERIC(12,2)` | NOT NULL, default `0.00` |
| `paid_via_run_amount` | `NUMERIC(12,2)` | NOT NULL, default `0.00` |
| `item_status` | `VARCHAR(20)` | NOT NULL, default `'PENDING'`, CHECK IN (`'PENDING'`, `'PARTIALLY_PAID'`, `'PAID'`) |
| `breakdown_snapshot` | `JSONB` | NOT NULL, default `'{}'` (branch & wage-rate breakdown) |
| `created_at` | `TIMESTAMPTZ` | NOT NULL |

- **Constraints & Indexes**:
  - `UNIQUE (payroll_run_id, employee_id)`
  - `INDEX idx_payroll_item_emp ON (company_id, employee_id, created_at DESC)`

---

### 2.5 Audit Log

#### `audit_auditlog`
Append-only system-wide audit trail.
| Column | Type | Constraints / Notes |
|---|---|---|
| `id` | `UUID` | PK |
| `company_id` | `UUID` | FK -> `companies_company(id)` ON DELETE RESTRICT, NOT NULL |
| `actor_id` | `UUID` | FK -> `accounts_user(id)` ON DELETE RESTRICT, NULLable (null for Celery system jobs) |
| `actor_role` | `VARCHAR(20)` | NOT NULL (`'ADMIN'`, `'EMPLOYEE'`, `'SYSTEM'`) |
| `action` | `VARCHAR(64)` | NOT NULL |
| `entity_type` | `VARCHAR(64)` | NOT NULL |
| `entity_id` | `UUID` | NOT NULL |
| `before_state` | `JSONB` | NULLable |
| `after_state` | `JSONB` | NULLable |
| `reason` | `TEXT` | NOT NULL, default `''` |
| `request_metadata` | `JSONB` | NOT NULL, default `'{}'` (`ip`, `user_agent`, `request_id`) |
| `created_at` | `TIMESTAMPTZ` | NOT NULL, default `now()` |

- **Indexes**:
  - `INDEX idx_audit_company_time ON (company_id, created_at DESC)`
  - `INDEX idx_audit_entity ON (company_id, entity_type, entity_id, created_at DESC)`
  - `INDEX idx_audit_actor ON (company_id, actor_id, created_at DESC)`

---

## 3. Company-Level Data Isolation Strategy

1. **Mandatory `company_id` Column**: Every business table includes `company_id` directly (not merely reachable via multi-hop joins) so single-table queries, reports, and indexes always filter cleanly by `company_id = <auth_company_id>`.
2. **Service & Selector Enforcement**: Every `selector` and `service` method accepts `company_id` from the verified `CompanyMembership` (never trusting a raw `company_id` in a request body without verifying membership).
3. **Cross-Tenant FK Integrity**: Services validate that all referenced FKs (`employee_id`, `branch_id`, `wage_structure_id`, `attendance_record_id`, `wage_ledger_entry_id`) belong to the exact same `company_id`. Optionally reinforced in PostgreSQL migrations via composite foreign keys `(company_id, target_id)`.
4. **PostgreSQL Row-Level Security (RLS) Readiness**: Because `company_id` exists on every tenant table, PostgreSQL RLS policies can be layered on as defense-in-depth in production without schema refactoring.
