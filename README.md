# FitLedger — Gym Management SaaS (India + GCC)

> "Collect fees on time, know who is still training, and run every branch from your phone."

## Quick Local Setup (One Command)

Prerequisites: **Node.js >= 22**, **pnpm >= 9**, **Docker Desktop** (for Postgres 16, Redis 7, MinIO S3, Mailpit).

```bash
cp .env.example .env
pnpm install && pnpm infra:up && pnpm db:generate && pnpm dev
```

## Workspace Layout

- `apps/api` — NestJS REST API (`/v1`), OpenAPI (`/docs`), BullMQ workers
- `apps/web` — Next.js Staff & Owner console (`:3000`)
- `apps/member-web` — Next.js Member portal (`:3001`)
- `apps/admin` — Next.js Platform Super-Admin (`:3002`)
- `apps/marketing` — Next.js SSG Marketing site (`:3003`)
- `apps/mobile` — React Native + Expo app (Staff/Owner & Member modes)
- `packages/db` — Prisma schema, migrations, seeds
- `packages/shared` — Zod schemas, types, permission matrix, currencies, i18n
- `packages/ui` — Design tokens (light/dark, RTL-ready) & shared UI
- `packages/sdk` — Typed API client generated from OpenAPI
- `packages/device-bridge` — Biometric/face access device adapter & on-prem bridge

## Useful Scripts

- `pnpm lint` — ESLint across all workspaces
- `pnpm typecheck` — TypeScript strict check across all workspaces
- `pnpm test:unit` — Run unit test suites
- `pnpm build` — Build all packages and apps
- `pnpm db:validate` — Validate Prisma schema

