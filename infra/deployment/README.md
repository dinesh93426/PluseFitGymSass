# FitBoat / PulseFit OS Backend — Cloud Deployment Guide

This guide covers deploying the multi-tenant backend (`backend/`) to **Render** (or any Node.js container host) with **Neon Cloud PostgreSQL** and **Managed Redis** (Upstash / Redis Cloud).

## 1. Service Topology (Separate API & Workers)

Deploy three separate services from `render.yaml`:
1. **API Web Service (`fitboat-pulsefit-api`)**
   - Build: `npm ci && npx prisma generate && npm run build`
   - Controlled Migration (`preDeployCommand`): `npm run prisma:deploy && npx prisma migrate status`
   - Start: `npm run start` (`node dist/src/server.js`)
   - Health Check: `GET /ready` (verifies Cloud PostgreSQL + Redis connectivity)
2. **Automation & AI Worker (`fitboat-pulsefit-automation-worker`)**
   - Start: `node dist/src/workers/automation.worker.js`
   - Processes 7 BullMQ queues including recurring membership expiry, payment due, birthday, lead follow-up, and AI insight jobs.
3. **WhatsApp Delivery Worker (`fitboat-pulsefit-whatsapp-worker`)**
   - Start: `node dist/src/workers/whatsapp.worker.js`
   - Processes Meta WhatsApp Cloud API outbound delivery and exponential-backoff retries.

> **Important:** Migrations run **only** in `preDeployCommand` (`npm run prisma:deploy`), then `prisma migrate status` verifies the schema is current before rollout. Never run migrations automatically inside application/worker startup across replicas.

When hosting the API with the Vercel backend service in `vercel.json` instead of Render, its production build runs `npm run prisma:deploy` before generating Prisma Client and building. Configure `DIRECT_URL` in the Vercel production environment as the unpooled migration connection. Preview builds do not run migrations.

---

## 2. Cloud PostgreSQL (Neon / Supabase)

- **`DATABASE_URL`**: Pooled connection string (`-pooler`, `?sslmode=require&pgbouncer=true&connect_timeout=30&pool_timeout=30`) used at runtime by Prisma Client.
- **`DIRECT_URL`**: Direct unpooled connection string (`?sslmode=require&connect_timeout=30`) used exclusively by `npx prisma migrate deploy`.

---

## 3. Required Production Environment Variables

Configure these in Render / your secrets manager (never commit `.env`):

- `NODE_ENV=production`
- `PORT=5000`
- `DATABASE_URL` & `DIRECT_URL`
- `REDIS_URL` (`rediss://...` for TLS-enabled Upstash / Redis Cloud)
- `JWT_ACCESS_SECRET` (32+ random characters)
- `JWT_REFRESH_SECRET` (distinct 32+ random characters)
- `PLATFORM_ADMIN_ACCESS_SECRET` and `PLATFORM_ADMIN_REFRESH_SECRET` (distinct 32+ random characters, each distinct from gym JWT secrets)
- `PLATFORM_ADMIN_PORTAL_ORIGIN` (HTTPS origin for the separate FitBoat admin app, e.g. `https://admin.yourdomain.com`)
- `ENCRYPTION_KEY` (64 hex chars / 32+ chars for AES-256-GCM WhatsApp token encryption)
- `CORS_ORIGIN` & `FRONTEND_URL` (e.g., `https://app.yourdomain.com`)
- `BACKEND_URL` (e.g., `https://api.yourdomain.com`)
- `COOKIE_SECURE=true`, `COOKIE_SAME_SITE=none` (for cross-subdomain frontend/backend cookies)
- `AI_API_KEY` (or `AI_PROVIDER_API_KEY`), `AI_MODEL`, `AI_BASE_URL`
- `META_APP_SECRET` (or `WHATSAPP_APP_SECRET`), `META_WEBHOOK_VERIFY_TOKEN` (or `WHATSAPP_VERIFY_TOKEN`)
- `RESEND_API_KEY`, `EMAIL_FROM` (use a sender address on a verified Resend domain)

---

## 4. Meta WhatsApp Webhook URL

Set your Meta Developer App callback URL to:
`https://<BACKEND_URL>/api/v1/webhooks/whatsapp`

Verify token must match `META_WEBHOOK_VERIFY_TOKEN`.

---

## 5. Post-Deploy Verification

1. `GET https://<BACKEND_URL>/health` -> `200 OK`
2. `GET https://<BACKEND_URL>/ready` -> `200 OK` (`database: "connected"`, `redis: "connected"`)
3. `GET https://<BACKEND_URL>/api/docs` -> OpenAPI 3.0 Swagger UI

---

## 6. Production Launch & Cost Checklist (Modules 1 & 9)

- **Frontend Hosting**: Vercel (`vercel.json`) with custom domain (`app.yourdomain.com`) + automatic HTTPS. Set `NEXT_PUBLIC_API_BASE_URL=https://api.yourdomain.com/api/v1`.
- **Platform Admin Hosting**: Deploy `super-admin/` as a separate Next.js application/site on `admin.yourdomain.com`; set its `NEXT_PUBLIC_API_BASE_URL` to the same API. The API must allow this exact origin and `PLATFORM_ADMIN_PORTAL_ORIGIN` must point to it for password-reset links. Provision the first platform admin only with `npm run admin:bootstrap` and explicit one-time credentials; never use gym-owner registration.
- **Backend & Workers Hosting**: Render (`render.yaml`) — 1 API web service + 2 separate background worker services (`automation.worker.js`, `whatsapp.worker.js`).
- **Database & Backups**: Neon Cloud PostgreSQL with `-pooler` (`DATABASE_URL` + `pgbouncer=true`) and unpooled `DIRECT_URL` for `prisma migrate deploy`. Enable Neon Point-In-Time Recovery (PITR) and automated daily snapshots in the Neon console.
- **Redis & Queues**: Upstash / Managed Redis (`rediss://...` with TLS). Configure eviction policy `noeviction` for BullMQ reliability.
- **Cost & Rate Guardrails**: `AI_DAILY_TOKEN_LIMIT_PER_ORG=100000`, `RATE_LIMIT_MAX=200` per 15m window, `AUTH_RATE_LIMIT_MAX=25` per 15m window, `WORKER_CONCURRENCY=5`. Configure Render/Vercel/Neon/Upstash billing alerts before onboarding pilot gyms.

## 7. PWA Deployment

- Keep the gym owner app and platform admin app on separate HTTPS origins (for example, `app.yourdomain.com` and `admin.yourdomain.com`). Each service worker has `/` scope on its own origin.
- Both apps serve an independent manifest, icon set, install experience, and static offline page. The workers cache only the offline page, manifest, icons, and same-origin versioned Next.js static assets; `/api/` requests and writes are never cached or queued.
- The service worker response is configured with `no-cache` headers so browsers can discover deployments and activate updates. Validate install and update behavior after each production deployment.
- Push display handlers are present in each service worker, but this backend does not yet expose Web Push subscription or delivery endpoints. Real push notifications require VAPID keys, authenticated subscription storage, user consent/preferences, and a backend sender before enabling subscription prompts.
