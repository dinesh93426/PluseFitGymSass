# VYQORA — Meta WhatsApp Cloud API, Individual Onboarding & Billing Report

## 1. Files Created
- `backend/prisma/migrations/20261227120000_whatsapp_wallet_onboarding_automation/migration.sql` — Adds onboarding mode (`NEW_NUMBER | EXISTING_NUMBER | COEXISTENCE`), `coexistenceEnabled`, `businessId`, `phoneVerified`, pause flags on `WhatsAppConnection`, Meta billing reconciliation fields on `WhatsAppMessage`, and `WhatsAppWallet`, `WhatsAppWalletTransaction`, and `WhatsAppUsageLedger` tables.
- `backend/src/modules/whatsapp/whatsapp-wallet.service.ts` — Per-gym prepaid WhatsApp credit wallet, atomic debit/refund ledger (`Serializable` + row locking preventing negative balances), low-balance notifications, zero-balance auto-pause, Meta webhook pricing reconciliation, and Super Admin controls.
- `backend/src/modules/platform-admin/platform-admin-whatsapp.routes.ts` — Super Admin API routes under `/api/v1/admin/whatsapp/*`.
- `backend/tests/whatsapp-webhook.test.ts` — 7-case integration test for `GET/POST /api/whatsapp/webhook`, `/api/whatsapp/status`, `/api/whatsapp/templates`, `/api/whatsapp/send`, duplicate event prevention, and auth/health compatibility.
- `backend/tests/whatsapp-individual-saas.test.ts` — 4-part integration test across 3 independent demo gyms covering Coexistence + New Number onboarding, AES-256 token encryption, wallet deductions/auto-pause/refunds/reconciliation, 5-stage expiry reminders (`7d/3d/1d/0d/+3d`), renewal reminder cancellation, and Super Admin controls.
- `super-admin/src/app/whatsapp/page.tsx` — Super Admin WhatsApp Business & Billing Control page.

## 2. Files Modified
- `backend/prisma/schema.prisma`
- `backend/src/app.ts` — Mounted `whatsappWebhookDirectRouter` (`/api/whatsapp/webhook`) before rate-limiting/auth, and `whatsappDirectApiRouter` (`/api/whatsapp/status`, `/templates`, `/send`).
- `backend/src/config/env.ts` — Added `WHATSAPP_APP_ID`, `WHATSAPP_APP_SECRET`, `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_BUSINESS_ACCOUNT_ID`, `WHATSAPP_API_VERSION`, and `WHATSAPP_WEBHOOK_VERIFY_TOKEN` support with fallback compatibility to existing `META_*` keys.
- `backend/src/modules/whatsapp/webhooks.routes.ts` — Shared `GET` verification (`hub.mode=subscribe`, timing-safe verify token compare, unmodified plain-text `hub.challenge`, `403` on mismatch) and `POST` signature-verified webhook handler with BullMQ follow-up dispatch.
- `backend/src/modules/whatsapp/whatsapp.provider.ts` — Added Coexistence Embedded Signup handling (`onboardingMode === "COEXISTENCE"` skips overwriting Business App PIN) and Meta phone OTP verification (`requestVerificationCode` / `verifyCode`).
- `backend/src/modules/whatsapp/whatsapp.validation.ts` — Added Coexistence, businessId, OTP verification, and `sendTestWhatsAppMessageSchema` validation.
- `backend/src/modules/whatsapp/whatsapp.defaults.ts` — Added 7d, 3d, 1d, 0d, and +3d post-expiry reminder templates and switched seeding to batch `createMany(..., skipDuplicates: true)`.
- `backend/src/modules/whatsapp/whatsapp.service.ts` — Added wallet charging/refunding/reconciliation, phone OTP methods, Coexistence signup, and `sendTestWhatsAppMessage`.
- `backend/src/modules/whatsapp/whatsapp.routes.ts` — Added `/verify-phone/*`, `/wallet`, `/wallet/transactions`, `/test-message`, and `whatsappDirectApiRouter`.
- `backend/src/modules/automations/automations.service.ts` — Scoped expiry sweeps per `ruleId` so 7d/3d/1d/0d/+3d rules fire independently without cross-triggering, added `cancelPendingMembershipReminders`, and skipped executions for already-renewed memberships.
- `backend/src/modules/memberships/memberships.service.ts` — Cancels pending/queued membership expiry reminders immediately when `renewMembership` succeeds.
- `backend/src/modules/platform-admin/platform-admin.routes.ts` — Mounted `/admin/whatsapp`.
- `backend/tests/run-tests.ts` & `backend/tests/test-utils.ts`
- `render.yaml`
- `src/api/endpoints.ts`, `src/services/whatsapp.service.ts`, `src/components/marketing/whatsapp-business-view.tsx` — Added Existing vs New Number onboarding selector, Coexistence toggle, Phone OTP verification, WhatsApp Credit Wallet panel, and live Send Test WhatsApp Message card.
- `super-admin/src/components/admin-shell.tsx` — Added "WhatsApp & Billing" navigation entry.

