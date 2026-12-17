# FitBoat Integration Audit

**Audit date:** 2026-12-14  
**Scope:** Frontend, API client, backend routes/services, Prisma schema/migrations, auth/tenant middleware, and integration-test harness.  
**Method:** Static trace of the main request paths and searches for local/demo/simulated behavior. No `.env` files or credential values were inspected. No business records were modified.

## Executive summary

The application has a substantial Express/Prisma/PostgreSQL backend and organization-aware authorization. The initial audit confirmed the Membership Plans persistence failure: the page used synchronous Zustand-only mutations, so refreshing discarded plan changes. The current code now routes those mutations through the existing membership-plan API; its live database behavior remains unverified.

The backend already exposes organization-scoped membership-plan CRUD backed by Prisma. The initial audit also found mismatched form fields, duration enum casing, and response mapping; these have been aligned in the current frontend flow.

This audit does **not** certify the whole SaaS application as production-integrated. Several areas explicitly expose demo/simulated behavior, and Expenses, Inventory, and Equipment are mounted to backend stub routers. Database connectivity, deployed migration status, and production CRUD behavior remain unverified in this environment.

### Coverage outcome

- **16** requested module areas inventoried.
- **15** areas have at least some non-stub backend route/model paths; this is static evidence, not an end-to-end integration certification.
- **0** modules could be verified against the live cloud database during this audit.
- **3** operational resource groups—Expenses, Inventory, and Equipment—are explicitly mounted to stub routers.
- Multiple other modules remain partial because the UI contains simulated actions, analytics, or local-only preferences, as listed below.

## Database and deployment status

| Check | Finding |
|---|---|
| Database provider | Prisma datasource is PostgreSQL and declares both `DATABASE_URL` and `DIRECT_URL` (`backend/prisma/schema.prisma`). |
| Prisma client | A shared Prisma client is initialized in `backend/src/config/database.ts`; the configured database URL is normalized for pooled PostgreSQL connections. |
| Safe health check | `checkDatabaseHealth()` runs `SELECT 1`; `/ready` and `/api/ready` report database and Redis readiness. No additional health endpoint is needed. |
| Runtime connection | **Not verified.** `DATABASE_URL` and `DIRECT_URL` are absent from this shell's process environment. A listener already bound to port 5000 returned HTTP 503 for `/ready`, but its health response did not provide parseable database status. No cloud connection is claimed. |
| Environment files | Not opened. The runtime can use its deployment environment, but the presence and correctness of production values were not verified. |
| Schema and tables | Prisma schema contains models for the major business areas, including members, plans, memberships, payments, attendance, CRM, WhatsApp, staff/trainers, fitness, classes, expenses, inventory, and AI. Actual database table availability was not verified. |
| Migrations | Migration files exist through the `0019` prefix. There are two directories with that same numeric prefix (`0019_whatsapp_multitenant_integration` and `0019_whatsapp_tenant_campaigns`); verify migration ordering and deployed `_prisma_migrations` state before the next production migration. Migration status was not queried. |
| Data safety | No `db push`, migration, reset, truncate, seed, or cleanup command was run. No production data was changed. |

## Membership Plans: verified persistence defect

### Request path found

- The backend mounts `/membership-plans` behind authentication, organization context, and subscription access (`backend/src/routes/v1/index.ts`).
- Plan routes require `membership_plans.manage` for writes, validate payloads with Zod, and call the Prisma-backed service (`backend/src/modules/membership-plans/membership-plans.routes.ts`).
- The service writes `MembershipPlan` records with `organizationId: caller.organizationId`, validates allowed branches against that organization, and scopes reads/updates/deletes to the caller's organization (`backend/src/modules/membership-plans/membership-plans.service.ts`).
- The plan model is organization-scoped and has a unique `(organizationId, code)` constraint (`backend/prisma/schema.prisma`, `MembershipPlan`).
- The frontend API wrapper already has create/update/list methods (`src/services/memberships.service.ts`), but plan mutations on the page do not call them.

### Defects found in the initial audit

