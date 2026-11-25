# System Architecture — WageTrack

## 1. Architectural Overview

WageTrack is designed as a **multi-tenant modular monolith** with a **Django REST Framework** backend and **React Native (Expo)** mobile clients. The first production release delivers the **Admin Mobile Application**; the **Employee Mobile Application** will be built later against the same versioned API and domain services.

### Core Architectural Principles
1. **Modular Monolith**: Clear domain boundaries inside Django apps (`accounts`, `companies`, `employees`, `attendance`, `wages`, `payments`, `payroll`, `reports`, `audit`). Cross-domain interactions occur through explicit service-layer interfaces, never ad-hoc cross-app ORM mutations inside views.
2. **Service-Layer Discipline**: Views/ViewSets handle only HTTP parsing, authentication/permission checks, serializer validation, and response formatting. All business rules, calculations, state transitions, and `@transaction.atomic` boundaries live in `services/` modules.
3. **Immutable Financial Ledger**: Wage earnings, bonuses, deductions, payments, advances, and adjustments are append-only financial records. Corrections use explicit adjustment or reversal records rather than destructive edits or deletes.
4. **Strict Company Isolation**: Every business entity belongs to a `Company` (`company_id`). Isolation is enforced via authenticated company membership context, mandatory queryset scoping, and composite foreign-key/database checks.
5. **Financial Precision & Time Safety**: Monetary values exclusively use `DecimalField` (never floating point). All timestamps use UTC timezone-aware `TIMESTAMPTZ` in PostgreSQL, converted to the company's configured local timezone (`Asia/Kolkata` default) for business-date grouping and display.
6. **Bilingual Support (English & Hindi)**: Localization is supported end-to-end across mobile UI (`en`, `hi`) and backend validation/notification messages via `Accept-Language` and user language preferences.

---

## 2. High-Level System Diagram

```mermaid
flowchart TB
    subgraph Clients["Mobile Clients (React Native / Expo)"]
        AdminApp["Admin Mobile App (Release 1)"]
        EmpApp["Employee Mobile App (Future Release)"]
    end

    subgraph Edge["API & Security Layer"]
        Gateway["HTTPS / Reverse Proxy"]
        DRF["Django REST Framework API (/api/v1/)"]
        Auth["SimpleJWT + Role & Company Guard"]
        OpenAPI["drf-spectacular (OpenAPI 3.0)"]
    end

    subgraph Backend["Django Modular Monolith"]
        direction TB
        Accounts["accounts (Auth, Users, Memberships)"]
        Companies["companies (Companies, Branches)"]
        Employees["employees (Profiles, Assignments, Wage Structures)"]
        Attendance["attendance (Attendance, GPS Locations, Corrections)"]
        Wages["wages (Wage Engine, Ledger, Bonuses/Deductions)"]
        Payments["payments (Payments, Advances, Allocations, Reversals)"]
        Payroll["payroll (Payroll Runs, Finalization, Payouts)"]
        Reports["reports (Summaries, Exports)"]
        Audit["audit (Immutable Audit Trail)"]
    end

    subgraph Async["Async Workers & Storage"]
        Redis["Redis (Broker, Cache, Locks)"]
        Celery["Celery Workers & Beat"]
        PG["PostgreSQL (Primary Relational DB)"]
        ObjStore["Object Storage (Future Exports/Avatars)"]
    end

    AdminApp -->|HTTPS + JWT| Gateway
    EmpApp -->|HTTPS + JWT| Gateway
    Gateway --> DRF
    DRF --> Auth
    DRF --> OpenAPI
    Auth --> Backend

    Accounts & Companies & Employees & Attendance & Wages & Payments & Payroll & Reports & Audit --> PG
    Wages & Payroll & Attendance & Reports --> Celery
    Celery <--> Redis
    Celery --> PG
    Reports --> ObjStore
```

---

## 3. Django Backend Module Architecture

