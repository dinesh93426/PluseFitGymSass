# VYQORA — Redis & Background Worker Infrastructure Audit

**Audit Date:** 2026-12-21  
**Backend:** Node.js + Express + TypeScript (`backend/`)  
**Queue:** BullMQ (`^6.7.14`) + `ioredis` (`^6.1.1`)  
**Database:** Neon PostgreSQL (`neondb`)  
**Hosting:** Render Free  
**Safety:** Read-only audit. No queues or jobs were deleted, no production data was modified, no live emails/WhatsApp messages were sent, no credentials are exposed, and nothing was pushed/deployed.

---

## 1. Existing Redis Implementation ([redis.ts](file:///d:/GYM%20SAS/backend/src/jobs/redis.ts))

- **Configuration:** Supports `REDIS_URL` (including `rediss://` TLS for Upstash/managed Redis) or `REDIS_HOST` / `REDIS_PORT` / `REDIS_PASSWORD` / `REDIS_TLS`.
- **BullMQ Compatibility:** Sets `maxRetriesPerRequest: null` and `enableReadyCheck: false` (required by BullMQ).
- **Singleton & Error Throttling:** Uses a shared `IORedis` instance (`getSharedRedisConnection()`) with 15s throttled error logging.
- **Health & Shutdown:** `checkRedisHealth()` pings with a 2.5s timeout (`connected` / `not_configured` / `unreachable`); `closeSharedRedisConnection()` calls `quit()` with `disconnect()` fallback.
- **API Startup Behavior:** Updated [server.ts](file:///d:/GYM%20SAS/backend/src/server.ts) so the API server logs a warning instead of crashing when `REDIS_URL` is absent in production. Workers still enforce `assertRedisConfiguredForWorker()`.
- **Local Env Check:** `hasRedisUrl: true`, `redisTls: false` (local `127.0.0.1:6379` returned `ECONNREFUSED` — no local Redis server running).

---

## 2. Existing Queues ([queue.manager.ts](file:///d:/GYM%20SAS/backend/src/jobs/queue.manager.ts))

11 BullMQ queues defined in `QUEUE_NAMES` (prefixed by `env.QUEUE_PREFIX`, default `pulsefit`):
1. `whatsapp-delivery`
2. `scheduled-reminders`
3. `membership-expiry-checks`
4. `payment-reminder-checks`
5. `birthday-messages`
6. `lead-followups`
7. `automation-execution`
8. `failed-message-retries`
9. `ai-insights`
10. `saas-lifecycle`
11. `credit-maintenance`

- **Retry & Retention Defaults:** `attempts: 4`, exponential backoff starting at `60000ms` (capped at 24h in `computeExponentialBackoffMs()`), `removeOnComplete: { count: 500 }`, `removeOnFail: { count: 1000 }`.
- **Producer Persistence:** `BullMqDispatcher.enqueue()` persists a `BackgroundJobRecord` row in PostgreSQL before dispatching to BullMQ (and skips BullMQ dispatch cleanly if `!env.isRedisConfigured`).

---

## 3. Existing Workers

| Worker / Task | Implementation File | Status |
|---|---|---|
| **Membership renewal email worker** | [automation.worker.ts](file:///d:/GYM%20SAS/backend/src/workers/automation.worker.ts) (`expiryWorker`) → [renewal-email.service.ts](file:///d:/GYM%20SAS/backend/src/services/renewal-email.service.ts) | **Implemented** (runs 4-stage sweep: `7d`, `3d`, `1d`, `0d` before expiry) |
| **Membership expiry worker** | [automation.worker.ts](file:///d:/GYM%20SAS/backend/src/workers/automation.worker.ts) (`expiryWorker`) → `runAutomationSweeps({ sweepType: "MEMBERSHIP_EXPIRY" })` | **Implemented** |
| **Birthday reminder worker** | `automation.worker.ts` (`birthdayWorker`) → `runAutomationSweeps({ sweepType: "BIRTHDAY" })` | **Implemented** |
| **WhatsApp automation worker** | [whatsapp.worker.ts](file:///d:/GYM%20SAS/backend/src/workers/whatsapp.worker.ts) (`deliveryWorker` + `retryWorker`) & `executionWorker` | **Implemented** |
| **Trial / Lead follow-up worker** | `automation.worker.ts` (`leadFollowUpWorker`) → `runAutomationSweeps({ sweepType: "LEAD_FOLLOWUP" })` | **Implemented** |
| **Subscription lifecycle worker** | `automation.worker.ts` (`saasLifecycleWorker`) → `runSubscriptionLifecycleSweep()` | **Implemented** |
| **Campaign scheduling** | `WhatsAppCampaign` + delayed/queued jobs via `enqueueBackgroundJob()` (`AUTOMATION_EXECUTION` / `WHATSAPP_DELIVERY`) | **Implemented** |
| **HTTP Cron Fallback (Render Free)** | [monitoring.routes.ts](file:///d:/GYM%20SAS/backend/src/modules/monitoring/monitoring.routes.ts) (`POST /api/v1/monitoring/cron/sweeps`, `x-cron-secret`) | **Implemented** |

---

## 4. Missing / Incomplete Functionality

1. **No Standalone Worker Processes on Render Free:** Render Free does not allow `type: worker` services, so `automation.worker.ts` and `whatsapp.worker.ts` will not run on Render Free unless hosted externally.
2. **External Cron Trigger Not Yet Configured:** `POST /api/v1/monitoring/cron/sweeps` is implemented in code, but `CRON_SECRET` and an external scheduler (`cron-job.org` or GitHub Actions schedule) must be configured after deployment.
3. **`tests/whatsapp-automation.test.ts` Hook Failure:** Integration tests in `whatsapp-automation.test.ts` failed `404 !== 201` in the `before` hook calling `POST /api/v1/auth/register-organization` (the route/onboarding contract changed since that test was written).

---

## 5. Duplicate-Prevention & Tenant Isolation Status

- **BullMQ + DB Job Deduplication:** `BackgroundJobRecord` enforces `@@unique([queueName, dedupKey])`; `enqueueBackgroundJob` returns `{ deduplicated: true }` if a non-cancelled record exists, and BullMQ uses sanitized `jobId` (`queueName-dedupKey`).
- **Email Deduplication:** `EmailDeliveryLog` (`email_delivery_logs`) enforces unique `dedupeKey` (`renewal-email:<membershipId>:<stage>:<expiryYmd>` and hourly content hash for Super Admin reminders). If `status === "SENT"`, resends are skipped; if `"FAILED"`, safe retry is allowed.
- **Tenant Isolation:** Every `BackgroundJobRecord`, `Automation`, `WhatsAppMessage`, `Membership`, and `EmailDeliveryLog` carries `organizationId`, and sweeps query per-organization rules and connections.

---

## 6. Timezone & Restart Handling

- **Timezone Handling:** `runMembershipRenewalEmailSweep()` and `runAutomationSweeps()` read each gym's `organization.timezone` (defaulting to `"Asia/Kolkata"`) via `Intl.DateTimeFormat("en-CA", { timeZone })` to compute calendar day differences (`7`, `3`, `1`, `0` days).
- **Recurring Schedulers:** `automation.worker.ts` uses BullMQ `upsertJobScheduler()` (idempotent across worker restarts; avoids duplicate cron registrations).
- **Server Restarts:** `SIGTERM`/`SIGINT` handlers in `server.ts`, `automation.worker.ts`, and `whatsapp.worker.ts` drain active jobs/workers before closing Redis and Prisma.

---

## 7. Render Deployment & Free-Tier Limitations

- **Render Free (`plan: free`):** Supports **1 Web Service** (512 MB RAM, sleeps after 15 min inactivity, outbound SMTP blocked). Cannot run `type: worker` services for ₹0.
- **External Free Redis Option:** **Upstash Redis Free** (`rediss://...`, 256 MB / 500K commands/month) works over TLS if you run BullMQ workers elsewhere; however, without an always-on worker process, BullMQ jobs won't be consumed.
- **Recommended ₹0 Architecture:** Use `render.yaml` (`plan: free` API-only) + **cron-job.org** (or GitHub Actions) hitting `POST /api/v1/monitoring/cron/sweeps` with `x-cron-secret` every 30–60 min + `GET /health` every 10–14 min.

---

## 8. Tests Executed

| Check | Result |
|---|---|
| `npx tsc --noEmit` (`backend/`) | **PASS** (exit `0`) |
| `tests/email-resend.test.ts` | **PASS** (`6/6`) |
| `tests/whatsapp-provider.test.ts` | **PASS** (`2/2`) |
| `tests/whatsapp-automation.test.ts` | **FAIL** (`6/6` subtests skipped/failed due to `404` on `POST /api/v1/auth/register-organization` in test `before` hook) |
| Local Redis connectivity check | `ECONNREFUSED 127.0.0.1:6379` (no local Redis daemon running) |

---

## 9. Recommended Next Steps

1. Set `CRON_SECRET` in Render Environment and configure a free `cron-job.org` job to call `POST /api/v1/monitoring/cron/sweeps` daily/hourly.
2. Update `tests/whatsapp-automation.test.ts` `before` hook to match the current organization registration/onboarding endpoint.
3. Only provision **Upstash Redis** + separate Render Worker services when scaling beyond ₹0 / single-instance free tier.