1. The page originally called local-only store actions and generated a client-side ID. The current implementation now calls the API and stores the server-returned ID/record.
2. Success notifications originally followed local state changes. They now follow successful API responses; errors leave the form/plan state intact and are shown to the user.
3. Form values are now translated to backend field names and enum casing, including base price, discount, registration fee, and duration.
4. `mapPlan` now reads the backend serializer's actual fields so refreshed values match the persisted plan.
5. Plan code updates are now accepted and checked for duplicates within the authenticated organization.
6. Plan listing now requests 100 records per page and follows reported pagination until all visible plans are fetched.
7. Backend deletion remains safe: plans with memberships return `409`; unused plans are soft-deleted. The UI preserves the plan on failure and displays the backend error.

### Required fix approach

The fix uses the existing plan APIs and backend model. Zustand is reconciled from API responses only after success, pending/error states are visible, and the backend soft-delete behavior is preserved.

## Module-by-module integration inventory

“Backend present” means routes/models were found by static inspection; it does not mean a live cloud request was verified.

| Module | Static audit finding | Status |
|---|---|---|
| Dashboard | Shared store hydration calls persisted APIs for core collections, and analytics/dashboard service wrappers exist. Some displayed charts/recommendations still use static records from `src/data/engagement-fitness-ai.ts` and related data files. | **Partial** — live metrics must be distinguished from demo visualizations. |
| Member Management | Prisma-backed member routes/services and frontend CRUD wrappers exist. Member creation, profile edits, status/archive, trainer assignment, renewal, freeze, and transfer actions now use existing APIs and reload backend state after success. Payment status is managed separately through Payments & Billing. | **Partial** — core actions use backend paths; other member-detail tools and live database round-trips remain unverified. |
| Membership Management | Assignment, renewal, freeze/resume, transfer, expiry, and statistics routes/services exist. Plan CRUD UI is now API-backed. | **Partial** — code paths are integrated, but live persistence and lifecycle end-to-end flows remain unverified. |
| Payments & Billing | Payment and invoice services/routes/models exist. Manual payment recording now creates a backend payment and reloads state; invoice collection already uses the payment API. Refund actions remain simulated; Razorpay remains pending/simulated and does not make a live charge. | **Partial** — payment writes use the API, but refunds/gateway flows and live database behavior are not verified. |
| Attendance | Routes, Prisma models, check-in/check-out services, settings, and analytics exist. The member attendance profile's manual check-in now uses the backend API and reloads state. | **Partial** — this check-in path uses the API; other attendance UI/runtime CRUD is not fully verified. |
| CRM & Leads | Lead, follow-up, and trial routes/services/models exist. Some direct WhatsApp follow-up buttons report simulated sends. | **Partial** — CRM persistence paths exist; communication actions are simulations. |
| WhatsApp Automation | Tenant-scoped connection, template, campaign, message, consent, webhook, and automation models/routes/services exist. The store still contains simulated campaign/message delivery code and fake delivery statuses; these must not be presented as real provider results. | **Partial** — backend integration exists; audit found simulated frontend paths. |
| Staff & Trainers | Staff/trainer routes, services, assignment, and organization-scoped models exist. Trainer create/edit/status/member-assignment/commission-rate/base-salary and staff create/edit/status/deactivation UI actions now call those APIs and update state only after success. Attendance, PT session scheduling, session fees, and payroll figures remain demo/local. | **Partial** — core record writes use backend paths; live database round-trips are unverified, and payroll/scheduling are not persisted. |
| Fitness Management | Workout, diet, exercise, and assessment API wrappers/routes and Prisma models exist. Other progress/goal/intelligence views include local/demo-derived data. | **Partial** — some CRUD paths exist; progress and analytics are not fully verified. |
| Classes & Bookings | Class, session, booking, and attendance routes/services/models exist. Class analytics, utilization, and waitlist/notification settings are explicitly simulated in UI. | **Partial** — booking API paths exist; analytics/settings contain demo behavior. |
| AI Intelligence | Backend AI routes and persisted conversations exist. The assistant uses a configurable OpenAI-compatible provider, now with Groq key/endpoint/model defaults; other scoring, forecasts, retention, and automation views remain rule-based or simulated. | **Partial** — assistant provider is integrated; dashboard analytics are not LLM-generated or fully live. |
| Reports & Analytics | Analytics service and backend analytics routes exist. Some reports/charts and exports are labelled “Demo Data” or use local dataset constants. | **Partial** — live endpoints exist, but every displayed metric is not verified as live. |
| Branch Management | Organization/branch APIs and scoped Prisma models exist. Branch detail revenue/expense charts include simulated data. | **Partial** — branch CRUD paths exist; branch analytics are not fully live. |
| Expenses & Inventory | `/expenses`, `/inventory`, and `/equipment` are mounted using `createStubModuleRouter` in `backend/src/routes/v1/index.ts`; the UI describes expense data as demo. | **Incomplete** — backend endpoints are stubs, not Prisma CRUD. |
| Settings & Integrations | Organization, user, branch, auth, and integration service wrappers exist. Integrations marketplace explicitly says credentials are simulated locally; password and communication-setting actions also include simulated/local success paths. | **Partial** — core settings APIs exist; several integration/settings controls are not backed by APIs. |
| Super Admin Portal | Separate platform-admin routes/services, models, and privileged authorization are present; tests cover platform-admin authorization. | **Backend path present; deployed behavior unverified.** |