```text
backend/
├── config/                         # Django project settings, URLs, Celery app, ASGI/WSGI
│   ├── settings/
│   │   ├── base.py
│   │   ├── development.py
│   │   ├── production.py
│   │   └── test.py
│   ├── celery.py
│   └── urls.py
├── apps/
│   ├── common/                     # Shared base models (UUIDModel, TimeStampedModel, TenantModel),
│   │   ├── models.py               # custom exceptions, pagination, money rounding helpers, permissions
│   │   ├── exceptions.py
│   │   ├── pagination.py
│   │   └── money.py
│   ├── accounts/                   # Custom User, JWT auth, CompanyMembership, password/OTP/PIN flows
│   ├── companies/                  # Company settings, Branches, working-hour defaults
│   ├── employees/                  # EmployeeProfile, BranchAssignments, versioned WageStructure
│   ├── attendance/                 # AttendanceRecord, AttendanceLocationEvent, AttendanceCorrectionLog
│   ├── wages/                      # Wage calculation engine, WageLedgerEntry, bonuses & deductions
│   ├── payments/                   # PaymentTransaction, PaymentAllocation, Advances, Reversals
│   ├── payroll/                    # PayrollRun, PayrollRunItem, period calculation & finalization
│   ├── reports/                    # Aggregation queries, employee statements, CSV/PDF export tasks
│   └── audit/                      # AuditLog writer service and read-only admin query APIs
├── locale/                         # Django .po/.mo translations for English (en) & Hindi (hi)
├── manage.py
└── pyproject.toml
```

### Internal App Layering Convention
Each domain app follows a uniform structure:
- `models.py` — Pure schema definitions, DB constraints, and lightweight model properties (no cross-model financial mutations).
- `services/` — Transactional business operations (e.g., `attendance_service.py`, `wage_calculation_service.py`, `payment_allocation_service.py`, `payroll_service.py`).
- `selectors.py` — Read-only optimized ORM queries (`select_related`, `prefetch_related`, `annotate`) with company scoping.
- `serializers.py` — Input validation and output serialization.
- `permissions.py` — DRF permission classes checking role and company membership.
- `views.py` — Thin API endpoints delegating to `services/` and `selectors.py`.
- `filters.py` — `django-filter` filtersets for list APIs.
- `tasks.py` — Celery async tasks calling `services/`.
- `tests/` — Unit tests (services, financial edge cases) and API integration tests (permissions, isolation, concurrency).

### Background Jobs (Celery + Redis)
- **Bulk Attendance Processing**: Triggered after bulk attendance submission to compute/update wage ledger entries asynchronously when batch size exceeds synchronous threshold, with status tracking.
- **Reverse Geocoding**: Enriches `AttendanceLocationEvent.address_snapshot` from `latitude`/`longitude` asynchronously so check-in/check-out never blocks on external map APIs.
- **Payroll Draft Generation & Exports**: Computes large company payroll runs and generates downloadable PDF/CSV statements.
- **Periodic Tasks (Celery Beat)**: Daily reminders or end-of-day attendance summary preparation (configurable per company).

---

## 4. React Native Admin Mobile App Architecture (Release 1)

Built with **Expo (TypeScript)**, **Expo Router**, **NativeWind**, **TanStack Query**, **React Hook Form**, and **Zod**.

```text
mobile-admin/
├── app/                            # Expo Router file-based navigation
│   ├── (auth)/
│   │   ├── login.tsx
│   │   └── language-select.tsx
│   ├── (tabs)/                     # Bottom tab navigator (matches clean minimal UI)
│   │   ├── index.tsx               # Home / Today's Overview (Purple gradient hero + quick actions)
│   │   ├── attendance.tsx          # Daily Attendance, Bulk Mark, Location Map & Check-in logs
│   │   ├── employees.tsx           # Employee Directory, Onboarding, Wage Structures
│   │   ├── payroll.tsx             # Payments, Advances, Bonuses/Deductions, Payroll Runs
│   │   └── settings.tsx            # Branches, Company Settings, Language (EN/HI), Audit Logs
│   ├── employees/
│   │   ├── [id]/index.tsx          # Employee 360° Profile, Ledger, Outstanding Balance
│   │   ├── [id]/wage-history.tsx   # Effective-dated wage rate history & updates
│   │   └── create.tsx              # Add employee wizard
│   ├── attendance/
│   │   ├── bulk-mark.tsx           # Multi-select bulk attendance marking
│   │   ├── [id]/correct.tsx        # Attendance correction with mandatory reason
│   │   └── map-viewer.tsx          # In-app coordinate map + "Open in Google Maps"
│   ├── finance/
│   │   ├── record-payment.tsx      # Full / partial payment with outstanding preview
│   │   ├── give-advance.tsx        # Salary advance workflow
│   │   ├── adjustment.tsx          # Bonus / deduction entry
│   │   ├── payment/[id].tsx        # Payment receipt, allocations & reversal action
│   │   └── payroll/[id].tsx        # Payroll run breakdown & finalization
│   └── _layout.tsx                 # Providers: QueryClient, Auth, Theme, i18n, Toast
├── src/
│   ├── design-system/              # Reusable Design System (built BEFORE screens)
│   │   ├── tokens/                 # Colors (purple gradients, light grey surfaces), typography, spacing, radii, shadows
│   │   ├── primitives/             # SurfaceCard, GradientHeroCard, PrimaryButton, CircularActionButton, Badge, Input
│   │   └── patterns/               # StatPill, EmployeeAvatarRow, BalanceSummaryCard, EmptyState, ConfirmSheet
│   ├── api/                        # Typed API client (Axios/Fetch + JWT refresh interceptor + Idempotency-Key)
│   ├── features/                   # Domain hooks (TanStack Query keys, mutations) & Zod schemas
│   │   ├── auth/
│   │   ├── employees/
│   │   ├── attendance/
│   │   ├── finance/
│   │   ├── payroll/
│   │   └── reports/
│   ├── i18n/                       # English (en.json) & Hindi (hi.json) translations + currency/date formatters
│   └── utils/                      # Decimal formatting (₹), Google Maps deep-link helper, secure storage
└── app.json
```

