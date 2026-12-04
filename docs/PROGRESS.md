# Build Progress

## Milestone Status

- **Done**:
  - **M0**: Monorepo (`pnpm` + Turborepo), TypeScript strict config, ESLint, Prettier, Tailwind/design tokens (`@fitledger/ui`), shared permissions/currencies/i18n (`@fitledger/shared`), complete 124-model / 34-enum Prisma schema (`@fitledger/db`), NestJS API shell (`apps/api`), 4 Next.js app shells, Expo mobile shell, `@fitledger/sdk`, `@fitledger/device-bridge`, Docker Compose, GitHub Actions CI, and core `/docs`.
  - **M1**: Phone OTP + password auth, JWT + rotating refresh tokens with reuse detection, 15-day trial signup, accounts, branches + scoping, customizable RBAC roles, Prisma + Postgres RLS tenant isolation (`fitledger_app`), immutable audit logs, settings, web & mobile auth shells.
  - **M2**: Members CRUD, encrypted PII, DPDP consent, search/filters, duplicate merge, branch transfer, unified timeline, Plans, full Membership lifecycle (new, queued, renew, freeze/unfreeze, extend, upgrade proration, cancel), and CSV bulk import (dry-run, duplicate check, error CSV, commit, rollback).
  - **M3**: Minor-unit GST (CGST/SGST/IGST) & GCC VAT billing, sequential gap-free per-branch/FY invoices, split/partial/advance payments, dues aging + promise-to-pay + write-off, refunds + credit notes, immutable ledger entries, pure-TS server-side PDF invoices, cash register open/close, expenses, and GSTR-1 CSV / Tally XML exports.
  - **M4**: Attendance & access control (rotating signed QR, manual, geofence self check-in, reception kiosk mode, offline sync queue, device registry, rules engine with audited override, live occupancy, absent member detection).
  - **M5**: Communications engine (WhatsApp/SMS/email/push adapters, templates, journeys, A/B campaigns, two-way shared inbox, credit wallet, opt-out compliance, idempotent send logs).
  - **M6**: Leads CRM (stages, sources, activities, 1-click convert to member) & Scheduling (classes, bookings, automatic waitlist promotion, PT session deduction).
  - **M7**: Owner dashboards (today collections, cash vs digital, dues, occupancy, joins/renewals), revenue/P&L, attendance peak-hour heatmap, lead funnel ROI, saved reports, and Expo mobile Staff/Owner KPIs + check-in + quick renew.
  - **M8**: Member portal (`apps/member-web`) + `/v1/portal` API (plan status, dynamic QR pass, invoices, referrals, multi-gym lookup), Razorpay payment link/webhook adapter (HMAC verified & idempotent), UPI AutoPay mandates + dunning retries, settlement reconciliation, coupons.
  - **M9**: Training programs, workout PR logging, diet templates, body measurements, digital PAR-Q waivers, challenges/leaderboards, retail POS + atomic stock deduction, lockers, equipment maintenance register.
  - **M10**: Commission rules & monthly payroll runs + payslips, assistive AI (explainable churn risk scoring, weekly plain-language owner insights, AI workout/diet drafts with trainer sign-off disclaimers, WhatsApp FAQ assistant with human handoff, natural-language member search).
- **In Progress**:
  - Ready for **M11–M13** (SaaS billing & super-admin UI, marketing site, public API/webhooks/Zapier, full regional language pass, k6 load testing & hardening).
- **Known Issues**:
  - External providers (Meta WhatsApp Cloud API, Razorpay live keys, MSG91/Resend, OpenAI/Gemini) run behind clean adapter interfaces with mock/sandbox implementations until real keys are configured in `.env`.