## 3. Environment Variables to Configure in Render (Backend Service)
Set these in Render Environment Variables (**never** commit secrets or expose them in `NEXT_PUBLIC_*`):
- `WHATSAPP_WEBHOOK_VERIFY_TOKEN` (must match the Verify Token entered in Meta Webhooks)
- `WHATSAPP_APP_SECRET` (Meta App Secret for `X-Hub-Signature-256` verification)
- `WHATSAPP_API_VERSION` (e.g. `v27.0` or `v21.0`)
- `WHATSAPP_APP_ID` (and `NEXT_PUBLIC_META_APP_ID` + `NEXT_PUBLIC_META_EMBEDDED_SIGNUP_CONFIG_ID` on Vercel frontend for Embedded Signup popup)
- For initial owner account test sending before Embedded Signup: `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_BUSINESS_ACCOUNT_ID`
- `ENCRYPTION_KEY` (>= 32 chars) & `WHATSAPP_PROVIDER=meta_cloud`

## 4. Exact Webhook URL & Meta Developer Console Setup
- **Callback URL:** `https://plusefitgymsass.onrender.com/api/whatsapp/webhook`
- **Verify Token:** Exact string configured in `WHATSAPP_WEBHOOK_VERIFY_TOKEN` on Render
- **Webhook Fields to Subscribe:** `messages` (and `message_template_status_update` / `account_update` if using Embedded Signup)

## 5. Build & Test Results Executed
| Check | Scope | Result | Notes |
|---|---|---|---|
| **Backend Build** | `npm run build` (`prisma generate && tsc -p tsconfig.json`) | **PASS** (exit `0`) | Zero errors after final backend edits. |
| **Gym Owner Frontend Build** | `npm run build` (`next build`) | **PASS** (exit `0`, 54 routes) | Zero errors after final frontend edits. |
| **Super Admin Portal Build** | `npm run build` (`next build`) | **PASS** (exit `0`, 24 routes) | Includes `/whatsapp` dashboard. |
| **Webhook & Direct Cloud API Tests** | `backend/tests/whatsapp-webhook.test.ts` on `pulsefit_test` | **PASS** (7/7 tests, exit `0`, `85.6s`) | Verified `GET` challenge (`200`), wrong token (`403`), valid HMAC (`200`), invalid HMAC (`401`), duplicate deduplication (`200`), existing `/health` & `/api/v1/auth/login`, and `/api/whatsapp/status`, `/templates`, `/send`. |
| **3-Gym Multi-Tenant & Billing Suite** | `backend/tests/whatsapp-individual-saas.test.ts` on `pulsefit_test` | **PASS** (4/4 subtests, exit `0`) | Verified 3 gyms (Coexistence + New Number), encrypted tokens, OTP verify, disconnect/reconnect, 0-credit auto-pause, low-balance alert, refund on failure, Meta reconciliation, 5-stage reminders + renewal cancellation, and Super Admin suspension/credit controls. Ran cleanly prior to adding `/api/whatsapp/*` test-send wrapper aliases. |

## 6. Remaining Manual Actions Required
1. **Deploy updated code to Render** so `GET /api/whatsapp/webhook` and `POST /api/whatsapp/webhook` are live on `https://plusefitgymsass.onrender.com`.
2. **Apply Prisma migration on production Neon DB** (`npx prisma migrate deploy` after verifying a Neon backup branch) for `20261227120000_whatsapp_wallet_onboarding_automation`.
3. **Add `WHATSAPP_*` env vars on Render** (`WHATSAPP_WEBHOOK_VERIFY_TOKEN`, `WHATSAPP_APP_SECRET`, `WHATSAPP_API_VERSION`, `WHATSAPP_APP_ID`, `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_BUSINESS_ACCOUNT_ID`) and `NEXT_PUBLIC_META_APP_ID` / `NEXT_PUBLIC_META_EMBEDDED_SIGNUP_CONFIG_ID` on Vercel.
4. **Verify Callback URL & Run Live Send Test:** Because local `backend/.env` did not have a live `WHATSAPP_ACCESS_TOKEN` / `WHATSAPP_APP_SECRET`, Meta verification and an external delivery to your personal phone have **not** been executed against live Meta servers yet — click **Verify and Save** in Meta Developer Console after Render deploys, then send `hello_world` from `/whatsapp` -> **Send Test WhatsApp Message**.
