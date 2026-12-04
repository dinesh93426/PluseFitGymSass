# FitLedger Architecture

## 1. System Overview
FitLedger is a multi-tenant Gym Management SaaS engineered for India (UPI, GST, WhatsApp-first) and the GCC (VAT, Arabic RTL, multi-currency). Every operational workflow is designed around strict tenant isolation, immutable financial ledgers, branch-timezone correctness, and offline-tolerant reception/check-in flows.

## 2. Monorepo Topology
- **`apps/api`**: NestJS REST API (`/v1`), OpenAPI/Swagger documentation, BullMQ workers, pino structured logging, OpenTelemetry/Sentry hooks.
- **`apps/web`**: Next.js App Router console for gym owners, branch managers, receptionists, trainers, and accountants.
- **`apps/member-web`**: Lightweight Next.js member portal (plan status, online payments, invoices, bookings, workouts).
- **`apps/mobile`**: React Native + Expo unified mobile app with Staff/Owner mode and Member mode, plus offline check-in sync queue.
- **`apps/admin`**: Platform super-admin control plane (tenants, SaaS billing, entitlements, feature flags, DPDP workflows, DLQ replay).
- **`apps/marketing`**: Static SSG Next.js public marketing site, pricing calculator, blog, and demo booking.
- **`packages/db`**: Prisma schema, PostgreSQL 16 migrations, RLS helper SQL, and multi-gym seed scripts.
- **`packages/shared`**: Shared Zod schemas, TypeScript types, permission matrix, currency minor-unit helpers, and i18n locale bundles (`en`, `hi`, `ml`, `ta`, `ar`).
- **`packages/ui`**: Design tokens (CSS variables + RN/TS tokens) for light/dark themes and RTL support.
- **`packages/sdk`**: Generated typed API client from the OpenAPI spec.
- **`packages/device-bridge`**: On-premises bridge agent + adapter interfaces for biometric/face/RFID devices (ZKTeco, eSSL, Hikvision, Suprema).

## 3. Non-Negotiable Architectural Guarantees
1. **Defense-in-Depth Multi-Tenancy**:
   - Application layer: Prisma Client Extension injects `accountId` on every query/mutation for tenant-scoped models using request `AsyncLocalStorage` context.
   - Database layer: PostgreSQL Row Level Security (RLS) policies read `app.current_account_id` set on transaction connection via `SET LOCAL`.
   - Branch scoping: Non-owner staff are restricted to assigned `UserBranch` records enforced in API guards.
2. **Immutable Financial Ledger & Minor-Unit Money**:
   - All monetary columns store integers in minor units (`paise`, `fils`, `halalas`, `baisa`).
   - Invoices, payments, refunds, credit notes, discounts, and write-offs append `LedgerEntry` rows; member balances are derived, never overwritten in place.
   - Invoice numbers are sequential and gap-free per `(branch_id, financial_year, prefix)` via `InvoiceSequence` row locking.
3. **Timezones**:
   - Database persists UTC `TIMESTAMPTZ`. All date-boundary logic ("expires today", overdue aging, birthdays, daily cash register, attendance streaks) converts using the Branch's IANA timezone (`Asia/Kolkata`, `Asia/Dubai`, `Asia/Riyadh`, etc.).
4. **Idempotency**:
   - Money endpoints, payment/WhatsApp webhooks, and BullMQ jobs enforce idempotency keys (`IdempotencyRecord` + unique constraints on `(account_id, idempotency_key)`).
5. **Privacy & DPDP / GCC Compliance**:
   - Explicit `MemberConsent` records with timestamps and versions, encrypted PII fields (`idProofEncrypted`, `medicalNotesEnc`) using AES-256-GCM envelope keys, soft-deletion for members/plans, and zero hard-deletion of financial records.

