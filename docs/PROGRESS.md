# Build Progress

## Milestone Status

- **Done**:
  - **M0**: Monorepo (`pnpm` + Turborepo), TypeScript strict config, ESLint, Prettier, Tailwind/design tokens (`@fitledger/ui`), shared permissions/currencies/i18n (`@fitledger/shared`), 124-model / 34-enum Prisma schema (`@fitledger/db`), NestJS API shell, 4 Next.js apps, Expo mobile shell, SDK, device-bridge, Docker Compose, CI, and core `/docs`.
  - **M1**: Phone OTP + password auth, JWT + rotating refresh tokens with reuse detection, 15-day trial signup, accounts, branches + scoping, customizable RBAC, Prisma + Postgres RLS tenant isolation, immutable audit logs, settings, web & mobile auth shells.
  - **M2**: Members CRUD, encrypted PII, DPDP consent, search/filters, merge/transfer, timeline, Plans, full Membership lifecycle, and CSV bulk import + rollback.
  - **M3**: Minor-unit GST/VAT billing, gap-free per-branch/FY invoices, split/partial/advance payments, dues aging/write-offs, refunds/credit notes, immutable ledger, server-side PDFs, cash register, expenses, GSTR-1/Tally exports.
  - **M4**: Attendance & access control (rotating QR, manual, geofence, kiosk mode, offline sync, device registry, rules engine + override, live occupancy, absent detection).
  - **M5**: Communications engine (WhatsApp/SMS/email/push adapters, templates, journeys, A/B campaigns, shared inbox, credit wallet, opt-out compliance, idempotent logs).
  - **M6**: Leads CRM + 1-click convert, Class bookings + automatic waitlist promotion, PT session pack deduction.
  - **M7**: Owner dashboards, revenue/P&L, peak-hour heatmap, lead funnel ROI, saved reports, and Expo mobile Staff/Owner flows.
  - **M8**: Member portal (`apps/member-web` + `/v1/portal`), Razorpay links/HMAC webhooks, UPI AutoPay mandates/dunning, reconciliation, coupons, referrals.
  - **M9**: Training programs, PR logs, diets, measurements, waivers, challenges, retail POS + atomic stock deduction, lockers, equipment maintenance.
  - **M10**: Commission rules & payroll runs/payslips, assistive AI (explainable churn risk, weekly insights, workout/diet drafts, WhatsApp assistant, NL search).
  - **M11**: SaaS billing, Super-Admin control plane (`apps/admin`), feature flags, audited impersonation, DPDP export/anonymization, onboarding wizard, help centre, SSG marketing site (`apps/marketing`).
  - **M12**: Public API (`x-api-key` + scopes), signed HMAC webhooks, Zapier polling triggers, embeddable website widgets, white-label mobile config generator (`infra/whitelabel`), full 5-language localisation (`en`, `hi`, `ml`, `ta`, `ar` RTL).
  - **M13**: Background job registry & DLQ replay (`/v1/platform/jobs`), k6 load test suite (`infra/load/k6-smoke.js`), 6 legal/compliance drafts (`docs/legal/`), backup/restore drill verified on Postgres 16.14, dependency security audit, and Launch-Readiness Report (`docs/QA/M11_M13_LAUNCH_READINESS.md`).
- **In Progress**:
  - None — **M0 through M13 complete** (ready for **CHECKPOINT 4** review).
- **Next**:
  - Production environment provisioning, external API key onboarding (WhatsApp/Razorpay/S3/Sentry), legal counsel sign-off on `/docs/legal/*`, and staging k6 load run.
- **Known Issues**:
  - See `docs/QA/M11_M13_LAUNCH_READINESS.md` for known risks, manual external setup items, and prioritised post-launch backlog.
