# Architecture & Product Decisions Log

## ADR-001: Product Name & Domain Placeholder Resolution
- **Date**: 2026-12-04
- **Decision**: Selected **FitLedger** (`fitledger.io`) as the default product name and domain, centralized in `packages/shared/src/constants/brand.ts` and `.env` (`APP_NAME`, `APP_DOMAIN`).
- **Context & Tradeoff**: The initial prompt retained `[PRODUCT NAME]` and `[DOMAIN]` placeholders while instructing autonomous progress without blocking on questions. Centralizing brand strings ensures a single-point rename at Checkpoint 1 if desired.

## ADR-002: Money Stored as 32-bit Signed Integers (`Int`) in Minor Units
- **Date**: 2026-12-04
- **Decision**: Store all monetary amounts as `Int` in minor units (paise/fils/halalas/baisa) with currency-specific `minorUnitFactor` (`100` for INR/AED/SAR/QAR, `1000` for KWD/BHD/OMR).
- **Context & Tradeoff**: Avoids floating-point rounding drift and JavaScript `BigInt` JSON serialization overhead. Supports single amounts up to ~2.14B minor units (~₹2.14 Cr), sufficient for gym transactions; multi-year aggregate reports will cast to `BIGINT` in SQL queries.

## ADR-003: CUID Primary Keys & Explicit `snake_case` Column Mapping
- **Date**: 2026-12-04
- **Decision**: Use Prisma `cuid()` IDs mapped cleanly with explicit `@map("snake_case")` column names and `@@map("snake_case_table")` names across all models.
- **Context & Tradeoff**: CUIDs are URL-safe, collision-resistant, and require no PostgreSQL extension setup across environments, while snake_case SQL identifiers keep PostgreSQL RLS policies, raw reporting queries, and DBAs productive.

## ADR-004: Unified Prisma Extension + PostgreSQL RLS for Multi-Tenancy
- **Date**: 2026-12-04
- **Decision**: Enforce tenant isolation via both a NestJS-managed Prisma Client Extension (`AsyncLocalStorage` context) and PostgreSQL RLS (`app.current_account_id`).
- **Context & Tradeoff**: Prevents accidental developer omission of `where: { accountId }` in application code while providing database-level protection even if a raw query is executed. Slight transaction overhead (`SET LOCAL`) is negligible compared to the isolation guarantee.

## ADR-005: Node Built-in Test Runner (`node --test`) + Playwright + k6
- **Date**: 2026-12-04
- **Decision**: Use Node 22's native `node:test` runner for fast unit/integration TypeScript tests alongside Playwright (E2E web) and k6 (load tests).
- **Context & Tradeoff**: Eliminates Jest/Babel ESM transform friction in a pnpm monorepo and runs sub-second unit suites in CI; NestJS DI integration tests can instantiate testing modules directly against the test Postgres instance.

