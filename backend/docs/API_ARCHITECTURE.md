# API Architecture & Frontend Integration Mapping

## 1. Versioning & Route Groups

All endpoints are versioned under `/api/v1/`:

| Route Group | Module Directory | Status |
|---|---|---|
| `GET /api/v1/health` | `routes/v1/health.routes.ts` | Live (verifies server + Cloud PostgreSQL `SELECT 1`) |
| `/api/v1/auth` | `src/modules/auth` | **Live** (org registration, user registration, login, refresh rotation, logout, me, sessions, password reset, email verification) |
| `/api/v1/organizations` | `src/modules/organizations` | **Live** (`GET/PATCH /current` scoped to authenticated organization) |
| `/api/v1/branches` | `src/modules/branches` | **Live** (`GET /accessible`, `GET/POST /`, `POST /:branchId/users`, `DELETE /:branchId/users/:userId`) |
| `/api/v1/users` | `src/modules/users` | **Live** (`GET/POST /`, `GET/PATCH/DELETE /:id`, `POST /:id/revoke-sessions`, `GET /roles/catalog`, `PATCH /roles/:roleId/permissions`) |
| `/api/v1/members` | `src/modules/members` | **Live** (CRUD, `/search`, `/stats`, `/:id/profile`, `/:id/notes`, `/:memberId/memberships`) |
| `/api/v1/membership-plans` | `src/modules/membership-plans` | **Live** (plan CRUD, backend price recalculation, branch availability, safe deactivation) |
| `/api/v1/memberships` | `src/modules/memberships` | **Live** (assign, list, `/stats`, `/expiring`, `/:id`, `/:id/renew`, `/:id/freeze`, `/:id/resume`, `/:id/freeze-history`, `/:id/transfer`) |
| `/api/v1/payments` | `src/modules/payments` | **Live** (record payments with idempotency, invoice allocations, stats, partial/full refunds) |
| `/api/v1/invoices` | `src/modules/invoices` | **Live** (draft/issue/void lifecycle, concurrent sequence numbering, Indian GST engine, immutable snapshots, PDF download) |
| `/api/v1/billing` | `src/modules/billing` | **Live** (`/tax-settings`, `/dashboard`, and 8 financial/GST/collection/dues/refund reports) |
| `/api/v1/attendance` | `src/modules/attendance` | **Live** (`/check-in`, `/check-out`, `/qr/*`, `/today`, `/stats`, `/dashboard`, `/low-attendance`, `/member/:memberId`, `/:id`, `/:id/cancel`, `/settings`) |
| `/api/v1/leads`, `/api/v1/follow-ups`, `/api/v1/trials`, `/api/v1/crm` | `src/modules/crm` | **Live** (Leads CRUD/search/stats, assignment & history, append-only timeline, follow-ups, trial conflict booking, transactional conversion, CSV import/export, rule-based scoring, CRM dashboard) |
| `/api/v1/whatsapp`, `/api/v1/webhooks/whatsapp`, `/api/v1/automations` | `src/modules/whatsapp`, `src/modules/automations`, `src/jobs`, `src/workers` | **Live** (Meta Cloud API connection with AES-256-GCM encryption, policy/consent/24h window enforcement, template sync, idempotent HMAC-SHA256 webhooks, BullMQ queues + standalone workers, rule engine & sweeps) |
| `/api/v1/staff` | `src/modules/staff` | **Live** (Staff CRUD, unique org employeeCode, multi-branch access, salary RBAC redaction, activate/deactivate, activity logs & dashboard) |
| `/api/v1/trainers` | `src/modules/trainers` | **Live** (Trainer CRUD, specializations, overlap-checked availability slots, capacity-checked member assignments & history, schedule & dashboard) |
| `/api/v1/workout-plans`, `/api/v1/diet-plans`, `/api/v1/fitness-assessments`, `/api/v1/fitness` | `src/modules/fitness` | **Live** (Exercise library, versioned workout plans, progress logs, structured diet plans & macro sums, append-only BMI fitness assessments & dashboard) |
| `/api/v1/classes`, `/api/v1/class-sessions`, `/api/v1/class-bookings` | `src/modules/classes` | **Live** (Classes CRUD, conflict-safe session calendar, membership eligibility, waitlist promotion on cancel, separate class attendance) |
| `/api/v1/analytics` | `src/modules/analytics` | **Live** (`/overview`, `/revenue`, `/memberships`, `/attendance`, `/retention`, `/leads`, `/branches`, `/trainers`, `/payments`, `/automations`) |
| `/api/v1/ai` | `src/modules/ai` | **Live** (`/chat`, `/chat/history`, `/churn-risk*`, `/renewal-insights*`, `/revenue-forecast*`, `/lead-insights*`, `/attendance-insights*`, `/business-health`, `/daily-summary`, `/recommendations*`, `/jobs/trigger`) |
| `/api/v1/expenses` | `src/modules/expenses` | Registered stub (`501`) |
| `/api/v1/inventory` | `src/modules/inventory` | Registered stub (`501`) |
| `/api/v1/equipment` | `src/modules/equipment` | Registered stub (`501`) |

