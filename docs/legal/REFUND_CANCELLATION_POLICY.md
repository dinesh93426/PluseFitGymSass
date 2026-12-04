# DRAFT — FOR LEGAL REVIEW: Refund & Cancellation Policy

1. **SaaS Subscriptions**: Gym owners may cancel future renewals anytime before the next billing date. Refunds for annual plans follow a 14-day initial cooling-off policy unless otherwise agreed in an enterprise contract.
2. **Gym Member Refunds**: Refunds on gym memberships/packs are governed by each gym's branch-level `policies` settings and processed via `POST /v1/billing/payments/:paymentId/refund` with immutable `Refund`, `CreditNote`, and `LedgerEntry` records.

