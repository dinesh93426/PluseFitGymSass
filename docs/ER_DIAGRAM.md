# Entity-Relationship Diagram

## Core Multi-Tenant & Operational ER Diagram

```mermaid
erDiagram
    Account ||--o{ Branch : "owns"
    Account ||--o{ User : "employs / members"
    Account ||--o{ Role : "defines"
    Account ||--o{ Plan : "offers"
    Account ||--o{ Member : "manages"
    Account ||--o{ AccountSubscription : "subscribes"
    SaasPlan ||--o{ AccountSubscription : "tier"

    Branch ||--o{ UserBranch : "assigns"
    User ||--o{ UserBranch : "scoped to"
    Role ||--o{ UserBranch : "grants"
    Role ||--o{ RolePermission : "has"
    Permission ||--o{ RolePermission : "mapped to"

    Branch ||--o{ Member : "home branch"
    Member ||--o{ Membership : "holds"
    Plan ||--o{ Membership : "instantiates"
    Membership ||--o{ MembershipEvent : "audits"

    Member ||--o{ Invoice : "billed"
    Branch ||--o{ Invoice : "issues"
    Invoice ||--o{ InvoiceItem : "contains"
    Invoice ||--o{ PaymentAllocation : "settled by"
    Payment ||--o{ PaymentAllocation : "allocates"
    Payment ||--o{ Refund : "reversed by"
    Account ||--o{ LedgerEntry : "immutable ledger"

    Branch ||--o{ CashRegister : "shifts"
    CashRegister ||--o{ CashRegisterEntry : "tracks"
    Branch ||--o{ Expense : "incurs"

    Branch ||--o{ AccessDevice : "hosts"
    Member ||--o{ Attendance : "checks in"
    AccessDevice ||--o{ Attendance : "records"

    Branch ||--o{ ClassSchedule : "runs"
    ClassSchedule ||--o{ ClassSession : "generates"
    ClassSession ||--o{ Booking : "books"
    Member ||--o{ Booking : "reserves"
    Member ||--o{ PTSession : "trains"
    Staff ||--o{ PTSession : "coaches"

    Branch ||--o{ Lead : "captures"
    LeadStage ||--o{ Lead : "pipeline"
    Lead ||--o{ LeadActivity : "logs"
    Lead ||--o{ LeadTask : "follow-ups"

    Account ||--o{ Journey : "automates"
    Journey ||--o{ JourneyStep : "steps"
    MessageTemplate ||--o{ JourneyStep : "uses"
    Account ||--o{ MessageLog : "delivers"
    Account ||--|| CreditWallet : "balances"

    Member ||--o{ WorkoutAssignment : "assigned"
    Member ||--o{ DietAssignment : "follows"
    Member ||--o{ BodyMeasurement : "tracks"
    Member ||--o{ WaiverSignature : "signs"

    Branch ||--o{ Sale : "POS"
    Sale ||--o{ SaleItem : "line items"
    Branch ||--o{ Locker : "rents"
    Branch ||--o{ Equipment : "maintains"
    PayrollRun ||--o{ Payslip : "issues"
```

## Domain Grouping Summary (124 Models, 34 Enums)
1. **Platform & SaaS**: `saas_plans`, `accounts`, `account_subscriptions`, `saas_invoices`, `entitlements`, `feature_flags`, `support_tickets`, `announcements`
2. **Org & Security**: `branches`, `users`, `roles`, `permissions`, `role_permissions`, `user_branches`, `sessions`, `mobile_devices`, `otp_challenges`
3. **People**: `members`, `member_consents`, `member_documents`, `member_notes`, `member_tags`, `member_tag_assignments`, `family_groups`, `family_group_members`, `referral_links`, `staff`, `staff_shifts`, `staff_leaves`
4. **Commerce & Finance**: `plans`, `plan_branches`, `memberships`, `membership_events`, `coupons`, `coupon_redemptions`, `invoice_sequences`, `invoices`, `invoice_items`, `payments`, `payment_allocations`, `refunds`, `credit_notes`, `ledger_entries`, `mandates`, `payment_links`, `cash_registers`, `cash_register_entries`, `expense_categories`, `vendors`, `expenses`
5. **Access & Attendance**: `access_devices`, `device_user_maps`, `access_rules`, `attendances`, `staff_attendances`, `occupancy_snapshots`
6. **Scheduling**: `rooms`, `class_types`, `class_schedules`, `class_sessions`, `bookings`, `waitlists`, `trainer_availabilities`, `pt_sessions`, `event_workshops`, `event_registrations`
7. **CRM**: `lead_sources`, `lead_stages`, `leads`, `lead_activities`, `lead_tasks`
8. **Communications & AI**: `message_templates`, `journeys`, `journey_steps`, `campaigns`, `campaign_recipients`, `message_logs`, `conversations`, `conversation_messages`, `notifications`, `credit_wallets`, `credit_transactions`, `knowledge_base_items`
9. **Training & Health**: `exercises`, `workout_templates`, `workout_programs`, `workout_assignments`, `workout_logs`, `food_items`, `diet_plan_templates`, `diet_assignments`, `body_measurements`, `progress_photos`, `waivers`, `waiver_signatures`, `challenges`, `challenge_entries`, `badges`, `member_badges`
10. **Retail & Assets**: `products`, `product_variants`, `stock_movements`, `purchase_orders`, `purchase_order_items`, `sales`, `sale_items`, `lockers`, `locker_assignments`, `equipment`, `maintenance_logs`
11. **Payroll**: `commission_rules`, `commission_entries`, `payroll_runs`, `payslips`
12. **System**: `audit_logs`, `import_batches`, `import_rows`, `export_jobs`, `webhook_endpoints`, `webhook_deliveries`, `api_keys`, `settings`, `saved_reports`, `idempotency_records`

