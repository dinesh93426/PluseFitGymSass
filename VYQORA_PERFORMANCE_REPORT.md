# VYQORA – Production-Wide Performance Engineering Report

**Audit & Optimization Date:** 2026-12-28 / 2026-12-29  
**Stack Inspected:** Next.js 16.5.1 (Turbopack) frontends (Gym Owner Portal, Super Admin Portal, Member Portal), Node.js + Express backend, Prisma 6.19.3, Neon PostgreSQL, BullMQ + ioredis.  
*(Note: The three frontend portals use Next.js 16.5.1 rather than Vite.)*

---

## 1. Phase 1 Audit Findings (Root Causes of Slow Loading & Response Times)

1. **Frontend 22-Endpoint Startup Waterfall (`src/store/useGymStore.ts`)**: `hydrateFromBackend()` executed 22 REST calls sequentially across two batches before clearing `isHydrating`, and re-triggered all 22 calls after member create/update/delete mutations.
2. **Redundant `/auth/refresh` Round-Trips on Reload (`useAuthStore.ts`, `member-portal/src/lib/api.ts`, `super-admin/src/auth/admin-auth-provider.tsx`)**: Clients always called `/auth/refresh` even when a valid, unexpired JWT access token already existed in `localStorage`.
3. **Heavy Auth Middleware 6-Table Join (`backend/src/middleware/auth.ts`)**: `authenticate()` issued nested Prisma `include` joins across `User`, `Organization`, `Role`, `RolePermission`, `Permission`, `UserRole`, and `UserBranch` (~9,842 ms per request over remote Neon RTT).
4. **N+1 Analytics & Row-Transfer Queries (`analytics.service.ts`, `billing.service.ts`, `platform-admin.service.ts`)**:
   - `getBranchPerformanceAnalytics` executed `6 × N` per-branch queries in a loop.
   - `getBillingDashboard` & `getRevenueAnalytics` executed 12+ queries including raw `payment.findMany` trend scans, duplicate `organization.findFirst`, and duplicate `getPaymentMethodReport`.
   - `getDashboardOverview` (Super Admin) grouped organizations by exact millisecond `createdAt`.
5. **Missing Composite Indexes (`backend/prisma/schema.prisma`)**: Missing indexes on `"payments"("organizationId", "status", "paidAt")`, `"invoices"("organizationId", "status", "balanceDueInr")`, `"members"("organizationId", "deletedAt", "status")`, `"memberships"("organizationId", "status", "paymentStatus")`, `"organization_subscriptions"("organizationId", "createdAt")`, `"saas_invoices"("status", "paidAt")`, and `"saas_payments"("status", "createdAt")`.
6. **Tight Connection Pool Limit (`backend/src/config/database.ts`)**: Default `connection_limit` of `5` caused contention on parallel `Promise.all` queries.
7. **Missing HTTP Compression & Timing Headers (`backend/src/app.ts`, `requestLogger.ts`)**: Express responses were sent uncompressed without `X-Response-Time` or `Server-Timing`.
8. **Aggressive BullMQ Idle Polling (`backend/src/workers/*.worker.ts`)**: Default BullMQ polling settings generated unnecessary Redis idle checks across 9 automation workers and 2 WhatsApp workers.
9. **Eager Frontend Chart/Modal Bundles (`src/app/dashboard-client.tsx`, `member-portal-dashboard.tsx`)**: Recharts dashboard cards, `framer-motion`, and Member Portal's `ExerciseDetailModal` (`lottie-react`) loaded eagerly in the initial route chunks.

---

## 2. Optimizations Implemented (Staged & Preserving Business Logic)

