# WageTrack — Employee Mobile App (Release 2)

This directory is reserved for the **WageTrack Employee Mobile Application**, which will be implemented in a future release after the Admin Mobile Application and shared backend APIs are complete.

## Planned Capabilities
- Employee login (phone/email)
- Personal profile & language preferences (English / Hindi)
- Circular Check-In / Check-Out with foreground GPS location capture
- Personal attendance history
- Personal earnings, payment history, advances, and outstanding salary view
- Finalized payslip viewer

The Employee app will consume `/api/v1/auth/*` and `/api/v1/me/*` endpoints from `backend/` and reuse the design system tokens established in `mobile/admin-app/`.
