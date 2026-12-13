# WageTrack Payroll & Wage Calculation Policies (Stage 7)

This document records the calculation rules implemented in Stage 7 (`apps/wages/`) and highlights open/unresolved payroll policy decisions that require stakeholder confirmation before **Stage 8 (Payments & Advances)** and **Stage 9 (Payroll Runs)**.

---

## 1. Implemented Stage 7 Policies & Defaults

### 1.1 Compensation Structures & Rate History
- **Effective-Dated Versioning**: Every compensation rate change creates a new `CompensationProfile` row with `effective_start_date`. Any open-ended active profile (`effective_end_date IS NULL`) starting strictly before the new start date is closed automatically at `new_start_date - 1 day`. Overlapping date intervals are rejected (`400 Bad Request`).
- **Rate Snapshot Invariant**: Every `WageLedgerEntry` stores `rate`, `quantity`, `gross_amount`, `adjustments`, `final_amount`, and a reference to `compensation_profile`. Historical rates and ledger amounts are never mutated when future compensation rates change.

### 1.2 Calculation Rules
- **Daily (`DAILY`)**:
  - `PRESENT`: `1.00 × rate`.
  - `HALF_DAY`: `rate × half_day_ratio` (default `0.500`), or fixed `half_day_fixed_amount` when `half_day_policy = FIXED_AMOUNT`.
  - `HOLIDAY` / `WEEKLY_OFF` / `LEAVE`: Governed per-profile by `pay_on_holiday` (default `True`), `pay_on_weekly_off` (default `True`), and `pay_on_leave` (default `False`).
  - `ABSENT` / `NOT_MARKED`: `0.00` (unpaid).
  - **Overtime**: `(overtime_minutes / 60) × overtime_rate`, where `overtime_rate` is either `overtime_hourly_rate` (`FIXED_HOURLY`) or `round((rate / standard_work_hours) × overtime_multiplier)` (`MULTIPLIER`, default `1.50`).
- **Hourly (`HOURLY`)**:
  - **Approved Hours & Breaks**: Uses `AttendanceRecord.worked_minutes` (which already deducts `break_minutes`) when `deduct_breaks = True`, or `min(1440, worked_minutes + break_minutes)` when `deduct_breaks = False`.
  - **No Double-Counting Overtime**: When overtime applies (`overtime_policy != DISABLED` and `overtime_minutes > 0`), regular hours are `eligible_minutes - overtime_minutes` at `rate`, and overtime hours are posted in a separate `OVERTIME` entry at `overtime_rate`.
- **Monthly (`MONTHLY`)**:
  - **Working-Day Basis**:
    - `FIXED_30_DAYS` (default): `per_day = rate / 30`
    - `CALENDAR_DAYS`: `per_day = rate / calendar_days_in_month`
    - `FIXED_WORKING_DAYS`: `per_day = rate / monthly_working_days` (e.g., `26`)
  - **Unpaid Absence Deduction**: When `deduct_unpaid_absence = True`, explicitly marked `ABSENT` days, unpaid `LEAVE` (`pay_on_leave = False`), unpaid `HOLIDAY`/`WEEKLY_OFF`, and the unpaid portion (`1 - half_day_ratio`) of `HALF_DAY` records are deducted via `adjustments` (`gross_amount = rate`, `adjustments = -deduction`, `final_amount = rate - deduction`).
- **Controlled Adjustments**:
  - If an `AttendanceRecord` is corrected after base wages (or a covering `MONTHLY_SALARY` period) have already been generated, the system leaves the original `WageLedgerEntry` intact and appends an `ATTENDANCE_ADJUSTMENT` entry (`CREDIT` or `DEBIT`) for `expected_net - current_net`, marking `AttendanceCorrectionLog.wage_adjustment_triggered = True`.
- **Earnings vs Payments Separation**:
  - `net_earned = sum(CREDIT.final_amount) - sum(DEBIT.final_amount)`
  - `outstanding_balance = net_earned - paid_total`
  - Recording partial or full payments never reduces `final_amount` on any earned `WageLedgerEntry`.

---

## 2. Unresolved Payroll Policies Requiring Approval

| # | Policy Area | Current Stage 7 Default | Decision Needed for Stage 8 / 9 |
|---|---|---|---|
| 1 | **Paid vs Unpaid Leave Split** | `AttendanceStatus` has one `LEAVE` status controlled by `CompensationProfile.pay_on_leave` (default `False`). | Confirm whether to split `LEAVE` into `PAID_LEAVE` vs `UNPAID_LEAVE` / track annual leave quotas in Stage 9. |
| 2 | **`NOT_MARKED` Handling in Monthly Salary** | Only explicitly marked `ABSENT` / unpaid statuses trigger monthly deductions (`NOT_MARKED` is not treated as `ABSENT`). | Confirm whether unclosed `NOT_MARKED` days at month-end should require admin resolution before finalizing a monthly `PayrollRun`, or auto-deduct. |
| 3 | **Prorated Joining / Exit Months (Monthly)** | Monthly period generation currently applies the full `rate` minus explicitly marked unpaid absences. | Confirm proration formula when an employee joins or terminates mid-month (`days_active / working_days`). |
| 4 | **Attendance Approval Gate Before Wage Generation** | Explicit admin call to `POST /api/v1/wages/generate/` treats non-`NOT_MARKED` admin records as eligible; `AttendanceRecord.is_approved` is not yet required. | Confirm whether future Employee App check-ins (`EMPLOYEE_APP`) require Admin approval (`is_approved = True`) before wages can be generated. |
| 5 | **Multi-Branch Monthly Cost Allocation** | Monthly salary entries currently attach to `employee.primary_branch`. | Confirm whether multi-branch employees on `MONTHLY` salary should split cost across branches proportionally by days worked in `PayrollRunItem.breakdown_snapshot`. |
| 6 | **Advance Auto-Offset vs Manual Settlement & Overpayment Rules** | `paid_amount` is initialized to `0.00` (payments not implemented in Stage 7). | Confirm whether salary advances auto-offset FIFO against unpaid `WageLedgerEntry` items or require explicit admin selection during payment/payroll runs. |
| 7 | **Overtime Daily / Weekly Caps & Statutory Deductions (PF/ESI/TDS)** | Overtime is uncapped on the ledger up to the attendance cap (`720` mins/day); statutory tax/PF deductions are manual `DEDUCTION` entries. | Confirm statutory deduction templates and maximum payable overtime caps if applicable. |