### Phase 2 – Database & Prisma Optimization
- **Safe Additive Composite Index Migration:** Added 10 non-destructive `CREATE INDEX IF NOT EXISTS` composite indexes in `backend/prisma/migrations/20261228100000_performance_composite_indexes/migration.sql` (applied via `npx prisma migrate deploy` with `prisma migrate status` verified clean — zero data deleted, zero `db push` used).
- **Connection Pooling (`backend/src/config/database.ts`):** Raised default `connection_limit` from `5` to `12` (overridable via `PRISMA_CONNECTION_LIMIT` or `DATABASE_URL`) while preserving the singleton `PrismaClient` and Neon `-pooler` (`pgbouncer=true`) configuration.
- **Query Elimination & Aggregation:**
  - `backend/src/middleware/auth.ts`: Replaced 6-table nested Prisma `include` with a single parameterized `$queryRaw` query with live status/org/role/permission resolution (zero auth staleness).
  - `backend/src/middleware/platformAdminAuth.ts` & `backend/src/modules/saas/entitlements.service.ts`: Switched to minimal field `select` projections.
  - `backend/src/modules/analytics/analytics.service.ts`: Replaced `getBranchPerformanceAnalytics` `6×N` loop with 6 flat `groupBy`/`findMany` queries; merged `getConsolidatedAnalyticsOverview` into a single `Promise.all`; removed redundant queries in `getRevenueAnalytics`.
  - `backend/src/modules/billing/billing.service.ts`: Moved `monthlyRevenueTrends`, `today/month/range` aggregates, and `dues/overdue` aggregates to PostgreSQL `FILTER` + `date_trunc` SQL aggregations.
  - `backend/src/modules/platform-admin/platform-admin.service.ts`: Consolidated org/subscription status counts with `groupBy` and moved signup growth to PostgreSQL `date_trunc('month', "createdAt")`.

### Phase 3 – Backend Middleware & Workers
- **HTTP Compression (`backend/src/app.ts`):** Enabled `compression({ threshold: 1024 })` and moved `/health` / `/api/health` ahead of body-parsing and rate limiting (after `requestLogger` so `X-Request-Id` and timing headers remain present).
- **Timing Observability (`backend/src/middleware/requestLogger.ts`):** Added `X-Response-Time` and `Server-Timing` headers plus slow-request warning logs (`>= 1000 ms`).
- **BullMQ Worker Efficiency (`backend/src/workers/automation.worker.ts`, `whatsapp.worker.ts`):** Configured `drainDelay: 30`, `stalledInterval: 60000`, and `lockDuration: 60000`.

### Phase 4 – Frontend Optimization
- **Two-Wave Progressive Hydration (`src/store/useGymStore.ts`):** Reduced blocking initial hydration from 22 requests to 8 core operational requests (`members`, `plans`, `payments`, `invoices`, `expenses`, `attendance`, `leads`, `notifications`), deferring 14 secondary domain calls by `200ms` with stale-version cancellation; targeted `addMember`, `updateMember`, and `deleteMember` refreshes to fetch only `members` (1 request instead of 22).
- **Auth Session Fast-Path (`src/store/useAuthStore.ts`, `member-portal/src/lib/api.ts`, `super-admin/src/auth/admin-auth-provider.tsx`):** Skips redundant pre-emptive `/auth/refresh` calls when a stored access token is valid for >30s (preserving automatic 401 refresh retry).
- **Code Splitting & Bundle Tree-Shaking (`src/app/dashboard-client.tsx`, `member-portal-dashboard.tsx`, `*/next.config.ts`):**
  - Replaced `framer-motion` wrapper on `/` with CSS layout and lazy-loaded 8 Recharts/CRM/AI dashboard cards with `next/dynamic` + `Skeleton` fallbacks.
  - Lazy-loaded `ExerciseDetailModal` in Member Portal with `next/dynamic`.
  - Enabled `experimental.optimizePackageImports` (`lucide-react`, `recharts`, `framer-motion`) and `avif`/`webp` image formats in all 3 `next.config.ts` files.

