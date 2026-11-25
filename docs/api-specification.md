# REST API Specification — WageTrack (`/api/v1/`)

All endpoints are served under `/api/v1/` and documented automatically via `drf-spectacular` (`/api/schema/`, `/api/docs/`).

---

## 1. Global API Conventions

### 1.1 Headers
- `Authorization: Bearer <access_token>` — Required on all endpoints except `/auth/login/`, `/auth/refresh/`, `/health/`.
- `Accept-Language: en | hi` — Controls localized validation errors and response messages.
- `Idempotency-Key: <uuid>` — Required on financial `POST` endpoints (`payments`, `advances`, `adjustments`, `reversals`, `payroll-runs/*/finalize`, `payroll-runs/*/payout`).

### 1.2 Standard Pagination Envelope
```json
{
  "count": 42,
  "next": "https://api.example.com/api/v1/admin/employees/?page=2",
  "previous": null,
  "results": []
}
```

### 1.3 Standard Error Envelope
```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Reason is required when correcting attendance.",
    "details": {
      "reason": ["This field may not be blank."]
    },
    "request_id": "9f2a1c44-..."
  }
}
```

---

## 2. Authentication & Profile Endpoints (Shared: Admin + Employee)

| Method | Path | Roles | Description |
|---|---|---|---|
| `GET` | `/health/` | Public | DB & Redis health check |
| `POST` | `/api/v1/auth/login/` | Public | Login with phone/email + password → returns `access`, `refresh`, `user`, `membership` |
| `POST` | `/api/v1/auth/refresh/` | Public | Rotate refresh token |
| `POST` | `/api/v1/auth/logout/` | Authenticated | Blacklist refresh token |
| `GET` | `/api/v1/me/` | Authenticated | Current user profile, active company, role, `preferred_language` |
| `PATCH` | `/api/v1/me/preferences/` | Authenticated | Update `preferred_language` (`en` / `hi`) |

---

## 3. Admin Endpoints (`/api/v1/admin/...` — `ADMIN` Role Only)

> **Security Rule**: Every `/api/v1/admin/*` endpoint enforces `IsCompanyAdmin` and rejects `EMPLOYEE` tokens with `403 Forbidden`.

### 3.1 Company & Branches
| Method | Path | Description |
|---|---|---|
| `GET` / `PATCH` | `/api/v1/admin/company/` | View / update current company settings (`name`, `timezone`, `default_language`, `default_work_hours`) |
| `GET` / `POST` | `/api/v1/admin/branches/` | List or create branches (`name`, `code`, `address`, `latitude`, `longitude`, `geofence_radius_meters`) |
| `GET` / `PATCH` | `/api/v1/admin/branches/{id}/` | Retrieve, update, or deactivate (`is_active=false`) a branch |

### 3.2 Employees & Wage Structures
| Method | Path | Filters / Payload Highlights |
|---|---|---|
| `GET` | `/api/v1/admin/employees/` | Filter: `branch_id`, `status`, `payment_schedule`, `wage_type`; Search: `full_name`, `phone`, `employee_code`. Includes current wage rate & current outstanding balance summary. |
| `POST` | `/api/v1/admin/employees/` | Create employee + branch assignments + initial `WageStructure` atomically. |
| `GET` / `PATCH` | `/api/v1/admin/employees/{id}/` | View full employee profile or update permitted details/status/branches. |
| `GET` / `POST` | `/api/v1/admin/employees/{id}/wage-structures/` | List historical & active wage rates, or assign a new effective-dated wage rate (`wage_type`, `base_rate`, `effective_from`, `overtime_hourly_rate`, `notes`). Automatically closes prior active rate (`effective_to = effective_from - 1d`). |
| `GET` | `/api/v1/admin/employees/{id}/financial-summary/` | Returns `net_earned`, `total_bonuses`, `total_deductions`, `total_paid`, `total_advances`, `unallocated_advance`, and `outstanding_balance`. |

### 3.3 Attendance & Locations
| Method | Path | Filters / Payload Highlights |
|---|---|---|
| `GET` | `/api/v1/admin/attendance/` | Filters: `date`, `date_from`, `date_to`, `branch_id`, `employee_id`, `status`. Includes check-in/out timestamps and location coordinates. |
| `POST` | `/api/v1/admin/attendance/mark/` | Single attendance mark (`employee_id`, `branch_id`, `attendance_date`, `status`, optional `check_in_at`, `check_out_at`, `worked_minutes`, `overtime_minutes`, `notes`, `generate_wage: true`). |
| `POST` | `/api/v1/admin/attendance/bulk-mark/` | Bulk mark array of `{employee_id, status, worked_minutes?, notes?}` for a given `branch_id` and `attendance_date`. Returns sync result or async `task_id` for large batches. |
| `PATCH` | `/api/v1/admin/attendance/{id}/correct/` | Correct attendance (`status`, `branch_id`, `check_in_at`, `check_out_at`, `worked_minutes`, **mandatory `reason`**). Writes `AttendanceCorrectionLog` and posts `ATTENDANCE_ADJUSTMENT` ledger delta if wages exist. |
| `GET` | `/api/v1/admin/attendance/{id}/locations/` | Returns `CHECK_IN` and `CHECK_OUT` `AttendanceLocationEvent`s (`latitude`, `longitude`, `accuracy_meters`, `distance_from_branch_meters`, `address_snapshot`, `google_maps_url`). |
| `GET` | `/api/v1/admin/attendance/{id}/corrections/` | Immutable correction history for an attendance record. |

