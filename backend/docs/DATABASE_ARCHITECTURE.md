# Database Architecture & Multi-Tenant Design

## 1. Multi-Tenant Isolation Model

PulseFit OS isolates independent gym businesses at **two layers**:

1. **Application Layer (Prisma Organization Scoping)**
   - Every business table (`branches`, `users`, `members`, `membership_plans`, `memberships`, `invoices`, `payments`, `attendance`, `leads`, `follow_ups`, `campaigns`, `message_templates`, `staff`, `trainers`, `workout_plans`, `diet_plans`, `fitness_assessments`, `classes`, `class_sessions`, `class_bookings`, `expenses`, `inventory_products`, `equipment`, `notifications`) stores a non-null `organizationId` foreign key referencing `organizations(id)`.
   - Composite unique constraints (`@@unique([organizationId, phone])`, `@@unique([organizationId, email])`, `@@unique([organizationId, memberCode])`, `@@unique([organizationId, invoiceNo])`) allow separate gym businesses to reuse codes/numbers independently while preventing duplicates inside the same gym.
   - `organizationId` will always be sourced from the verified JWT/session in `req.tenant`—never trusted from client bodies or headers.

2. **Database Layer (PostgreSQL Row-Level Security)**
   - `backend/prisma/rls-policies.sql` enables `ROW LEVEL SECURITY` across all 25 tenant-owned tables using:
     ```sql
     "organizationId" = NULLIF(current_setting('app.current_organization_id', true), '')::uuid
     ```
   - `withTenantScope(organizationId, fn)` in `src/config/database.ts` wraps transactions with `SELECT set_config('app.current_organization_id', ..., true)` so even raw/buggy queries cannot read or mutate another gym's rows.

---

## 2. Core Entities & Relationships

- **Organization & Platform**:
  - `Organization` 1 -> N `Branch`, `Role`, `User`, `OrganizationSubscription`, `AuditLog`
  - `SubscriptionPlan` 1 -> N `OrganizationSubscription`
  - `Role` N <-> M `Permission` via `RolePermission`
- **Authentication, Sessions & Multi-Branch RBAC**:
  - `User` N <-> M `Role` via `UserRole` (supports multi-role assignments in addition to primary `roleId`)
  - `User` N <-> M `Branch` via `UserBranch` (`allBranchesAccess` bypasses branch filter for organization-wide admins/owners)
  - `User` 1 -> N `Session` (stores hashed refresh tokens + `replacedBySessionId` for rotation & reuse detection)
  - `User` 1 -> N `PasswordResetToken`, `EmailVerificationToken`
  - `AuditLog` records organization-scoped security and administrative events (registration, login failures, role/permission updates, branch assignments, session revocations)
- **Members, Plans & Lifecycle**:
  - `Member` belongs to `Organization`, `Branch`, and optional `Trainer` (`assignedTrainerId`), with nullable `email`, org-configurable active phone/email duplicate checks, `tags`, structured emergency contact, and soft-delete archival (`ARCHIVED`, `deletedAt`)
  - `MemberNote` & `MemberActivity` track internal/follow-up/membership/medical notes and staff audit timeline per member
  - `Member` 1 -> N `Membership` (preserves historical plans alongside active/pending-payment/frozen memberships, links renewals via `renewedFromId`, and enforces idempotency via `@@unique([organizationId, idempotencyKey])`)
  - `MembershipPlan` 1 -> N `Membership` (stores `durationValue`/`durationUnit`, backend-calculated `finalPriceInr`, branch availability `allowedBranchIds`, freeze/transfer flags)
  - `Membership` 1 -> N `MembershipFreeze` & `MembershipTransfer` (records full freeze/resume adjustments and same-org branch transfer audits)
- **Financial Ledger & GST Billing (Preserved — No Hard Delete)**:
  - `OrganizationTaxSettings` stores per-gym GSTIN, state, default tax rate, exclusive/inclusive mode, overpayment policy, and prefixes
  - `InvoiceSequence` maintains per-organization fiscal-year document counters locked safely inside transactions
  - `Member` / `Membership` 1 -> N `Invoice` 1 -> N `InvoiceItem` (immutable `snapshotJson` locked on issue)
  - `Payment` N <-> M `Invoice` via `PaymentAllocation` (supports partial/multiple payments and accurate balance recalculation)
  - `Payment` 1 -> N `Refund` (supports partial/full refunds while preserving original `Payment` amounts)
  - `Expense` tracks branch operating costs linked to `Organization` and `Branch`
