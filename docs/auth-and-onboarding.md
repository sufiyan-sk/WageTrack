# Email OTP Authentication & Company Onboarding

Architecture, API reference, security controls, and SMTP/OTP environment configuration for WageTrack's authentication and company onboarding module.

## 1. Architecture Overview

### Backend (`backend/`)
- **User & Identity (`apps/accounts/models.py`)**:
  - `User` (UUID primary key, email, phone, password hash, `is_email_verified`, `email_verified_at`, `profile_image`, `account_status`).
  - `CompanyMembership` (`RoleChoices`: `COMPANY_OWNER`, `ADMIN`, `EMPLOYEE`; `MembershipStatusChoices`; unique `(user, company)` isolation).
  - `EmailOTP` (single-use HMAC-SHA256 hashed 6-digit OTP records, expiry, attempt counter, invalidation tracking, `OTPPurposeChoices`).
  - `OnboardingDraft` (persisted draft state per user with `OnboardingStepChoices`).
- **Company & Branch Setup (`apps/companies/models.py`)**:
  - `Company` (extended with `logo`, `industry`, `phone`, `email`, `address`, `country`, `state`, `city`, `postal_code`, `status`, `created_by`).
  - `Branch`, `CompanySettings`, and `AttendancePolicy`.
- **Services (`apps/accounts/services/`)**:
  - `otp_service.py`: Generates cryptographically secure 6-digit OTPs (`secrets.randbelow`), stores HMAC-SHA256 hashes bound to `SECRET_KEY`, enforces 5-minute expiry, 45-second resend cooldown, hourly email send limit, single-use invalidation, brute-force lock after failed attempts, and `AuditLog` entries.
  - `email_service.py` & `tasks.py`: Renders responsive purple-and-white HTML and plain-text templates from `templates/emails/otp_verification.html` and `templates/emails/otp_verification.txt`, dispatching synchronously or via Celery (`EMAIL_ASYNC_DELIVERY`) without logging plaintext OTPs.
  - `onboarding_service.py` & `auth_service.py`: Handles scoped onboarding tokens (`token_scope == "onboarding"`), step persistence (`admin-details`, `company-details`, `branches`), atomic idempotent `complete_onboarding()`, email+password login (`POST /api/v1/auth/login/`), refresh token rotation/revocation, and email change OTP verification.
- **Permissions & Throttling (`apps/accounts/permissions.py`, `throttling.py`)**:
  - `IsOnboardingToken` restricts onboarding endpoints to onboarding-scoped or onboarding-pending users.
  - `IsFullAuthenticatedUser` and `IsCompanyAdmin` reject `token_scope == "onboarding"` tokens on full account/admin APIs and allow `COMPANY_OWNER` and `ADMIN` roles.
  - `OTPRequestIPThrottle` (`otp_request_ip`, default `15/hour`) and `OTPVerifyIPThrottle` (`otp_verify_ip`, default `20/hour`).

### Mobile App (`mobile/admin-app/`)
- **Reusable Auth & Onboarding UI (`src/components/`)**:
  - `AuthWaveLayout`, `FormInput` (`variant="outlined" | "filled"` with password visibility toggle), `OtpCodeInput` (6-digit auto-advance, backspace navigation, full-code paste), `OnboardingProgress`.
- **Auth State & Secure Token Storage (`src/features/auth/`)**:
  - `tokenStorage.ts`: `expo-secure-store` on iOS/Android with `localStorage` fallback on web.
  - `authApi.ts`: REST client with structured error parsing, 401 token refresh handling, and multipart upload support.
  - `AuthContext.tsx` & `app/_layout.tsx` (`AuthGateNavigator`): Gates the main dashboard until authenticated and onboarded.
- **Screens**:
  - Auth stack (`app/(auth)/`): `welcome.tsx`, `login.tsx`, `signup.tsx`, `verify-otp.tsx`, `select-company.tsx`.
  - Onboarding stack (`app/(onboarding)/`): `set-password.tsx`, `admin-details.tsx`, `company-details.tsx`, `branches.tsx`, `review.tsx`, `success.tsx`.

## 2. API Endpoints