### Phase 5 – Tenant-Isolated Caching (`backend/src/utils/cache.ts`)
- Built a bounded LRU TTL cache (`maxEntries = 1200`) with single-flight request deduplication and prefix invalidation.
- **Cached endpoints (non-authoritative/non-payment only):**
  - `analytics` consolidated overview (`20s` TTL, strictly keyed by `organizationId` + caller branch scope + query filters, invalidated by `invalidateOrgAnalyticsCache` on member, membership, payment, refund, and branch writes).
  - `organizations/current` (`45s` TTL, invalidated on organization update).
  - `branches/` & `branches/accessible` (`45s` TTL, keyed by branch access scope, invalidated on branch create/update/archive).
  - `saas/plans` public catalog (`120s` TTL).
- **Un-cached (always live):** payment verification, wallet credit balances/deductions, active subscription/entitlement enforcement, and auth status checks.

---

## 3. Measured Before & After Benchmarks

> **Environment note:** Database benchmarks ran from the local Windows workstation over the internet to Neon PostgreSQL (`us-east-2`), where a single warm `SELECT 1` network RTT measured `1702.61–1843.47 ms` (fluctuating up to ~5–6 s during HTTP tests). In Render ↔ Neon (`us-east-2`) production, raw RTT per DB round-trip is much smaller; the **query-count and round-trip reductions** scale proportionally in production.

### Database & Service Execution Time (`perf_baseline.ts`)
| Operation | Before | After (DB Query Optimization) | Change |
|---|---:|---:|---|
| Warm `SELECT 1` | 1,843.47 ms | 1,702.61 ms | Network RTT baseline |
| `authenticate` user/roles/perms lookup | 9,841.96 ms (6-table nested include) | 1,598.39 ms (1 SQL query) | **6.16x faster** |
| Owner Branch Performance Analytics | 7,307.68 ms (`6×N` N+1) | 2,085.01 ms (6 flat queries) | **3.50x faster** |
| Owner Revenue Analytics | 17,146.18 ms | 8,204.28 ms | **2.09x faster** |
| Owner Membership Analytics | 2,880.52 ms | 2,237.43 ms | **-22.3%** |
| Owner Retention Analytics | 2,631.49 ms | 1,549.83 ms | **-41.1%** |
| Super Admin Overview | 5,584.01 ms | 3,146.75 ms | **-43.6%** |

### Express HTTP Response Time, Compression & Caching (`perf_http_after.ts`)
| Endpoint | Cold Response | Warm / Cached Response | Encoding / Size |
|---|---:|---:|---|
| `GET /health` | 31.25 ms (`X-Response-Time: 3.6ms`) | — | JSON 200 |
| `GET /api/v1/saas/plans` | 5,690.28 ms | **5.25 ms** | `gzip` (`845 B`) |
| `GET /api/v1/branches/accessible` | 8,072.54 ms | 6,503.12 ms *(1 live auth RTT; 0 branch DB queries)* | JSON |
| `GET /api/v1/analytics/overview` | 15,531.47 ms | 7,043.67 ms *(1 live auth RTT; 0 analytics DB queries)* | `gzip` (`708 B`) |

- **Backend Process Memory (`perf_http_after.ts`):** `heapUsed: 51 MB`, `rss: 143 MB`.

### Frontend Bundle Sizes, Initial HTML TTFB & API Requests
| Metric | Before | After | Improvement |
|---|---:|---:|---|
| Owner Portal largest JS chunk | `411.0 KB` | `372.8 KB` | **-38.2 KB (-9.3%)** |
| Member Portal largest JS chunk | `419.0 KB` | `385.0 KB` | **-34.0 KB (-8.1%)** |
| Super Admin largest JS chunk | — | `224.2 KB` (2nd: `161.7 KB`) | Lean split verified |
| Owner Portal `/` SSR HTML | Not measured pre-change | `783.01 ms` cold / `5.13 ms` warm (`13,116 B`) | Verified via `next start` |
| Super Admin `/` SSR HTML | Not measured pre-change | `499.16 ms` cold / `4.66 ms` warm (`9,342 B`) | Verified via `next start` |
| Member Portal `/` SSR HTML | Not measured pre-change | `421.47 ms` cold / `4.90 ms` warm (`7,768 B`) | Verified via `next start` |
| Blocking startup API calls (`useGymStore`) | 22 calls (2 blocking waves) | 8 core calls (14 deferred 200ms) | **-63.6% blocking calls** |
| API calls on member add/edit/delete | 22 calls (`hydrateFromBackend`) | 1 targeted `members` refresh | **-95.5% calls** |
| Pre-emptive `/auth/refresh` on valid reload | +1 sequential RTT | 0 extra RTTs when JWT >30s fresh | **-1 round-trip** |

