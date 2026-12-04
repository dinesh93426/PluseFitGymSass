# Build Progress

## Milestone Status

- **Done**:
  - **M0**: Monorepo (`pnpm` + Turborepo), TypeScript strict config, ESLint, Prettier, Tailwind/design tokens (`@fitledger/ui`), shared permissions/currencies/i18n (`@fitledger/shared`), complete 124-model / 34-enum Prisma schema (`@fitledger/db`), NestJS API shell (`apps/api`), 4 Next.js app shells (`web`, `member-web`, `admin`, `marketing`), Expo mobile shell (`apps/mobile`), `@fitledger/sdk`, `@fitledger/device-bridge`, Docker Compose (Postgres 16, Redis 7, MinIO, Mailpit), GitHub Actions CI, and core documentation (`/docs`).
- **In Progress**:
  - Awaiting user review & approval at **CHECKPOINT 1** before beginning **M1**.
- **Next**:
  - **M1**: Auth (OTP, JWT, sessions), accounts, branches, RBAC roles/permissions, Prisma tenant-isolation extension + PostgreSQL RLS + cross-tenant tests, immutable audit log, settings.
- **Known Issues**:
  - Docker CLI is not installed in the local Windows environment yet; local Docker Compose execution will require Docker Desktop or WSL2 Docker before running M1 integration tests against Postgres/Redis (or a local PostgreSQL 16 + Redis installation).

