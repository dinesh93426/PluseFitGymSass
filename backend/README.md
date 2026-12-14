# PulseFit OS — Multi-Tenant Backend Foundation

Modular monolith backend for the **PulseFit OS** Gym Management SaaS, built with **Node.js, Express.js, TypeScript, Prisma ORM, and Cloud PostgreSQL** (Neon recommended; compatible with Supabase and any managed PostgreSQL provider).

---

## 1. Tech Stack

- **Runtime & Framework**: Node.js 22+, Express.js 4, TypeScript 5
- **ORM & Database**: Prisma ORM v6 + Managed Cloud PostgreSQL (SSL + connection pooling)
- **Validation**: Zod
- **Security**: Helmet, CORS, `express-rate-limit`, body size limits, safe error masking
- **Docs**: Swagger UI (`/api/docs`) & OpenAPI 3.0 JSON (`/api/docs.json`)
- **Future Phases (Installed/Prepared)**: `jsonwebtoken` + `bcrypt` (Auth phase), Redis + BullMQ (Async WhatsApp/Reminders phase)

---

## 2. Cloud Database Setup (No Local PostgreSQL Required)

### Option A: Neon PostgreSQL (Recommended)

1. Sign in at [console.neon.tech](https://console.neon.tech) and create a new project (e.g., `pulsefit-os`, region **AWS Asia Pacific — Mumbai (`ap-south-1`)** or closest).
2. In your Neon dashboard, open **Connect** (or **Connection Details**):
   - Toggle **Connection pooling ON** (uses `-pooler` hostname + `pgbouncer=true`) -> copy this string as `DATABASE_URL`.
   - Toggle **Connection pooling OFF** (direct compute host) -> copy this string as `DIRECT_URL`.
3. Ensure `?sslmode=require&connect_timeout=30` is present on both URLs.
   - **Prisma + Neon tip**: If Neon's copied URL includes `&channel_binding=require`, remove `&channel_binding=require` for Prisma CLI (`prisma migrate`) so Prisma 6 does not hit `P1001` during cold starts, and verify `DIRECT_URL` does **not** contain `-pooler`.

### Option B: Supabase PostgreSQL

1. Open your Supabase project -> **Project Settings -> Database -> Connection string**.
2. Copy the **Transaction Pooler (port `6543`, `?pgbouncer=true`)** URI into `DATABASE_URL` (append `&sslmode=require` if omitted).
3. Copy the **Direct Connection (port `5432`)** URI into `DIRECT_URL`.

---

## 3. Environment Configuration

From `backend/`:

```bash
cp .env.example .env
```

Edit `backend/.env` and replace the placeholder values:

- `DATABASE_URL`: Pooled cloud PostgreSQL connection string (`sslmode=require`)
- `DIRECT_URL`: Direct cloud PostgreSQL connection string (`sslmode=require`, used by Prisma Migrate)
- `JWT_ACCESS_SECRET` & `JWT_REFRESH_SECRET`: Two distinct random strings (32+ chars each)
- `JWT_ACCESS_EXPIRES_IN` / `JWT_REFRESH_EXPIRES_IN`: e.g. `"15m"` and `"7d"`
- `COOKIE_SECURE`: `"false"` in local HTTP dev, `"true"` in production HTTPS
- `CORS_ORIGIN`: Your frontend origin (default `http://localhost:3000`)
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM`: Optional SMTP settings for verification/reset emails (uses `EmailService` interface fallback when unset)

> **Security note:** `.env` is ignored by Git in both root `.gitignore` and `backend/.gitignore`. Never commit `.env` or hardcode database passwords or JWT secrets.

---

## 4. Install, Migrate & Seed Against Cloud PostgreSQL

```bash
cd backend
npm install

# 1. Generate Prisma Client
npm run prisma:generate

# 2. Create & apply initial migration to your Cloud PostgreSQL database
npm run prisma:migrate -- --name init

# 3. (Optional / Recommended for prod) Apply PostgreSQL Row-Level Security policies
# Run prisma/rls-policies.sql against your cloud database SQL Editor or via psql

# 4. Seed the platform's subscription plan catalog
npm run prisma:seed

# Optional: remove known fictional demo data (demo organization and default template sample values)
# This does not remove platform admins, real organization records, or the subscription plan catalog.
$env:CONFIRM_DEMO_DATA_CLEANUP="all-nonproduction-seed-data"; npm run prisma:cleanup-demo
```

---

## 5. Local Backend Development & Verification

```bash
# Development server (auto-reloads on edit)
npm run dev

# TypeScript check, ESLint & production build
npm run typecheck
npm run lint
npm run build

# Automated API, Auth, RBAC & Multi-Tenancy integration tests (runs against isolated `pulsefit_test` schema)
npm test
```

Once running:
- **Health Check**: `GET http://localhost:5000/api/v1/health`
- **Swagger UI**: `http://localhost:5000/api/docs`
- **OpenAPI Spec**: `http://localhost:5000/api/docs.json`

### Step 17 Auth, RBAC & Multi-Tenancy Endpoints
- Gym organizations and their initial owner accounts are provisioned only by `SUPER_ADMIN` through `POST /api/v1/admin/organizations`; public organization registration is disabled in production.
- `POST /api/v1/auth/register` — Authenticated staff registration inside caller's organization (`users.create`)
- `POST /api/v1/auth/login`, `/refresh`, `/logout`, `/me`, `/sessions`, `/change-password`, `/forgot-password`, `/reset-password`, `/verify-email`, `/resend-verification`
- `GET/PATCH /api/v1/organizations/current`
- `GET/POST/PATCH/DELETE /api/v1/users` + `/users/roles/catalog` + `/users/roles/:roleId/permissions` + `/users/:id/revoke-sessions`
- `GET /api/v1/branches/accessible` + `POST /api/v1/branches/:branchId/users` + `DELETE /api/v1/branches/:branchId/users/:userId`
- `GET/POST /api/v1/members` (organization & branch-scoped)

### Step 22 WhatsApp Business Cloud API & BullMQ Background Workers

#### Environment & Secrets
- `ENCRYPTION_KEY`: 32+ char key (64 hex chars recommended) used to encrypt Meta access tokens at rest with AES-256-GCM. Required in `NODE_ENV=production`.
- `META_APP_ID`, `META_APP_SECRET`, `META_WEBHOOK_VERIFY_TOKEN`, `META_GRAPH_API_VERSION`: Official Meta WhatsApp Cloud API settings. Webhook signatures are verified against exact raw JSON body bytes via `X-Hub-Signature-256`.
- `REDIS_URL` (or `REDIS_HOST`, `REDIS_PORT`, `REDIS_PASSWORD`, `REDIS_TLS`): Redis connection for BullMQ queues. **Required in `NODE_ENV=production`** (server and workers fail fast on startup if missing).

#### Running Standalone Background Workers
```bash
# Local development (requires running Redis)
npm run worker:whatsapp
npm run worker:automation

# Production cloud deployment (after npm run build)
node dist/src/workers/whatsapp.worker.js
node dist/src/workers/automation.worker.js
```

Deploy `worker:whatsapp` and `worker:automation` as separate long-lived worker processes (e.g., Render Background Workers, Railway Worker Services, ECS tasks, or Kubernetes Deployments) alongside your Express API web service, sharing the same Cloud PostgreSQL and managed Redis (`rediss://` TLS recommended in cloud).

---

## 6. Further Documentation

- [Database Architecture & Relationships](./docs/DATABASE_ARCHITECTURE.md)
- [API Architecture & Frontend Contracts](./docs/API_ARCHITECTURE.md)
