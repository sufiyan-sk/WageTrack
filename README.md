# WageTrack — Attendance & Salary Tracker

Production-grade Attendance, Wage Ledger, Partial Payment, and Payroll application for **Admins** (Release 1) and **Employees** (Release 2).

## Repository Structure

```text
WageTrack/
├── backend/                     # Django + DRF + Celery + PostgreSQL modular monolith
│   ├── apps/
│   │   ├── accounts/            # Custom User model, JWT auth, memberships
│   │   ├── attendance/          # Attendance & GPS locations (upcoming stage)
│   │   ├── audit/               # Immutable audit log (upcoming stage)
│   │   ├── common/              # Base models, health check, pagination, exceptions
│   │   ├── companies/           # Companies & branches (upcoming stage)
│   │   ├── employees/           # Employee profiles & wage structures (upcoming stage)
│   │   ├── payments/            # Payments, advances, allocations (upcoming stage)
│   │   ├── payroll/             # Payroll runs (upcoming stage)
│   │   ├── reports/             # Reports & exports (upcoming stage)
│   │   └── wages/               # Wage ledger & calculation engine (upcoming stage)
│   ├── config/                  # Settings (base/dev/prod/test), URLs, Celery, WSGI/ASGI
│   ├── requirements/            # base.txt, dev.txt, prod.txt
│   ├── manage.py
│   └── pyproject.toml
├── mobile/
│   ├── admin-app/               # Expo + React Native + TypeScript Admin app
│   └── employee-app/            # Future Employee app (Release 2)
├── docs/                        # Architecture, schema, business rules, permissions, API spec
├── infrastructure/
│   ├── docker/
│   │   └── backend.Dockerfile   # Django production/dev container image
│   └── docker-compose.yml       # Local PostgreSQL 16 + Redis 7 (+ optional backend/celery)
├── .env.example
└── README.md
```

---

## Prerequisites

- **Docker & Docker Compose** (for local PostgreSQL 16 and Redis 7)
- **Python 3.12+**
- **Node.js 20 LTS+** and **npm**
- **Expo Go** (on your physical Android/iOS phone) or Android Studio / Xcode for simulator testing

---

## 1. Environment Setup

Copy the example environment files and fill in local values (never commit `.env` files):

```powershell
Copy-Item .env.example .env
Copy-Item backend\.env.example backend\.env
Copy-Item mobile\admin-app\.env.example mobile\admin-app\.env
```

> **Physical Device Note**: Set `EXPO_PUBLIC_API_URL` in `mobile/admin-app/.env` to your computer's LAN IP (e.g. `http://192.168.1.50:8000`) and include that IP in `DJANGO_ALLOWED_HOSTS` and `CORS_ALLOWED_ORIGINS` in `backend/.env`.

---

## 2. Start PostgreSQL & Redis (Docker Compose)

```powershell
docker compose -f infrastructure/docker-compose.yml --env-file .env up -d postgres redis
docker compose -f infrastructure/docker-compose.yml ps
```

Verify PostgreSQL and Redis health:

```powershell
docker compose -f infrastructure/docker-compose.yml exec postgres pg_isready -U wagetrack
docker compose -f infrastructure/docker-compose.yml exec redis redis-cli ping
```

---

## 3. Backend Setup & Run (Django + Celery)

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements/dev.txt

# Create initial migration for custom User model & apply migrations
python manage.py makemigrations accounts
python manage.py migrate

# Run tests
pytest

# Start Django development server (bind 0.0.0.0 so physical devices on LAN can reach it)
python manage.py runserver 0.0.0.0:8000
```

In a separate terminal (optional for async task verification):

```powershell
cd backend
.\.venv\Scripts\Activate.ps1
celery -A config worker -l info
```

Verify backend endpoints:
- Health check: `http://localhost:8000/health/`
- OpenAPI Schema: `http://localhost:8000/api/schema/`
- Swagger UI: `http://localhost:8000/api/docs/`

---

## 4. Admin Mobile App Setup & Run (Expo)

```powershell
cd mobile\admin-app
npm install

# Quality checks
npm run typecheck
npm run lint
npm run format:check

# Start Expo dev server
npx expo start
```

Scan the QR code in the terminal using **Expo Go** on your physical Android or iOS device (connected to the same Wi-Fi network as your development machine).

---

## Architecture Documentation

See [docs/architecture.md](docs/architecture.md), [docs/database-schema.md](docs/database-schema.md), [docs/business-rules.md](docs/business-rules.md), [docs/permissions-matrix.md](docs/permissions-matrix.md), [docs/api-specification.md](docs/api-specification.md), and [docs/development-roadmap.md](docs/development-roadmap.md).