### UI Design System Alignment
Guided by the supplied reference screenshots:
- **Surfaces**: White (`#FFFFFF`) cards on very light cool-grey (`#F6F7FB`) screen backgrounds with soft elevation shadows and `16px–24px` rounded corners.
- **Signature Hero Cards**: Deep purple gradient (`#3B2188` → `#5E35B1` / `#4A25AA`) for summary cards (today's attendance snapshot, total payable balance, circular progress indicators).
- **Primary Actions**: Vibrant purple (`#6342F5`) rounded buttons and concentric circular action controls where appropriate (e.g., quick attendance status ring / check-in indicator).
- **Navigation**: Clean bottom tab bar with soft purple active indicator, minimal typography, and consistent icon weights.

---

## 5. Future Employee Mobile App Architecture (Release 2)

Designed to reuse the exact same API contract, design tokens, and shared domain types:

```text
mobile-employee/
├── app/
│   ├── (auth)/
│   │   └── login.tsx               # Employee login (Phone/Email + Password or OTP)
│   ├── (tabs)/
│   │   ├── index.tsx               # Home: Greeting, Purple status/goal card, Concentric Circular Check-In/Out button
│   │   ├── history.tsx             # Personal attendance calendar/list + check-in/out timestamps
│   │   ├── earnings.tsx            # Earned wages, payments received, advances & outstanding balance
│   │   └── profile.tsx             # Permitted profile details, language toggle (EN/HI), company/branch info
│   └── _layout.tsx
└── src/
    ├── design-system/              # Shared tokens & primitives from Admin app (or extracted shared UI package)
    ├── services/location.ts        # Expo Location high-accuracy foreground capture at check-in/check-out
    └── api/                        # Uses only /api/v1/me/* and /api/v1/employee/* endpoints
```

### Key Employee App Constraints
- Captures high-accuracy GPS (`latitude`, `longitude`, `accuracy_meters`, `captured_at`) strictly during explicit Check-In / Check-Out actions (never background tracking unless explicitly added later).
- Communicates only with employee-scoped endpoints (`/api/v1/me/...`). All admin endpoints return `403 Forbidden`.

---

## 6. Security, Deployment & Reliability Architecture

- **Authentication**: `djangorestframework-simplejwt` with short-lived access tokens (e.g., 15 min) and rotating, blacklist-enabled refresh tokens (e.g., 7–30 days) stored in `expo-secure-store` on mobile.
- **Idempotency**: Financial mutations (`POST /payments/`, `POST /advances/`, `POST /wages/adjustments/`, `POST /payroll-runs/`) require an `Idempotency-Key` header/field so mobile network retries never duplicate payments.
- **Concurrency Safety**: Financial calculations, payment allocations, and reversals lock the employee's financial scope (`SELECT ... FOR UPDATE` on `EmployeeProfile` row) inside `@transaction.atomic`.
- **Environment Configuration**: `SECRET_KEY`, `DATABASE_URL`, `REDIS_URL`, `JWT_SIGNING_KEY`, and map/geocoding keys loaded strictly from environment variables (`django-environ`).
- **Observability**: Structured JSON logging with `request_id`, `company_id`, and `user_id` correlation; health check endpoint (`/health/`) verifying DB and Redis connectivity.