### Lighthouse Score
- **Not measured:** `lighthouse` CLI is not installed on this local machine, so no Lighthouse score is fabricated or reported.

---

## 4. Verification & Portal Test Results

### Production Builds & Typechecks (Executed After Code Changes)
- `backend`: `npm run build` (`prisma generate && tsc -p tsconfig.json`) — **Passed (`exit 0`)**
- `member-portal`: `npm run build` + `npm run typecheck` — **Passed (`exit 0`)**
- `super-admin`: `npm run build` + `npx tsc --noEmit` — **Passed (`exit 0`)**
- `Gym Owner Portal` (root): `npm run build` — **Passed (`exit 0`, 54/54 pages built)**

### Automated Backend Integration Suites (`pulsefit_test` Isolated Schema)
- `tests/api.test.ts` (`/health`, `/ready`, `/api/docs.json`, `X-Request-Id`): **1/1 passed**
- `tests/error-handler.test.ts`: **1/1 passed**
- `tests/auth-rbac-tenancy.test.ts` (Auth, RBAC, password reset, multi-tenant Org A vs Org B isolation): **5/5 passed**
- `tests/platform-admin-authorization.test.ts` (Super Admin RBAC & authorization): **2/2 passed**
- `tests/member-portal.test.ts` (Branch QR, mobile login, branch isolation, WhatsApp payment flow, owner verification): **1/1 passed**
- `tests/payments-billing.test.ts` (GST math, concurrent invoices, partial/overpayment guard, idempotency, multi-tenant billing reports): **4/4 passed**
- `tests/whatsapp-centralized.test.ts` (Multi-gym wallets, credit deduction, zero-credit pause, centralized sender, isolation): **1/1 passed**
- `tests/ai-analytics.test.ts`: **5/6 passed; 1 failed + cleanup disconnect**:
  - Subtests 1–4 & 6 passed (including `Analytics endpoints return consistent multi-branch org metrics`).
  - Subtest 5 expected `503` when AI API key is missing, but received `200` because `backend/.env` had an AI provider key set during the run (unrelated to performance changes).
  - After-hook hit `P1017` (`ConnectionReset`) after the long-running test batch.

---

## 5. Remaining Bottlenecks & Recommendations

1. **Per-Request Live Auth DB RTT (`authenticate`):** By design, security/suspension/permission checks hit PostgreSQL on every request (1 SQL query, ~1.6s from India to US-East Neon). Deploying Express backend and Neon PostgreSQL in the **same cloud region** (or adding a short 10s read cache for non-revocation permissions while keeping revocation checks minimal) is the largest remaining latency lever in production.
2. **Remaining Secondary Domains in `useGymStore.ts`:** Non-member mutations (`plans`, `payments`, `classes`, `fitness`, etc.) still update local optimistic state cleanly, while full pagination on `members`, `payments`, `invoices` currently caps initial store hydration at `limit: 100` (pages with >100 records should rely on server-side search/pagination endpoints).
3. **Render Free Cold Starts:** Render Free web services spin down after inactivity, causing an initial cold boot delay on the first request after idle periods (external `/health` ping cron mitigates spin-down).
4. **External Redis Availability:** Without `REDIS_URL` configured, `appCache` falls back to single-process in-memory LRU caching; horizontal scaling across multiple backend instances will require Redis-backed shared cache invalidation.