## Cross-cutting findings

### Tenant authorization

- Gym APIs use `authenticate` and `requireOrganization`; the authenticated organization is populated from the verified user/token context.
- `requireOrganization` rejects a conflicting `organizationId` supplied through params, query, or body.
- Plan reads and writes explicitly scope Prisma queries to `caller.organizationId`; allowed branch IDs are checked against branches belonging to that organization.
- Platform-admin routes use a separate authorization path.
- The test suite contains two-organization authorization checks, but they have not been run in this audit.

### API client and frontend state

- The browser API client uses `NEXT_PUBLIC_API_BASE_URL` when present and otherwise requests same-origin `/api/v1`. Server-side calls use `BACKEND_URL` or `NEXT_PUBLIC_API_BASE_URL`; production now throws a configuration error instead of silently falling back to localhost. Development retains the localhost default.
- Zustand is in-memory state, not a database. The source search found no application `localStorage`/`sessionStorage` persistence implementation; this does not make local-only store actions durable.
- The existing hydration layer uses `Promise.allSettled`; rejected resource loads should remain visible to users rather than being presented as empty successful data.

### Mock and simulated behavior found

Examples (not an exhaustive list of every individual demo label):

- `src/store/useGymStore.ts`: simulated refunds, campaigns, bulk WhatsApp and delivery-status generation.
- `src/app/memberships/page.tsx`, `src/app/members/page.tsx`, `src/app/crm/[id]/page.tsx`, and `src/components/crm/followups-view.tsx`: simulated WhatsApp success notifications.
- `src/components/payments/refunds-and-reports.tsx`, `src/app/payments/page.tsx`, and `src/app/payments/[id]/page.tsx`: simulated refunds.
- `src/app/ai/*`, `src/components/ai/*`, `src/components/classes/*`, and `src/components/marketing/*`: explicit demo datasets, simulated analytics, and/or local actions.
- `src/components/admin/integrations-marketplace.tsx` and `src/components/admin/users-permissions-view.tsx`: explicitly simulated integrations/password-reset actions.

These are not counted as production-integrated features until wired to real endpoints or clearly gated as demo-only without success-shaped claims.

## Test and verification status

