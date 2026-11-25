# Business Rules & Financial Lifecycles — WageTrack

All monetary arithmetic uses Python `Decimal` rounded to 2 decimal places (`ROUND_HALF_UP`) and stored in PostgreSQL `NUMERIC(12, 2)`. All financial mutations execute inside `@transaction.atomic` while holding a row-level lock (`SELECT ... FOR UPDATE`) on the target `EmployeeProfile` to eliminate race conditions.

---

## 1. Attendance Lifecycle

### 1.1 Valid Statuses & Work Units
| Status | Default Work Units | Earns Wage? | Notes |
|---|---|---|---|
| `PRESENT` | `1.00` day (or actual `worked_minutes`) | Yes | Full shift |
| `HALF_DAY` | `half_day_ratio` (default `0.50`) | Yes | Half shift |
| `PAID_LEAVE` | `1.00` day | Yes | Approved paid leave |
| `HOLIDAY` | `1.00` (configurable) | Conditional* | *See unresolved decisions |
| `ABSENT` | `0.00` | No | Zero earnings |
| `UNPAID_LEAVE` | `0.00` | No | Zero earnings |

### 1.2 Marking Modes
1. **Admin Single Mark (`ADMIN_MANUAL`)**: Admin selects employee, branch, date, status, optional check-in/check-out times, and notes.
2. **Admin Bulk Mark (`ADMIN_BULK`)**: Admin selects a branch/group of employees for a date and submits statuses in one batch. Processed atomically per record (or via Celery for large batches) with idempotency per `(company_id, employee_id, attendance_date, branch_id)`.
3. **Employee Self Check-In / Check-Out (`EMPLOYEE_APP`, future release)**:
   - Check-In creates/updates `AttendanceRecord` with `check_in_at` (server `now()`) and records a `CHECK_IN` `AttendanceLocationEvent`.
   - Check-Out sets `check_out_at`, computes `worked_minutes`, derives `overtime_minutes` if applicable, sets status (`PRESENT` / `HALF_DAY` per rules), and records a `CHECK_OUT` `AttendanceLocationEvent`.

### 1.3 Location Capture & Google Maps Integration
- Captured coordinates (`latitude`, `longitude`, `accuracy_meters`, `captured_at`) are stored immutably in `AttendanceLocationEvent`.
- Distance from the selected `Branch` (`latitude`, `longitude`) is calculated using the Haversine formula and stored in `distance_from_branch_meters` for Admin visibility (advisory by default; geofence enforcement is configurable).
- Reverse geocoding (`address_snapshot`) runs asynchronously via Celery so check-in never fails if geocoding is slow or offline.
- **Google Maps Deep-Link**: Mobile app renders coordinates on an in-app map pin and provides an "Open in Google Maps" action launching `https://www.google.com/maps/search/?api=1&query=<latitude>,<longitude>`.

### 1.4 Attendance Correction Lifecycle (Scenario E)
- Attendance records are **never deleted**.
- Any modification after creation requires a non-empty `reason`.
- System writes an immutable `AttendanceCorrectionLog` capturing `previous_state`, `new_state`, `corrected_by`, and `reason`.
- If wages were already generated for that `AttendanceRecord`, the wage engine automatically computes the delta and posts an `ATTENDANCE_ADJUSTMENT` entry in `WageLedgerEntry` (never editing or deleting the original `WageLedgerEntry`).

---

## 2. Wage Calculation Lifecycle

### 2.1 Effective-Dated Rate Resolution (Scenario D)
When calculating wages for an `AttendanceRecord` on `attendance_date`:
1. Query `WageStructure` where `employee_id = record.employee_id`, `effective_from <= attendance_date`, and `(effective_to IS NULL OR effective_to >= attendance_date)`.
2. Because PostgreSQL enforces non-overlapping date ranges (`EXCLUDE USING gist`), at most one `WageStructure` matches.
3. Snapshot `wage_structure_id` and `rate_applied` directly onto `WageLedgerEntry`. Future rate updates never alter past ledger rows.

### 2.2 Wage Formulas by Type
- **Daily Wage (`DAILY`)**:
  - `PRESENT` / `PAID_LEAVE`: `base_rate × 1.00`
  - `HALF_DAY`: `base_rate × half_day_ratio` (default `0.500`)
  - `ABSENT` / `UNPAID_LEAVE`: `0.00`
  - Overtime (if `overtime_minutes > 0` and `overtime_hourly_rate` is set): `(overtime_minutes / 60) × overtime_hourly_rate`.
