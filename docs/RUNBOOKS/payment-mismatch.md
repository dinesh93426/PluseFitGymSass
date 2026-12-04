# Runbook: Payment Gateway Mismatch
1. Locate `gatewayPaymentId` / `gatewayOrderId` from Razorpay/Stripe dashboard.
2. Run reconciliation job manually for the affected date range and inspect mismatch report.
3. Verify webhook signature logs and `idempotency_records`; never manually mutate `payments`—record a compensating `LedgerEntry` or capture/refund entry via the audited billing service.

