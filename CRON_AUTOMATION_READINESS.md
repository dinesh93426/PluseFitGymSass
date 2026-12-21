# VYQORA — Cron & Worker-Free Automation Readiness

**Date:** 2026-12-21  
**Target Endpoint:** `POST /api/v1/monitoring/cron/sweeps`  
**Service:** [cron-sweeps.service.ts](file:///d:/GYM%20SAS/backend/src/services/cron-sweeps.service.ts)  
**Hosting:** Render Free (Redis Optional, No Continuous BullMQ Workers Required)

---

## 1. Supported Automations (Worker-Free via HTTP Cron)

| Automation | Execution Path | Redis / Worker Required? |
|---|---|---|
| **Membership renewal & expiry emails (`7d`, `3d`, `1d`, `0d`)** | `runMembershipRenewalEmailSweep()` | **No** (runs directly via HTTPS Resend/Brevo + `EmailDeliveryLog` `dedupeKey`) |
| **Membership expiry WhatsApp sweeps** | `runAutomationSweeps({ sweepType: "ALL" })` + `drainPendingDatabaseJobs()` | **No** (enqueues to `BackgroundJobRecord` and drains immediately when Redis is absent) |
| **Birthday reminders** | `runAutomationSweeps({ sweepType: "ALL" })` + `drainPendingDatabaseJobs()` | **No** |
| **Lead / Trial follow-ups** | `runAutomationSweeps({ sweepType: "ALL" })` + `drainPendingDatabaseJobs()` | **No** |
| **SaaS subscription lifecycle reminders & transitions** | `runSubscriptionLifecycleSweep()` | **No** |
| **Credit expiry & reservation maintenance** | `runCreditMaintenanceSweep()` | **No** |
| **WhatsApp delivery & failed-message retries** | `drainPendingDatabaseJobs()` → `processWhatsAppDeliveryJob()` | **No** (falls back to DB polling on cron run; exponential backoff via `markJobFailedOrRetry()`) |
| **Scheduled WhatsApp campaigns** | `BackgroundJobRecord` (`scheduledFor <= now`) → `drainPendingDatabaseJobs()` | **No** (runs at next cron tick after `scheduledFor`) |

---

## 2. Automations That Benefit from Redis + Dedicated Workers (Optional Scaling)

- **Sub-minute / real-time bulk WhatsApp campaign bursts (1,000+ messages/min):** In worker-free mode, `drainPendingDatabaseJobs()` processes batches of `50` due jobs per cron invocation to stay well inside Render HTTP request timeouts. High-volume real-time bursts should later enable Upstash Redis + `whatsapp.worker.ts`.

---

## 3. Scheduler Safety, Locks & Duplicate Prevention

- **Authentication:** `POST /api/v1/monitoring/cron/sweeps` checks `x-cron-secret` using `crypto.timingSafeEqual` against `env.CRON_SECRET` (`503` if unset, `401` if invalid).
- **Non-Overlapping Execution Lock:** `acquireSweepLease()` uses an in-process mutex + PostgreSQL lease row (`queueName: "cron-sweeps"`, `dedupKey: "global-sweep-lock"`) with a 5-minute stale-lease timeout so concurrent calls return HTTP `409` (`skipped: true`) and server crashes never permanently deadlock sweeps.
- **Atomic Job Claiming:** `drainPendingDatabaseJobs()` atomically transitions `BackgroundJobRecord` from `QUEUED`/`DELAYED`/`RETRYING` → `PROCESSING` via `updateMany`, preventing two sweeps from processing the same job.
- **Retry & Failure Logging:** Failed jobs call `markJobFailedOrRetry()`, scheduling exponential backoff (`nextRetryAt`) up to `maxAttempts` (`4`) and recording `lastError` without exposing secrets.
- **Email Deduplication:** `EmailDeliveryLog.dedupeKey` prevents duplicate `SENT` emails across scheduler retries.

---

## 4. Tests Executed

Ran `npx tsx --test tests/cron-sweeps.test.ts tests/email-resend.test.ts`:
- `POST /api/v1/monitoring/cron/sweeps` returns `503` when `CRON_SECRET` unset and `401` when invalid.
- `executeCronSweeps` prevents overlapping concurrent execution via lease lock (`locked: false, skipped: true`).
- `drainPendingDatabaseJobs` claims queued jobs when Redis is unavailable and marks failed jobs `RETRYING` with `nextRetryAt`.
- `EmailDeliveryLog.dedupeKey` skips duplicate `SENT` reminders in test outbox mode (no real emails or WhatsApp messages sent).
- `resolveEmailProvider`, `resolveResendFromEmail`, `sendWithGmailSmtp`, `sendWithResend`, `sendWithBrevo`, and `resolveRenewalStage` / template rendering.

---

## 5. Remaining Production Limitations & Manual Setup

1. Set a strong `CRON_SECRET` in Render Environment Variables.
2. Configure a free external scheduler (e.g., `cron-job.org` or GitHub Actions) to `POST https://<your-api>/api/v1/monitoring/cron/sweeps` with header `x-cron-secret: <CRON_SECRET>` every 30–60 minutes.
3. On Render Free, each HTTP request should complete quickly; `drainPendingDatabaseJobs(50)` caps per-run batch size to avoid HTTP timeouts.
4. Changes remain uncommitted/unpushed locally per your instructions.