### Authentication (`/api/v1/auth/`)
| Method | Path | Purpose |
| --- | --- | --- |
| POST | `/api/v1/auth/register/` | Validate normalized email; returns `409 Conflict` (`EMAIL_ALREADY_REGISTERED`) if already registered, or creates pending account and sends signup OTP. |
| POST | `/api/v1/auth/login/` | Authenticate with email/phone and password; returns JWT tokens + company context/selection. |
| POST | `/api/v1/auth/login/request-otp/` | Optional passwordless login OTP request endpoint. |
| POST | `/api/v1/auth/verify-otp/` | Verify 6-digit OTP and issue scoped onboarding or session tokens. |
| POST | `/api/v1/auth/resend-otp/` | Re-issue a fresh OTP after cooldown, invalidating previous OTPs. |
| POST | `/api/v1/auth/set-password/` | Set account password during onboarding. |
| POST | `/api/v1/auth/refresh/` | Rotate JWT refresh token and blacklist prior refresh token. |
| POST | `/api/v1/auth/logout/` | Revoke refresh token. |
| GET | `/api/v1/auth/me/` | Return authenticated user profile and active company context. |
| POST | `/api/v1/auth/change-password/` | Change password for authenticated user. |
| POST | `/api/v1/auth/forgot-password/` | Initiate forgot-password reset workflow. |
| POST | `/api/v1/auth/reset-password/` | Complete password reset workflow. |
| POST | `/api/v1/auth/change-email/` | Request OTP to verify new email address (alias for `request-email-change-otp/`). |
| POST | `/api/v1/auth/request-email-change-otp/` | Request OTP to verify new email address. |
| POST | `/api/v1/auth/verify-email-change/` | Verify OTP, update normalized email, and revoke active refresh tokens. |

### Company Onboarding (`/api/v1/onboarding/`)
| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/v1/onboarding/status/` | Retrieve current onboarding step and saved draft data. |
| POST | `/api/v1/onboarding/admin-details/` | Save admin profile details (supports multipart avatar upload). |
| POST | `/api/v1/onboarding/company-details/` | Save company metadata (supports multipart company logo upload). |
| POST | `/api/v1/onboarding/branches/` | Save initial branch or multi-branch definitions. |
| POST | `/api/v1/onboarding/complete/` | Atomically create `Company`, `Branch`(es), `CompanySettings`, `AttendancePolicy`, and `COMPANY_OWNER` membership, then promote session tokens. |

## 3. Environment Variables

Configure these in `backend/.env` (see `backend/.env.example`):

| Variable | Default / Example | Description |
| --- | --- | --- |
| `ONBOARDING_TOKEN_MINUTES` | `30` | Lifetime (minutes) of onboarding-scoped JWT access tokens. |
| `OTP_EXPIRY_MINUTES` | `5` | OTP expiration window in minutes. |
| `OTP_RESEND_COOLDOWN_SECONDS` | `45` | Minimum seconds before another OTP can be requested. |
| `OTP_MAX_ATTEMPTS` | `5` | Maximum verification attempts before locking the OTP. |
| `OTP_EMAIL_HOURLY_LIMIT` | `5` | Max OTP emails allowed per address per hour. |
| `EMAIL_HOST` | `smtp.gmail.com` | SMTP server hostname. When blank, Django defaults to `console.EmailBackend`. |
| `EMAIL_PORT` | `587` | SMTP server port. |
| `EMAIL_USE_TLS` | `True` | Enable STARTTLS (`587`). |
| `EMAIL_USE_SSL` | `False` | Enable implicit SSL (`465`). |
| `EMAIL_HOST_USER` | `""` | Personal/transactional SMTP username (both `EMAIL_HOST` and `EMAIL_HOST_USER` must be set to auto-select `smtp.EmailBackend`). |
| `EMAIL_HOST_PASSWORD` | `""` | SMTP password or provider App Password (never commit to git). |
| `DEFAULT_FROM_EMAIL` | `WageTrack <no-reply@wagetrack.local>` | Sender address displayed on OTP emails. |
| `EMAIL_TIMEOUT` | `15` | SMTP connection timeout in seconds (`settings/base.py`). |
| `EMAIL_ASYNC_DELIVERY` | `False` | Dispatch OTP emails via Celery (`True`) or synchronously (`False`). |
| `THROTTLE_OTP_REQUEST_IP` | `15/hour` | DRF throttle rate for `otp_request_ip`. |
| `THROTTLE_OTP_VERIFY_IP` | `20/hour` | DRF throttle rate for `otp_verify_ip`. |