### 3.4 Wage Ledger, Bonuses & Deductions
| Method | Path | Filters / Payload Highlights |
|---|---|---|
| `GET` | `/api/v1/admin/wage-ledger/` | Filters: `employee_id`, `branch_id`, `entry_type`, `direction`, `date_from`, `date_to`, `unpaid_only`. Shows `amount`, `allocated_amount`, `remaining_unpaid`. |
| `POST` | `/api/v1/admin/wages/bonuses/` | Add `BONUS` (`CREDIT`) ledger entry (`employee_id`, `amount`, `effective_date`, `branch_id?`, `description`). |
| `POST` | `/api/v1/admin/wages/deductions/` | Add `DEDUCTION` (`DEBIT`) ledger entry (`employee_id`, `amount`, `effective_date`, `branch_id?`, `description`). |
| `POST` | `/api/v1/admin/wage-ledger/{id}/reverse/` | Create a `REVERSAL` entry against an existing manual adjustment (`reason` required). |

### 3.5 Payments, Advances & Reversals
| Method | Path | Filters / Payload Highlights |
|---|---|---|
| `GET` | `/api/v1/admin/payments/` | Filters: `employee_id`, `transaction_type`, `status`, `payment_method`, `date_from`, `date_to`. |
| `POST` | `/api/v1/admin/payments/` | Record full or partial `WAGE_PAYMENT` (`employee_id`, `amount`, `payment_method`, `payment_date`, `reference_number?`, `notes?`, optional `target_ledger_entry_ids[]` else FIFO). |
| `POST` | `/api/v1/admin/advances/` | Issue `SALARY_ADVANCE` (`employee_id`, `amount`, `payment_method`, `payment_date`, `reference_number?`, `notes?`). |
| `GET` | `/api/v1/admin/payments/{id}/` | Payment detail including all `PaymentAllocation` breakdowns. |
| `POST` | `/api/v1/admin/payments/{id}/reverse/` | Reverse an erroneous `POSTED` payment or advance (`reason` required). Creates `PAYMENT_REVERSAL` and restores unpaid ledger balances. |

### 3.6 Payroll Runs
| Method | Path | Filters / Payload Highlights |
|---|---|---|
| `GET` | `/api/v1/admin/payroll-runs/` | List payroll runs (`status`, `period_start`, `period_end`, `branch_id`). |
| `POST` | `/api/v1/admin/payroll-runs/` | Generate a `DRAFT` payroll run (`title`, `period_start`, `period_end`, `schedule_type`, `branch_id?`). |
| `GET` | `/api/v1/admin/payroll-runs/{id}/` | Payroll run summary + paginated `PayrollRunItem` list with branch/rate breakdowns. |
| `POST` | `/api/v1/admin/payroll-runs/{id}/recalculate/` | Refresh `DRAFT` payroll run after late adjustments. |
| `POST` | `/api/v1/admin/payroll-runs/{id}/finalize/` | Finalize run (`DRAFT -> FINALIZED`), locking included attendance records. |
| `POST` | `/api/v1/admin/payroll-runs/{id}/payout/` | Disburse payments for selected or all pending `PayrollRunItem`s (`payment_method`, `payment_date`, `item_ids[]?`). |

### 3.7 Reports & Audit Logs
| Method | Path | Description |
|---|---|---|
| `GET` | `/api/v1/admin/reports/dashboard/` | Today's attendance counts, branch breakdown, total accrued vs paid vs outstanding wages. |
| `GET` | `/api/v1/admin/reports/attendance-summary/` | Date-range & branch-wise attendance report. |
| `GET` | `/api/v1/admin/reports/financial-summary/` | Date-range & branch-wise earned, paid, advance, and outstanding report. |
| `GET` | `/api/v1/admin/reports/export/` | Async export trigger (`format=csv|pdf`, `report_type`, filters) returning `task_id` / download URL. |
| `GET` | `/api/v1/admin/audit-logs/` | Filterable immutable `AuditLog` (`entity_type`, `entity_id`, `actor_id`, `action`, `date_from`, `date_to`). |

---

## 4. Employee Self-Service Endpoints (`/api/v1/me/...` — Future Employee App)

> **Security Rule**: All queries implicitly scope to `request.user`'s linked `EmployeeProfile` within `request.company_id`.

| Method | Path | Description |
|---|---|---|
| `GET` / `PATCH` | `/api/v1/me/profile/` | View employee profile, assigned branches, active wage structure; update permitted personal contact fields only. |
| `GET` | `/api/v1/me/attendance/today/` | Today's check-in status, worked minutes, goal hours, active branch (powers Home circular check-in screen). |
| `POST` | `/api/v1/me/attendance/check-in/` | Self check-in with `branch_id`, `latitude`, `longitude`, `accuracy_meters`, `captured_at`, `device_metadata`. |
| `POST` | `/api/v1/me/attendance/check-out/` | Self check-out with GPS coordinates. |
| `GET` | `/api/v1/me/attendance/history/` | Personal paginated attendance history (`date_from`, `date_to`, `branch_id`). |
| `GET` | `/api/v1/me/finance/summary/` | Personal `net_earned`, `total_paid`, `unallocated_advance`, `outstanding_balance`. |
| `GET` | `/api/v1/me/finance/ledger/` | Personal wage earnings, bonuses, deductions, and adjustments. |
| `GET` | `/api/v1/me/finance/payments/` | Personal payments & advances received with allocations. |
| `GET` | `/api/v1/me/payslips/` | Personal finalized `PayrollRunItem` payslips only (`DRAFT` runs excluded). |
