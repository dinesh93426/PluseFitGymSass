# Build Progress

## Milestone Status

- **Done**:
  - **M0**: Monorepo (`pnpm` + Turborepo), TypeScript strict config, ESLint, Prettier, Tailwind/design tokens (`@fitledger/ui`), shared permissions/currencies/i18n (`@fitledger/shared`), complete 124-model / 34-enum Prisma schema (`@fitledger/db`), NestJS API shell (`apps/api`), 4 Next.js app shells (`web`, `member-web`, `admin`, `marketing`), Expo mobile shell (`apps/mobile`), `@fitledger/sdk`, `@fitledger/device-bridge`, Docker Compose (Postgres 16, Redis 7, MinIO, Mailpit), GitHub Actions CI, and core documentation (`/docs`).
  - **M1**: Phone OTP + password auth, JWT access + rotating refresh tokens with reuse detection, session management, self-serve 15-day trial signup, accounts, branches + branch-level access scoping, customizable per-account RBAC roles & staff assignments, defense-in-depth multi-tenancy (Prisma extension + PostgreSQL RLS + `fitledger_app` non-superuser role), immutable audit log (`audit_logs` DB trigger + viewer), namespaced settings, Next.js auth & settings UI, Expo mobile OTP login shell, 3-gym seed, and CI Postgres tenant-isolation integration tests.
- **In Progress**:
  - **M2**: Members, plans, memberships (all actions), consent, search/filters, Excel import.
- **Next**:
  - **M3**: Billing, GST/VAT invoices, PDFs, cash register, expenses, refunds, ledger, exports (followed by **CHECKPOINT 2**).
- **Known Issues**:
  - Docker CLI is not installed on the local host; local Postgres 16 integration tests were verified against an ephemeral local `postgres:16.14` cluster on port `55432` and wired into GitHub Actions CI (`services: postgres:16-alpine`).
