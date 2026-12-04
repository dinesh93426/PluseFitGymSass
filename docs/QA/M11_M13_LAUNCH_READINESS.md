# CHECKPOINT 4: Launch-Readiness Report (M0–M13)

## 1. Automated Verification Status
- **Schema & Migrations**: 124 models, 34 enums, 3 committed PostgreSQL 16 migrations (`init`, `rls_and_audit_immutability`, `app_role_grants`) — `pnpm db:validate` passed.
- **Static Checks**: `pnpm lint` (14/14 passed), `pnpm typecheck` (14/14 passed), `pnpm build` (11/11 passed across API, 4 Next.js apps, Expo mobile, and 6 packages).
- **Unit Tests**: `@fitledger/shared` (3/3 passed including 5-locale RTL/key parity) & `@fitledger/api` (13/13 passed covering crypto/RBAC/timezones/membership-math/GST-VAT/PDF/access-rules/QR/CSV/AI-churn).
- **Live PostgreSQL 16 Integration Tests**:
  - `@fitledger/db` tenant isolation (5/5 passed — Prisma extension, `fitledger_app` RLS, `audit_logs` immutability trigger).
  - `@fitledger/api` end-to-end M1 + M2–M10 + M11–M13 integration suites (3/3 passed).
- **Backup & Restore Drill**: Verified `pg_dump` -> clean restore to `fitledger_restore_drill` (125 tables, 124 RLS policies, 5 seeded accounts, 0 errors).
- **Dependency Security Audit (`pnpm audit --audit-level=high`)**: Reported `89 vulnerabilities (5 low, 28 moderate, 55 high, 1 critical)` in transitive dev/CLI dependencies (`@expo/cli -> tar`, `@nestjs/cli -> glob`); logged in P1 backlog below for `pnpm.overrides` / Expo SDK bump before GA.

## 2. Manual Pre-Production Setup Checklist (Required Before Launch)
1. **PostgreSQL & Redis**: Provision managed PostgreSQL 16 (PITR enabled) + Redis 7, set `DATABASE_URL` / `REDIS_URL`, run `pnpm db:migrate:deploy && pnpm db:seed`.
2. **Secrets**: Generate unique 32+ byte `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, and 64-hex `FIELD_ENCRYPTION_KEY`. Disable `OTP_MOCK_MODE=false`.
3. **External Integrations**:
   - **Meta WhatsApp Cloud API**: Configure `WHATSAPP_API_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_WEBHOOK_VERIFY_TOKEN`; submit utility/marketing templates.
   - **Razorpay (India) / Stripe or Tap (GCC)**: Configure `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`.
   - **SMS / Email / Storage / Telemetry**: Configure MSG91/Twilio, Resend/SES, Cloudflare R2 / AWS S3 bucket, Sentry DSN, and OTLP endpoint.
4. **Legal Sign-Off**: Have legal counsel review and finalize all 6 drafts under `/docs/legal/` before onboarding paying customers.
5. **Staging Load Test**: Execute `k6 run infra/load/k6-smoke.js` against staging with 100k seeded members to verify p95 < 300ms / search < 200ms on production-sized hardware.

## 3. Known Risks & Prioritised Post-Launch Backlog
| Priority | Item | Risk / Rationale | Target |
|---|---|---|---|
| **P0** | Dedicated BullMQ Redis worker process deployment + Playwright E2E CI job | Current job handlers run cleanly via `JobsService`/API; splitting worker replicas + Playwright browser E2E against staging reduces production risk | Pre-GA |
| **P1** | Resolve transitive `tar` / `glob` advisories via `pnpm.overrides` & Expo SDK minor bump | `pnpm audit` flagged transitive dev/CLI advisories (`apps/mobile > @expo/cli > tar`, `apps/api > @nestjs/cli > glob`) | Pre-GA |
| **P1** | Hardware device bridge (`packages/device-bridge`) field validation with physical ZKTeco/eSSL/Hikvision panels | Adapter contracts exist; requires physical lab testing with gym LAN hardware | Pilot Week 1 |
| **P1** | Automated `openapi-typescript` SDK codegen pipeline in `packages/sdk` | Manual SDK client currently wraps core endpoints; add CI step to regenerate full typed client from `/docs-json` | Post-Launch Sprint 1 |
| **P2** | Native Apple Health / Google Health Connect Expo modules + EAS white-label asset pipeline | Requires EAS native prebuild & Apple/Google developer store accounts | Post-Launch Sprint 2 |
| **P2** | Playwright & k6 execution in nightly staging pipeline | Local environment lacked Docker/k6 binaries; wire staging nightly workflow | Post-Launch Sprint 2 |
