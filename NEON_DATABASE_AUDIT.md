# VYQORA — Neon PostgreSQL Database Reliability Audit

**Audit Date:** 2026-12-21  
**Database:** Neon PostgreSQL (`neondb`, PostgreSQL 18.7)  
**Backend:** Node.js + Express + Prisma (`v6.19.3`)  
**Hosting:** Render Free  
**Audit Mode:** Read-only inspection and verification. Zero tables were deleted, zero data was overwritten, `prisma db push` was not used, and no credentials are exposed below.

---

## 1. Connection Status

Verified against `backend/.env` and `backend/src/config/database.ts`:

| Check | Result | Notes |
|---|---|---|
| `DATABASE_URL` configured | **PASS** | Uses Neon `-pooler` hostname (`databaseUsesPooler: true`) |
| `DATABASE_URL` SSL mode | **PASS** | `sslmode=require` |
| `DIRECT_URL` configured | **PASS** | Uses non-pooled Neon endpoint (`directIsNonPooled: true`) for `prisma migrate` |
| `DIRECT_URL` SSL mode | **PASS** | `sslmode=require` |
| Live DB Ping (`SELECT 1`) | **PASS** | Connected to `neondb` (`PostgreSQL 18.7`) |
| Active Connections (`pg_stat_activity`) | **HEALTHY** | `active_conns: 1` during audit |

Runtime URL normalization in [database.ts](file:///d:/GYM%20SAS/backend/src/config/database.ts):
- Appends `pgbouncer=true` automatically when `-pooler` is detected in hostname.
- Removes `channel_binding=require` if present for Prisma compatibility.
- Sets `connect_timeout=30`, `pool_timeout=30`, and `connection_limit=5`.

---

## 2. Schema Status

- `npx prisma validate` on [schema.prisma](file:///d:/GYM%20SAS/backend/prisma/schema.prisma): **PASS** (`The schema at prisma\schema.prisma is valid`).
- `npx tsc --noEmit` in `backend/`: **PASS** (exit `0`).
- **Schema vs Live DB Drift:** Live `neondb` is 1 migration behind `schema.prisma` (see Sections 3 & 4).

---

## 3. Migration Status

Checked via `npx prisma migrate status` and direct read-only query against `_prisma_migrations`:

- **Total local migration folders:** `26`
- **Applied in live `neondb`:** `25` (latest applied: `0024_branch_qr_encrypted_token` at `2026-12-20T04:08:54.680Z`)
- **Unapplied / Pending migration:**
  - `20261221100000_email_delivery_log_member_dedupe`

### Migration SQL Inspection (`20261221100000_email_delivery_log_member_dedupe`)
- Uses idempotent DDL (`ADD COLUMN IF NOT EXISTS`, `CREATE UNIQUE INDEX IF NOT EXISTS`, `CREATE INDEX IF NOT EXISTS`).
- Does **not** drop tables, alter existing rows, or lock destructive rewrites.

---

## 4. Missing Columns in Live `neondb`

Inspected `information_schema.columns` for `public.email_delivery_logs`:
- **Live columns present:** `id`, `organizationId`, `toEmail`, `kind`, `subject`, `status`, `providerMessageId`, `errorMessage`, `sentAt`, `createdAt`
- **Missing columns (causing `EmailDeliveryLog` upsert/create errors in Render logs):**
  1. `memberId` (`UUID`, nullable)
  2. `membershipId` (`UUID`, nullable)
  3. `dedupeKey` (`TEXT`, unique nullable)

---

## 5. Database Integrity & Multi-Tenant Isolation

- **Organization / Tenant Isolation:** All tenant models (`Branch`, `Member`, `Membership`, `Payment`, `Attendance`, `OrganizationSubscription`, `EmailDeliveryLog`) are scoped by `organizationId` with `onDelete: Cascade` (or `onDelete: SetNull` on nullable references), plus PostgreSQL RLS helper `withTenantScope()` in [database.ts](file:///d:/GYM%20SAS/backend/src/config/database.ts).
- **Duplicate Migration Prefix Note:** `0019_whatsapp_multitenant_integration` and `0019_whatsapp_tenant_campaigns` share the `0019_` prefix; both are already applied in `_prisma_migrations` without conflict. All new migrations should continue using timestamp prefixes (`YYYYMMDDHHMMSS_...`).

---

## 6. Connection Optimization (Render Free)

Already implemented in [database.ts](file:///d:/GYM%20SAS/backend/src/config/database.ts) and [server.ts](file:///d:/GYM%20SAS/backend/src/server.ts):
1. **Bounded Pool Size:** `connection_limit=5` prevents exhausting Neon connections from Render Free's 512 MB Node process during bursts or cold-start retries.
2. **Singleton Reuse:** `globalForPrisma.prisma = prisma` prevents duplicate `PrismaClient` instances.
3. **Graceful Shutdown:** `SIGINT`/`SIGTERM` handlers in `server.ts` close HTTP server, queues, Redis, and run `await prisma.$disconnect()`.
4. **Startup Script Fix:** `backend/package.json` `start` updated to `npx prisma migrate deploy && node dist/src/server.js`.

---

## 7. Backup & Recovery Configuration (Neon Free Plan)

- **Included on Neon Free:**
  - Instant **Copy-on-Write Branches** and short-window **Point-in-Time Restore (PITR)** within Neon Free's retention window (typically up to 24 hours / branch history depending on current Neon Free quota).
  - **Not guaranteed on Free:** Long-term automated external snapshots (30+ days) require a paid Neon plan or external `pg_dump`.
- **Recommended Manual Backup Before Migration:**
  1. In **Neon Console → Branches**, create a backup branch (e.g., `pre-migration-20261221`) — instant, ₹0.
  2. Optionally export a logical dump via `DIRECT_URL` using `pg_dump --format=custom --no-owner` to secure local/offline storage.
- **Recovery Procedure:**
  - **Instant rollback:** Restore/promote the pre-migration Neon branch or point-in-time timestamp in Neon Console.
  - **Logical restore:** `pg_restore --clean --if-exists --no-owner --dbname="$DIRECT_URL" backup.dump`.

---

## 8. Tests Executed

| Check | Result |
|---|---|
| `npx prisma validate` | **PASS** |
| `npx prisma migrate status` | **1 pending** (`20261221100000_email_delivery_log_member_dedupe`) |
| `npx tsc --noEmit` (`backend/`) | **PASS** (exit `0`) |
| Live Neon `SELECT 1` & `pg_stat_activity` | **PASS** (`PostgreSQL 18.7`, `active_conns: 1`) |
| Live `information_schema.columns` (`email_delivery_logs`) | **CONFIRMED MISSING:** `memberId`, `membershipId`, `dedupeKey` |

---

## 9. Remaining Issues & Next Step

1. **Apply Pending Migration (Requires Your Confirmation):**
   - After creating a quick Neon backup branch, run `npx prisma migrate deploy` against `neondb` (or deploy the updated `backend/package.json` `start` command) so `memberId`, `membershipId`, and `dedupeKey` exist in `email_delivery_logs`.
2. **Deploy Updated Render Config:**
   - Ensure Render's **Start Command** is `npm run start` (`npx prisma migrate deploy && node dist/src/server.js`) and `NODE_ENV=production` is set in Render Dashboard.