- Backend integration tests exist under `backend/tests/` and exercise a real HTTP server plus Prisma, including organization isolation and member/membership workflows.
- `backend/tests/run-tests.ts` rewrites the configured database URLs to the `pulsefit_test` schema. The suite can create and clean test records; do not run it against an unapproved database/schema.
- Added membership-plan test assertions for PostgreSQL persistence, API reload after create/update, and cross-organization reads. These assertions are **not run** because the active test database/schema could not be verified as safe.
- Membership-plan UI mutations now call the existing backend APIs, map backend request/response fields, and update Zustand only after successful responses. A duplicate-code-safe update path and empty/loading/error states were added.
- Trainer profile create/edit/status/member-assignment/commission-rate and Staff create/edit/status/deactivation UI actions now call existing backend APIs; staff directory removal is a persisted deactivation because the API has no delete route. Trainer and staff hydration mappings now read the backend serializer fields. PT sessions, staff attendance, payroll, and session fees are explicitly identified as demo-only because matching write APIs are absent.
- Trainer base salary now has a Prisma-backed field and migration; trainer create/edit requests persist it, authorized API responses return it, and unauthorized responses redact it using `staff.salary.view`.
- Member profile edits and membership status/archive, trainer assignment, renewal, freeze, and branch-transfer actions now call their existing backend APIs. Renewals from this dialog are explicitly created with payment pending; payment collection/status changes remain in the Payments & Billing flow.
- Manual payment recording and member-profile attendance check-in now use their existing backend APIs and refresh state after successful writes. Razorpay remains pending-only and is not represented as a successful charge.
- The AI assistant uses the existing backend chat provider with Groq configuration support. Set `GROQ_API_KEY` in the backend environment; the configured provider can be selected with `AI_PROVIDER=groq`, and Groq's compatible endpoint/model have defaults. No live Groq request was made in this environment.
- Frontend ESLint and TypeScript checks passed for the current focused persistence changes. No authenticated database round-trip was run, so durable production persistence remains unverified.
- The production server-side API client no longer silently falls back to localhost when its backend URL is missing.
- No Prisma models or migration files were changed. The existing `MembershipPlan` table and organization/code unique index support this fix.
- The `/membership-plans/:id` PATCH contract now accepts an optional code update with organization-scoped duplicate checking; existing GET/POST/DELETE endpoints are reused.
- The plan page's fake local create/update/duplicate/activate/deactivate/delete success behavior was removed. Other explicitly simulated behaviors listed above remain and are not production-complete.
- Frontend production build, frontend TypeScript check, targeted frontend ESLint, backend TypeScript/build, targeted backend ESLint, and `git diff --check` passed.
- No authenticated cloud create/read/update/re-login workflow was run.
- The local readiness endpoint did not provide a usable database result (one 503 response and a subsequent timeout). No Prisma migration-status command or live table check was completed.
- Therefore, this report makes **no claim** that cloud PostgreSQL is connected, migrations are current, or any production record was written/read.

## Priority actions

1. **P0 — implemented, database verification pending:** Connect Membership Plans create/update/duplicate/activate/deactivate/delete to the existing API; align payload/response mapping; add API pending/error UI; add a persistence and cross-organization test.
2. **P0:** Verify production `DATABASE_URL` and `DIRECT_URL` through deployment settings without printing values; call the existing readiness endpoint and run read-only migration status against the intended database.
3. **P1:** Replace stub routers for Expenses, Inventory, and Equipment with validated, tenant-scoped Prisma CRUD before marking those modules integrated.
4. **P1:** Remove fake success/delivery/refund writes from user-facing workflows, or leave them explicitly demo-only and disabled outside a demo environment.
5. **P1:** Confirm migration history around the two `0019_*` directories before creating or deploying another migration.
6. **P2:** Continue module-by-module request/response validation and add persistence tests for critical Member, Payment, Attendance, CRM, WhatsApp, Staff, Fitness, and Class flows. Run only against an explicitly designated test database.

## Environment and deployment requirements

- Set the production PostgreSQL `DATABASE_URL` (application/pooler URL where applicable) and `DIRECT_URL` (direct connection for migrations) in the backend deployment environment.
- Set the frontend's `NEXT_PUBLIC_API_BASE_URL` for the deployed API, or configure the supported service binding `BACKEND_URL`; do not rely on a localhost fallback in production.
- Apply existing Prisma migrations with the deployment migration command after verifying the target database and migration state. Do not use `prisma db push` or reset/truncate production data.
- Configure and verify Redis separately for workers/queues where required; `/ready` reports its status.
- Run backend integration tests only with a dedicated test database/schema and confirm that the configured test schema is disposable before execution.