Interactive OpenAPI docs:
- `GET /api/docs` (Swagger UI)
- `GET /api/docs.json` (OpenAPI 3.0 JSON)

---

## 1A. Step 17 Auth, RBAC & Multi-Tenancy Endpoints

- **Auth (`/api/v1/auth`)**:
  - `POST /register-organization` (atomic creation of `Organization`, initial `Branch`, `GYM_OWNER` user, 7 RBAC roles + permission links, and email verification token)
  - `POST /register` (requires `users.create` permission inside caller's organization)
  - `POST /login` (verifies `bcrypt` password, issues short-lived JWT access token + `HttpOnly` refresh cookie + `Session` row; enforces lockout on repeated failures)
  - `POST /refresh` (origin-checked cookie + `verifyRefreshToken` + rotates opaque `refreshTokenHash` with replay/reuse revocation)
  - `POST /logout` (revokes current session and clears refresh cookie)
  - `GET /me`, `GET /sessions`, `DELETE /sessions/:sessionId`, `POST /change-password`
  - `POST /forgot-password`, `POST /reset-password`, `POST /verify-email`, `POST /resend-verification`
- **Authorization Middleware (`src/middleware/auth.ts`)**:
  - `authenticate`, `authorize`, `requirePermission`, `requireOrganization`, `requireBranchAccess`, `verifyCookieOrigin`

---

## 2. Standard Response Envelopes

### Success Response
```json
{
  "success": true,
  "message": "Operation successful",
  "data": {}
}
```

### Error Response
```json
{
  "success": false,
  "message": "Validation failed",
  "errors": [
    { "field": "phone", "message": "Valid Indian mobile number required" }
  ]
}
```

---

## 3. Frontend-to-Backend Mapping

Existing frontend domain interfaces (`d:/GYM SAS/src/types/gym.ts`) and Zustand store actions (`d:/GYM SAS/src/store/useGymStore.ts`) map directly to `backend/src/types/contracts.ts` and Prisma models:

- **All Members (`/members` -> `src/app/members/page.tsx`)**:
  - KPI Stats -> `GET /api/v1/members/stats`
  - Search/Filter/Sort/Pagination (`MemberTable`, `MemberFilters`) -> `GET /api/v1/members/search`
  - Edit/Status/Archive (`MemberActionDialogs`) -> `PATCH /api/v1/members/:id`, `DELETE /api/v1/members/:id`
- **Register Member (`/members/new` -> `src/app/members/new/page.tsx`, `MemberForm`)**:
  - Step 1 Create Member -> `POST /api/v1/members` (returns generated `memberCode` + `id`)
  - Step 2 Assign Plan -> `POST /api/v1/memberships` (calculates GST/final amount + expiry server-side)
- **Member Profile (`/members/[id]` -> `src/app/members/[id]/page.tsx`)**:
  - Consolidated Overview, History & Activity -> `GET /api/v1/members/:id/profile`
  - Staff/Medical Notes CRUD (`MemberActivityTimeline`) -> `GET/POST /api/v1/members/:id/notes`, `PATCH/DELETE /api/v1/members/:id/notes/:noteId`
- **Memberships & Plans (`/memberships`, `/memberships/[id]`)**:
  - Overview KPIs & Distribution -> `GET /api/v1/memberships/stats`
  - Plans Tab (`MembershipPlanForm`, `MembershipPlanCard`) -> `GET/POST /api/v1/membership-plans`, `PATCH/DELETE /api/v1/membership-plans/:id`
  - Active Memberships Tab -> `GET /api/v1/memberships`, `GET /api/v1/memberships/:id`
  - Expiry Timeline (`ExpiryTimeline`: `expired`, `today`, `3d`, `7d`, `15d`, `30d`) -> `GET /api/v1/memberships/expiring?bucket=7d`
  - Renewal Wizard (`RenewalWizard`) -> `POST /api/v1/memberships/:id/renew` (supports `Idempotency-Key` header)
  - **Freeze / Resume / Transfer (`FreezeMembershipDialog`, `TransferMembershipDialog`)** -> `POST /api/v1/memberships/:id/freeze`, `POST /api/v1/memberships/:id/resume`, `GET /api/v1/memberships/:id/freeze-history`, `POST /api/v1/memberships/:id/transfer`
- **Member Balance (`/members/:id/balance`)**: Aggregated invoiced, net collected, outstanding & overdue balances computed from `PaymentAllocation` and `Refund` records.
- **Payments, Invoices & Financial Reports (`/payments`, `/invoices`, `/billing/*`)**:
  - `POST/GET/PATCH /api/v1/invoices`, `POST /:id/issue`, `POST /:id/void`, `GET /:id/pdf`
  - `POST/GET /api/v1/payments`, `GET /stats`, `POST /:id/refund`
  - `GET/PATCH /api/v1/billing/tax-settings`, `GET /api/v1/billing/dashboard`, `GET /api/v1/billing/reports/*`
- **Attendance & QR Check-In (`/attendance/*`)**:
  - `POST /api/v1/attendance/check-in`, `POST /api/v1/attendance/check-out`, `GET /api/v1/attendance/today`, `GET /api/v1/attendance/member/:memberId`
  - `POST /api/v1/attendance/qr/generate`, `POST /api/v1/attendance/qr/verify` (rate-limited SHA-256 hash lookup), `POST /api/v1/attendance/qr/regenerate`, `POST /api/v1/attendance/qr/revoke`
  - `GET /api/v1/attendance/dashboard`, `GET /api/v1/attendance/low-attendance`, `PATCH /api/v1/attendance/:id`, `POST /api/v1/attendance/:id/cancel`, `GET/PATCH /api/v1/attendance/settings`
- **CRM & Lead Management (`/leads`, `/follow-ups`, `/trials`, `/crm`)**:
  - Leads: `POST/GET /api/v1/leads`, `GET /leads/search`, `GET /leads/stats`, `GET/PATCH/DELETE /leads/:id`, `POST /leads/:id/archive`
  - Assignment & Timeline: `POST /leads/:id/assign`, `GET /leads/assigned-to-me`, `GET /leads/unassigned`, `GET /leads/assignment-history`, `GET /leads/:id/activities`
  - Follow-Ups: `POST/GET /leads/:id/follow-ups`, `PATCH /follow-ups/:id`, `POST /follow-ups/:id/complete`, `POST /follow-ups/:id/cancel`, `GET /follow-ups/upcoming|overdue|today`
  - Trial Sessions: `POST/GET /leads/:id/trials`, `PATCH /trials/:id`, `POST /trials/:id/complete`, `POST /trials/:id/cancel` (advisory-locked trainer & lead overlap conflict validation)
  - Conversion: `POST /leads/:id/convert` creates `Member` (with advisory lock preventing duplicate concurrent conversion or existing org `Member` phone/email collision) + optional `Membership` (`PENDING_PAYMENT` unless verified payment ref or org setting) while preserving `Lead` with `convertedMemberId`
  - CSV Import & Export: `POST /api/v1/leads/import` (bounded synchronous up to 500 rows, Zod validation, optional error CSV report) & `GET /api/v1/leads/export`
  - Dashboard & Rule-Based Scoring: `GET /api/v1/crm/dashboard` (conversion rate = `convertedLeads / eligibleNonArchivedLeads`) + transparent 0–100 `COLD`/`WARM`/`HOT` scoring (`LeadScoreHistory`)
- **WhatsApp Business Cloud API & Background Automation (`/whatsapp`, `/webhooks/whatsapp`, `/automations`)**:
  - Connection: `POST /api/v1/whatsapp/connect` (AES-256-GCM token encryption), `GET /connection`, `POST /disconnect`, `POST /test-connection`, `GET /phone-numbers`
  - Webhooks: `GET/POST /api/v1/webhooks/whatsapp` (Meta hub challenge, raw-body `X-Hub-Signature-256` verification, `WhatsAppWebhookEvent` idempotency, inbound 24h window & `STOP` opt-out)
  - Messaging & Templates: `POST /messages/send` (BullMQ queued async delivery + policy & opt-out guardrails), `GET /messages`, `GET /messages/stats`, `POST/GET/PATCH /templates`, `POST /templates/sync`
  - Automations & Workers: `POST/GET/PATCH/DELETE /automations`, `POST /:id/activate|pause`, `GET /:id/logs`, `GET /automations/dashboard`, plus standalone workers `npm run worker:whatsapp` and `npm run worker:automation`
- **Staff, Trainers, Fitness & Classes (`/staff`, `/trainers`, `/workout-plans`, `/diet-plans`, `/fitness-assessments`, `/fitness`, `/classes`, `/class-sessions`, `/class-bookings`)**:
  - Staff & Trainers: `/api/v1/staff/*`, `/api/v1/trainers/*` (overlap-guarded availability, historical assignments, schedule & dashboards)
  - Fitness: `/api/v1/workout-plans/*`, `/api/v1/diet-plans/*`, `/api/v1/fitness-assessments/*`, `/api/v1/fitness/dashboard`, plus `/api/v1/members/:memberId/(workout-plans|workout-progress|diet-plans|fitness-history|class-bookings)`
  - Group Classes: `POST/GET /api/v1/classes/:id/sessions`, `GET /api/v1/class-sessions/calendar`, `POST /api/v1/class-sessions/:id/book` (membership eligibility + waitlist), `POST /api/v1/class-bookings/:id/cancel` (atomic waitlist promotion), `POST /api/v1/class-bookings/:id/check-in|mark-absent`
- **Analytics & AI Intelligence (`/analytics`, `/ai`)**:
  - Analytics Aggregations: `GET /api/v1/analytics/overview|revenue|memberships|attendance|retention|leads|branches|trainers|payments|automations`
  - AI Business Assistant: `POST /api/v1/ai/chat`, `GET /api/v1/ai/chat/history`, `GET|DELETE /api/v1/ai/chat/:conversationId` (OpenAI-compatible & local LLM provider abstraction, org daily token caps, explicit `503` when credentials missing, prompt-injection sanitization, zero raw SQL access)
  - Predictive & Rule-Based Insights: `/api/v1/ai/churn-risk*`, `/renewal-insights*`, `/revenue-forecast*` (weighted moving average + bounded slope + stdDev bands + uncertainty limitations notice), `/lead-insights*`, `/attendance-insights*`, `/business-health`, `/daily-summary` (does not send WhatsApp directly), `/recommendations*` (complete/dismiss workflow, no autonomous mutations), `POST /api/v1/ai/jobs/trigger` (BullMQ `ai-insights` queue)
- **Future Modules**:
  - **Expenses, Inventory & Equipment**: Branch operating expenses, stock movement, and preventive equipment maintenance.
