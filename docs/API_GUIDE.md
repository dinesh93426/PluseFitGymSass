# FitLedger API Guide

## Conventions
- **Base Prefix**: `/v1`
- **Swagger / OpenAPI UI**: `/docs` (OpenAPI JSON exported for `@fitledger/sdk` generation)
- **Timestamps**: ISO-8601 UTC strings (e.g. `2026-12-04T07:30:00.000Z`)
- **Money**: Integer minor units (`amountMinor`) + ISO currency code (`INR`, `AED`, `SAR`, etc.)
- **Pagination**: Cursor-based `{ items: T[], nextCursor: string | null, total?: number }`
- **Error Envelope**:
  ```json
  {
    "code": "HTTP_400",
    "message": "Human-readable next step",
    "details": {},
    "requestId": "uuid"
  }
  ```
- **Idempotency**: All payment, refund, webhook, and message-send POST endpoints require/honor the `Idempotency-Key` header.
- **Request Tracing**: `x-request-id` is read from incoming headers (or generated) and echoed on responses and structured pino logs.

## M1 Endpoints (`/v1`)
- **Auth**:
  - `POST /v1/auth/otp/request` (rate limited: 5/min)
  - `POST /v1/auth/otp/verify` (rate limited: 10/min; supports multi-account selection)
  - `POST /v1/auth/login/password`
  - `POST /v1/auth/signup` (creates 15-day `TRIALING` account, primary branch, default roles, wallet)
  - `POST /v1/auth/token/refresh` (rotating refresh tokens with reuse detection)
  - `POST /v1/auth/logout`, `GET /v1/auth/sessions`, `DELETE /v1/auth/sessions/:id`, `GET /v1/auth/me`
- **Accounts**: `GET /v1/accounts/current`, `PATCH /v1/accounts/current`
- **Branches**: `GET /v1/branches`, `GET /v1/branches/:id`, `POST /v1/branches`, `PATCH /v1/branches/:id`, `DELETE /v1/branches/:id`
- **Roles & Staff Assignments**: `GET /v1/roles/permissions`, `GET /v1/roles`, `POST /v1/roles`, `PATCH /v1/roles/:id/permissions`, `GET /v1/roles/users`, `POST /v1/roles/users/invite`, `PATCH /v1/roles/users/:userId/assignment`
- **Settings**: `GET /v1/settings/:namespace`, `PUT /v1/settings/:namespace` (`billing`, `access`, `notifications`, `branding`, `policies`)
- **Audit Logs**: `GET /v1/audit-logs` (cursor paginated)

