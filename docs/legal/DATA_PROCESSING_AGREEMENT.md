# DRAFT — FOR LEGAL REVIEW: Data Processing Agreement (DPA)

1. **Roles**: Gym Business = Data Fiduciary / Controller; FitLedger = Data Processor.
2. **Sub-processors**: Managed PostgreSQL/Redis cloud hosting, Cloudflare R2 / AWS S3 object storage, Razorpay / Stripe / Tap payment gateways, Meta WhatsApp Cloud API, MSG91 / Twilio SMS, Resend / AWS SES email, Sentry error telemetry (PII-scrubbed).
3. **Technical & Organizational Measures**: Multi-tenant isolation via Prisma Client Extension + PostgreSQL Row Level Security (`FORCE ROW LEVEL SECURITY`), field-level encryption, immutable audit logging, and encrypted backups.
4. **Cross-Border Transfers**: Regional data residency configurable per deployment region (India `ap-south-1`, GCC `me-central-1`).