- **Attendance, CRM & Engagement**:
  - `Attendance` references `Member`, `Branch`, `Organization`, `User` (`recordedByUserId`), enforces one active `CHECKED_IN` session per member via `attendance_one_active_checkin_per_member_idx` + transactional lock
  - `MemberQrCredential` stores SHA-256 `tokenHash` (PII-free QR payloads), branch restriction, expiration & revocation tracking
  - `AttendanceSettings` & `AttendanceAuditLog` manage grace periods, overrides, low-attendance thresholds, and full check-in/edit/cancel/rejection audit history
  - `Lead` 1 -> N `FollowUp`, `LeadAssignment`, `LeadActivity`, `LeadTrial`, `LeadScoreHistory`, plus optional 1:1 `convertedMemberId` -> `Member` (advisory lock + uniqueness prevent duplicate member creation on CRM conversion)
  - `WhatsAppConnection` 1 -> N `WhatsAppTemplate`, `WhatsAppMessage`; `WhatsAppConsent` enforces unique `(organizationId, phone)` opt-out & 24h inbound window; `WhatsAppWebhookEvent.eventKey` guarantees webhook idempotency
  - `Automation` 1 -> N `AutomationExecution` (`@@unique([organizationId, dedupKey])`), `AutomationLog`, `ScheduledNotification`, and `BackgroundJobRecord` (`@@unique([queueName, dedupKey])`)
  - `MessageTemplate` 1 -> N `Campaign`
- **Team, Fitness & Classes**:
  - `Staff` (`staff_activities`) and `Trainer` (`trainer_availabilities`, `trainer_assignments`) belong to `Organization` + `Branch`
  - `Exercise`, `WorkoutPlan` -> `WorkoutDay` -> `WorkoutExercise`, `WorkoutPlanAssignment`, `WorkoutProgress`
  - `DietPlan` -> `DietMeal` -> `DietFoodItem`, `DietPlanAssignment`
  - `FitnessAssessment` links `Member` + `Trainer` with append-only history & conditional BMI calculation
  - `Class` 1 -> N `ClassSession` 1 -> N `ClassBooking` (`@@unique([classSessionId, memberId])` + atomic waitlist promotion) and separate `ClassAttendance` (`class_attendances`)
- **AI Intelligence & Predictive Analytics**:
  - `AIConversation` (`deletedAt`) -> `AIMessage` (`USER`, `ASSISTANT`, `SYSTEM`) scoped by `organizationId` and `userId`
  - `AIUsageLog` tracks prompt/completion/total token usage, model, latency, and status per organization for daily quota enforcement
  - `ChurnRiskAssessment`, `RevenueForecast`, `BusinessHealthSnapshot`, `AIInsight`, and `AIRecommendation` (`@@unique([organizationId, dedupKey])` prevents duplicate open action items)

---

## 3. Cloud Connection Pooling & Migrations

- `DATABASE_URL`: Pooled URL (`pgbouncer=true` / Neon `-pooler`) used by `PrismaClient` for low-latency serverless/container API queries.
- `DIRECT_URL`: Unpooled direct PostgreSQL URL used exclusively by Prisma Migrate (`prisma migrate dev` / `prisma migrate deploy`) so advisory locks and DDL statements execute cleanly without PgBouncer interference.

---

## 4. Soft Deletes vs Financial History

- Soft-delete (`deletedAt DateTime?`) is included on entity tables such as `Organization`, `Branch`, `User`, `Member`, `MembershipPlan`, `Lead`, `Staff`, `Trainer`, `WorkoutPlan`, `DietPlan`, `Class`, `InventoryProduct`, and `Equipment`.
- Financial tables (`Invoice`, `InvoiceItem`, `Payment`, `PaymentAllocation`, `Refund`, `Expense`, `Membership`) omit destructive cascade deletes (`onDelete: Restrict`) so historical accounting and GST ledgers remain intact.