- **Hourly Wage (`HOURLY`)**:
  - `earned = (worked_minutes / 60) × base_rate`
  - Overtime (if `overtime_minutes > 0`): `(overtime_minutes / 60) × COALESCE(overtime_hourly_rate, base_rate)`.
- **Monthly Salary (`MONTHLY`)**:
  - Credited per payroll period or daily accrual basis (see Unresolved Decisions #1 for exact monthly proration convention).

### 2.3 Bonuses & Deductions
- **Bonus**: Creates `WageLedgerEntry(entry_type='BONUS', direction='CREDIT', amount=X)`. Increases total earned and net outstanding.
- **Deduction** (e.g., damage penalty, uniform fee, statutory deduction): Creates `WageLedgerEntry(entry_type='DEDUCTION', direction='DEBIT', amount=X)`. Reduces net payable earnings.
- **Important**: Salary advances and wage payments are **NEVER** recorded as `DEDUCTION` entries in `WageLedgerEntry`. They live in `PaymentTransaction` + `PaymentAllocation`.

---

## 3. Core Balance Invariants

For any employee (within a company) at any point in time:

1. **Net Earned Wages**:
   $$\text{NetEarned} = \sum \text{WageLedgerEntry}(\text{CREDIT}) - \sum \text{WageLedgerEntry}(\text{DEBIT})$$
2. **Total Active Disbursed Payments** (Wages + Advances):
   $$\text{TotalDisbursed} = \sum \text{PaymentTransaction}(\text{status}=\text{'POSTED'}, \text{type} \in \{\text{'WAGE\_PAYMENT'}, \text{'SALARY\_ADVANCE'}, \text{'PAYROLL\_PAYOUT'}\})$$
3. **Outstanding Balance**:
   $$\text{OutstandingBalance} = \text{NetEarned} - \text{TotalDisbursed}$$
   - If $\text{OutstandingBalance} > 0$: Company owes the employee money.
   - If $\text{OutstandingBalance} = 0$: Account is settled.
   - If $\text{OutstandingBalance} < 0$: Employee holds an **unadjusted advance balance** equal to $|\text{OutstandingBalance}|$.
4. **Partial Payment Invariant**:
   - Recording a payment increases `TotalDisbursed` and `PaymentAllocation`, reducing `OutstandingBalance` **without ever modifying `NetEarned`**.

---

## 4. Payment, Partial-Payment & Advance Lifecycles

### 4.1 Recording a Wage Payment (Full or Partial)
1. Validate `amount > 0`, `idempotency_key`, and lock `EmployeeProfile`.
2. Create `PaymentTransaction(transaction_type='WAGE_PAYMENT', amount=amount, status='POSTED')`.
3. Allocate `amount` across unpaid `WageLedgerEntry` (`CREDIT`) rows in **FIFO order** (oldest `effective_date`, `created_at` first), or to specific entries if selected by Admin, creating `PaymentAllocation(allocation_type='WAGE_SETTLEMENT')` rows.
   - Note: If payment exceeds current unpaid ledger entries, the unallocated remainder acts as advance credit (`UnallocatedAdvance`) unless blocked by validation (see Unresolved Decisions #3).
4. Write `AuditLog`.

### 4.2 Salary Advance Handling
1. Admin issues advance → creates `PaymentTransaction(transaction_type='SALARY_ADVANCE', amount=amount, status='POSTED')`.
2. If unpaid `WageLedgerEntry` rows already exist, policy determines whether advance auto-offsets existing unpaid wages or stays strictly as an unallocated advance until payroll/future wages (default recommendation: auto-offset against future/unpaid wages via `PaymentAllocation(allocation_type='ADVANCE_OFFSET')`, configurable).
3. When new wages are posted (`WageLedgerEntry` `CREDIT`), the wage service checks if the employee has unallocated `POSTED` advance/overpayment balance and automatically creates `PaymentAllocation(allocation_type='ADVANCE_OFFSET')` entries up to the new wage amount.

### 4.3 Payment Reversal (Scenario F)
1. Only `POSTED` transactions not already reversed can be reversed.
2. Lock `EmployeeProfile` and original `PaymentTransaction`.
3. Create counter-transaction `PaymentTransaction(transaction_type='PAYMENT_REVERSAL', amount=orig.amount, reversed_transaction_id=orig.id, status='POSTED')`.
4. Update `orig.status = 'REVERSED'`.
5. Mark all active `PaymentAllocation` rows linked to `orig` as `is_reversed = true`, `reversed_at = now()`. This immediately restores the unpaid balance on the associated `WageLedgerEntry` records.
6. Record `AuditLog` with mandatory `reason`.

---

## 5. Payroll Calculation Lifecycle

1. **Draft Creation (`DRAFT`)**:
   - Admin selects `period_start`, `period_end`, `schedule_type`, and optional `branch_id`.
   - Service aggregates all `AttendanceRecord`s, `WageLedgerEntry` items, active `PaymentTransaction`s (`prior_payments_amount`), and `ADVANCE_OFFSET` allocations inside the period for matching employees into `PayrollRunItem` rows.
   - `net_payable = (gross_earnings + overtime + bonuses - deductions) - prior_payments_in_period - advance_offset_applied`.
2. **Review & Finalization (`FINALIZED`)**:
   - Admin reviews items, optionally adds period bonuses/deductions (which write `WageLedgerEntry` rows and refresh the draft).
   - On `FINALIZE`: `PayrollRun.status = 'FINALIZED'`, included `AttendanceRecord`s are marked `is_locked = true` (subsequent attendance edits require an Admin correction that logs an out-of-cycle `ATTENDANCE_ADJUSTMENT`), and `WageLedgerEntry.payroll_run_id` is linked.
3. **Disbursement (`PARTIALLY_PAID` / `PAID`)**:
   - Admin pays individual `PayrollRunItem`s or bulk-pays the run, creating `PaymentTransaction(transaction_type='PAYROLL_PAYOUT', payroll_run_item_id=item.id)` and `PaymentAllocation` rows.

---

## 6. Financial Scenarios Walkthrough

### Scenario A: Earns ₹700, Receives ₹400 → ₹300 Outstanding
1. Admin marks employee `PRESENT` on Day 1 (daily rate ₹700).
   - `WageLedgerEntry #1`: `entry_type='DAILY_WAGE'`, `direction='CREDIT'`, `amount=700.00`, `rate_applied=700.00`, `units_worked=1.00`.
2. Admin records partial payment of ₹400.
   - `PaymentTransaction #1`: `transaction_type='WAGE_PAYMENT'`, `amount=400.00`, `status='POSTED'`.
   - `PaymentAllocation #1`: `payment_transaction_id=#1`, `wage_ledger_entry_id=#1`, `allocated_amount=400.00`, `allocation_type='WAGE_SETTLEMENT'`.
3. **Balances**:
   - `NetEarned` = **₹700.00** (unchanged!)
   - `TotalPaid` = **₹400.00**
   - `OutstandingBalance` = `700.00 - 400.00` = **₹300.00** (Ledger #1 shows `400.00` allocated, `300.00` unpaid).

### Scenario B: ₹700/day × 20 Days with Multiple Partial Payments
1. Over 20 present days, 20 `WageLedgerEntry` rows are created (`₹700.00` each). `NetEarned = ₹14,000.00`.
2. Payment 1 (`₹2,000.00`): Allocates `₹700` to Days 1–2 and `₹600` to Day 3 (`₹100` remaining on Day 3). Outstanding = `₹12,000.00`.
3. Payment 2 (`₹3,500.00`): Allocates `₹100` to finish Day 3, `₹700` to Days 4–7 (`₹2,800`), and `₹600` to Day 8 (`₹100` remaining on Day 8). Total Paid = `₹5,500.00`, Outstanding = `₹8,500.00`.
4. All 20 ledger entries retain their exact earned amounts; allocations show per-day settlement progress.

### Scenario C: ₹2,000 Salary Advance Before Earning Any Wages
1. Day 0: Admin records advance.
   - `PaymentTransaction #1`: `transaction_type='SALARY_ADVANCE'`, `amount=2000.00`, `status='POSTED'`.
   - No `WageLedgerEntry` exists yet → `0` allocations.
   - `NetEarned = ₹0.00`, `TotalDisbursed = ₹2,000.00`, `OutstandingBalance = -₹2,000.00` (Advance Credit: `₹2,000.00`).
2. Day 1: Employee works 1 day (`₹700.00` `DAILY_WAGE` `CREDIT`).
   - Service detects `₹2,000.00` unallocated advance and creates `PaymentAllocation(allocation_type='ADVANCE_OFFSET', allocated_amount=700.00)`.
   - `NetEarned = ₹700.00`, `TotalDisbursed = ₹2,000.00`, `OutstandingBalance = -₹1,300.00` (Remaining Advance: `₹1,300.00`).
3. After Day 3 (`₹2,100.00` total earned):
   - Day 2 offsets `₹700.00`; Day 3 offsets remaining `₹600.00` advance.
   - `NetEarned = ₹2,100.00`, `TotalDisbursed = ₹2,000.00`, `OutstandingBalance = +₹100.00` payable to employee.

### Scenario D: Mid-Month Wage Rate Change (₹700 → ₹800)
1. Days 1–15: Active `WageStructure #1` has `base_rate=700.00`, `effective_from=2026-11-01`, `effective_to=NULL`.
   - Ledger entries for Days 1–15 store `wage_structure_id=#1`, `rate_applied=700.00`, `amount=700.00`.
2. On Nov 16, Admin sets new rate `₹800.00` effective `2026-11-16`:
   - `WageStructure #1` updated: `effective_to=2026-11-15`.
   - `WageStructure #2` inserted: `base_rate=800.00`, `effective_from=2026-11-16`, `effective_to=NULL`.
3. Days 16–30: Wage engine resolves `WageStructure #2` and stores `rate_applied=800.00`, `amount=800.00`.
4. Days 1–15 remain untouched at `₹700.00` even if re-queried or included in month-end payroll.

### Scenario E: Attendance Corrected After Wages Generated
1. Day 5 originally marked `PRESENT` → `WageLedgerEntry #5` (`DAILY_WAGE`, `CREDIT`, `700.00`).
2. Later, Admin corrects Day 5 to `HALF_DAY` with mandatory reason `"Left early at 1 PM per site supervisor"`.
3. `AttendanceCorrectionLog` records `previous_state={'status': 'PRESENT'}` → `new_state={'status': 'HALF_DAY'}`.
4. Wage service computes `new_amount = 350.00`, `existing_net_for_attendance = 700.00`, `delta = -350.00`.
5. Service inserts `WageLedgerEntry #6`: `entry_type='ATTENDANCE_ADJUSTMENT'`, `direction='DEBIT'`, `amount=350.00`, `attendance_record_id=Day5`, `reference_entry_id=#5`.
6. Net earned for Day 5 = `700.00 - 350.00 = 350.00`. Complete audit history preserved.
   *(Note: If Day 5 was already fully paid ₹700 before the correction, the employee's net outstanding becomes `-₹350.00`, automatically carrying forward as overpaid/advance credit against future wages.)*

### Scenario F: Duplicate Payment Reversal
1. Admin accidentally submits `₹400.00` payment twice → `PaymentTransaction #10` (`POSTED`) and `PaymentTransaction #11` (`POSTED`).
2. Admin triggers Reversal on `#11` with reason `"Duplicate entry for UPI ref 12345"`.
3. Inside `@transaction.atomic`:
   - `#11` transitions `status: 'POSTED' -> 'REVERSED'`.
   - `#12` created: `transaction_type='PAYMENT_REVERSAL'`, `amount=400.00`, `reversed_transaction_id=#11`, `status='POSTED'`.
   - All `PaymentAllocation` rows for `#11` are marked `is_reversed=True`, `reversed_at=now()`.
4. Outstanding balance immediately increases back by `₹400.00`, while both `#11` and `#12` remain visible in payment history and `AuditLog`.

### Scenario G: Employee Works Across Two Branches
1. Employee belongs to `primary_branch = Branch A` and has `EmployeeBranchAssignment` rows for `Branch A` and `Branch B`.
2. Mon–Wed: Marks attendance at `Branch A` → `AttendanceRecord` (`branch_id=Branch A`) → `WageLedgerEntry` (`branch_id=Branch A`).
3. Thu–Fri: Marks attendance at `Branch B` → `AttendanceRecord` (`branch_id=Branch B`) → `WageLedgerEntry` (`branch_id=Branch B`).
4. Reports and `PayrollRunItem.breakdown_snapshot` accurately show earnings and hours split by `Branch A` vs `Branch B`, while the employee's consolidated payable balance and payments work seamlessly at the employee level.
